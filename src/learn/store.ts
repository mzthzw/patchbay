// Where a reading is kept: learn/.readings/<name>/, a folder git passes over, since the files a person brought hold real names.
//
//   reading.json     what was read and found, with nobody's decisions in it
//   decided.json     what people decided, one after another, and what the reader has changed since
//   files/           the files as they came
//   text/<id>.json   each source line by line, personal details taken out
//   answers/         what a model answered, by what it was asked, so that the same files are never paid for twice
//   work/            pieces waiting for the coding agent to read them itself
//
// Decisions are laid over the findings each time they are looked at. So one can be taken back, and what a person left out stays
// out when more files come.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { overlap } from "../blueprint/versions.ts";
import { Mistake } from "../cli/types.ts";
import { slug } from "../guide/words.ts";
import type { Decide, Found, Open, Opened, Reading, Untaken, Work } from "./types.ts";

export interface Row { name: string; title: string; begun: string; state: Reading["state"]; sources: number; found: number; undecided: number; agent?: string }
interface Entry { rev: number; by: "page" | "terminal" | "coding agent"; what: Decide; /** What a choice gave when it was made, as the choices may change after. */ gave?: Record<string, { says: string; gives: Found["gives"] }> }
/** `rev` counts every change a page can see. `moved`: when the reader last changed what a finding says or gives. */
interface Log { rev: number; all: Entry[]; moved: Record<string, number> }
export interface Clash { sent: string; now: string; yours: { says: string[]; patch: Decide }; theirs: { says: string[]; patch: Decide; by: string }; both: string[] }
export class Moved extends Error { readonly clash: Clash; constructor(clash: Clash) { super("This was changed since."); this.clash = clash; } }

const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;
const top = (root: string) => join(root, "learn", ".readings");
const save = (path: string, text: string | Uint8Array) => { mkdirSync(dirname(path), { recursive: true }); const beside = `${path}.${process.pid}.new`; writeFileSync(beside, text, { mode: 0o600 }); renameSync(beside, path); };
const open = <T>(path: string): T | undefined => { try { return JSON.parse(readFileSync(path, "utf8")) as T; } catch (e) { if ((e as { code?: string }).code === "ENOENT") return undefined; throw new Mistake(`${path.split(sep).slice(-2).join("/")} is damaged and cannot be read`); } };

export const names = (root: string): string[] => (existsSync(top(root)) ? readdirSync(top(root)).filter((n) => NAME.test(n) && existsSync(join(top(root), n, "reading.json"))) : []);

export function begin(root: string, o: { title?: string; asked?: string; name?: string } = {}): Reading {
  const title = o.title?.trim().slice(0, 120) || o.name || "New agent", base = (o.name ?? slug(title)).slice(0, 44).replace(/-+$/, "") || "reading"; let name = base;
  if (!NAME.test(base)) throw new Mistake(`"${base}" cannot be the name of a reading: lowercase letters, digits and dashes`);
  if (o.name && names(root).includes(o.name)) throw new Mistake(`There is a reading "${o.name}" already`);
  for (let i = 2; existsSync(join(top(root), name)); i++) name = `${base}-${i}`;
  if (!existsSync(join(top(root), ".gitignore"))) save(join(top(root), ".gitignore"), "*\n");
  const r: Reading = { patchbay: 1, name, title, begun: new Date().toISOString(), ...(o.asked?.trim() ? { asked: o.asked.trim().slice(0, 20_000) } : {}), state: "waiting", sources: [], cases: [], found: [], open: [], reader: { by: "patterns", name: "Not read yet" }, used: [] };
  new Shelf(root, name).keep(r); return r;
}

export class Shelf {
  readonly name: string; readonly dir: string; #had: { at: number; reading: Reading } | undefined; #log: { at: number; log: Log } | undefined;
  constructor(root: string, name: string) { if (!NAME.test(name)) throw new Mistake(`"${name}" cannot be the name of a reading`); this.name = name; this.dir = join(top(root), name); }
  get there(): boolean { return existsSync(join(this.dir, "reading.json")); }

  // ---- what was read
  /** As the reader left it. */
  made(): Reading {
    const at = join(this.dir, "reading.json"), when = existsSync(at) ? statSync(at).mtimeMs : -1; if (when < 0) throw new Mistake(`Nothing is being read under the name ${this.name}`);
    if (this.#had?.at !== when) this.#had = { at: when, reading: open<Reading>(at)! }; return structuredClone(this.#had.reading);
  }
  /** What the reader did. A finding whose words or doing changed is marked, so that nobody decides on what they did not see. */
  keep(r: Reading): void {
    const before = this.there ? this.made() : undefined, log = this.#read(), was = new Map(before?.found.map((f) => [f.id, face(f)]));
    const now = r.found.filter((f) => was.has(f.id) && was.get(f.id) !== face(f)).map((f) => f.id), old = new Map(before?.untaken?.map((u) => [u.id, offer(u)]));
    for (const u of r.untaken ?? []) if (u.id && old.has(u.id) && old.get(u.id) !== offer(u)) now.push(u.id);
    save(join(this.dir, "reading.json"), JSON.stringify(r)); this.#had = undefined;
    log.rev++; for (const id of now) log.moved[id] = log.rev; this.#write(log);
  }

  // ---- what people decided
  #read(): Log { const at = join(this.dir, "decided.json"), when = existsSync(at) ? statSync(at).mtimeMs : -1; if (when < 0) return { rev: 0, all: [], moved: {} }; if (this.#log?.at !== when) this.#log = { at: when, log: open<Log>(at)! }; return structuredClone(this.#log.log); }
  #write(log: Log): void { save(join(this.dir, "decided.json"), JSON.stringify(log)); this.#log = undefined; }
  get revision(): string { return String(this.#read().rev); }

  /** With every decision laid over it. */
  now(): Reading & { revision: string } {
    const r = this.made(), log = this.#read(), found = new Map(r.found.map((f) => [f.id, f])), first = new Map(r.found.map((f) => [f.id, { says: f.says, gives: f.gives }]));
    for (const e of log.all) {
      for (const [id, how] of Object.entries(e.what.found ?? {})) {
        const f = found.get(id), was = first.get(id); if (!f || !was) continue;
        const { decided: _, ...rest } = f; if (!how) { found.set(id, { ...rest, says: was.says, gives: was.gives }); continue; }
        const gave = e.gave?.[id], next: Found = { ...rest, says: how.says ?? gave?.says ?? was.says, gives: gave?.gives ?? was.gives, decided: { by: "person", is: how.is, ...(how.why ? { why: how.why } : {}) } };
        if (next.gives.rule && (how.when || how.says)) next.gives = { ...next.gives, rule: { ...next.gives.rule, ...(how.says ? { says: how.says } : {}), ...(how.when ? { when: how.when } : {}) } };
        if (how.says && next.gives.answer) next.gives = { ...next.gives, answer: { ...next.gives.answer, says: how.says } };
        found.set(id, next);
      }
      r.sources = r.sources.map((s) => { const how = e.what.sources?.[s.id]; return how ? { ...s, ...how } : s; });
      r.open = r.open.map((o): Open => { const says = e.what.open?.[o.id]; if (says === undefined) return o; const { answer: _, ...rest } = o; return says === null ? rest : { ...rest, answer: says }; });
      if (e.what.untaken && r.untaken) r.untaken = r.untaken.map((u) => { const how = u.id ? e.what.untaken![u.id] : undefined; if (how === undefined) return u; const { decided: _, ...rest } = u; return how === null ? rest : { ...rest, decided: { by: "person", is: how.is } }; });
      if (e.what.title) r.title = e.what.title;
    }
    return { ...r, found: r.found.map((f) => found.get(f.id)!), revision: String(log.rev) };
  }

  /**
   * Takes a decision made from revision `from`. Where somebody decided something since, it is refused with what they did, and with
   * the places both touched. Where only the reader went on, it is refused only if the reader changed that very finding.
   */
  decide(what: Decide, from: string, by: Entry["by"] = "page"): string {
    const log = this.#read(), sent = Number(from), r = this.now(); fits(what, r);
    if (sent !== log.rev) {
      if (!Number.isInteger(sent) || sent < 0 || sent > log.rev) throw new Mistake("That version of the reading is not known");
      const later = log.all.filter((e) => e.rev > sent), theirs = later.reduce<Decide>((a, e) => ({ ...a, ...e.what, found: { ...a.found, ...e.what.found }, sources: { ...a.sources, ...e.what.sources }, open: { ...a.open, ...e.what.open }, untaken: { ...a.untaken, ...e.what.untaken } }), {});
      const since = (l: object | undefined, of: string) => Object.keys(l ?? {}).filter((id) => (log.moved[id] ?? 0) > sent).map((id) => `${of}.${id}`), moved = [...since(what.found, "found"), ...since(what.untaken, "untaken")], met = overlap(what, theirs).filter((p) => p.includes(".") || p === "title").map((p) => p.split(".").slice(0, 2).join("."));
      if (later.length || moved.length) throw new Moved({ sent: from, now: String(log.rev), yours: { says: [], patch: what }, theirs: { says: moved.length && !later.length ? ["More was read, and this finding is not what it was"] : [], patch: theirs, by: later.at(-1)?.by ?? "page" }, both: [...new Set([...met, ...moved])] });
    }
    const gave: NonNullable<Entry["gave"]> = {};
    for (const [id, how] of Object.entries(what.found ?? {})) { const pick = how?.choice === undefined ? undefined : r.found.find((f) => f.id === id)!.ask!.choices[how.choice]!; if (pick) gave[id] = { says: pick.gives.rule?.says ?? pick.gives.answer?.says ?? pick.label, gives: pick.gives }; }
    log.rev++; log.all.push({ rev: log.rev, by, what, ...(Object.keys(gave).length ? { gave } : {}) }); this.#write(log);
    return String(log.rev);
  }

  /** What a person said of the files, over what was worked out. */
  said(): NonNullable<Decide["sources"]> { const out: NonNullable<Decide["sources"]> = {}; for (const e of this.#read().all) for (const [id, how] of Object.entries(e.what.sources ?? {})) out[id] = { ...out[id], ...how }; return out; }

  // ---- files and texts
  put(path: string, data: Uint8Array): void { save(this.#file(path), data); }
  files(): { name: string; data: Uint8Array }[] {
    const dir = join(this.dir, "files"), out: { name: string; data: Uint8Array }[] = [], go = (d: string) => { for (const e of existsSync(d) ? readdirSync(d, { withFileTypes: true }) : []) { const at = join(d, e.name); if (e.isDirectory()) go(at); else if (e.isFile() && !e.name.endsWith(".new")) out.push({ name: relative(dir, at).split(sep).join("/"), data: new Uint8Array(readFileSync(at)) }); } };
    go(dir); return out.sort((a, b) => (a.name < b.name ? -1 : 1));
  }
  #file(path: string): string {
    const parts = path.split("/").filter(Boolean); if (!parts.length || parts.some((p) => p === "." || p === ".." || /[\\\0]/.test(p)) || path.length > 300) throw new Mistake("That is not a name a file can have here");
    return join(this.dir, "files", ...parts);
  }
  text(id: string): Opened | undefined { return /^[a-z]+-\d+$/.test(id) ? open<Opened>(join(this.dir, "text", `${id}.json`)) : undefined; }
  keepText(o: Opened): void { save(join(this.dir, "text", `${o.source}.json`), JSON.stringify(o)); }

  // ---- answers kept, and work given out
  answer(key: string): unknown { return open<{ got: unknown }>(join(this.dir, "answers", `${key}.json`))?.got; }
  keepAnswer(key: string, got: unknown): void { save(join(this.dir, "answers", `${key}.json`), JSON.stringify({ got })); }
  work(): Work[] { const d = join(this.dir, "work"); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".json")).sort().map((f) => open<Work>(join(d, f))!) : []; }
  give(w: Work): void { save(join(this.dir, "work", `${w.id}.json`), JSON.stringify(w)); }
  /** The answer to a piece. It is kept under the same key as a model's would be: the piece's id is how that begins. */
  took(id: string, got: unknown): void { const w = this.work().find((x) => x.id === id); if (!w) return; this.keepAnswer(keyFor(w.say, w.shape, w.text), got); rmSync(join(this.dir, "work", `${id}.json`), { force: true }); }

  /** Only one at a time reads: the page's server or a terminal. */
  hold(): () => void {
    const at = join(this.dir, "busy"), pid = existsSync(at) ? Number(readFileSync(at, "utf8")) : 0;
    if (pid && pid !== process.pid) { let alive = true; try { process.kill(pid, 0); } catch { alive = false; } if (alive) throw new Mistake(`${this.name} is being read already, in another window or terminal`); }
    save(at, String(process.pid)); return () => rmSync(at, { force: true });
  }
}
export const keyFor = (...what: unknown[]): string => createHash("sha256").update(JSON.stringify(what)).digest("hex").slice(0, 32);
/** What a person decides about: a finding with more behind it is still the same finding. */
const face = (f: Found) => JSON.stringify([f.says, f.gives, f.ask]), offer = (u: Untaken) => JSON.stringify([u.says, u.gives]);

const IS = ["kept", "changed", "left out"], KINDS = ["policy", "procedure", "call", "chat", "email", "ticket", "decisions", "sheet", "automation", "other"], WHO = ["staff", "customer", "machine", "unknown"];
const object = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
/** A decision is about things that are there, in words that can be used. */
function fits(d: Decide, r: Reading): void {
  const no = (says: string): never => { throw new Mistake(says); }, text = (v: unknown, what: string, most = 4000) => { if (typeof v !== "string" || !v.trim() || v.length > most) no(`${what} has to be words, and not too many`); };
  if (!object(d)) no("A decision is a set of named parts"); for (const k of Object.keys(d)) if (!["found", "sources", "open", "untaken", "title"].includes(k)) no(`There is no "${k}" to decide`);
  for (const k of ["found", "sources", "open", "untaken"] as const) if (d[k] !== undefined && !object(d[k])) no(`"${k}" goes by id`);
  for (const [id, how] of Object.entries(d.found ?? {})) {
    const f = r.found.find((x) => x.id === id) ?? no(`Nothing was found under the name ${id}`); if (how === null) continue; if (!object(how) || !IS.includes(how.is)) no("Something found is kept, changed or left out");
    if (how.says !== undefined) text(how.says, "What it says"); if (how.when !== undefined) text(how.when, "When it applies"); if (how.why !== undefined) text(how.why, "The reason");
    if (how.choice !== undefined && !f.ask?.choices[how.choice]) no("That choice is not there");
  }
  for (const [id, how] of Object.entries(d.sources ?? {})) {
    if (!r.sources.some((s) => s.id === id)) no(`There is no file ${id} in this reading`); if (!object(how)) no("A file is changed by its named parts");
    for (const k of Object.keys(how)) if (!["kind", "held", "speakers"].includes(k)) no(`"${k}" of a file is not for changing`);
    if (how.kind !== undefined && !KINDS.includes(how.kind)) no("That is not a kind of file it knows"); if (how.held !== undefined && typeof how.held !== "boolean") no("A call is kept back or it is not");
    if (how.speakers !== undefined && !(Array.isArray(how.speakers) && how.speakers.every((s: any) => object(s) && typeof s.label === "string" && WHO.includes(s.is)))) no("Say of each speaker whether they are staff or a customer");
  }
  for (const [id, says] of Object.entries(d.open ?? {})) { if (!r.open.some((o) => o.id === id)) no(`There is no question ${id}`); if (says !== null) text(says, "An answer"); }
  for (const [id, how] of Object.entries(d.untaken ?? {})) { if (!r.untaken?.some((u) => u.id === id)) no(`Nothing was offered under the name ${id}`); if (how !== null && (!object(how) || !["kept", "left out"].includes(how.is))) no("What was offered is kept or left out"); }
  if (d.title !== undefined) text(d.title, "The name", 120);
}

export const rowOf = (r: Reading): Row => ({ name: r.name, title: r.title, begun: r.begun, state: r.state, sources: r.sources.length, found: r.found.length, undecided: r.found.filter((f) => !f.decided).length, ...(r.agent ? { agent: r.agent } : {}) });
