// Where everything on a path stands. Fixed work runs left to right, the usual way on one straight line, other ways below it.
// What a model may choose from hangs from a rail, each on a contact of its own. The same path always gives the same picture,
// and nothing here knows of a screen: the board, the page and the picture that goes with the agent are all drawn from this.
import { downwards } from "./down.ts";
import { around, graph, longest, WRONG } from "./graph.ts";
import type { Hold, Line, Path, Station } from "./types.ts";
import { shortly } from "./words.ts";

export type Point = [number, number];
export interface Words { x: number; y: number; lines: string[] }
/** A way out that is told at the step it leaves from. on, up: drawn as well, to a step further down or back up. way: a way of its own, folded here or unfolded. */
export interface Out { line: Line; x: number; y: number; words: Words; ends: "back" | "person" | "fine" | "bad" | "undo" | "on" | "up" | "way"; /** What is told of it, where that is not its reason alone. */ says?: string; /** To unfold it: this goes with what is open. */ way?: string; opened?: true }
/** On which folded ways a step stands, the outermost first, and where the last of them leaves. */
export interface Fold { ways: string[]; from: string }
export interface Placed {
  id: string; station: Station;
  /** Middle of its mark. */
  x: number; y: number;
  /** All it takes up, words too. */
  box: { x: number; y: number; w: number; h: number };
  /** h: the line goes through it from left to right. v: it hangs from a rail. */
  dir: "h" | "v";
  title: Words; says?: Words; /** How many things are missing or wrong here, with what is folded in it. */ faults?: number;
  /** Rules, standing on the line in front of it. */
  gates: { hold: Hold; x: number; y: number; words: Words }[];
  /** Gates left out for want of room. */
  more: number;
  /** Ways out that leave the picture here, each with its reason: the model is told, a person hears, or it ends. */
  outs: Out[];
  /** Unfolded: the ground its insides stand on. */
  ground?: { x: number; y: number; w: number; h: number };
  /** It has insides that are folded away. */
  folded?: true;
}
export interface Route { id: string; line: Line; points: Point[]; label?: Words; /** A contact the model closes. */ contact?: Point; /** From the model along its rail to that contact. */ lead?: Point[] }
/** What has to come first, drawn above the rail. */
/** What stands under the name of a step that cannot work as it is. */
export const mend = (n: number) => n === 1 ? "One thing to mend" : `${n} things to mend`;
export interface Need { from: string; to: string; says: string; kind: "value" | "rule" | "yes"; points: Point[]; label: Words }
export interface Rail { station: string; from: Point; to: Point }
export interface Layout { w: number; h: number; placed: Placed[]; routes: Route[]; needs: Need[]; rails: Rail[]; by: Map<string, Placed>; /** From top to bottom: what stands on a way that can be folded. */ ways: Map<string, Fold> }

/** Sizes, in points at full size. Words are 14 high on a line of 18. */
export const SIZE = { font: 14, line: 18, char: 7.2, title: 7.7, mark: 15, wide: 170, gate: 138, pitch: 14, gutter: 34, label: 134, pad: 20, lever: 40, gates: 4, few: 2 };
/** How it is arranged for the room there is: on how many rows a model's choices stand, and how much more air there is between things. */
export interface Fit { rows: number; air: number; /** From top to bottom, in this width. */ down?: number; /** How wide words may be. */ wide?: number; /** Words broken before, for the next arrangement of the same. */ had?: Map<string, string[]>; /** How wide these words are, where that can be measured. */ measure?: (s: string, bold: boolean) => number }

/** Words broken into lines of at most `wide` points, the last cut where there are too many. */
export function wrap(s: string, wide: number, most = 2, by: number | ((s: string) => number) = SIZE.char): string[] {
  const long = typeof by === "number" ? (t: string) => t.length * by : by, out: string[] = [], gap = long(" "); let line = "", len = 0; const least = 6;
  for (let word of s.split(/\s+/).filter(Boolean)) {
    // A word wider than the line is cut where it has a joint, else with a hyphen.
    while (word.length > least && long(word) > wide) { if (line) { out.push(line); line = ""; len = 0; } let n = word.length - 1; while (n > least && long(`${word.slice(0, n)}-`) > wide) n--; const joint = Math.max(...["-", "/", ".", "_"].map((c) => word.lastIndexOf(c, n - 1))) + 1; if (joint > 3) n = joint; out.push(joint > 3 ? word.slice(0, n) : `${word.slice(0, n)}-`); word = word.slice(n); }
    const own = long(word); if (line && len + gap + own > wide) { out.push(line); line = word; len = own; } else if (line) { line = `${line} ${word}`; len += gap + own; } else { line = word; len = own; }
  }
  if (line) out.push(line); if (out.length > most) { let last = out[most - 1]!; out.length = most; while (last.length > 3 && long(`${last}…`) > wide) last = last.slice(0, -1).trimEnd(); out[most - 1] = `${last}…`; } return out;
}

/** Everything unfolded that a first look has room for: what the model may do and what repeats, but not what is inside one tool. */
export function unfolded(p: Path): Set<string> {
  const g = graph(p), out = new Set<string>(), kids = (id: string) => g.kids.get(id)?.length ?? 0, flows = p.stations.filter((s) => s.kind === "flow" && kids(s.id));
  if (kids("think")) out.add("think"); if (flows.length === 1 || p.stations.length <= 40) for (const f of flows) out.add(f.id);
  for (const s of p.stations) if ((s.kind === "each" || s.kind === "together") && kids(s.id) && around(g, s.id).every((x) => out.has(x))) out.add(s.id); return out;
}

/** Cuts a row of widths into so many rows, the longest as short as it can be. How many go in each. */
function split(all: number[], rows: number): number[] {
  const take = (most: number) => { const out: number[] = []; let n = 0, w = 0; for (const x of all) { if (n && w + x > most) { out.push(n); n = w = 0; } n++; w += x; } if (n) out.push(n); return out; };
  if (rows <= 1 || !all.length) return [all.length]; let lo = Math.max(...all), hi = all.reduce((a, b) => a + b, 0); for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (take(m).length <= rows) hi = m; else lo = m; } return take(hi);
}
/** Something to be stood on a line: how far it reaches each way from the point where the line meets it. */
interface Cell { left: number; right: number; up: number; down: number; /** Where a line that leaves it begins, and one that comes in ends. */ out: number; in: number; emit(x: number, y: number): void }
interface Node { key: string; cell: Cell; last?: boolean }
interface Edge { line: Line; from: string; to: string }
const HEAD = "<", EXIT = ">";

/** What fills a panel of this size best. Words as wide as they can be while all of it is still in sight at full size, choices
    in as many rows as there is height for, then spread out to use the height. What cannot all be seen at once keeps to the height. */
export function arrange(p: Path, open: ReadonlySet<string>, w: number, h: number, measure?: Fit["measure"]): Fit {
  const by = { had: new Map<string, string[]>(), ...(measure ? { measure } : {}) }; if (w < 40 || h < 40) return { rows: 1, air: 0, ...by }; if (w < NARROW) return { rows: 1, air: 0, down: Math.round(w), ...by }; /* What is seen is what counts: a large agent folded together is a small picture. */ const g = graph(p), seen = p.stations.filter((s) => around(g, s.id).every((x) => open.has(x))).length; if (seen > 120) return { rows: 1, air: 0, wide: 140, ...by };
  const many = seen > 24; let best: Fit = { rows: 1, air: 0, ...by }, l: Layout | undefined, most = -1; const score = (x: Layout) => { const all = Math.min(w / x.w, h / x.h); return all >= REST ? 10 + Math.min(1, all) : (many ? 1 : 1.6) * Math.min(1, h / x.h) + (many ? 1.6 : 1) * Math.min(1, w / x.w); }; // going along it one way is easier than two: down, where there is much to choose from
  for (const wide of [SIZE.wide, 146, 124, 104]) if (most < 10.97) for (let rows = 1; rows < (many ? 9 : 5); rows++) { const x = layout(p, open, { rows, air: 0, wide, ...by }), n = score(x); if (!x.w) return best; if (n > most + .02) { most = n; best = { rows, air: 0, wide, ...by }; l = x; } if (!x.rails.length || x.w <= w || most > 10.97) break; } // more rows only make it higher
  const z = Math.max(REST, Math.min(1.25, w / l!.w, h / l!.h)), want = h * .92 / z - l!.h; if (want > 20) { const more = layout(p, open, { ...best, air: 20 }).h - l!.h; if (more > 0) best.air = Math.min(46, want / more * 20); } return best;
}
/** Where it runs from top to bottom: the ways each step stands on, whatever is unfolded, the outermost first. */
export function folds(p: Path): Map<string, Fold> { let m = folds_.get(p); if (!m) { const g = graph(p), open = new Set(p.stations.filter((s) => g.kids.has(s.id)).map((s) => s.id)); for (let n = -1; n !== open.size;) { n = open.size; m = layout(p, open, { rows: 1, air: 0, down: 354 }).ways; for (const f of m.values()) for (const w of f.ways) open.add(w); } folds_.set(p, m!); } return m!; }
const folds_ = new WeakMap<Path, Map<string, Fold>>();
/** With less width than this it runs from top to bottom. */
export const NARROW = 560;
/** As far away as it may be with every word still in its place. */
export const REST = .93;
export function layout(p: Path, open: ReadonlySet<string> = unfolded(p), fit: Fit = { rows: 1, air: 0 }): Layout {
  const { air, measure } = fit, CHAR = measure ? (t: string) => measure(t, false) : SIZE.char, TITLE = measure ? (t: string) => measure(t, true) : SIZE.title, wrapped = (t: string, wide: number, most: number, by = CHAR) => { if (!fit.had) return wrap(t, wide, most, by); const key = `${by === CHAR ? 0 : 1}${most}|${wide}|${t}`; let l = fit.had.get(key); if (!l) fit.had.set(key, l = wrap(t, wide, most, by)); return l; }, WIDE = fit.wide ?? SIZE.wide, LABEL = Math.min(SIZE.label, WIDE), LEVER = SIZE.lever + air * .5;
  const g = graph(p), out: Layout = { w: 0, h: 0, placed: [], routes: [], needs: [], rails: [], by: new Map(), ways: new Map() }, pieces = new Map<string, { points: Point[]; label?: Words; contact?: Point; lead?: Point[] }[]>(), usual = new Set(p.usual.flatMap((u) => u.stations));
  const isEnd = (id: string) => { const s = g.by.get(id); return s?.kind === "end" && !s.at && id !== "end"; }, last = (id: string) => id.includes(".undo.") || id.endsWith(".stuck");
  const isOpen = (id: string) => open.has(id) && (g.kids.get(id)?.length ?? 0) > 0;
  /** The nearest thing on show: a station inside something folded is where that is. */
  const shown = (id: string): string => { const boxes = around(g, id); for (let i = boxes.length - 1; i >= 0; i--) if (!isOpen(boxes[i]!)) return boxes[i]!; return id; };
  // Where many steps end in one place of last resort, the first of them is joined to it and the others only say so.
  const joins = new Set<string>(); for (const s of p.stations) if (last(s.id)) { const into = (g.into.get(s.id) ?? []).filter((l) => l.from !== s.id); if (into.length && into.every((l) => WRONG.has(l.kind))) { const one = into.find((l) => !last(l.from) && g.by.get(l.from)?.in === s.in); if (one) joins.add(one.id); } }
  /** A way out that is written at the station and not drawn across the picture. */
  const stub = (l: Line): Out["ends"] | undefined => { const from = g.by.get(l.from)!, to = g.by.get(l.to)!; if (isEnd(l.to)) return to.bad ? "bad" : l.to === "end.person" || l.to === "end.told" ? "person" : "fine"; if (!WRONG.has(l.kind) && l.kind !== "else") return undefined; if (l.to === from.in && (to.kind === "think" || to.kind === "agent") || l.to === "think") return "back"; if (joins.has(l.id)) return undefined; if (WRONG.has(l.kind) && last(l.to)) return l.to.endsWith(".stuck") ? "person" : "undo"; return undefined; };
  const drawn = p.lines.filter((l) => !stub(l) && l.from !== l.to), outsOf = (id: string) => (g.out.get(id) ?? []).flatMap((l) => { const ends = stub(l) ?? (l.from === l.to ? "back" as const : undefined); return ends ? [{ line: l, ends }] : []; });
  const WORD: Record<Line["kind"], string> = { usual: "", else: "otherwise", no: "the answer is no", late: "nobody answers", failed: "it does not work", empty: "nothing is found", back: "", refused: "a rule stops it", handed: "a person is wanted" };

  const long = (l: string[], by = CHAR) => Math.max(0, ...l.map((x) => typeof by === "number" ? x.length * by : by(x)));
  const within = (id: string): number => (g.kids.get(id) ?? []).reduce((n, k) => n + (k.wrong?.length ?? 0) + within(k.id), 0);
  /** What holds at a station, each thing said once: the same words from several rules are one, with how many there are. */
  const once = (holds: Hold[]): { hold: Hold; was: string; n: number }[] => { const by = new Map<string, Hold[]>(); for (const x of holds) { const k = `${x.does} ${x.short}`, l = by.get(k); if (l) l.push(x); else by.set(k, [x]); }
    return [...by.values()].map((l) => { const at = new Set(l.map((x) => /^never\.([^.*]+)\./.exec(x.id)?.[1])); return { was: l[0]!.short, hold: l.length === 1 ? l[0]! : { ...l[0]!, short: `${l[0]!.short}, ${at.size === l.length && !at.has(undefined) ? `in ${l.length} platforms` : `${l.length} rules`}` }, n: l.length }; }); };
  /** While something is folded away only so many rules stand over a step, for the line to stay near the top; with everything unfolded there is room for more. */
  const least = p.stations.some((s) => (g.kids.get(s.id)?.length ?? 0) > 0 && !open.has(s.id)), GATES = least ? SIZE.few : SIZE.gates;
  function place(s: Station, dir: "h" | "v", wide: number, tells = true, ways: Omit<Out, "x" | "y" | "words">[] = []): Cell & { put: Placed } {
    const h = dir === "h", title = wrapped(s.title, wide, 4, TITLE), faults = (s.wrong?.length ?? 0) + (isOpen(s.id) ? 0 : within(s.id)), told_ = faults ? [mend(faults)] : !tells || s.id === "think" || !s.says || s.says === s.title ? [] : wrapped(s.says, wide, 3), says = told_.length > 2 ? [] : told_, held = once(s.holds), on = held.slice(0, least || held.length <= GATES ? GATES : GATES - 1), above = new Set(on.map((x) => x.was)), gates = on.map((x) => x.hold), more = s.holds.length - on.reduce((n, x) => n + x.n, 0), outs = [...outsOf(s.id).filter((o) => !ways.some((w) => w.line === o.line)).map((o): Omit<Out, "x" | "y" | "words"> => o.line.kind === "refused" && above.has(o.line.when?.replace(/, or [\d,]+ other rules?$/, "") ?? "") ? { ...o, says: WORD.refused } : o), ...ways].map((o: Omit<Out, "x" | "y" | "words">) => ({ ...o, words: wrapped(o.says ?? o.line.when ?? WORD[o.line.kind], wide - 18, 7), by: o.way ? 6 : 0 })).filter((o) => o.words.length);
    // Rules stand above, each on as many lines as it needs, the last of them lowest: each its own flag on its own pole.
    const told = gates.map((x) => { const room = h ? Math.max(wide, SIZE.wide) : wide; let t = x.short; /* What does not go on three lines is cut where a phrase can be, not where the line ends. */ for (let most = 44; most >= 16 && wrapped(t, room, 9).length > 3; most -= 4) t = shortly(x.short, most); return wrapped(t, room, 3); }), tall = (told.reduce((n, x) => n + x.length, 0) + (more ? 1 : 0)) * SIZE.line;
    const front = h && gates.length ? 4 + gates.length * 9 : 0, low = h ? SIZE.mark + 8 : fit.down ? -9 : -4, list = outs.reduce((n, o) => n + o.words.length * SIZE.line + 4 + 2 * o.by, 0), down = low + (title.length + says.length) * SIZE.line + (outs.length ? 7 + list : 0) + 9;
    // As wide as its words are, and no wider.
    const words = Math.max(long(title, TITLE), long(says), ...outs.map((o) => 18 + long(o.words))), right = h ? Math.max(SIZE.mark + 2, words - SIZE.mark + 4, ...told.map((x, i) => long(x) - 8 - (gates.length - i) * 9)) : SIZE.mark + 12 + Math.max(words, ...told.map((x) => long(x)));
    const put: Placed = { id: s.id, station: s, x: 0, y: 0, dir, box: { x: 0, y: 0, w: 0, h: 0 }, title: { x: 0, y: 0, lines: title }, gates: [], more, outs: [], ...((g.kids.get(s.id)?.length ?? 0) > 0 && !isOpen(s.id) ? { folded: true as const } : {}), ...(faults ? { faults } : {}) };
    const up = h ? Math.max(SIZE.mark + 6, gates.length ? 24 + tall : 0) : SIZE.mark + 6 + tall, left = SIZE.mark + front;
    return { left, right, up, down, out: SIZE.mark, in: SIZE.mark, put, emit(x, y) {
      put.x = x; put.y = y; put.box = { x: x - left, y: y - up, w: left + right, h: up + down }; const tx = h ? x - SIZE.mark + 1 : x + SIZE.mark + 8; let ty = y + low + SIZE.font;
      put.title = { x: tx, y: ty, lines: title }; ty += title.length * SIZE.line; if (says.length) { put.says = { x: tx, y: ty, lines: says }; ty += says.length * SIZE.line; } ty += 7;
      put.outs = outs.map(({ words, by, ...o }) => { ty += by; const at = { ...o, x: tx, y: ty, words: { x: tx + 18, y: ty, lines: words } }; ty += words.length * SIZE.line + 4 + by; return at; });
      let foot = h ? y - 23 : y - SIZE.mark - 5; const at = gates.map(() => 0); gates.map((_, i) => gates.length - 1 - i).forEach((i) => { foot -= (told[i]!.length - 1) * SIZE.line; at[i] = foot; foot -= SIZE.line; });
      put.gates = gates.map((hold, i) => h ? { hold, x: x - SIZE.mark - 10 - (gates.length - 1 - i) * 9, y, words: { x: x - SIZE.mark - 4 - (gates.length - 1 - i) * 9, y: at[i]!, lines: told[i]! } } : { hold, x, y: at[i]! - 4, words: { x: x + SIZE.mark + 8, y: at[i]!, lines: told[i]! } });
      out.placed.push(put); out.by.set(s.id, put);
    } };
  }
  /** The way along a rail to what is being drawn on it. */
  let ahead: Point[] = [];
  const piece = (id: string, x: { points: Point[]; label?: Words; contact?: Point; lead?: Point[] }) => { const l = pieces.get(id); if (l) l.push(x); else pieces.set(id, [x]); };

  /** A station with, where it is unfolded, all that is inside it. */
  function cell(s: Station, wide = WIDE): Cell {
    if (!isOpen(s.id)) return place(s, "h", wide); const kids = g.kids.get(s.id)!, free = kids.some((k) => k.by === "free") && s.kind !== "flow";
    return grounded(s, free ? choice(s, kids) : row(s, kids));
  }
  function grounded(s: Station, inner: Cell): Cell {
    const c: Cell = { left: inner.left + SIZE.pad, right: inner.right + SIZE.pad, up: inner.up + SIZE.pad, down: inner.down + SIZE.pad, in: SIZE.mark, out: inner.right + SIZE.pad, emit(x, y) { inner.emit(x, y); const at = out.by.get(s.id)!; at.ground = { x: x - c.left, y: y - c.up, w: c.left + c.right, h: c.up + c.down }; } }; return c;
  }
  /** Fixed work inside a thing: its own mark first, then each step, and a way out at the right edge. */
  function row(s: Station, kids: Station[]): Cell {
    const own = new Set(kids.map((k) => k.id)), rep = (id: string): string => id === s.id ? HEAD : own.has(id) ? id : around(g, id).find((x) => own.has(x)) ?? EXIT, nodes: Node[] = [{ key: HEAD, cell: place(s, "h", WIDE) }, ...kids.map((k) => ({ key: k.id, cell: cell(k), last: last(k.id) })), { key: EXIT, cell: { left: 0, right: 0, up: 0, down: 0, in: 0, out: 0, emit: () => {} } }], edges: Edge[] = [];
    const within = (id: string) => id === s.id || rep(id) !== EXIT;
    for (const l of drawn) { const a = within(l.from), b = within(l.to); if (!a && !b) continue; const from = a ? rep(l.from) : HEAD, to = b ? rep(l.to) : EXIT; if (from === to || (!a && to === HEAD) || (from === HEAD && to === EXIT)) continue; edges.push({ line: l, from, to }); }
    // What goes on from the thing as a whole does so at the right edge, after the last of what is inside.
    const inner = layered(nodes, edges), on = drawn.filter((l) => l.from === s.id && !within(l.to));
    if (!on.length) return inner; const tail = edges.some((e) => e.to === EXIT); return { ...inner, emit(x, y) { inner.emit(x, y); if (!tail) { const ends = kids.filter((k) => !last(k.id)).map((k) => out.by.get(k.id)!).filter((q) => q && Math.abs(q.y - y) < 1), far = ends.sort((a, b) => b.x - a.x)[0]; if (far) { const c = far.ground ? far.ground.x + far.ground.w : far.x + SIZE.mark; for (const l of on) piece(l.id, { points: [[c, y], [x + inner.right, y]] }); } } } };
  }

  /** What a model may choose from: a rail with a contact for each, in an order in which each could come after what it needs. */
  function choice(s: Station, kids: Station[]): Cell {
    const head = place(s, "h", WIDE), own = new Set(kids.map((k) => k.id)), asks = kids.filter((k) => k.kind === "ask"), rest = kids.filter((k) => k.kind !== "ask"), depth = new Map<string, number>();
    const deep = (id: string, been: string[] = []): number => { const had = depth.get(id); if (had !== undefined) return had; const k = g.by.get(id); const n = !k?.after?.length || been.includes(id) ? 0 : 1 + Math.max(0, ...k.after.filter((a) => own.has(a.station)).map((a) => deep(a.station, [...been, id]))); depth.set(id, n); return n; };
    const members = rest.toSorted((a, b) => deep(a.id) - deep(b.id)), taken = new Set<string>();
    /** Whoever has to say yes stands on the way down to what they say yes to. */
    const units = members.map((m) => { const mine: Station[] = [], back = (id: string) => { for (const l of g.into.get(id) ?? []) { const a = asks.find((x) => x.id === l.from); if (a && !taken.has(a.id)) { taken.add(a.id); back(a.id); mine.push(a); } } }; back(m.id); return hung(s, m, mine); });
    // Broken into rows of about the same length, in the order they are in.
    const size = (u: Cell) => u.left + u.right + 10, parts = split(units.map(size), Math.min(fit.rows, Math.max(1, Math.floor(units.length / 2)))), rowOf = parts.flatMap((n, r) => Array<number>(n).fill(r));
    const needs = members.flatMap((m, i) => (m.after ?? []).flatMap((a) => { const j = members.findIndex((x) => x.id === a.station); return j >= 0 && j !== i ? [{ from: j, to: i, a, row: rowOf[i]!, far: rowOf[i] !== rowOf[j] }] : []; }));
    // What many need of one thing is one line over them all, with a way down to each, said once.
    const combs = [...Map.groupBy(needs, (n) => `${n.row} ${n.from} ${n.far || n.a.says} ${n.a.kind}`).values()].map((all) => { const n = all[0]!, to = all.map((x) => x.to), ends = n.far ? to : [...to, n.from]; return { n, to, lo: Math.min(...ends), hi: Math.max(...ends) }; });
    const tracks: [number, number][][][] = parts.map(() => []), at = combs.map(({ n, lo: l, hi: h }) => { const lo = n.far ? l - .5 : l, hi = n.far ? h + .5 : h, all = tracks[n.row]!; let t = all.findIndex((x) => x.every(([a, b]) => hi <= a || lo >= b)); if (t < 0) { t = all.length; all.push([]); } all[t]!.push([lo, hi]); return t; });
    const xs: number[] = [], x1 = head.right + SIZE.gutter, ends: number[] = []; let x = x1; units.forEach((u, i) => { if (i && rowOf[i] !== rowOf[i - 1]) x = x1; xs.push(x + u.left); x += size(u); ends[rowOf[i]!] = x; });
    const STEP = 32, over = tracks.map((t) => (t.length ? t.length * STEP + 14 : 0)), ys: number[] = []; let y1 = 0; parts.forEach((_, r) => { if (r) y1 += 26 + air * .5 + over[r]!; ys.push(y1); y1 += Math.max(r ? 0 : head.down, ...units.filter((_, i) => rowOf[i] === r).map((u) => u.down)); });
    const right = Math.max(...ends, x1), turn = head.right + SIZE.gutter / 2 - 4;
    return { left: head.left, right, up: Math.max(head.up, over[0] ?? 0), down: Math.max(head.down, y1), in: head.in, out: 0, emit(x0, y) {
      head.emit(x0, y); out.rails.push({ station: s.id, from: [x0 + SIZE.mark, y], to: [x0 + right + SIZE.pad, y] });
      ys.forEach((v, r) => { if (r) out.rails.push({ station: s.id, from: [x0 + turn, y + ys[r - 1]!], to: [x0 + turn, y + v] }, { station: s.id, from: [x0 + turn, y + v], to: [x0 + xs[rowOf.lastIndexOf(r)]!, y + v] }); });
      units.forEach((u, i) => { const r = rowOf[i]!, v = y + ys[r]!; ahead = r ? [[x0 + SIZE.mark, y], [x0 + turn, y], [x0 + turn, v]] : [[x0 + SIZE.mark, y]]; u.emit(x0 + xs[i]!, v); });
      combs.forEach(({ n, to, lo, hi }, i) => {
        const v = y + ys[n.row]!, X = (j: number) => x0 + xs[j]! - 5, t = v - 14 - at[i]! * STEP - 8, m = members[n.from]!, words = n.far ? `after ${m.title.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` : n.a.says, a = n.far ? X(lo) : x0 + xs[n.from]! + 5, alone = n.far && to.length === 1, far = n.far ? hi : to.reduce((p, q) => Math.abs(q - n.from) > Math.abs(p - n.from) ? q : p);
        for (const j of to) { const b = X(j), other = !n.far && (j === lo || j === hi) && j !== far, whole = j === far || other, left = Math.min(a, b);
          out.needs.push({ from: m.id, to: members[j]!.id, says: words, kind: n.a.kind, points: whole && !alone ? n.far ? [[a, t], [b, t], [b, v]] : [[a, v], [a, t], [b, t], [b, v]] : [[b, t], [b, v]], label: { x: left + 7, y: alone ? t + 9 : t - 6, lines: j === far ? wrapped(words, alone ? units[j]!.right - 12 : Math.max(120, Math.abs(b - a) - 12), 1) : [] } }); }
      });
    } };
  }
  /** One thing on its contact, with whoever is asked above it. */
  function hung(s: Station, m: Station, asks: Station[]): Cell {
    const ids = new Set([...asks.map((a) => a.id), m.id]), into = (id: string) => (g.into.get(id) ?? []).filter((l) => ids.has(l.from) && !stub(l)), rank = new Map<string, number>(), deep = (id: string, n = 0): number => { const had = rank.get(id); if (had !== undefined) return had; const r = n > 9 ? 0 : Math.max(-1, ...into(id).map((l) => deep(l.from, n + 1))) + 1; rank.set(id, r); return r; }; for (const id of ids) deep(id); if (asks.length) rank.set(m.id, Math.max(...asks.map((a) => rank.get(a.id)!)) + 1);
    const wide = WIDE - 10, cells = new Map(asks.map((a) => [a.id, place(a, "v", wide, asks.length > 1)])) /* what is asked is what stands below */, col = new Map<string, number>(), used: number[] = []; for (const a of asks.toSorted((x, y) => rank.get(x.id)! - rank.get(y.id)!)) { const r = rank.get(a.id)!, before = into(a.id).map((l) => col.get(l.from)).find((c) => c !== undefined), c = Math.max(before ?? 0, used[r] ?? 0); col.set(a.id, c); used[r] = c + 1; }
    const lines = drawn.filter((l) => ids.has(l.to) && (l.from === s.id || ids.has(l.from))), direct = lines.filter((l) => l.from === s.id && l.to === m.id), side = asks.length > 0 && direct.length > 0, cols = Math.max(1, ...used.map((n) => n ?? 0)), pitch = SIZE.mark * 2 + 10 + wide + 10, shift = side ? SIZE.gutter + 78 : 0;
    const label = (l: Line) => l.when && l.when !== "yes" ? wrapped(l.when, l.from === s.id && l.to === m.id ? shift - 8 : wide, 3) : [], top = Math.max(0, ...lines.filter((l) => l.from === s.id).map((l) => label(l).length)) * SIZE.line;
    // Down from the rail: the contact, each asking, and the thing itself.
    const rows = asks.length ? Math.max(...asks.map((a) => rank.get(a.id)!)) + 1 : 0, ys: number[] = [], over: number[] = [], said = (id: string) => Math.max(0, ...lines.filter((l) => l.from !== s.id && l.to === id).map((l) => label(l).length)) * SIZE.line; let y = LEVER + top; for (let r = 0; r < rows; r++) { const ids_ = asks.filter((a) => rank.get(a.id) === r), here = ids_.map((a) => cells.get(a.id)!); over.push(y); y += Math.max(...here.map((c) => c.up)) + Math.max(...ids_.map((a) => said(a.id))); ys.push(y); y += Math.max(...here.map((c) => c.down)) + 6 + air * .4; }
    const box = isOpen(m.id), body = box ? cell(m) : place(m, "v", wide), turn = asks.length ? 10 : 0; over.push(y); y += body.up + turn + said(m.id); const my = y, inset = box ? body.left - SIZE.mark - SIZE.pad : 0;
    return { left: SIZE.mark + (asks.length > 1 ? 14 : 0), right: Math.max(shift + cols * pitch - SIZE.mark, box ? inset + SIZE.pad + SIZE.mark + body.right : shift + body.right), up: 0, down: my + body.down, in: 0, out: 0, emit(x, y0) {
      const lead = ahead;
      const px = (id: string) => x + shift + (col.get(id) ?? 0) * pitch, mx = box ? x + body.left - SIZE.mark : x; for (const a of asks) cells.get(a.id)!.emit(px(a.id), y0 + ys[rank.get(a.id)!]!); body.emit(mx, y0 + my);
      const end = y0 + my - (box ? body.up : SIZE.mark), tx = box ? x : mx; for (const l of lines) {
        const from = l.from === s.id ? undefined : l.from, to = l.to === m.id ? undefined : l.to, a: Point = from ? [px(from), y0 + ys[rank.get(from)!]! + SIZE.mark] : [to ? px(to) : tx, y0], b: Point = to ? [px(to), y0 + ys[rank.get(to)!]! - SIZE.mark] : [tx, end], beside = asks.some((q) => q.id !== from && q.id !== to && px(q.id) === a[0] && y0 + ys[rank.get(q.id)!]! > a[1] && y0 + ys[rank.get(q.id)!]! < b[1]), bend = b[1] - turn / 2 - 4 - (to ? 0 : body.up - SIZE.mark > 20 && !box ? body.up - SIZE.mark - 14 : 0), lab = label(l);
        const words = lab.length ? { x: (from ? b[0] : a[0]) + 9, y: from ? y0 + over[to ? rank.get(to)! : rows]! + SIZE.font - 2 : a[1] + SIZE.lever - 4 + SIZE.font, lines: lab } : undefined;
        // Into a frame the line goes on, down its inner edge and to the mark.
        const goes: Point[] = box && !to ? [[tx, y0 + my], [mx - SIZE.mark, y0 + my]] : [];
        piece(l.id, { points: beside ? [a, [a[0], a[1] + 8], [a[0] - 24, a[1] + 8], [a[0] - 24, bend], [b[0], bend], b, ...goes] : a[0] === b[0] ? [a, b, ...goes] : [a, [a[0], bend], [b[0], bend], b, ...goes], ...(words ? { label: words } : {}), ...(from ? {} : { contact: [a[0], a[1] + 16] as Point, lead: [...lead, a] }) });
      }
    } };
  }

  /** Stations in columns by what comes before them, the usual way on one row, with room kept between for every line. */
  function layered(nodes: Node[], edges: Edge[]): Cell {
    const at = new Map(nodes.map((n, i) => [n.key, i])), main = nodes.filter((n) => !n.last), low = nodes.filter((n) => n.last), ahead = edges.filter((e) => at.get(e.to)! > at.get(e.from)! && !nodes[at.get(e.to)!]!.last && !nodes[at.get(e.from)!]!.last), rank = new Map<string, number>(main.map((n) => [n.key, 0])), rowOf = new Map<string, number>();
    for (const n of main) for (const e of ahead) if (e.from === n.key) rank.set(e.to, Math.max(rank.get(e.to)!, rank.get(n.key)! + 1));
    if (rank.has(EXIT)) rank.set(EXIT, Math.max(...rank.values()) + (main.some((n) => n.key !== EXIT && rank.get(n.key) === rank.get(EXIT)) ? 1 : 0));
    const last_ = main.find((n) => n.key === "end"); if (last_) rank.set("end", Math.max(...main.map((n) => rank.get(n.key)! + (n === last_ ? 0 : 1))));
    const ranks = Math.max(0, ...rank.values()) + 1, full: Set<number>[] = [], has = (r: number, a: number, b: number) => { for (let i = a; i <= b; i++) if (full[r]?.has(i)) return true; return false; }, sit = (k: string, r: number, a = rank.get(k)!) => { rowOf.set(k, r); for (let i = a; i <= rank.get(k)!; i++) (full[r] ??= new Set()).add(i); };
    // The straight line first, then each other way under where it leaves.
    const lead = straight(main, ahead, rank); for (const k of lead) sit(k, 0);
    for (const n of main.filter((x) => !rowOf.has(x.key)).sort((a, b) => rank.get(a.key)! - rank.get(b.key)! || at.get(a.key)! - at.get(b.key)!)) { const from = ahead.filter((e) => e.to === n.key && rowOf.has(e.from)).map((e) => e.from).sort((a, b) => rank.get(b)! - rank.get(a)!)[0], r0 = from ? rowOf.get(from)! : 0, a = from ? Math.min(rank.get(n.key)!, rank.get(from)! + 1) : rank.get(n.key)!; let r = Math.max(1, r0); while (has(r, a, rank.get(n.key)!)) r++; sit(n.key, r, a); }
    // What puts things right again runs back along the bottom, each under what it undoes.
    if (low.length) { const r = full.length; low.forEach((n) => { const of = n.key.endsWith(".stuck") ? undefined : main.find((m) => n.key.startsWith(`${m.key}.undo`)); const by = edges.find((e) => e.to === n.key && WRONG.has(e.line.kind) && rank.has(e.from)); let c = of ? rank.get(of.key)! : Math.min(by ? rank.get(by.from)! + 1 : 1, ranks - 1), q = r; while (full[q]?.has(c)) if (++c >= ranks) { c = 0; q++; } rank.set(n.key, c); sit(n.key, q); }); }
    const rows = Math.max(1, full.length), byKey = new Map(nodes.map((n) => [n.key, n.cell]));

    // Which gaps between columns and rows each line goes through.
    interface Way { e: Edge; kind: "straight" | "drop" | "rise" | "via"; g1: number; g2: number; ch: number; t1: number; t2: number; tc: number }
    const gaps: { key: string; a: number; b: number }[][][] = Array.from({ length: ranks + 1 }, () => []), halls: { key: string; a: number; b: number; words: number }[][][] = Array.from({ length: rows + 1 }, () => []), wide: number[] = Array.from({ length: ranks + 1 }, () => 0);
    const track = <T extends { key: string; a: number; b: number }>(all: T[][], x: T): number => { const lo = Math.min(x.a, x.b), hi = Math.max(x.a, x.b); let t = all.findIndex((l) => l.every((y) => y.key === x.key || hi < y.a || lo > y.b)); if (t < 0) { t = all.length; all.push([]); } all[t]!.push({ ...x, a: lo, b: hi }); return t; };
    const ways: Way[] = edges.map((e) => {
      const r1 = rank.get(e.from)!, r2 = rank.get(e.to)!, a = rowOf.get(e.from)!, b = rowOf.get(e.to)!, said = e.line.when ? wrapped(e.line.when, LABEL, 3) : [], lines = said.length, need = long(said) + 16, w: Way = { e, kind: "straight", g1: r1 + 1, g2: r2, ch: 0, t1: 0, t2: 0, tc: 0 };
      if (r2 > r1 && a === b && !between(a, r1, r2)) { if (lines) wide[r1 + 1] = Math.max(wide[r1 + 1]!, need); return w; }
      if (r2 > r1 && a !== b) { const down = !between(b, r1, r2), up = !between(a, r1, r2) && !(lines && edges.some((o) => o !== e && o.from === e.from && o.line.when && rank.get(o.to)! > r1 && (rowOf.get(o.to) === a || between(rowOf.get(o.to)!, r1, rank.get(o.to)!)))); if (down && (b > a || !up)) { w.kind = "drop"; w.t1 = track(gaps[r1 + 1]!, { key: `s:${e.from}`, a, b }); if (lines) wide[r1 + 1] = Math.max(wide[r1 + 1]!, need); return w; } if (up) { w.kind = "rise"; w.t2 = track(gaps[r2]!, { key: `t:${e.to}`, a, b }); if (lines) wide[r1 + 1] = Math.max(wide[r1 + 1]!, need); return w; } }
      w.kind = "via"; const back = r2 <= r1; w.ch = back ? Math.min(a, b) : a === b ? a + 1 : Math.max(a, b); w.t1 = track(gaps[r1 + 1]!, { key: `s:${e.from}:${w.ch}`, a, b: w.ch - .5 }); w.t2 = track(gaps[r2]!, { key: `t:${e.to}`, a: w.ch - .5, b }); w.tc = track(halls[w.ch]!, { key: lines ? e.line.id : `t:${e.to}`, a: Math.min(r1 + 1, r2), b: Math.max(r1 + 1, r2), words: lines }); return w;
    });
    function between(r: number, a: number, b: number) { for (const [k, x] of rowOf) if (x === r && rank.get(k)! > a && rank.get(k)! < b) return true; return false; }

    // Then how large everything is.
    const left: number[] = Array(ranks).fill(0), right: number[] = Array(ranks).fill(0), up: number[] = Array(rows).fill(0), down: number[] = Array(rows).fill(0); for (const n of nodes) { const r = rank.get(n.key)!, w = rowOf.get(n.key)!; left[r] = Math.max(left[r]!, n.cell.left); right[r] = Math.max(right[r]!, n.cell.right); up[w] = Math.max(up[w]!, n.cell.up); down[w] = Math.max(down[w]!, n.cell.down); }
    const gx: number[] = [], xs: number[] = []; let x = 0; for (let i = 0; i <= ranks; i++) { const t = gaps[i]!.length; gx.push(x); if (i || t) x += Math.max(i && i < ranks ? SIZE.gutter : 0, t * SIZE.pitch + 12) + wide[i]!; if (i < ranks) { x += left[i]!; xs.push(x); x += right[i]!; } }
    const hy: number[][] = [], ys: number[] = [], sides = new Set(Array.from({ length: rows }, (_, i) => i).filter((i) => i && nodes.every((n) => rowOf.get(n.key) !== i || rank.get(n.key) === 0 && ways.every((w) => w.e.from !== n.key && w.e.to !== n.key || w.kind === "drop" || w.kind === "rise" && w.g2 === 1)))), first = (i: number) => nodes.find((n) => rowOf.get(n.key) === i && rank.get(n.key) === 0)?.cell; let y = 0, y0_ = 0; for (let i = 0; i <= rows; i++) {
      // A row with nothing but another way to begin stands right under the one before it, beside the rest.
      if (sides.has(i) && !halls[i]!.length) { hy.push([]); y0_ += up[i]! + 14 + air * .6; ys.push(y0_); y0_ += down[i]!; y = Math.max(y, y0_); continue; } hy.push(halls[i]!.map((l) => { y += SIZE.pitch + Math.max(0, ...l.map((s) => s.words)) * SIZE.line; return y; })); if (halls[i]!.length) y += 10; if (i < rows) { y += up[i]! + (i ? 14 + air * .6 : 0); ys.push(y); y0_ = y + (first(i)?.down ?? 0); y += down[i]!; } }
    const x0 = xs[0]!, y0 = ys[0]!; return { left: x0, right: x - x0, up: y0, down: y - y0, in: x0, out: x - x0, emit(ox, oy) {
      const X = (k: string) => ox + xs[rank.get(k)!]! - x0, Y = (k: string) => oy + ys[rowOf.get(k)!]! - y0, lane = (i: number, t: number) => ox + gx[i]! - x0 + 8 + t * SIZE.pitch; for (const n of nodes) n.cell.emit(X(n.key), Y(n.key));
      const twice = new Map<string, number>();
      for (const w of ways) {
        const { from, to, line } = w.e, y1 = Y(from), y2 = Y(to), a: Point = [X(from) + byKey.get(from)!.out, y1], b: Point = [to === EXIT ? ox + x - x0 : X(to) - byKey.get(to)!.in, y2], first = lane(w.g1, w.t1), points: Point[] = w.kind === "straight" ? [a, b] : w.kind === "drop" ? [a, [first, y1], [first, y2], b] : w.kind === "rise" ? [a, [lane(w.g2, w.t2), y1], [lane(w.g2, w.t2), y2], b] : [a, [first, y1], [first, oy + hy[w.ch]![w.tc]! - y0], [lane(w.g2, w.t2), oy + hy[w.ch]![w.tc]! - y0], [lane(w.g2, w.t2), y2], b];
        const lines = line.when ? wrapped(line.when, LABEL, 3) : [], tracks = gaps[w.g1]!.length * SIZE.pitch + 10, lx = ox + gx[w.g1]! - x0 + tracks, ly = w.kind === "straight" || w.kind === "rise" ? y1 : w.kind === "drop" ? y2 : oy + hy[w.ch]![w.tc]! - y0;
        // Words stand above the first part of the line that is its own. On a line that runs back they stand at its left end.
        const pair = `${from} ${to}`, under = w.kind === "straight" ? twice.get(pair) ?? 0 : 0; if (lines.length && w.kind === "straight") twice.set(pair, under ? under + lines.length : 1); // Two reasons for one way: the second stands under it.
        const wx = w.kind === "via" ? Math.min(first, lane(w.g2, w.t2)) + 8 : lx; piece(line.id, { points: points.filter((q, i) => !i || q[0] !== points[i - 1]![0] || q[1] !== points[i - 1]![1]), ...(lines.length ? { label: { x: wx, y: under ? ly + SIZE.font + 6 + (under - 1) * SIZE.line : ly - 6 - (lines.length - 1) * SIZE.line, lines } } : {}) });
      }
    } };
  }
  /** The stations on the straight line: the usual way where it is known, and no two in one column. */
  function straight(nodes: Node[], ahead: Edge[], rank: Map<string, number>): string[] {
    const first = nodes.find((n) => n.key === HEAD || g.by.get(n.key)?.kind === "start") ?? nodes[0]; if (!first) return []; const like = new Set(p.usual[0]?.stations), here = longest(g, first.key), out_: string[] = []; let now: string | undefined = first.key; const been = new Set<string>();
    while (now && !been.has(now)) { been.add(now); out_.push(now); const next: Edge[] = ahead.filter((e) => e.from === now && !been.has(e.to)), of = (e: Edge) => (like.has(e.to) ? 4 : 0) + (usual.has(e.to) ? 2 : 0) + (here.includes(e.to) ? 1 : 0) + (e.to === EXIT ? -1 : 0) + (e.line.free ? -8 : 0) + (WRONG.has(e.line.kind) ? -4 : 0) + (e.line.kind === "usual" ? .5 : 0) - rank.get(e.to)! / 1e4; now = next.sort((a, b) => of(b) - of(a))[0]?.to; }
    if (rank.has(EXIT) && !out_.includes(EXIT)) out_.push(EXIT); return out_;
  }

  if (fit.down) downwards({ p, g, out, open, drawn, usual, word: WORD, line: SIZE.line, mark: SIZE.mark, isOpen, isEnd, last, shown, stub, around: (id) => around(g, id), wrapped: (t, wide, most) => wrapped(t, wide, most), piece, place: (s, wide, tells, ways) => place(s, "v", wide, tells, ways) }, fit.down);
  const top = fit.down ? [] : p.stations.filter((s) => (!s.in || !g.by.has(s.in)) && !isEnd(s.id)), rep = (id: string) => { const all = around(g, id); return all.at(-1) ?? id; }, edges: Edge[] = [];
  for (const l of drawn) { const a = rep(l.from), b = rep(l.to); if (a !== b) edges.push({ line: l, from: a, to: b }); }
  if (top.length) { const c = layered(top.map((s) => ({ key: s.id, cell: cell(s), last: last(s.id) })), edges), M = 22; c.emit(M + c.left, M + c.up); out.w = c.left + c.right + 2 * M; out.h = c.up + c.down + 2 * M; }
  for (const l of p.lines) { const all = pieces.get(l.id); if (!all) continue; const points: Point[] = []; all.sort((a, b) => order(l, a) - order(l, b)); for (const q of all) for (const z of q.points) { const e = points.at(-1); if (!e || Math.abs(e[0] - z[0]) > .5 || Math.abs(e[1] - z[1]) > .5) points.push(z); } const label = all.find((q) => q.label)?.label, own = all.find((q) => q.contact); out.routes.push({ id: l.id, line: l, points, ...(label ? { label } : {}), ...(own ? { contact: own.contact!, lead: own.lead! } : {}) }); }
  /** Pieces of one line from the inside out, then in again. */
  function order(l: Line, q: { points: Point[] }): number { const from = out.by.get(shown(l.from)), a = q.points[0]!; return from ? Math.abs(a[0] - from.x) + Math.abs(a[1] - from.y) : 0; }
  return out;
}

/** Where a signal is after a share of the way along a line. */
export function along(points: Point[], share: number): Point {
  let all = 0; for (let i = 1; i < points.length; i++) all += Math.abs(points[i]![0] - points[i - 1]![0]) + Math.abs(points[i]![1] - points[i - 1]![1]);
  let left = all * Math.min(1, Math.max(0, share)); for (let i = 1; i < points.length; i++) { const a = points[i - 1]!, b = points[i]!, d = Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]); if (left <= d && d) return [a[0] + (b[0] - a[0]) * left / d, a[1] + (b[1] - a[1]) * left / d]; left -= d; } return points.at(-1) ?? [0, 0];
}

/** A line with its corners cut, as a track on a circuit board has them. */
export function trace(points: Point[], cut = 7): Point[] {
  const out: Point[] = []; points.forEach((p, i) => { const a = points[i - 1], b = points[i + 1]; if (!a || !b) return void out.push(p); const d1 = Math.hypot(p[0] - a[0], p[1] - a[1]), d2 = Math.hypot(b[0] - p[0], b[1] - p[1]), c = Math.min(cut, d1 / 2, d2 / 2); if (!c || (a[0] === b[0]) || (a[1] === b[1])) return void out.push(p); out.push([p[0] + (a[0] - p[0]) * c / d1, p[1] + (a[1] - p[1]) * c / d1], [p[0] + (b[0] - p[0]) * c / d2, p[1] + (b[1] - p[1]) * c / d2]); }); return out;
}
