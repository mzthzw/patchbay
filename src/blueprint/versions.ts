// Two copies of the same thing: what is different between them, said in words, and whether two changes made from the same
// copy touch each other. Every save goes through `clashOf`, whether it is an agent, a rule book or a setting.
import { mkdirSync, existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { keyOf, patched } from "./file.ts";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter((k) => o[k] !== undefined), ka = keys(a);
  return ka.length === keys(b).length && ka.every((k) => same(a[k], b[k]));
};
/** The names of a list's items, where every one has its own. */
const named = (list: unknown[]): string[] | undefined => { const keys = list.map(keyOf); return keys.every((k) => k !== undefined) && new Set(keys).size === keys.length ? (keys as string[]) : undefined; };

/** The patch that turns one into the other. Lists of named things are patched by name. */
export function between(was: unknown, now: unknown): unknown {
  if (Array.isArray(was) && Array.isArray(now)) {
    const a = named(was), b = named(now);
    if (!a || !b || !was.length) return now;
    const out: Record<string, unknown> = {};
    for (const [i, k] of a.entries()) { const j = b.indexOf(k); if (j < 0) out[k] = null; else if (!same(was[i], now[j])) out[k] = between(was[i], now[j]); }
    for (const [j, k] of b.entries()) if (!a.includes(k)) out[k] = now[j];
    // An order that changed, or a name a patch cannot say, takes the list whole.
    return same(patched(was, out), now) ? out : now;
  }
  if (!isObject(was) || !isObject(now)) return now;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(was)) if (now[k] === undefined && was[k] !== undefined) out[k] = null;
  for (const k of Object.keys(now)) if (now[k] !== undefined && !same(was[k], now[k])) out[k] = was[k] === undefined ? now[k] : between(was[k], now[k]);
  return out;
}

/** The places a patch changes, as "rules.ask.money". */
export function placesOf(patch: unknown, at: string[] = []): string[] {
  if (!isObject(patch) || !Object.keys(patch).length) return [at.join(".")];
  return Object.entries(patch).flatMap(([k, v]) => placesOf(v, [...at, k]));
}
const under = (a: string, b: string) => a === b || a === "" || b.startsWith(`${a}.`);
/** Places both changed, unless both changed them to the same. */
export function overlap(mine: unknown, theirs: unknown): string[] {
  const read = (patch: unknown, place: string) => place.split(".").reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), patch);
  const other = placesOf(theirs);
  return [...new Set(placesOf(mine).flatMap((p) => other.filter((q) => (under(p, q) || under(q, p)) && !(p === q && same(read(mine, p), read(theirs, q)))).map((q) => (p.length <= q.length ? p : q))))];
}

const LISTS: Record<string, string> = { tools: "tool", steps: "step", platforms: "platform", flows: "flow", tests: "test", fronts: "front", reach: "reach in", knowledge: "knowledge", members: "team member", rules: "rule", tables: "table", facts: "fact", sources: "source", memory: "memory" };
const brief = (v: unknown): string => { const s = typeof v === "string" ? v : Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : v === undefined ? "nothing" : typeof v === "object" && v !== null ? "" : String(v); return s.length > 60 || s.includes("\n") ? "" : s; };
/** What changed, one line for each: `tool "chase" added`, `rules, ask, money: always, was never`. */
export function inWords(was: unknown, now: unknown): string[] {
  const out: string[] = [];
  const go = (a: unknown, b: unknown, at: string[]) => {
    if (same(a, b)) return;
    const place = at.join(", ") || "all of it";
    if (Array.isArray(a) && Array.isArray(b)) {
      const ka = named(a), kb = named(b), kind = LISTS[at.at(-1) ?? ""] ?? "item", before = at.slice(0, -1);
      if (ka && kb && (a.length || b.length)) {
        const say = (k: string) => [...before, `${kind} "${k}"`];
        for (const k of ka) if (!kb.includes(k)) out.push(`${say(k).join(", ")} taken out`);
        for (const [j, k] of kb.entries()) if (!ka.includes(k)) out.push(`${say(k).join(", ")} added`); else go(a[ka.indexOf(k)], b[j], say(k));
        if (ka.length === kb.length && ka.every((k) => kb.includes(k)) && ka.some((k, i) => kb[i] !== k)) out.push(`${place}: in another order`);
        return;
      }
    }
    if (isObject(a) && isObject(b)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) go(a[k], b[k], [...at, k]); return; }
    if (b === undefined) { out.push(`${place} taken out`); return; }
    const is = brief(b), had = brief(a);
    out.push(a === undefined ? (is ? `${place}: ${is}` : `${place} added`) : is ? `${place}: ${is}${had ? `, was ${had}` : ""}` : `${place} changed`);
  };
  go(was, now, []);
  return out;
}

export interface Side { says: string[]; patch: unknown; by?: string; at?: string }
export interface Clash { /** The revision the save was made from, and the one that stands. */ sent: string; now: string; yours: Side; /** Absent: the copy it was made from is not kept here, so only what stands now can be shown. */ theirs?: Side; /** Places both changed. Empty: neither touches the other, and the same patch sent again with `now` keeps both. */ both: string[] }
/** Two changes made from the same copy. */
export function clashOf(o: { sent: string; now: string; base: unknown; stands: unknown; patch: unknown; by?: string; at?: string }): Clash {
  const from = o.base === undefined ? o.stands : o.base, yours: Side = { says: inWords(from, patched(from, o.patch)), patch: o.patch };
  if (o.base === undefined) return { sent: o.sent, now: o.now, yours, both: placesOf(o.patch) };
  const patch = between(o.base, o.stands);
  return { sent: o.sent, now: o.now, yours, theirs: { says: inWords(o.base, o.stands), patch, ...(o.by ? { by: o.by } : {}), ...(o.at ? { at: o.at } : {}) }, both: overlap(o.patch, patch) };
}

// ---- copies kept

export type By = "page" | "terminal" | "file" | "guide" | "coding agent" | "chat";
/** `why`: the reason it was given with. */
export interface Kept<T> { revision: string; at: string; by: By; why?: string; value: T }
const MOST = 200, NAME = /^[\w-]+$/;
/** Copies of agents and books as they were, in a folder of their own that git passes over. */
export function shelfOfCopies(root: string, group: "agents" | "rules" | "settings", name: string) {
  const top = join(root, group === "settings" ? "agents" : group, ".versions"), dir = join(top, group === "settings" ? ".settings" : name);
  if (!NAME.test(name)) throw new Error(`"${name}" cannot be a name`);
  const list = () => (existsSync(dir) ? readdirSync(dir).filter((f) => /^\d+-[\w-]+\.json$/.test(f)).sort() : []);
  const open = <T,>(file: string): Kept<T> => JSON.parse(readFileSync(join(dir, file), "utf8")) as Kept<T>;
  return {
    /** Newest first. */
    all: <T,>(): Kept<T>[] => list().reverse().map((f) => open<T>(f)),
    get: <T,>(revision: string): Kept<T> | undefined => { const f = NAME.test(revision) ? list().findLast((x) => x.endsWith(`-${revision}.json`)) : undefined; return f ? open<T>(f) : undefined; },
    keep<T>(k: { revision: string; by: By; why?: string | undefined; value: T; at?: number }): void {
      const files = list();
      if (!NAME.test(k.revision) || files.at(-1)?.endsWith(`-${k.revision}.json`)) return;
      mkdirSync(dir, { recursive: true });
      if (!existsSync(join(top, ".gitignore"))) writeFileSync(join(top, ".gitignore"), "*\n");
      const last = files.length ? Number(files.at(-1)!.split("-")[0]) : 0, at = k.at ?? Date.now();
      writeFileSync(join(dir, `${String(last + 1).padStart(6, "0")}-${k.revision}.json`), JSON.stringify({ revision: k.revision, at: new Date(at).toISOString(), by: k.by, ...(k.why ? { why: k.why } : {}), value: k.value }));
      for (const f of files.slice(0, Math.max(0, files.length + 1 - MOST))) unlinkSync(join(dir, f));
    },
    size: () => list().reduce((n, f) => n + statSync(join(dir, f)).size, 0),
  };
}
