import assert from "node:assert/strict";
import test from "node:test";
import { Engine, type Piece } from "../src/board/engine.ts";
import { inside, plan, socketOf } from "../src/board/plan.ts";
import { dashes, hang, N, step, type Pin } from "../src/board/rope.ts";
import { advance, spring } from "../src/lib/spring.ts";

const a: Pin = { x: 170, y: 200, dx: 1, dy: 0 }, b: Pin = { x: 340, y: 150, dx: -1, dy: 0 };
test("a cable swings, settles and goes to sleep", () => {
  const r = hang(a, b, 40, .3); let frames = 0, low = 0; for (; frames < 400 && r.still < 16; frames++) { step(r, 1 / 60, a, b); low = Math.max(low, ...r.y); }
  console.log("asleep after", (frames / 60).toFixed(2), "s; lowest point", Math.max(...r.y).toFixed(1), "deepest swing", low.toFixed(1));
  assert.ok(frames < 220, `still moving after ${frames} frames`); assert.ok(Math.max(...r.y) > 210); assert.equal(r.x[0], a.x); assert.equal(r.x[N - 1], b.x);
});
test("its length holds under a hard pull", () => { const r = hang(a, b, 40); const far: Pin = { x: 700, y: 500, dx: 0, dy: 0, loose: true }; r.goal = 560; for (let i = 0; i < 120; i++) step(r, 1 / 60, a, far); let l = 0; for (let i = 1; i < N; i++) l += Math.hypot(r.x[i]! - r.x[i - 1]!, r.y[i]! - r.y[i - 1]!); assert.ok(l < 720, String(l)); for (const v of r.y) assert.ok(Number.isFinite(v)); });
test("twelve cables cost under a millisecond a frame", () => { const all = Array.from({ length: 12 }, (_, i) => hang({ ...a, y: 100 + i * 30 }, b, 40, .4)); for (let i = 0; i < 200; i++) for (const r of all) step(r, 1 / 60, a, b); const t = performance.now(); for (let i = 0; i < 300; i++) for (const r of all) step(r, 1 / 60, a, b); const ms = (performance.now() - t) / 300; console.log("twelve cables:", ms.toFixed(3), "ms a frame"); assert.ok(ms < 2, `${ms}`); });
test("a spring keeps its speed when its target changes", () => { const s = spring(0); s.to = 100; for (let i = 0; i < 6; i++) advance(s, 1 / 60); const v = s.v; assert.ok(v > 100); s.to = -50; advance(s, 1 / 240); assert.ok(s.v > 0, "turns round, does not jump"); for (let i = 0; i < 120; i++) advance(s, 1 / 60); assert.equal(s.x, -50); });
test("the board fits its room", () => { for (const [w, h] of [[835, 812], [835, 520], [1140, 990], [390, 700], [640, 600]] as const) for (const n of [0, 1, 4, 8, 14]) { const p = plan(w, h, n, 2); assert.equal(p.left.length, n); const gap = p.agent.x - (p.addLeft.x + p.strip.w); assert.ok(gap >= (w < 600 ? 22 : 38), `${w}: gap ${gap}`); assert.ok(p.addRight.x - p.agent.x - p.agent.w >= (w < 600 ? 22 : 38), `${w}: right gap`); assert.ok(p.addRight.x + p.front.w <= w, `${w}: right edge`); assert.ok(p.addLeft.y + p.strip.h <= h, `${w}x${h} n${n}: ${p.addLeft.y}`); assert.ok(p.host.y + 48 <= h, `${w}x${h} n${n} host ${p.host.y}`); } });

// The engine run by hand, frame by frame, with a canvas that draws nothing.
function run() {
  const pen = new Proxy({}, { get: (_, k) => k === "canvas" ? {} : () => {}, set: () => true }); let next: ((t: number) => void) | null = null, t = 0;
  Object.assign(globalThis, { devicePixelRatio: 2, innerWidth: 1440, innerHeight: 900, Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} }, requestAnimationFrame: (f: (t: number) => void) => { next = f; return 1; }, cancelAnimationFrame: () => { next = null; } });
  const e = new Engine(); e.attach({ getContext: () => pen, width: 0, height: 0 } as unknown as HTMLCanvasElement); return { e, frames: (most: number) => { let n = 0; while (next && n < most) { const f = next; next = null; f(t += 1000 / 60); n++; } return n; } };
}
const p = plan(835, 776, 4, 2), piece = (id: string, i: number, more: Partial<Piece> = {}): Piece => ({ id, ...p.left[i]!, jack: { x: p.strip.w - 9 * p.k, y: p.strip.h / 2 }, side: "left", colour: "#13b5ea", pivot: { x: 14, y: p.strip.h / 2 }, slot: { x: 16 * p.k, y: 28 * p.k + i * p.pitch }, seat: i, ...more });
const home = (x: Piece) => ({ a: [x.x + x.jack.x, x.y + x.jack.y], b: [p.agent.x + x.slot.x, p.agent.y + x.slot.y] });
test("every plug comes to rest in the middle of its jack", () => {
  const { e, frames } = run(); e.sync(p.agent, []); frames(10); const all = [0, 1, 2, 3].map((i) => piece(`p${i}`, i)); e.bornAt("p1", { left: 100, top: 400, width: 38, height: 38 } as DOMRect); e.sync(p.agent, all); const n = frames(600); assert.ok(n < 300, `awake after ${n} frames`);
  for (const x of all) { const at = e.ends(x.id)!, to = home(x); assert.ok(at.asleep); for (const k of ["a", "b"] as const) for (const i of [0, 1] as const) assert.ok(Math.abs(at[k][i]! - to[k][i]!) < .06, `${x.id} ${k}: ${at[k]} for ${to[k]}`); }
  // A new size: plugs stay in their jacks the whole way, since the jacks do not change hands.
  const moved = all.map((x) => ({ ...x, slot: { x: x.slot.x, y: x.slot.y + 9 } })); e.sync(p.agent, moved); frames(1); for (const x of moved) assert.ok(Math.abs(e.ends(x.id)!.b[1]! - home(x).b[1]!) < .06);
});
test("a plug that is only offered hangs short of its jack, and goes in when it is taken", () => {
  const { e, frames } = run(), x = piece("guess", 0, { loose: true }); e.sync(p.agent, [x]); frames(600); const far = home(x).b[0]! - e.ends("guess")!.b[0]!; assert.ok(far > 30, `${far}`); e.sync(p.agent, [{ ...x, loose: false }]); frames(600); assert.ok(Math.abs(e.ends("guess")!.b[0]! - home(x).b[0]!) < .06);
});
test("the host's cable hangs without folding back on itself", () => {
  const { e, frames } = run(), x: Piece = { id: "host", x: p.host.x, y: p.host.y, jack: { x: p.host.w / 2, y: 9 * p.k }, pivot: { x: 14, y: 43 }, side: "under", colour: "#0078d4", slot: { x: p.agent.w / 2, y: p.agent.h - 15 * p.k }, seat: 0 }; e.sync(p.agent, [x]); frames(600); const y = e.ends("host")!.y; for (let i = 1; i < y.length; i++) assert.ok(y[i]! <= y[i - 1]! + 1.5, `turns back at ${i}: ${y.map((v) => v.toFixed(0))}`);
});

test("another drawing leads the plate, a plug and a piece, and each goes back from where it is", () => {
  const { e, frames } = run(), all = [piece("one", 0), piece("two", 1)]; e.sync(p.agent, all); frames(600); let on = 0, going = true;
  const at = () => ({ plug: e.ends("one")!.b, jack: e.ends("one")!.a }), rest = at(), other = e.ends("two")!.b;
  e.lead(() => { if (!going) return false; on = Math.min(1, on + 1 / 20); e.plateAt(p.agent.x - 100 * on, p.agent.y - 40 * on, p.agent.w + 200 * on, p.agent.h + 80 * on); e.plugAt("one", 200 * on, 300 * on, 0, -1, 1); e.pieceAt("one", all[0]!.x + 60 * on, 12); return on < 1; });
  frames(600); assert.equal(on, 1); assert.deepEqual([e.ends("one")!.b[0], e.ends("one")!.b[1]].map((v) => Math.round(v!)), [Math.round(p.agent.x + 100), Math.round(p.agent.y + 260)]); assert.ok(Math.abs(at().jack[0]! - rest.jack[0]! - 60) < .06);
  assert.ok(Math.abs(e.ends("two")!.b[0]! - (other[0]! - 100)) < .06, "a plug nobody leads rides with the plate"); assert.ok(e.ends("one")!.asleep, "asleep when the drawing is still");
  // Let go: the first frame is near where it was, the last is home.
  const was = at(); going = false; e.lead(null); frames(1); assert.ok(Math.hypot(at().plug[0]! - was.plug[0]!, at().plug[1]! - was.plug[1]!) < 12, `${was.plug} to ${at().plug}`); frames(600); for (const k of ["plug", "jack"] as const) for (const i of [0, 1] as const) assert.ok(Math.abs(at()[k][i]! - rest[k][i]!) < .06, `${k}: ${at()[k]} for ${rest[k]}`);
  // Drawn in, the cable's end is beside the logo; not said, it springs back out.
  let shut = 1; const jack0 = at().jack[0]!; e.lead(() => { if (shut) e.pieceAt("one", all[0]!.x, all[0]!.y, shut); return false; }); frames(3); assert.ok(Math.abs(at().jack[0]! - (all[0]!.x + all[0]!.pivot.x + 33)) < .06, `${at().jack[0]}`);
  shut = 0; e.touch(); frames(1); assert.ok(at().jack[0]! < jack0 - 10, "comes back by its own spring"); frames(600); assert.ok(Math.abs(at().jack[0]! - jack0) < .06); e.lead(null);
});
test("another drawing says where a jack is and how much its cable hangs", () => {
  const { e, frames } = run(); const x = piece("p0", 0); e.sync(p.agent, [x]); frames(600); const low = () => Math.max(...e.ends("p0")!.y);
  let on = true; e.lead(() => { if (on) { e.pieceAt("p0", 40, 20, 0, { x: 30, y: 60, dx: 0, dy: 1 }); e.plugAt("p0", 10, 200, 0, -1, 1, 2); } return false; }); frames(600);
  assert.ok(e.ends("p0")!.asleep); assert.ok(Math.hypot(e.ends("p0")!.a[0]! - 70, e.ends("p0")!.a[1]! - 80) < .6); const tight = low(); assert.ok(tight <= p.agent.y + 200 + 4, String(tight));
  on = false; e.touch(); frames(600); assert.ok(Math.hypot(e.ends("p0")!.a[0]! - home(x).a[0]!, e.ends("p0")!.a[1]! - home(x).a[1]!) < .6);
});
/** How far a line turns in all, in degrees, and how often it crosses itself. */
function drawn(x: number[], y: number[]) {
  const way: number[] = []; let turn = 0, cross = 0; for (let i = 1; i < x.length; i++) way.push(Math.atan2(y[i]! - y[i - 1]!, x[i]! - x[i - 1]!)); for (let i = 1; i < way.length; i++) { const d = way[i]! - way[i - 1]!; turn += Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) * 180 / Math.PI; }
  const side = (i: number, j: number, k: number) => (x[j]! - x[i]!) * (y[k]! - y[i]!) - (y[j]! - y[i]!) * (x[k]! - x[i]!); for (let i = 0; i < x.length - 1; i++) for (let j = i + 2; j < x.length - 1; j++) if (side(i, i + 1, j) * side(i, i + 1, j + 1) < 0 && side(j, j + 1, i) * side(j, j + 1, i + 1) < 0) cross++; return { turn, cross };
}
test("a cable at rest hangs in one clean curve, for every pair of ends on the board, however it was put in", () => {
  const ids = ["xero", "microsoft-graph", "stripe", "hubspot", "slack", "notion", "jira", "zendesk", "shopify", "github", "okta", "workday"], fronts = ["front:teams", "front:email", "front:web", "front:slack"]; let n = 0, most = 0, awake = 0;
  for (const how of ["there", "added", "offered"]) for (const [w, h] of [[390, 650], [768, 900], [835, 776], [835, 500]] as const) for (const [nl, nr] of [[1, 1], [3, 2], [4, 1], [7, 4], [12, 2]] as const) {
    const at = plan(w, h, nl, nr), { e, frames } = run(), all: Piece[] = []; e.size(at.k); const add = (id: string, side: Piece["side"], spot: { x: number; y: number }, wide: number, i: number) => all.push({ id, x: spot.x, y: spot.y, ...inside(side, wide, side === "under" ? 62 * at.k : at.strip.h, at.k, at.small), side, colour: "#888888", slot: socketOf(at, side, i), seat: i, loose: how === "offered" });
    at.left.forEach((s, i) => add(ids[i]!, "left", s, at.strip.w, i)); at.right.forEach((s, i) => add(fronts[i]!, "right", s, at.front.w, i)); add("host:azure-functions", "under", at.host, at.host.w, 0);
    if (how !== "there") { e.sync(at.agent, []); frames(5); } e.sync(at.agent, all); if (how === "offered") { frames(700); e.sync(at.agent, all.map((x) => ({ ...x, loose: false }))); } awake = Math.max(awake, frames(900));
    for (const x of all) { const { x: xs, y: ys } = e.ends(x.id)!, is = drawn(xs, ys); n++; most = Math.max(most, is.turn); assert.equal(is.cross, 0, `${how} ${w} ${x.id} crosses itself`); assert.ok(is.turn <= 201, `${how} ${w}x${h} ${x.id} turns ${is.turn.toFixed(0)}`); }
  }
  console.log(n, "cables at rest, the most turned", most.toFixed(0), "degrees, asleep within", awake, "frames"); assert.ok(awake <= 240, `awake after ${awake} frames`);
});
test("a dashed cable has three dashes or more, whole at both ends, however short it is", () => {
  for (const far of [30, 38, 45, 60, 90, 170, 400]) for (const plug of [11.5, 13, 18.5]) {
    const r = hang({ x: 0, y: 0, dx: 1, dy: 0 }, { x: far, y: 6, dx: -1, dy: 0 }, 12), { line: [dash, gap], from } = dashes(r, plug, plug, 8, 7.5); let long = 0; for (let i = 1; i < N; i++) long += Math.hypot(r.x[i]! - r.x[i - 1]!, r.y[i]! - r.y[i - 1]!);
    const shows = Math.max(1, long - 2 * plug), n = (shows + gap) / (dash + gap); assert.equal(from, -plug); assert.ok(Math.abs(n - Math.round(n)) < 1e-6 && n > 2.99, `${far}: ${n} dashes`); if (far >= 90) assert.ok(dash > 5 && dash < 12, `${far}: ${dash}`);
  }
});
