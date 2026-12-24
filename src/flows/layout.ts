// Where each step and line of a flow goes on a page: top to bottom, lines that cross as seldom as can be. Plain figures, in
// whatever unit the sizes are given in; the page draws them.
import type { Flow, FlowStep, StepKind } from "./types.ts";
import { kindOf, ways, type Way } from "./check.ts";

export interface Spot { id: string; title: string; kind: StepKind | "start" | "end"; x: number; y: number; w: number; h: number; /** The together or each it is in. */ in?: string; /** Holds others: draw it as a frame. */ frame?: true; when?: string }
export interface Wire { from: string; to: string; kind: Way["kind"] | "in" | "out"; /** Corners, from first to last. */ points: { x: number; y: number }[]; says?: string; back?: true }
export interface Layout { w: number; h: number; spots: Spot[]; wires: Wire[]; crossings: number }
export interface Sizes { w: number; h: number; /** Between two side by side, and between two rows. */ gapX: number; gapY: number; /** Between a frame and what is in it, and room above for its title. */ pad: number; head: number }
const USUAL: Sizes = { w: 220, h: 56, gapX: 40, gapY: 44, pad: 20, head: 36 };

interface Box { w: number; h: number; spots: Spot[]; wires: Wire[]; /** Where a line comes in at the top and goes out at the bottom. */ mid: number }
interface Item { id: string; w: number; h: number; /** From its left to where lines meet it. */ mid: number; row: number; x: number; step?: FlowStep; box?: Box; bend?: true }
interface Link { a: Item; b: Item }

export function layout(flow: Flow, sizes: Partial<Sizes> = {}): Layout {
  const z = { ...USUAL, ...sizes }, box = list(flow.steps, "", z, true);
  return { w: box.w, h: box.h, spots: box.spots, wires: box.wires, crossings: crossed(box.wires) };
}

function list(steps: FlowStep[], under: string, z: Sizes, whole: boolean): Box {
  const first = `${under}:start`, last = `${under}:end`, dot = whole ? { w: z.w * 0.4, h: z.h * 0.6 } : { w: 0, h: 0 };
  const items = new Map<string, Item>([[first, { id: first, ...dot, mid: dot.w / 2, row: 0, x: 0 }]]);
  for (const s of steps) { const b = inside(s, z); items.set(s.id, { id: s.id, w: b?.w ?? z.w, h: b?.h ?? z.h, mid: b?.mid ?? z.w / 2, row: 0, x: 0, step: s, ...(b ? { box: b } : {}) }); }
  items.set(last, { id: last, ...dot, mid: dot.w / 2, row: 0, x: 0 });
  const edges: { from: string; to: string; way: Pick<Way, "kind" | "when">; back?: true }[] = [{ from: first, to: steps[0]?.id ?? last, way: { kind: "next" } }];
  steps.forEach((s, i) => {
    const next = steps[i + 1]?.id ?? "end", seen = new Set<string>();
    for (const w of ways(s, next)) { const to = w.to === "end" ? last : w.to; if (items.has(to) && !seen.has(`${to} ${w.kind}`)) { seen.add(`${to} ${w.kind}`); edges.push({ from: s.id, to, way: w }); } }
  });

  // Lines that lead back are set aside; the rest puts every step below all that lead to it.
  const out = Map.groupBy(edges, (e) => e.from), state = new Map<string, 1 | 2>(), order: string[] = [];
  const visit = (id: string): void => { state.set(id, 1); for (const e of out.get(id) ?? []) if (state.get(e.to) === 1) e.back = true; else if (!state.has(e.to)) visit(e.to); state.set(id, 2); order.unshift(id); };
  visit(first);
  for (const id of items.keys()) if (!state.has(id)) visit(id);
  for (const id of order) for (const e of out.get(id) ?? []) if (!e.back) items.get(e.to)!.row = Math.max(items.get(e.to)!.row, items.get(id)!.row + 1);
  const end = items.get(last)!; end.row = Math.max(...[...items.values()].filter((i) => i !== end).map((i) => i.row)) + 1;

  // A line that passes rows by gets a bend in each, so it has a place of its own there.
  const rows: Item[][] = Array.from({ length: end.row + 1 }, () => []), links: Link[] = [], chains = new Map<typeof edges[number], Item[]>();
  for (const id of order) rows[items.get(id)!.row]!.push(items.get(id)!);
  for (const e of edges) {
    if (e.back) continue;
    const a = items.get(e.from)!, b = items.get(e.to)!, chain = [a];
    for (let r = a.row + 1; r < b.row; r++) { const bend: Item = { id: `${e.from}>${e.to}:${r}`, w: 0, h: 0, mid: 0, row: r, x: 0, bend: true }; rows[r]!.push(bend); chain.push(bend); }
    chain.push(b); chains.set(e, chain);
    for (let i = 1; i < chain.length; i++) links.push({ a: chain[i - 1]!, b: chain[i]! });
  }
  const up = Map.groupBy(links, (l) => l.b), down = Map.groupBy(links, (l) => l.a);
  let best = rows.map((r) => [...r]), least = cuts(best, down);
  for (let turn = 0; turn < 24 && least > 0; turn++) {
    const now = turn % 2 === 0;
    for (const r of now ? rows : [...rows].reverse()) {
      const near = now ? up : down, at = new Map(rows.flatMap((row) => row.map((i, n) => [i, n] as const)));
      const mean = new Map(r.map((i) => { const l = near.get(i) ?? []; return [i, l.length ? l.reduce((t, x) => t + at.get(now ? x.a : x.b)!, 0) / l.length : at.get(i)!] as const; }));
      r.sort((a, b) => mean.get(a)! - mean.get(b)!);
      // Two beside each other change places where that saves a crossing.
      for (let i = 0; i + 1 < r.length; i++) { const had = cuts(rows, down, r); [r[i], r[i + 1]] = [r[i + 1]!, r[i]!]; if (cuts(rows, down, r) >= had) [r[i], r[i + 1]] = [r[i + 1]!, r[i]!]; }
    }
    const got = cuts(rows, down);
    if (got < least) { least = got; best = rows.map((r) => [...r]); }
  }

  // Each goes under the middle of what leads to it, as far as its neighbours let it.
  for (const r of best) { let x = 0; for (const i of r) { i.x = x; x += i.w + z.gapX; } }
  const spread = (r: Item[], want: Map<Item, number>) => {
    // Blocks that would overlap are pushed apart by as little as possible.
    const blocks: { items: Item[]; x: number; w: number }[] = [];
    for (const i of r) {
      let b = { items: [i], x: want.get(i)!, w: i.w };
      for (let p = blocks.at(-1); p && p.x + p.w + z.gapX > b.x; p = blocks.at(-1)) { blocks.pop(); const n = p.items.length, m = b.items.length, off = p.w + z.gapX; b = { items: [...p.items, ...b.items], x: (p.x * n + (b.x - off) * m) / (n + m), w: off + b.w }; }
      blocks.push(b);
    }
    for (const b of blocks) { let x = b.x; for (const i of b.items) { i.x = x; x += i.w + z.gapX; } }
  };
  for (let turn = 0; turn < 12; turn++) {
    const now = turn % 2 === 0;
    for (const r of now ? best : [...best].reverse()) spread(r, new Map(r.map((i) => { const l = ((now ? up : down).get(i) ?? []).map((x) => (now ? x.a : x.b)).map((o) => o.x + o.mid).sort((a, b) => a - b); return [i, l.length ? (l[(l.length - 1) >> 1]! + l[l.length >> 1]!) / 2 - i.mid : i.x] as const; })));
  }
  const backs = edges.filter((e) => e.back), left = Math.min(...best.flat().map((i) => i.x)), side = backs.length ? (backs.length + 1) * (z.gapX / 2) : 0;
  for (const i of best.flat()) i.x = Math.round((i.x - left + side) * 100) / 100;
  const tops: number[] = []; let y = 0;
  for (const r of best) { tops.push(y); y += Math.max(0, ...r.map((i) => i.h)) + z.gapY; }
  const height = y - z.gapY, width = Math.max(...best.flat().map((i) => i.x + i.w));

  const spots: Spot[] = [], wires: Wire[] = [], top = (i: Item) => tops[i.row]!, mid = (i: Item) => i.x + i.mid, own = under ? { in: under } : {};
  for (const i of best.flat()) {
    if (i.bend) continue;
    if (!i.step) { if (whole) spots.push({ id: i.id.slice(1), title: i.id === first ? "Start" : "End", kind: i.id === first ? "start" : "end", x: i.x, y: top(i), w: i.w, h: i.h }); continue; }
    spots.push({ id: i.id, title: i.step.title || i.id, kind: kindOf(i.step)!, x: i.x, y: top(i), w: i.w, h: i.h, ...own, ...(i.box ? { frame: true as const } : {}), ...(i.step.when === undefined ? {} : { when: i.step.when }) });
    if (i.box) { spots.push(...i.box.spots.map((s) => ({ ...s, x: s.x + i.x, y: s.y + top(i) }))); wires.push(...i.box.wires.map((w) => ({ ...w, points: w.points.map((p) => ({ x: p.x + i.x, y: p.y + top(i) })) }))); }
  }
  const label = (e: typeof edges[number]): Pick<Wire, "says"> => { const s = e.way.kind === "choose" ? (e.way.when === "else" ? "otherwise" : e.way.when) : e.way.kind === "late" ? "late" : e.way.kind === "no" ? "no" : undefined; return s ? { says: s } : {}; };
  const name = (id: string) => (id === first ? (whole ? "start" : under) : id === last ? (whole ? "end" : under) : id), kind = (e: typeof edges[number]): Wire["kind"] => (!whole && e.from === first ? "in" : !whole && e.to === last && e.way.kind === "next" ? "out" : e.way.kind);
  for (const [e, chain] of chains) {
    const points: Wire["points"] = [];
    chain.forEach((i, n) => {
      const x = mid(i), before = chain[n - 1];
      if (before) {
        // Straight down, across between the rows, and down again.
        const from = points.at(-1)!, turn = tops[before.row]! + Math.max(...best[before.row]!.map((o) => o.h)) + z.gapY / 2;
        if (from.x !== x) points.push({ x: from.x, y: turn }, { x, y: turn });
      }
      if (n === 0) points.push({ x, y: top(i) + i.h }); else if (n === chain.length - 1) points.push({ x, y: top(i) });
      else points.push({ x, y: top(i) + Math.max(...best[i.row]!.map((o) => o.h)) });
    });
    wires.push({ from: name(e.from), to: name(e.to), kind: kind(e), points: straight(points), ...label(e) });
  }
  // Back ways go round the left, each on a line of its own, the shortest nearest.
  backs.sort((a, b) => items.get(a.from)!.row - items.get(a.to)!.row - (items.get(b.from)!.row - items.get(b.to)!.row)).forEach((e, n) => {
    const a = items.get(e.from)!, b = items.get(e.to)!, x = side - (n + 1) * (z.gapX / 2), ya = top(a) + a.h / 2, yb = top(b) + b.h / 2;
    wires.push({ from: name(e.from), to: name(e.to), kind: kind(e), back: true, points: [{ x: a.x, y: ya }, { x, y: ya }, { x, y: yb }, { x: b.x, y: yb }], ...label(e) });
  });
  return { w: width, h: height, spots, wires, mid: mid(items.get(first)!) };
}

function inside(s: FlowStep, z: Sizes): Box | undefined {
  const lanes = "together" in s ? s.together.map((l) => list(l, s.id, z, false)) : "each" in s ? [list(s.steps, s.id, z, false)] : undefined;
  if (!lanes) return undefined;
  const spots: Spot[] = [], wires: Wire[] = []; let x = z.pad;
  const h = Math.max(...lanes.map((l) => l.h));
  for (const l of lanes) { const at = x; spots.push(...l.spots.map((p) => ({ ...p, x: p.x + at, y: p.y + z.head }))); wires.push(...l.wires.map((w) => ({ ...w, points: w.points.map((p) => ({ x: p.x + at, y: p.y + z.head })) }))); x += l.w + z.gapX; }
  const w = Math.max(z.w, x - z.gapX + z.pad);
  return { w, h: h + z.head + z.pad, spots, wires, mid: w / 2 };
}
const straight = (p: Wire["points"]): Wire["points"] => p.filter((q, i) => { const a = p[i - 1], b = p[i + 1]; return !a || !b || !((a.x === q.x && q.x === b.x) || (a.y === q.y && q.y === b.y)); });
/** How often lines cross between rows that are in this order. With `only`, just those next to that row. */
function cuts(rows: Item[][], down: Map<Item, Link[]>, only?: Item[]): number {
  let n = 0;
  rows.forEach((r, k) => {
    if (only && r !== only && rows[k + 1] !== only) return;
    const at = new Map((rows[k + 1] ?? []).map((i, m) => [i, m])), ends = r.map((i) => (down.get(i) ?? []).map((l) => at.get(l.b)!));
    for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) for (const a of ends[i]!) for (const b of ends[j]!) if (a > b) n++;
  });
  return n;
}
/** How often lines truly cross as drawn, leaving out where they meet or run together. */
function crossed(wires: Wire[]): number {
  const parts = wires.flatMap((w, k) => w.points.slice(1).map((p, i) => ({ k, a: w.points[i]!, b: p })));
  let n = 0;
  for (const p of parts) for (const q of parts) if (p.k < q.k) {
    const [v, h] = p.a.x === p.b.x ? [p, q] : [q, p];
    if (v.a.x !== v.b.x || h.a.y !== h.b.y) continue;
    const x = v.a.x, y = h.a.y;
    if (x > Math.min(h.a.x, h.b.x) && x < Math.max(h.a.x, h.b.x) && y > Math.min(v.a.y, v.b.y) && y < Math.max(v.a.y, v.b.y)) n++;
  }
  return n;
}
