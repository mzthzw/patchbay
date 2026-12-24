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
let items: Item[] = [], k = 1, uses = new Map<string, string[]>(), of: unknown = null, stands = new Map<string, Spring>();
/** Where the row of pieces above the open panel is. */
export const ROW = 10;
/** From the open panel's edge to the piece under it, and from the row above to the panel. */
export const LOW = 26, HEAD = (k: number) => 60 * k + 23;

export function place(next: Item[], scale: number) { items = next; k = scale; of = null; plate.touch(); }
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
  let on = plate.frame(dt); const t = plate.t.x; if (t === 0 && !plate.isOpen) { if (stands.size) stands = new Map(); return on; }
  look(); const r = plate.rect(), f = plate.face, W = plate.wide, left = items.filter((i) => i.side === "left"), right = items.filter((i) => i.side === "right"), under = items.filter((i) => i.side === "under"); engine.plateAt(r.x, r.y, r.w, r.h);
  // Above the open panel each piece has its jack under the middle of its logo and name, and right below it the panel has one: the
  // cable hangs straight between the two. They stand in the order of the steps that use them, so no two cross.
  const all = [...left, ...right].reduce((n, i) => n + long(i) + GAP, 0), shut = all > W.w ? 1 : 0, wide = (i: Item) => shut ? 30 * k : long(i), order = [...left].sort((a, b) => first(a) - first(b)), row = [...order, ...right];
  const need = right.reduce((n, i) => n + wide(i) + GAP, 0), want = [...order.map((i) => { const x = near(i); return x === null ? W.w : x - wide(i) / 2; }), ...right.map(() => W.w)], ends = spread(want.slice(0, order.length), order.map(wide), 8, W.w - need - 8), spot = new Map<string, number>(); order.forEach((i, n) => spot.set(i.key, ends[n]!)); let at = W.w - 8; for (const i of right.toReversed()) { at -= wide(i); spot.set(i.key, at); at -= GAP; }
  const ease = (key: string, x: number) => { let s = stands.get(key); if (!s) stands.set(key, s = spring(x)); s.to = x; if (plate.calm) { s.x = x; s.v = 0; } on = advance(s, dt, 14, 1, .1) || on; return s.x; }, u = Math.max(0, Math.min(1, t)), up = t < 1 ? 1 - (1 - t) ** 2.4 : t, slack = lerp(40, 1, u), along: typeof plate.jacks = [];
  for (const i of row) {
    const a = f?.plugs.get(i.key), left_ = ease(i.key, spot.get(i.key)!), mid = left_ + wide(i) / 2, dy = 23 * k + 6, x = left_ + 14 * k - i.logo.x, y = ROW + 14 * k - i.logo.y, [dx, dy_] = turn(OUT[i.side], t), [ax, ay] = turn([-OUT[i.side][0], 0], -t); along.push({ key: i.key, x: mid });
    engine.pieceAt(i.key, lerp(i.x, W.x + x, t), lerp(i.y, y, up), shut * u, { x: lerp(i.jack.x, mid - x, t), y: lerp(i.jack.y, i.logo.y + dy, t), dx: ax, dy: ay }); engine.plugAt(i.key, lerp(a?.x ?? 0, mid, t), lerp(a?.y ?? 0, plate.band / 2, t), dx, dy_, 1, slack);
  }
  plate.jacks = along;
  for (const i of under) { const a = f?.plugs.get(i.key), x = W.w - i.w - 8 + i.jack.x; engine.pieceAt(i.key, lerp(i.x, W.x + W.w - i.w - 8, t), lerp(i.y, W.y + W.h + LOW, t)); engine.plugAt(i.key, lerp(a?.x ?? r.w / 2, x, t), lerp(a?.y ?? r.h - 15, W.h - 9 * k - 6, t), 0, 1, 1, lerp(-3, 1, u)); }
  return on;
}
const first = (i: Item) => { const id = uses.get(i.as ?? i.key)?.[0], q = id ? plate.plan?.by.get(id) : undefined; return q ? q.x : 1e9; };
/** Where on the panel it is used: the first place in sight, or the side the nearest one is off. */
function near(i: Item): number | null { const ids = uses.get(i.as ?? i.key); if (!ids?.length) return null; let best: number | null = null; for (const id of ids) { const x = plate.where(id)?.[0]; if (x === undefined) continue; if (x > 24 && x < plate.wide.w - 24) return x; best ??= x; } return best; }
/** How long a piece is, logo and name. */
const long = (i: Item) => 28 * k + (i.name ? 10 * k + i.name : 0);
/** From the side a cable leaves the shut panel to straight up out of the open one, or down where `t` is under nothing. */
function turn([x]: [number, number], t: number): [number, number] { const s = Math.min(1, Math.abs(t)), v = t < 0 ? lerp(x < 0 ? Math.PI : 0, Math.PI / 2, s) : lerp(x < 0 ? -Math.PI : 0, -Math.PI / 2, s); return [Math.cos(v), Math.sin(v)]; }

/** Taken up by the board while it is on show. */
export function lead() { plate.wake = () => engine.touch(); engine.lead(frame); return () => engine.lead(null); }
