// What the commands and the page both do with a base of this repo: open it, read it, ask it, and look for what is wrong with it.
import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { Mistake } from "../cli/types.ts";
import { Unread, type Read } from "../runtime/ports.ts";
import { memoryStore } from "../runtime/stores.ts";
import { baseNames, openBase, standing, unseen, type BaseFile } from "./base.ts";
import { folder } from "./bring/folder.ts";
import { build, type Making } from "./build.ts";
import { keeperFor } from "./index.ts";
import { BUILT, builtIn, filesAt, HELD, REPORT, reportAt } from "./kept.ts";
import { nobody } from "./readers.ts";
import { fileStore } from "./store/file.ts";
import type { KeptDoc, KeptPiece } from "./store/types.ts";
import type { Base, Built, Piece } from "./types.ts";

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function fileOf(root: string, name: string): BaseFile {
  const f = openBase(root, name); if (f) return f;
  const all = baseNames(root);
  throw new Mistake(`There is no knowledge base "${name}".${all.length ? ` There ${all.length === 1 ? "is" : "are"}: ${all.join(", ")}` : " There are none yet."}`, all.length ? ["patchbay kb list"] : ["patchbay kb new <name>"]);
}
export function sound(f: BaseFile): Base {
  if (f.base) return f.base;
  throw new Mistake(`knowledge/${f.name}/base.yaml cannot be used yet:\n${f.faults.map((x) => `  line ${x.line ?? "?"}: ${x.says}`).join("\n")}`, [`patchbay kb check ${f.name}`]);
}
/** Ready to be looked in: read since it was last changed. Refuses with what to do otherwise. */
export function ready(root: string, name: string): BaseFile {
  const f = fileOf(root, name); sound(f); const now = standing(f);
  if (now !== "built") throw new Mistake(now === "never" ? `The knowledge base "${name}" has not been read yet` : `knowledge/${name}/base.yaml has changed since the base was read`, [`patchbay kb build ${name}`]);
  return f;
}

const busy = new Map<string, { now: Promise<Built>; next?: Promise<Built> }>();
type How = Pick<Making, "read" | "practice" | "web" | "again" | "signal" | "step">;
/** Reads a base and puts what it made in its place. Two at once would write over each other, so a second waits, and a third
 * joins the second, which sees all that the third would. */
export function buildAt(root: string, name: string, how: How): Promise<Built> {
  const key = join(root, name), run = async () => {
    const f = fileOf(root, name), base = sound(f), files = filesAt(join(f.dir, BUILT)), store = fileStore(files);
    const got = await build(base, { ...how, dir: f.dir, store, kept: { read: () => files.read(HELD), write: (d) => files.write!(HELD, d) } });
    await files.write!(REPORT, new TextEncoder().encode(JSON.stringify(got, null, 1)));
    return got;
  };
  const was = busy.get(key);
  if (was?.next) return was.next;
  if (was) return (was.next = was.now.catch(() => {}).then(() => { const now = run(); busy.set(key, { now }); return done(key, now); }));
  const now = run(); busy.set(key, { now }); return done(key, now);
}
const done = (key: string, now: Promise<Built>) => now.finally(() => { const b = busy.get(key); if (b?.now === now && !b.next) busy.delete(key); });

/** Asks one base as somebody with these groups or this address. No model takes part. */
export async function askBase(root: string, name: string, o: { ask: string; as?: string[]; give?: number; read?: Read }): Promise<{ pieces: Piece[]; found: "yes" | "partly" | "no"; says?: string }> {
  ready(root, name); const as = o.as ?? [], email = as.find((x) => x.includes("@")), read: Read = async (...a) => { if (!o.read) throw new Unread("it cannot be asked from here", 0); try { return await o.read(...a); } catch (e) { throw e instanceof Unread ? e : new Unread((e as Error).message, 0); } };
  const keeper = keeperFor([{ base: name }], { folder: join(root, "knowledge"), store: memoryStore(), read, person: () => true });
  return keeper.ask({ ask: o.ask, ...(o.give ? { give: o.give } : {}), person: { id: email ?? (as.join(" ") || "nobody"), name: email ?? "", ...(email ? { email } : {}), groups: as } });
}

export async function insideOf(f: BaseFile): Promise<{ docs: KeptDoc[]; pieces: KeptPiece[] }> { const at = builtIn(f.dir); return at ? fileStore(filesAt(at)).all() : { docs: [], pieces: [] }; }
/** Everything put in a base's folder, but for base.yaml and what was built. */
export function filesOf(f: BaseFile): { path: string; bytes: number }[] {
  const out: { path: string; bytes: number }[] = [], walk = (dir: string, at: string) => { for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; const path = at ? `${at}/${e.name}` : e.name; if (e.isDirectory()) walk(join(dir, e.name), path); else if (e.isFile() && path !== "base.yaml") out.push({ path, bytes: statSync(join(dir, e.name)).size }); } };
  if (existsSync(f.dir)) walk(f.dir, ""); return out.sort((a, b) => a.path.localeCompare(b.path));
}
/** A place under a folder, even where a link would lead out of it. The file itself need not be there yet. */
export function under(dir: string, path: string): string | undefined {
  const full = join(dir, path), home = realpathSync(dir); let at = full;
  // A link to a file that is not there yet would be written through.
  if (!existsSync(full) && lstatSync(full, { throwIfNoEntry: false })) return undefined;
  while (!existsSync(at) && at !== dir) at = join(at, "..");
  const real = realpathSync(at); return real === home || real.startsWith(home + sep) ? full : undefined;
}

/** Files put in, changed or taken away since the base was read. */
async function movedSince(f: BaseFile, b: Base, docs: KeptDoc[], built: Built): Promise<string[]> {
  const out: string[] = [], had = new Map(docs.map((d) => [d.id, d.mark.split("~")[0]!])), known = new Set(built.left.map((x) => x.what));
  for (const s of b.sources) {
    if (s.from === "answers" || s.from === "table") { const at = join(f.dir, s.path); if (existsSync(at) && statSync(at).mtimeMs > Date.parse(built.at)) out.push(s.path); continue; }
    if (s.from !== "folder" || !existsSync(join(f.dir, s.path))) continue;
    const there = new Map<string, string | undefined>(); for await (const x of (await folder(s, f.dir)).items) there.set(`${s.id}/${x.path}`, x.mark);
    for (const [id, mark] of there) if (had.has(id) ? had.get(id) !== mark : !known.has(id.slice(s.id.length + 1))) out.push(id);
    for (const d of docs) if (d.source === s.id && !d.was?.of && !there.has(d.id)) out.push(d.id);
  }
  return out;
}

export interface BaseFinding { kind: "unread" | "stands" | "test" | "disagree" | "old" | "nothing" | "copy" | "order"; level: "stop" | "note"; base: string; line?: number; says: string; pieces?: string[] }
/** What a person ought to see to before an agent answers from a base. */
export async function checkBase(root: string, name: string, now = new Date()): Promise<{ findings: BaseFinding[]; built?: Built }> {
  const f = fileOf(root, name), out: BaseFinding[] = [], say = (kind: BaseFinding["kind"], level: BaseFinding["level"], says: string, more: Partial<BaseFinding> = {}) => void out.push({ kind, level, base: name, says, ...more });
  for (const x of f.faults) say("unread", "stop", x.says, x.line === undefined ? {} : { line: x.line });
  if (!f.base) return { findings: out };
  const b = f.base, at = (...p: (string | number)[]) => { const line = f.line(p); return line === undefined ? {} : { line }; };
  if (!b.sources.length) say("nothing", "stop", `it has nothing in it: patchbay kb add ${name} <file, folder or web page>`);
  if (!b.about.trim()) say("nothing", "note", '"about" is empty, so a model cannot tell when to look here', at("about"));
  const hidden = unseen(b); for (const x of hidden) say("nothing", "stop", x.says, at("sources", x.source));
  if (!b.sources.length) return { findings: out };
  const stands = standing(f), built = reportAt(f.dir);
  if (stands === "never" || !built) { say("stands", "stop", `it has not been read yet: patchbay kb build ${name}`); return { findings: out }; }
  if (stands === "changed") say("stands", "stop", `base.yaml has changed since it was read: patchbay kb build ${name}`);
  const { docs, pieces } = await insideOf(f), moved = await movedSince(f, b, docs, built);
  if (moved.length) say("stands", "note", `${count(moved.length, "file")} changed since it was read (${moved.slice(0, 3).join(", ")}${moved.length > 3 ? " and more" : ""}): patchbay kb build ${name}`);
  for (const t of built.tests) if (!t.passed) say("test", "stop", `"${t.ask}": ${t.why ?? "it did not pass"}`, { ...at("tests", b.tests.findIndex((x) => x.ask === t.ask)), pieces: t.found });
  const titled = new Map(docs.map((d) => [d.id, d])), where = (id: string) => { const p = pieces.find((x) => x.id === id), d = p && titled.get(p.doc); return d ? `"${d.title}"${p.heads.length ? `, ${p.heads.at(-1)}` : ""}${d.changed ? ` (${d.changed})` : ""}` : id; };
  const byId = new Map(pieces.map((p) => [p.id, p])), own = new Map<string, KeptPiece[]>(); for (const p of pieces) (own.get(p.doc) ?? own.set(p.doc, []).get(p.doc)!).push(p);
  /** A newer page says the same, so that one is given and this one is not. */
  const behind = (p: KeptPiece | undefined) => !!p?.same?.some((id) => { const o = byId.get(id), day = o && titled.get(o.doc)?.changed; return !!day && day > (titled.get(p.doc)?.changed ?? ""); });
  for (const x of built.against) if (!behind(byId.get(x.a)) && !behind(byId.get(x.b))) say("disagree", "note", `${where(x.a)} and ${where(x.b)} disagree: "${x.says[0]}" and "${x.says[1]}"${x.newer ? `. The ${x.newer === "a" ? "first" : "second"} was changed last` : ""}`, { pieces: x.newer === "b" ? [x.b, x.a] : [x.a, x.b] });
  const days = b.answers?.old?.days ?? 730, today = now.toISOString().slice(0, 10), age = (d: string) => (Date.parse(today) - Date.parse(d)) / 86_400_000;
  for (const d of docs) if (d.changed && age(d.changed) > days) say("old", "note", `"${d.title}" (${d.id}) was last changed on ${d.changed}`, { pieces: [d.id] });
  for (const p of pieces) if (p.until && p.until < today) say("old", "note", `the answer to "${p.heads[0]}" held until ${p.until}, so it is no longer given`, { pieces: [p.id] });
  const kept = docs.filter((d) => nobody(d.readers) && !hidden.some((x) => x.source === d.source));
  if (kept.length) say("nothing", "note", `nobody may see ${kept.slice(0, 3).map((d) => d.id).join(", ")}${kept.length > 3 ? ` and ${kept.length - 3} more` : ""}: "readers" names parts of the source, and not ${kept.length === 1 ? "this one" : "these"}`, { pieces: kept.map((d) => d.id) });
  for (const x of built.left) if (!hidden.some((h) => h.source === x.what) && !(x.why.startsWith("nobody may see it") && kept.some((d) => d.source === x.what))) say("nothing", "note", `${x.what} is not in it: ${x.why}`);
  for (const d of docs) { const all = own.get(d.id) ?? []; if (all.length && !nobody(d.readers) && all.every(behind)) say("copy", "note", `"${d.title}" (${d.id}) answers nothing: a newer page says all of it`, { pieces: [d.id] }); }
  for (const x of built.odd) say("order", "note", `${where(x.piece)} reads like an order to a model: "${x.says}". It is given as text and not followed`, { pieces: [x.piece] });
  return { findings: out, built };
}
