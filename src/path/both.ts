// Two versions in one picture: everything there is now where it stands, and what has gone where it stood, each saying which it is.
import { change, through } from "./change.ts";
import type { Line, Path, PathChange, Station } from "./types.ts";

export type Mark = "new" | "gone" | "changed" | "moved";
export interface Both {
  /** All of both, to be laid out like any path. */
  path: Path;
  change: PathChange;
  stations: Record<string, Mark>; lines: Record<string, "new" | "gone">;
  /** What is different at a station, whole, for whoever asks. */
  says: Record<string, string[]>;
  /** The places something is different at, in the order the work goes. */
  order: string[];
}
const FEW = 44, cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

export function both(was: Path, is: Path): Both {
  const c = change(was, is), now = new Set(is.stations.map((s) => s.id)), before = new Set(was.stations.map((s) => s.id)), stations: Both["stations"] = {}, says: Both["says"] = {}, lines: Both["lines"] = {};
  for (const id of c.moved) { stations[id] = "moved"; says[id] = ["Stood elsewhere before"]; } for (const x of c.changed) { stations[x.station] ??= "changed"; says[x.station] = [...(says[x.station] ?? []), ...x.says.split("; ").map(cap)]; }
  for (const id of c.added) { stations[id] = "new"; says[id] = ["New"]; } for (const id of c.gone) { stations[id] = "gone"; says[id] = ["Taken out"]; }
  // What has gone stands after whatever it stood after.
  const all = [...is.stations]; let at = -1; for (const s of was.stations) { const i = all.findIndex((x) => x.id === s.id); if (i >= 0) { at = i; continue; } all.splice(++at, 0, s); }
  // A way between two that both still stand is no news where something was only put in on it, or taken out of it.
  const had = new Set(was.lines.map((l) => l.id)), has = new Set(is.lines.map((l) => l.id)), old: Line[] = [];
  for (const l of is.lines) if (!had.has(l.id) && !through(l, was.lines, (id) => !now.has(id))) lines[l.id] = "new";
  for (const l of was.lines) if (!has.has(l.id) && !(now.has(l.from) && now.has(l.to) && through(l, is.lines, (id) => !before.has(id)))) { old.push(l); lines[l.id] = "gone"; }
  // A question that stands before something and that thing are one difference, told at the thing itself.
  const name = new Map(all.map((s) => [s.id, s])), asked = new Set<string>(); for (const s of all) {
    const of = s.kind === "ask" ? /^(.+)\.yes(?:\.\d+)?$/.exec(s.id)?.[1] : undefined, m = stations[s.id]; if (!of || !name.has(of) || m !== "new" && m !== "gone") continue; asked.add(s.id); const it = stations[of], more = m === "new" ? "asks first" : "asked first", first = says[of]?.[0] ?? "";
    if (it === m) { if (!first.includes(more)) says[of] = [`${m === "new" ? "New" : "Taken out"}, ${more}`]; } else { stations[of] ??= "changed"; const t = m === "new" ? `Asks ${s.who} first now` : `No longer asks ${s.who} first`; says[of] = [...(says[of] ?? []), ...(says[of]?.includes(t) ? [] : [t])]; }
  }
  const short = (s: Station): string => { const m = stations[s.id]!, x = says[s.id]!; return m === "new" || m === "gone" ? x[0]! : x.length === 1 && x[0]!.length <= FEW ? x[0]! : m === "moved" && x.length === 1 ? x[0]! : x.length === 1 ? "Different now" : `${x.length} things are different`; };
  const path: Path = { ...is, revision: `${was.revision}+${is.revision}`, stations: all.map((s) => stations[s.id] && s.kind !== "end" ? { ...s, says: short(s) } : s), lines: [...is.lines, ...old] };
  return { path, change: c, stations, lines, says, order: path.stations.filter((s) => stations[s.id] && s.kind !== "end" && !asked.has(s.id)).map((s) => s.id) };
}
/** "2 new, 1 taken out, 3 different". */
export function counted(b: Both): string {
  const n = (m: Mark) => b.order.filter((id) => b.stations[id] === m).length, all = [[n("new"), "new"], [n("gone"), "taken out"], [n("moved"), "moved"], [n("changed"), "different"]] as const; return all.filter(([k]) => k).map(([k, s]) => `${k} ${s}`).join(", ") || (Object.keys(b.lines).length ? "Only ways on are different" : "Nothing it does is different");
}
