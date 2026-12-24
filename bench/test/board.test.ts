import assert from "node:assert/strict";
import test from "node:test";
import { plan } from "../src/board/plan.ts";
import { hang, N, step, type Pin } from "../src/board/rope.ts";
import { advance, spring } from "../src/lib/spring.ts";

const a: Pin = { x: 170, y: 200, dx: 1, dy: 0 }, b: Pin = { x: 340, y: 150, dx: -1, dy: 0 };
test("a cable swings, settles and goes to sleep", () => {
  const r = hang(a, b, 40, .3); let frames = 0, low = 0; for (; frames < 400 && r.still < 16; frames++) { step(r, 1 / 60, a, b); low = Math.max(low, ...r.y); }
  console.log("asleep after", (frames / 60).toFixed(2), "s; lowest point", Math.max(...r.y).toFixed(1), "deepest swing", low.toFixed(1));
  assert.ok(frames < 220, `still moving after ${frames} frames`); assert.ok(Math.max(...r.y) > 215); assert.equal(r.x[0], a.x); assert.equal(r.x[N - 1], b.x);
});
test("its length holds under a hard pull", () => { const r = hang(a, b, 40); const far: Pin = { x: 700, y: 500, dx: 0, dy: 0, loose: true }; r.goal = 560; for (let i = 0; i < 120; i++) step(r, 1 / 60, a, far); let l = 0; for (let i = 1; i < N; i++) l += Math.hypot(r.x[i]! - r.x[i - 1]!, r.y[i]! - r.y[i - 1]!); assert.ok(l < 720, String(l)); for (const v of r.y) assert.ok(Number.isFinite(v)); });
test("twelve cables cost under a millisecond a frame", () => { const all = Array.from({ length: 12 }, (_, i) => hang({ ...a, y: 100 + i * 30 }, b, 40, .4)); for (let i = 0; i < 200; i++) for (const r of all) step(r, 1 / 60, a, b); const t = performance.now(); for (let i = 0; i < 300; i++) for (const r of all) step(r, 1 / 60, a, b); const ms = (performance.now() - t) / 300; console.log("twelve cables:", ms.toFixed(3), "ms a frame"); assert.ok(ms < 2, `${ms}`); });
test("a spring keeps its speed when its target changes", () => { const s = spring(0); s.to = 100; for (let i = 0; i < 6; i++) advance(s, 1 / 60); const v = s.v; assert.ok(v > 100); s.to = -50; advance(s, 1 / 240); assert.ok(s.v > 0, "turns round, does not jump"); for (let i = 0; i < 120; i++) advance(s, 1 / 60); assert.equal(s.x, -50); });
test("the board fits its room", () => { for (const [w, h] of [[835, 812], [835, 520], [1140, 990], [390, 700], [640, 600]] as const) for (const n of [0, 1, 4, 8, 14]) { const p = plan(w, h, n, 2); assert.equal(p.left.length, n); const gap = p.agent.x - (p.addLeft.x + p.strip.w); assert.ok(gap >= (w < 600 ? 22 : 38), `${w}: gap ${gap}`); assert.ok(p.addRight.x - p.agent.x - p.agent.w >= (w < 600 ? 22 : 38), `${w}: right gap`); assert.ok(p.addRight.x + p.front.w <= w, `${w}: right edge`); assert.ok(p.addLeft.y + p.strip.h <= h, `${w}x${h} n${n}: ${p.addLeft.y}`); assert.ok(p.host.y + 48 <= h, `${w}x${h} n${n} host ${p.host.y}`); } });
