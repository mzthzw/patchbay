// The panel on the board as it opens: each frame says where the panel is, where every plug sits and where the pieces stand,
// so the cables stay in and are pulled along. Shut, it says nothing and the board is its own.
import { graph, platformsOf } from "../../../src/path/index.ts";
import type { Side } from "../board/engine.ts";
import { engine } from "../data/ui.ts";
import { advance, spring, type Spring } from "../lib/spring.ts";
import { Scene } from "./scene.ts";

export const plate = new Scene();
export interface Item { key: string; side: Side; /** Where it stands while the panel is shut. */ x: number; y: number; w: number; h: number; /** What the blueprint calls the platform. */ as?: string; /** The middle of its logo, from its corner, and how wide its name is written beside it. */ logo: { x: number; y: number }; name: number; /** Its jack while the panel is shut. */ jack: { x: number; y: number } }
const lerp = (a: number, b: number, t: number) => a + (b - a) * t, GAP = 14, OUT: Record<Side, [number, number]> = { left: [-1, 0], right: [1, 0], under: [0, 1] };
let items: Item[] = [], k = 1, uses = new Map<string, string[]>(), of: unknown = null, stands = new Map<string, Spring>(), marks = false, top = 10;
/** How far under the first free line of the board the row of pieces above the open panel stands. */
export const ROW = 10;
/** From the open panel's edge to the piece under it, and from the row above to the panel. */
export const LOW = 26, HEAD = (k: number) => 60 * k + 23;

/** Set while the panel is off its place, when the picture paints its own ground and the page need not. */
let base: HTMLElement | null = null; export const baseAt = (el: HTMLElement | null) => { if (base && base !== el) base.style.visibility = ""; base = el; if (el) el.style.visibility = plate.solid ? "hidden" : ""; };
const own = (on: boolean) => { if (plate.solid === on) return; plate.solid = on; if (base) base.style.visibility = on ? "hidden" : ""; };

/** `small`: on a phone a name stands under its mark, where the cable hangs now, so the marks go up without it. */
export function place(next: Item[], scale: number, small = false, /** Where their row is. */ from = ROW) { items = next; k = scale; marks = small; top = from; of = null; plate.touch(); }
/** The stations each platform is used at, from left to right. */
function look() {
  if (of === plate.plan || !plate.path || !plate.plan) return; of = plate.plan; const g = graph(plate.path); uses = new Map();
  for (const q of plate.plan.placed.toSorted((a, b) => a.x - b.x)) for (const id of q.station.platform ? [q.station.platform] : q.folded ? platformsOf(g, q.id) : []) { const l = uses.get(id); if (l) l.push(q.id); else uses.set(id, [q.id]); }
}
/** Spots along a row, each as near as it can be to where it would like to be, in the order given. */
export function spread(want: number[], size: number[], from: number, to: number, gap = GAP): number[] {
  const x = [...want]; let at = from; for (let i = 0; i < x.length; i++) { x[i] = Math.max(x[i]!, at); at = x[i]! + size[i]! + gap; } at = to; for (let i = x.length - 1; i >= 0; i--) { x[i] = Math.max(from, Math.min(x[i]!, at - size[i]!)); at = x[i]! - gap; } return x;
}

function frame(dt: number): boolean {
  own(plate.t.x > 0 || plate.isOpen); let on = plate.frame(dt); const t = plate.t.x; if (t === 0 && !plate.isOpen) { if (plate.solid) { own(false); plate.touch(); on = true; } ways = null; if (stands.size) stands = new Map(); return on; }
  look(); const r = plate.rect(), f = plate.face, W = plate.wide, left = items.filter((i) => i.side === "left"), right = items.filter((i) => i.side === "right"), under = items.filter((i) => i.side === "under"); engine.plateAt(r.x, r.y, r.w, r.h);
  // Above the open panel each piece has its jack under the middle of its logo and name, and right below it the panel has one: the
  // cable hangs straight between the two. They stand in the order of the steps that use them, so no two cross.
  const all = [...left, ...right].reduce((n, i) => n + long(i) + GAP, 0), shut = marks || all > W.w ? 1 : 0, wide = (i: Item) => shut ? 30 * k : long(i), order = [...left].sort((a, b) => first(a) - first(b)), row = [...order, ...right];
  const need = right.reduce((n, i) => n + wide(i) + GAP, 0), want = [...order.map((i) => { const x = near(i); return x === null ? W.w : x - wide(i) / 2; }), ...right.map(() => W.w)], ends = spread(want.slice(0, order.length), order.map(wide), 8, W.w - need - 8), spot = new Map<string, number>(); order.forEach((i, n) => spot.set(i.key, ends[n]!)); let at = W.w - 8; for (const i of right.toReversed()) { at -= wide(i); spot.set(i.key, at); at -= GAP; }
  const ease = (key: string, x: number) => { let s = stands.get(key); if (!s) stands.set(key, s = spring(x)); s.to = x; if (plate.calm) { s.x = x; s.v = 0; } on = advance(s, dt, 14, 1, .1) || on; return s.x; }, u = Math.max(0, Math.min(1, t)), slack = lerp(40, 1, u), along: typeof plate.jacks = [];
  if (t <= 0 || t >= 1) ways = null; else ways ??= lanes(row.map((i) => { const x = ease(i.key, spot.get(i.key)!); return { x: i.x + i.logo.x, y: i.y + i.logo.y, dx: W.x + x + 14 * k - i.x - i.logo.x, dy: top + 14 * k - i.y - i.logo.y }; }), 28 * k + 3); const words = 1 - part(0, .16, u) * (1 - (shut ? 0 : part(.82, 1, u)));
  for (const [n, i] of row.entries()) {
    const own_ = ways?.[n], [px, py] = own_ ? own_(t) : [t, t], a = f?.plugs.get(i.key), left_ = ease(i.key, spot.get(i.key)!), mid = left_ + wide(i) / 2, dy = 23 * k + 6, x = left_ + 14 * k - i.logo.x, y = top + 14 * k - i.logo.y, [dx, dy_] = turn(OUT[i.side], t), [ax, ay] = turn([-OUT[i.side][0], 0], -t); along.push({ key: i.key, x: mid });
    engine.pieceAt(i.key, lerp(i.x, W.x + x, px), lerp(i.y, y, py), 1 - words, { x: lerp(lerp(i.jack.x, i.logo.x, part(0, .3, u)), mid - x, t >= 1 ? 1 : part(.6, 1, u)), y: lerp(i.jack.y, i.logo.y + dy, t), dx: ax, dy: ay }); engine.plugAt(i.key, lerp(a?.x ?? 0, mid, t), lerp(a?.y ?? 0, plate.band / 2, t), dx, dy_, 1, slack);
  }
  // The panel's own jacks are in the drawing: where a cable still moves after the picture stands, it is drawn once more.
  if (along.length !== plate.jacks.length || along.some((j, n) => Math.abs(j.x - plate.jacks[n]!.x) > .02)) { plate.touch(); on = true; } plate.jacks = along;
  for (const i of under) { const a = f?.plugs.get(i.key), x = W.w - i.w - 8 + i.jack.x; engine.pieceAt(i.key, lerp(i.x, W.x + W.w - i.w - 8, t), lerp(i.y, W.y + W.h + LOW, t)); engine.plugAt(i.key, lerp(a?.x ?? r.w / 2, x, t), lerp(a?.y ?? r.h - 15, W.h - 9 * k - 6, t), 0, 1, 1, lerp(-3, 1, u)); }
  return on;
}
const first = (i: Item) => { const id = uses.get(i.as ?? i.key)?.[0], q = id ? plate.plan?.by.get(id) : undefined; return q ? plate.down ? q.y : q.x : 1e9; };
/** Where on the panel it is used: the first place in sight, or the side the nearest one is off. */
function near(i: Item): number | null { const ids = uses.get(i.as ?? i.key); if (!ids?.length) return null; let best: number | null = null; for (const id of ids) { const x = plate.where(id)?.[0]; if (x === undefined) continue; if (x > 24 && x < plate.wide.w - 24) return x; best ??= x; } return best; }
/** How long a piece is, logo and name. */
const long = (i: Item) => 28 * k + (i.name ? 10 * k + i.name : 0);
/** From the side a cable leaves the shut panel to straight up out of the open one, or down where `t` is under nothing. */
function turn([x]: [number, number], t: number): [number, number] { const s = Math.min(1, Math.abs(t)), v = t < 0 ? lerp(x < 0 ? Math.PI : 0, Math.PI / 2, s) : lerp(x < 0 ? -Math.PI : 0, -Math.PI / 2, s); return [Math.cos(v), Math.sin(v)]; }

const part = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
type Lane = (t: number) => [x: number, y: number]; let ways: Lane[] | null = null;
/** How each piece goes from its column to the row, or back, with no logo going over another: together where that works, else one after another. */
export function lanes(all: { x: number; y: number; dx: number; dy: number }[], size: number): Lane[] {
  const n = all.length, by = (order: number[], s: number, rise: number): Lane[] => all.map((_, i) => { const a = n > 1 ? s * order.indexOf(i) / (n - 1) : 0, w = 1 - s; return (t) => { const q = part(a, a + w, t); return [q, 1 - (1 - q) ** rise]; }; });
  const apart = (l: Lane[]) => { let least = 1e9; for (let t = .02; t < 1 && least > -1e8; t += .02) { const at = all.map((p, i) => { const [x, y] = l[i]!(t); return [p.x + p.dx * x, p.y + p.dy * y] as const; }); for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.max(Math.abs(at[i]![0] - at[j]![0]), Math.abs(at[i]![1] - at[j]![1])) - size); } return least; };
  const same = all.map((_, i) => i), down = same.toSorted((a, b) => all[a]!.y - all[b]!.y), tries = [() => by(same, 0, 2.4), ...[.18, .32, .46].flatMap((s) => [down, same, same.toReversed(), down.toReversed()].map((o) => () => by(o, s, 2.4))), ...[1, .5].map((r) => () => by(same, 0, r)),
    // Across first and then up: that way they never meet.
    () => all.map((): Lane => (t) => [part(0, .5, t), part(.5, 1, t)])];
  let best: Lane[] = [], most = -1e9; for (const make of tries) { const l = make(), d = apart(l); if (d >= 0) return l; if (d > most) { most = d; best = l; } } return best;
}

/** Taken up by the board while it is on show. */
export function lead() { plate.wake = () => engine.touch(); engine.lead(frame); return () => engine.lead(null); }
