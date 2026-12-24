// Who may read a piece. A piece carries one or more lists; a person must be in every list, and any one entry of a list lets
// them in. The check is made inside the search, on every piece, before anything is counted or compared.
import type { Person } from "../runtime/ports.ts";
import type { Base, From } from "./types.ts";

/** "*" is everybody, "g:" a group and "p:" a person, so that no group can be named like a person or like everybody. */
export type Label = string;
/** All of (any of). */
export type Readers = Label[][];

export const EVERYONE: Readers = [["*"]];
/** Held by whoever the place it came from lets in, asked when they ask. Nobody has this label from a sign-in: only a search
 * that can ask that place adds it, so a store searched in any other way gives nothing of it. */
export const ASKED = "?", AT_SOURCE: Readers = [[ASKED]], NOBODY: Readers = [["-"]];

/** What this person is, for every check. From the sign-in, never from anything a model wrote. */
export function labelsOf(person: Pick<Person, "email" | "groups">): Set<Label> {
  const out = new Set<Label>(["*"]);
  if (person.email?.trim()) out.add(`p:${person.email.trim().toLowerCase()}`);
  for (const g of person.groups ?? []) if (typeof g === "string" && g.trim()) out.add(`g:${g.trim()}`);
  return out;
}
/** A name in a list of readers, as labels. One with an @ may be a person, or a group that has an address. */
export const labels = (name: string): Label[] => { const n = name.trim(); return n.toLowerCase() === "everyone" ? ["*"] : n.includes("@") ? [`p:${n.toLowerCase()}`, `g:${n}`] : [`g:${n}`]; };
export const mayRead = (readers: Readers, who: ReadonlySet<Label>): boolean => readers.length > 0 && readers.every((any) => any.some((l) => who.has(l)));

/** Both have to let a person in. */
export function both(a: Readers, b: Readers): Readers {
  const out: Readers = [];
  for (const any of [...a, ...b]) { const s = [...new Set(any)].sort(); if (s.includes("*")) continue; if (!out.some((o) => o.join("\n") === s.join("\n"))) out.push(s); }
  return out.length ? out.sort((x, y) => (x.join("\n") < y.join("\n") ? -1 : 1)) : EVERYONE;
}
/** For a person to read. */
const say = (l: Label) => (l === "*" ? "everyone" : l === ASKED ? "whoever may see it there" : l === "-" ? "nobody" : l.slice(2));
export const named = (readers: Readers): string[] => readers.length === 1 ? readers[0]!.map(say).filter((x, i, a) => a.indexOf(x) === i) : [readers.map((any) => [...new Set(any.map(say))].join(" or ")).join(" and ")];

/** One pattern over a path: * within a folder, ** over folders, ? one letter. A folder's name stands for all that is in it. */
export function matcher(pattern: string): (path: string) => boolean {
  const p = pattern.replace(/^\.?\//, "").replace(/\/$/, "");
  const body = p.split(/(\*\*\/?|\*|\?)/).map((x) => (x === "**/" ? "(?:.*/)?" : x === "**" ? ".*" : x === "*" ? "[^/]*" : x === "?" ? "[^/]" : x.replace(/[.+^${}()|[\]\\]/g, "\\$&"))).join("");
  const r = new RegExp(`^${body}(?:/.*)?$`, "i");
  return (path) => r.test(path);
}
const near = (p: string) => p.split(/[*?]/)[0]!.length * 10 + (/[*?]/.test(p) ? 0 : 5);

/** For each document of a base, who may read it. `path` is the document's place inside its source. */
export function readersFor(base: Pick<Base, "readers">): (source: From, path: string) => Readers {
  const said = base.readers;
  if (said === "everyone") return () => EVERYONE;
  // What a platform holds is not everybody's until somebody says so. A file here has no other owner than this base.
  if (!said || said === "source") return (source) => (source.from === "platform" ? (said ? AT_SOURCE : NOBODY) : EVERYONE);
  const rules = said.flatMap((r) => r.sources.map((s) => ({ group: r.group, pattern: s, near: near(s), fits: matcher(s) })));
  return (source, path) => {
    const whole = `${source.id}/${path}`;
    const fits = rules.filter((r) => r.fits(whole) || r.pattern === source.id);
    if (!fits.length) return NOBODY;
    const top = Math.max(...fits.map((r) => r.near));
    return [[...new Set(fits.filter((r) => r.near === top).flatMap((r) => labels(r.group)))].sort()].map((l) => (l.includes("*") ? ["*"] : l));
  };
}
/** Held by nobody. */
export const nobody = (r: Readers) => r.some((any) => any.every((l) => l === "-"));
