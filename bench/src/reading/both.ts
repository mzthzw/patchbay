// Two people deciding at once: what each did to one thing, in words, and a save cut down to what may still be saved.
import { saysWhen } from "./plain.ts";
import type { Decide, Found, Reading } from "./shapes.ts";

type One = NonNullable<Decide["found"]>[string];
/** One thing both decided, and differently. `place`: "found.asked", "open.o2", "sources.call-3", "title". */
export interface Met { place: string; title: string; mine: string; theirs: string }
/** Which choice stands, once one was made. */
export const chosen = (f: Found) => f.decided && f.decided.is !== "left out" && f.ask ? f.ask.choices.findIndex((c) => JSON.stringify(c.gives) === JSON.stringify(f.gives)) : -1;
/** The decision that stands on a finding, as it would be sent. */
export const stands = (f: Found): One => f.decided ? { is: f.decided.is, ...(f.decided.is === "changed" ? { says: f.says, ...(f.gives.rule?.when ? { when: f.gives.rule.when } : {}) } : {}), ...(chosen(f) >= 0 ? { choice: chosen(f) } : {}), ...(f.decided.why ? { why: f.decided.why } : {}) } : null;
const upper = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
/** `of`: the decision it is held against, so a condition is told only where one was set. */
function told(d: One, f: Found, of: One): string {
  if (!d) return "Not decided"; if (d.is === "left out") return d.why ? `Left out: ${d.why}` : "Left out"; const c = d.choice === undefined ? undefined : f.ask?.choices[d.choice];
  return d.is === "changed" ? `Changed to: ${d.says ?? f.says}${of?.when && d.when ? `\nWhen ${saysWhen(d.when)}` : ""}` : c ? `Kept: ${c.label}` : "Kept";
}
/** What was decided of one that was offered and not taken. */
export const TAKEN = (is: "kept" | "left out" | undefined) => is === "kept" ? "Taken in" : is ? "Left" : "Not decided";
type Told = NonNullable<Decide["sources"]>[string];
const source = (s: Told, of: Told) => ["kind" in of && s.kind && upper(s.kind), "held" in of && (s.held ? "Kept back to test on" : "Read like the others"), "speakers" in of && (s.speakers ?? []).map((x) => Object.values(x).join(": ")).join(", ")].filter(Boolean).join(". ");

/** Everything a save touches. */
export const places = (d: Decide): string[] => [...Object.keys(d.found ?? {}).map((x) => `found.${x}`), ...Object.keys(d.sources ?? {}).map((x) => `sources.${x}`), ...Object.keys(d.open ?? {}).map((x) => `open.${x}`), ...Object.keys(d.untaken ?? {}).map((x) => `untaken.${x}`), ...(d.title === undefined ? [] : ["title"])];
/** The same save, less some of what it touches. */
export function without(d: Decide, gone: ReadonlySet<string>): Decide {
  const left = <T,>(part: "found" | "sources" | "open" | "untaken", all: Record<string, T> | undefined) => { const some = Object.entries(all ?? {}).filter(([k]) => !gone.has(`${part}.${k}`)); return some.length ? { [part]: Object.fromEntries(some) } : {}; };
  return { ...left("found", d.found), ...left("sources", d.sources), ...left("open", d.open), ...left("untaken", d.untaken), ...(d.title !== undefined && !gone.has("title") ? { title: d.title } : {}) };
}
/** What both decided and not the same, against what stands now. `both` comes from the server and may name a part of a thing. */
export function met(d: Decide, now: Reading, both: string[], loose = false): Met[] {
  return places(d).filter((p) => both.some((b) => b === p || b === "" || b.startsWith(`${p}.`) || p.startsWith(`${b}.`))).flatMap((place): Met[] => {
    if (place === "title") return d.title === now.title ? [] : [{ place, title: "Its name", mine: d.title!, theirs: now.title }]; const [part, id] = [place.slice(0, place.indexOf(".")), place.slice(place.indexOf(".") + 1)]; let title = "", mine = "", theirs = "";
    if (part === "found") { const f = now.found.find((x) => x.id === id); if (!f) return []; const own = d.found![id]!; title = f.says; mine = told(own, f, own); theirs = told(stands(f), f, own); if (loose && own?.is === "kept" && own.choice === undefined && theirs.startsWith("Kept")) return []; }
    else if (part === "open") { const o = now.open.find((x) => x.id === id); if (!o) return []; title = o.says; mine = d.open![id] ?? "Not answered"; theirs = o.answer ?? "Not answered"; }
    else if (part === "untaken") { const u = now.untaken?.find((x) => x.id === id); if (!u) return []; title = u.says; mine = TAKEN(d.untaken![id]?.is); theirs = TAKEN(u.decided?.is); }
    else { const s = now.sources.find((x) => x.id === id), own = d.sources![id]!; if (!s) return []; title = s.title; mine = source(own, own); theirs = source(s, own); }
    return mine === theirs ? [] : [{ place, title, mine, theirs }];
  });
}
/** What of a decision made earlier still stands as it was made: only that can be taken back without undoing somebody else's. */
export function mineStill(d: Decide, now: Reading): Set<string> { const theirs = new Set(met(d, now, [""], true).map((m) => m.place)); return new Set(places(d).filter((p) => !theirs.has(p))); }
