// Two versions of an agent laid over each other: what came in, what went, what stands elsewhere, and what is different where it stood.
import { graph } from "./graph.ts";
import { lower, some } from "./words.ts";
import type { Line, Path, PathChange, Station } from "./types.ts";

export function change(a: Path, b: Path): PathChange {
  const was = graph(a), is = graph(b), added = b.stations.filter((s) => !was.by.has(s.id)).map((s) => s.id), gone = a.stations.filter((s) => !is.by.has(s.id)).map((s) => s.id), both = b.stations.filter((s) => was.by.has(s.id)), changed: PathChange["changed"] = [];
  // Moved: out of step with the longest run of stations that kept their order, or inside something else now.
  const at = new Map(a.stations.map((s, i) => [s.id, i])), order = both.map((s) => at.get(s.id)!), kept = rising(order), 
    // Only what leads to it in the usual way says where a thing stands: where it comes in the list can change by what is put in elsewhere.
    before = (p: Path, id: string, own: (id: string) => boolean) => { const out = new Set<string>(), seen = new Set([id]), next = [id]; for (let to = next.shift(); to !== undefined; to = next.shift()) for (const l of p.lines) { if (l.to !== to || l.kind !== "usual" || seen.has(l.from)) continue; seen.add(l.from); if (own(l.from)) next.push(l.from); else out.add(l.from); } return [...out].sort().join(); },
    moved = both.filter((s, i) => was.by.get(s.id)!.in !== s.in || !kept.has(i) && before(a, s.id, (x) => !is.by.has(x)) !== before(b, s.id, (x) => !was.by.has(x))).map((s) => s.id);
  for (const s of both) {
    const o = was.by.get(s.id)!, says: string[] = [], now = (k: string) => says.push(k);
    if (o.title !== s.title) now(`called "${o.title}" before`); if (o.call !== s.call) now(o.call ? `used ${o.call} before` : `makes the call ${s.call}`);
    if (o.who !== s.who) now(s.who ? `asks ${s.who}${o.who ? `, before it was ${o.who}` : ""}` : `no longer asks ${o.who}`);
    if (o.by !== s.by) now(s.by === "fixed" ? "always done now" : "the model decides now");
    const h = (x: Station) => new Map(x.holds.map((y) => [y.id, `${y.does} ${y.short}`])), ho = h(o), hs = h(s); const turns = (x: Station, id: string) => x.holds.find((y) => y.id === id)?.when, more = [...hs].filter(([k, v]) => ho.get(k) !== v || turns(o, k) !== turns(s, k)), less = [...ho].filter(([k]) => !hs.has(k)); if (more.length) now(`${some(more.map(([, v]) => v))}${more.some(([k]) => ho.has(k)) ? ", which was different before" : ", which is new"}`); if (less.length) now(`no longer ${some(less.map(([, v]) => v))}`);
    const takes = s.takes.filter((x) => !o.takes.some((y) => y.name === x.name)), left = o.takes.filter((x) => !s.takes.some((y) => y.name === x.name)); if (takes.length) now(`also takes ${some(takes.map((x) => x.name))}`); if (left.length) now(`no longer takes ${some(left.map((x) => x.name))}`);
    if (!says.length && o.says !== s.says) now("worded differently");
    const ways = (g: typeof was, id: string) => new Map((g.out.get(id) ?? []).map((l) => [`${l.kind}>${l.to}`, l])), wo = ways(was, s.id), ws = ways(is, s.id);
    for (const [k, l] of ws) { const p = wo.get(k); if (!p && was.by.has(l.to) && !through(l, a.lines, (id) => !is.by.has(id))) now(`${l.when ? `when ${lower(l.when)}, ` : ""}goes to "${is.by.get(l.to)!.title}"`); else if (p && p.when !== l.when && l.when) now(`goes to "${is.by.get(l.to)!.title}" when ${lower(l.when)}${p.when ? `, before it was ${lower(p.when)}` : ""}`); }
    for (const [k, l] of wo) if (!ws.has(k) && is.by.has(l.to) && !through(l, b.lines, (id) => !was.by.has(id))) now(`no longer goes to "${was.by.get(l.to)!.title}"${l.when ? ` when ${lower(l.when)}` : ""}`);
    if (says.length) changed.push({ station: s.id, says: says.join("; ") });
  }
  return { was: a.revision, is: b.revision, added, gone, moved, changed };
}
/** There is a way between the same two places over others that only this version has: something was put in on it, or taken out of it. */
export function through(l: Line, all: Line[], own: (id: string) => boolean): boolean { const seen = new Set([l.from]), next = [l.from]; for (let from = next.shift(); from !== undefined; from = next.shift()) for (const x of all) { if (x.from !== from) continue; if (x.to === l.to && from !== l.from) return true; if (own(x.to) && !seen.has(x.to)) { seen.add(x.to); next.push(x.to); } } return false; }
/** Places in the longest run of rising numbers. */
function rising(all: number[]): Set<number> {
  const tails: number[] = [], before = new Array<number>(all.length).fill(-1); all.forEach((v, i) => { let lo = 0, hi = tails.length; while (lo < hi) { const m = (lo + hi) >> 1; if (all[tails[m]!]! < v) lo = m + 1; else hi = m; } if (lo) before[i] = tails[lo - 1]!; tails[lo] = i; });
  const out = new Set<number>(); for (let i = tails.at(-1) ?? -1; i >= 0; i = before[i]!) out.add(i); return out;
}
