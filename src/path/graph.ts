// Finding the way on a path: what leads where, and which way work goes when nothing is known but the blueprint.
import type { Line, Path, Station } from "./types.ts";

export interface Graph {
  by: Map<string, Station>; line: Map<string, Line>;
  out: Map<string, Line[]>; into: Map<string, Line[]>;
  /** What is inside a station, in order. */
  kids: Map<string, Station[]>;
  at: Map<string, number>;
}
const made = new WeakMap<object, Graph>();
export function graph(p: Pick<Path, "stations" | "lines">): Graph {
  const had = made.get(p.lines); if (had && had.by.size === p.stations.length) return had;
  const g: Graph = { by: new Map(p.stations.map((s) => [s.id, s])), line: new Map(p.lines.map((l) => [l.id, l])), out: new Map(), into: new Map(), kids: new Map(), at: new Map(p.stations.map((s, i) => [s.id, i])) };
  const add = <T>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
  for (const l of p.lines) { add(g.out, l.from, l); add(g.into, l.to, l); }
  for (const s of p.stations) if (s.in) add(g.kids, s.in, s);
  made.set(p.lines, g); return g;
}
/** Everything a station is inside of, nearest first. */
export function around(g: Graph, id: string): string[] { const out: string[] = []; for (let s = g.by.get(id); s?.in && !out.includes(s.in); s = g.by.get(s.in)) out.push(s.in); return out; }
export const inside = (g: Graph, id: string, box: string): boolean => around(g, id).includes(box);
/** A station with everything in it. */
export function whole(g: Graph, id: string): Station[] { const s = g.by.get(id); return s ? [s, ...(g.kids.get(id) ?? []).flatMap((k) => whole(g, k.id))] : []; }
/** Every platform a station uses, with what is in it. */
export const platformsOf = (g: Graph, id: string): string[] => [...new Set(whole(g, id).flatMap((s) => [...(s.platform ? [s.platform] : []), ...(s.finds ?? []).map((f) => f.platform)]))];

/** Ways that nobody would call the usual one. */
export const WRONG = new Set<Line["kind"]>(["no", "late", "failed", "empty", "refused", "handed"]);
const enters = (g: Graph, l: Line) => l.when === "for each" || (g.by.get(l.from)?.kind === "together" && !l.from.endsWith(".join") && inside(g, l.to, l.from));

/** The way with the most work on it from a station to an end, as no run has shown which is usual. An early way out is an exception. */
export function longest(g: Graph, from: string, stop?: (id: string) => boolean): string[] {
  const memo = new Map<string, { list: string[]; n: number }>(), busy = new Set<string>(), DEAD = { list: [], n: -1e6 };
  const go = (id: string): { list: string[]; n: number } => {
    const had = memo.get(id); if (had) return had; if (busy.has(id) || stop?.(id)) return { list: [], n: stop?.(id) ? 0 : -1e6 };
    const s = g.by.get(id); if (!s) return DEAD; if (s.kind === "end") return { list: [id], n: s.bad ? -1000 : 1 };
    busy.add(id); const outs = (g.out.get(id) ?? []).filter((l) => !WRONG.has(l.kind) && l.kind !== "back" && !l.free), lanes = outs.filter((l) => enters(g, l));
    let first: string[] = [id], n = 1, rest = outs;
    if (lanes.length) {
      // All of what is inside is done, side by side or for each, before it goes on.
      const join = `${id}.join`, box = g.by.has(join) ? join : id; for (const l of lanes) { if (l.to === join) continue; const inner = longest(g, l.to, (x) => x === box || !inside(g, x, id)); first.push(...inner); n += inner.length; }
      rest = outs.filter((l) => !lanes.includes(l)); if (g.by.has(join)) { const on = go(join); busy.delete(id); const all = { list: [...first, ...on.list], n: n + on.n }; memo.set(id, all); return all; }
    }
    let best = rest.length ? DEAD : { list: [] as string[], n: 0 };
    for (const l of rest) { const on = go(l.to), n = on.n - (l.kind === "else" && s.kind !== "choose" ? .5 : 0); if (n > best.n) best = { list: on.list, n }; }
    busy.delete(id); const all = { list: [...first, ...best.list], n: n + best.n }; memo.set(id, all); return all;
  };
  return [...new Set(go(from).list)];
}

/** Going past a call, a person or a wait without a word about it is unlikely. */
const own = (s: Station) => s.kind === "end" || s.kind === "start" ? 1e4 : s.call || s.kind === "ask" || s.kind === "wait" || s.kind === "agent" ? 6 : .2;
/** The lines from one station to another by the likeliest way. `first`: which kinds may be taken out of the first. */
export const between = (g: Graph, a: string, b: string, first?: (l: Line) => boolean): Line[] | undefined => waysFrom(g, a, first, b)(b);
/** The same to any station: looked for once, however many are asked about. `only`: the one that will be. */
export function waysFrom(g: Graph, a: string, first?: (l: Line) => boolean, only?: string): (b: string) => Line[] | undefined {
  const cost = new Map<string, number>([[a, 0]]), came = new Map<string, Line>(), open = new Set([a]), shut = new Set<string>();
  while (open.size) {
    let id = "", least = Infinity; for (const x of open) { const c = cost.get(x)!; if (c < least) { least = c; id = x; } } open.delete(id); shut.add(id); if (id === only) break;
    for (const l of g.out.get(id) ?? []) {
      if (shut.has(l.to) || (id === a && first && !first(l))) continue; const s = g.by.get(l.to); if (!s) continue;
      const past = l.to === only ? 0 : own(s), c = least + 1 + past + (WRONG.has(l.kind) ? 3 : l.kind === "else" ? .3 : 0);
      if (c < (cost.get(l.to) ?? Infinity)) { cost.set(l.to, c); came.set(l.to, l); open.add(l.to); }
    }
  }
  return (b) => { if (a === b) return []; if (!came.has(b) || (cost.get(b) ?? 0) - (b === only ? 0 : own(g.by.get(b)!)) >= 1e4) return undefined; const out: Line[] = []; for (let x = b; x !== a;) { const l = came.get(x)!; out.unshift(l); x = l.from; } return out; };
}
