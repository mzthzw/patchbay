// What was changed for a message, as rows a person can read, and taking all of it back at once. A change is found from the
// copies the blueprint keeps of itself, so it is on the list whichever tool or file it came through.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Mistake } from "../cli/types.ts";
import { agentsIn, openAgent, patchAgent } from "../blueprint/agents.ts";
import { patched } from "../blueprint/file.ts";
import type { Blueprint, Start } from "../blueprint/types.ts";
import { between, overlap, placesOf, shelfOfCopies, type By, type Kept } from "../blueprint/versions.ts";
import { partsOf, type Piece } from "../guide/parts.ts";
import { spaced } from "../guide/words.ts";
import { startWords } from "../path/words.ts";
import type { Log } from "./log.ts";
import type { Entry, EntryOf, Row } from "./types.ts";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const ASK: Record<string, string> = { always: "asks first", never: "goes ahead", money: "asks first for money", outside: "asks first outside the company" };
const EFFECT: Record<string, string> = { read: "Reading", create: "Creating records", change: "Changing records", delete: "Removing records", send: "Sending", money: "Moving money", access: "Changing who has access" };
/** What a part is called in a row, where what it says of itself would say the new value twice. */
const called = (p: Piece): string => (p.path[1] === "ask" ? EFFECT[p.path[2]!] ?? spaced(p.path[2]!) : p.path[0] === "host" ? "Where it runs" : p.says);
const said = (v: unknown, at: string): string | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v === "string") return (at.endsWith(".ask") || at.startsWith("rules.ask.")) && ASK[v] ? ASK[v] : v.length > 160 ? `${v.slice(0, 157).trimEnd()}…` : v;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") return v.toLocaleString("en-GB");
  if (Array.isArray(v)) return v.every((x) => typeof x !== "object") ? v.join(", ").slice(0, 160) || "none" : `${v.length}`;
  return undefined;
};
/** Reads "tools.chase.ask" through lists of named things. */
function read(b: unknown, place: string[]): unknown {
  let v = b;
  for (const k of place) { if (Array.isArray(v)) v = v.find((x) => isObject(x) && [x.name, x.id, x.alias, x.platform, x.base, x.about].includes(k)); else if (isObject(v)) v = v[k]; else return undefined; }
  return v;
}

/** What sets it going, in words: only those the other copy does not have. */
function startsOf(all: Start[] | undefined, other: Start[] | undefined): string {
  const has = new Set((other ?? []).map((s) => JSON.stringify(s))), left = (all ?? []).filter((s) => !has.has(JSON.stringify(s))).map((s) => startWords(s, {})), twin = new Set((other ?? []).map((s) => startWords(s, {}).title));
  return left.map((w) => w.says && twin.has(w.title) ? `${w.title}: ${w.says}` : w.title).join(", ").slice(0, 160) || "none";
}

/** What is different, by the part it belongs to. The marks of who did it are not a change. */
export function rowsOf(was: Blueprint, now: Blueprint): Row[] {
  const patch = between({ ...was, guide: undefined }, { ...now, guide: undefined });
  if (!isObject(patch) || !Object.keys(patch).length) return [];
  const before = new Map(partsOf(was).map((p) => [p.id, p])), after = new Map(partsOf(now).map((p) => [p.id, p])), rows = new Map<string, Row>();
  const platform = (p: Piece | undefined): string | undefined => {
    if (!p) return undefined;
    if (p.path[0] === "platforms" && isObject(p.value)) return String(p.value.id);
    const call = JSON.stringify(p.value)?.match(/"call":"([a-z0-9][\w-]*)\./)?.[1];
    return call ? (now.platforms ?? was.platforms ?? []).find((x) => (x.alias ?? x.id) === call)?.id ?? call : undefined;
  };
  const put = (r: Row, p: Piece | undefined) => { const at = platform(p); rows.set(r.at, { ...r, ...(at ? { platform: at } : {}) }); };
  // Parts that came or went whole are one row each.
  for (const [id, p] of after) if (!before.has(id)) put({ part: id, at: id, says: called(p), ...(id.startsWith("rules.") || id === "host" ? { now: said(p.value, id) ?? p.says } : { now: "added" }) }, p);
  for (const [id, p] of before) if (!after.has(id)) put({ part: id, at: id, says: called(p), was: "there", now: "taken out" }, p);
  for (const place of placesOf(patch)) {
    const path = place.split(".");
    const part = [...after.keys(), ...before.keys()].filter((k) => place === k || place.startsWith(`${k}.`)).sort((a, b) => b.length - a.length)[0];
    if (part && (!before.has(part) || !after.has(part))) continue;
    if (!part && ["starts", "platforms", "tools", "fronts", "flows", "memory", "reach"].includes(path[0]!) && [...rows.values()].some((r) => r.part.startsWith(`${path[0]}.`))) continue;
    if (path[0] === "starts") { put({ part: "starts", at: "starts", says: "What sets it going", was: startsOf(was.starts, now.starts), now: startsOf(now.starts, was.starts) }, undefined); continue; }
    if (!part && path[0] === "rules" && [...rows.values()].some((r) => r.part.startsWith(path.slice(0, 2).join(".")))) continue;
    const p = part ? after.get(part) : undefined, a = said(read(was, path), place), b = said(read(now, path), place), rest = part ? path.slice(part.split(".").length) : path;
    const label = part ? `${called(p!)}${rest.length && !(rest.length === 1 && ["ask", "do", "says"].includes(rest[0]!)) ? `, ${rest.length === 1 && rest[0] === "use" ? "what it does" : rest.map(spaced).join(", ")}` : ""}` : path.map(spaced).join(", ");
    put({ part: part ?? path[0]!, at: place, says: label.charAt(0).toUpperCase() + label.slice(1), ...(a !== undefined ? { was: a } : {}), now: b ?? (read(now, path) === undefined ? "taken out" : "changed") }, p);
  }
  return [...rows.values()];
}

/** Every file in a folder by its size, its place on the disk and when it was last written. */
const stamp = (dir: string): string => readdirSync(dir, { withFileTypes: true }).map((f) => { const at = join(dir, f.name); if (f.isDirectory()) return `${f.name}/(${stamp(at)})`; const s = statSync(at); return `${f.name}:${s.size}:${s.ino}:${s.mtimeMs}:${s.ctimeMs}`; }).join("|");
const OURS: ReadonlySet<string> = new Set<By>(["coding agent", "chat"]);
/** Puts on the list what the chat has changed since it last looked. `set`: the message being answered, or nothing where a session changed something by itself. */
export function recorder(root: string, log: Log, set: (by: By) => string | undefined) {
  const last = new Map<string, string>();
  // Looked at every second or two for as long as the page is open, so an agent is only read again when one of its files is another.
  const read = new Map<string, { files: string; revision: string | undefined }>();
  const newest = (name: string) => {
    let files = ""; try { files = stamp(join(root, "agents", name)); } catch { /* A file went while it looked. It is read, and looked at again next time. */ }
    const had = read.get(name); if (files && had?.files === files) return had.revision;
    let revision: string | undefined; try { revision = openAgent(root, name).sheet.revision; } catch { /* It cannot be read as it stands. */ }
    read.set(name, { files, revision }); return revision;
  };
  for (const e of log.all()) if (e.type === "changed") last.set(e.agent, e.now);
  for (const name of agentsIn(root)) { const r = newest(name); if (r && !last.has(name)) last.set(name, r); }
  return {
    /** `guide`: the guide has just answered in the chat, so what it wrote belongs here too. At other times it is the page's. */
    look(guide = false): EntryOf<"changed">[] {
      const out: EntryOf<"changed">[] = [];
      for (const name of agentsIn(root)) {
        const is = newest(name), had = last.get(name);
        if (!is || is === had) continue;
        const copies = shelfOfCopies(root, "agents", name).all<Blueprint>().reverse();
        const from = had === undefined ? -1 : copies.findLastIndex((c) => c.revision === had);
        for (let i = Math.max(1, from + 1); i < copies.length; i++) {
          const a = copies[i - 1]!, b: Kept<Blueprint> = copies[i]!;
          if (!OURS.has(b.by) && !(guide && b.by === "guide")) continue;
          // The same from whichever process finds it, so that found twice it is still one.
          const rows = rowsOf(a.value, b.value), id = `c_${b.revision}_${Date.parse(b.at).toString(36)}`;
          if (!rows.length || log.all().some((e) => e.type === "changed" && e.id === id)) continue;
          const why = b.why ?? reason(b.value, rows);
          out.push(log.add({ type: "changed", id, set: set(b.by) ?? `own_${b.revision}`, agent: name, by: b.by === "guide" ? "guide" : "agent", ...(why ? { why } : {}), was: a.revision, now: b.revision, rows }) as EntryOf<"changed">);
        }
        last.set(name, is);
      }
      return out;
    },
  };
}
const reason = (b: Blueprint, rows: Row[]) => rows.map((r) => (b.guide?.[r.part] as { why?: string } | undefined)?.why).find(Boolean);

/** Takes back everything done for one message, or nothing: where somebody has changed the same place since, it says where. */
export function undoSet(root: string, log: Log, set: string): { agents: string[] } {
  const all = log.all(), done = all.filter((e): e is EntryOf<"changed"> => e.type === "changed" && e.set === set);
  if (!done.length) throw new Mistake("nothing was changed for that message");
  if (all.some((e) => e.type === "undone" && e.set === set)) throw new Mistake("that has been taken back already");
  const plans = [...new Set(done.map((e) => e.agent))].map((name) => {
    const copies = shelfOfCopies(root, "agents", name), agent = openAgent(root, name), stands = agent.sheet.blueprint;
    // From the last change to the first, each taken out of what is left.
    let at: Blueprint = stands;
    for (const e of done.filter((x) => x.agent === name).reverse()) {
      const before = copies.get<Blueprint>(e.was)?.value, after = copies.get<Blueprint>(e.now)?.value;
      if (!before || !after) throw new Mistake("the copy from before that is no longer kept, so it cannot be taken back here");
      const mine = between({ ...after, guide: undefined }, { ...before, guide: undefined }) as Record<string, unknown>, theirs = between({ ...after, guide: undefined }, { ...at, guide: undefined }), both = isObject(theirs) && Object.keys(theirs).length && Object.keys(mine).length ? overlap(mine, theirs) : [];
      if (both.length) throw new Mistake(`${words(both, after)} ${both.length === 1 ? "has" : "have"} been changed since, so it was left as it is`);
      // The marks go back with the parts: who had put each one in before.
      const parts = new Set(rowsOf(before, after).map((r) => r.part)), guide: Record<string, unknown> = {};
      for (const id of new Set([...parts, ...Object.keys(isObject(between(before.guide ?? {}, after.guide ?? {})) ? (between(before.guide ?? {}, after.guide ?? {}) as object) : {})])) { const had = before.guide?.[id]; if (had || at.guide?.[id]) guide[id] = had ?? null; }
      at = patched(at, { ...mine, ...(Object.keys(guide).length ? { guide } : {}) }) as Blueprint;
    }
    const patch = between(stands, at);
    // Said for each part, or the save would mark them as put in by whoever pressed Undo.
    if (isObject(patch)) patch.guide = { ...Object.fromEntries(rowsOf(stands, at).map((r) => [r.part, at.guide?.[r.part] ?? null])), ...(isObject(patch.guide) ? patch.guide : {}) };
    return { name, revision: agent.sheet.revision, patch };
  });
  for (const p of plans) if (isObject(p.patch) && Object.keys(p.patch).length) patchAgent(root, p.name, p.patch, p.revision, { by: "page" });
  log.add({ type: "undone", set });
  return { agents: plans.map((p) => p.name) };
}
const words = (places: string[], b: Blueprint) => { const parts = partsOf(b); const names = [...new Set(places.map((p) => { const x = parts.filter((y) => p === y.id || p.startsWith(`${y.id}.`)).sort((y, z) => z.id.length - y.id.length)[0]; return x ? called(x) : p.split(".").map(spaced).join(", "); }))]; return names.slice(0, 3).map((n) => `"${n}"`).join(", "); };

/** Whether what was done for a message can still be taken back. */
export const undoable = (list: readonly Entry[], set: string): boolean => list.some((e) => e.type === "changed" && e.set === set) && !list.some((e) => e.type === "undone" && e.set === set);
