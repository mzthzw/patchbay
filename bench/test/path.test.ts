import assert from "node:assert/strict";
import test from "node:test";
import { layout, path } from "../../src/path/index.ts";
import { CASES, large } from "../../test/path/agents.ts";
import { faceOf } from "../src/path/face.ts";
import { room } from "../src/path/labels.ts";
import { Scene } from "../src/path/scene.ts";
import { spread } from "../src/path/stage.ts";

const known = (c: (typeof CASES)[number]) => ({ ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) });
const SHUT = { x: 900, y: 80, w: 300, h: 430 }, WIDE = { x: 18, y: 100, w: 1404, h: 560 };
/** A canvas that draws nothing and minds every number it is given. */
function pen(bad: string[], count: { n: number }) { return new Proxy({}, { get: (_, k) => (...a: unknown[]) => { count.n++; if (a.some((x) => typeof x === "number" && !Number.isFinite(x))) bad.push(String(k)); return k === "createLinearGradient" ? { addColorStop() {} } : undefined; }, set: () => true }); }
Object.assign(globalThis, { Path2D: class {}, devicePixelRatio: 2 });
function scene(p: ReturnType<typeof path>, bad: string[] = [], count = { n: 0 }) { const s = new Scene(), at = pen(bad, count); s.attach({ getContext: () => at, width: 0, height: 0, style: {} } as unknown as HTMLCanvasElement); s.rooms(SHUT, WIDE); s.setPath(p); return s; }
const run = (s: Scene, most = 600) => { let n = 0; while (s.frame(1 / 60) && n < most) n++; return n; };

test("on the face every platform has its plug at a step that uses it, and nothing is outside or on top of another", () => {
  for (const c of CASES) for (const [w, h, k] of [[300, 430, 1.2], [170, 330, 1], [450, 600, 1.5]] as const) {
    const p = path(c.b, known(c)), platforms = c.b.platforms.map((x) => x.alias ?? x.id), f = faceOf(p, { w, h, k, platforms, fronts: c.b.fronts.map((x) => x.id), host: "docker" }); assert.ok(f.rows.length > 0, c.b.name);
    for (const x of platforms) { const at = f.plugs.get(x); assert.ok(at && at.y > 40 * k && at.y < h - 10 * k, `${c.b.name}: ${x} at ${at?.y} of ${h}`); }
    const left = [...f.plugs.values()].filter((x) => x.side === "left").map((x) => x.y).sort((a, b) => a - b); for (let i = 1; i < left.length; i++) assert.ok(left[i]! - left[i - 1]! >= 9 * k, `${c.b.name} ${w}: plugs ${left[i]! - left[i - 1]!} apart`); for (let i = 1; i < f.rows.length; i++) assert.ok(f.rows[i]!.y - f.rows[i - 1]!.y >= 17 * k, `${c.b.name} ${w}: rows ${f.rows[i]!.y - f.rows[i - 1]!.y} apart`);
    for (const s of p.stations) assert.ok(f.home.has(s.id), s.id);
  }
});
test("it opens, is turned round half way, unfolds and folds, and comes to rest", () => {
  for (const c of CASES) { const bad: string[] = [], p = path(c.b, known(c)), s = scene(p, bad); s.setFace(faceOf(p, { w: 300, h: 430, k: 1.2, platforms: c.b.platforms.map((x) => x.id), fronts: [], host: "docker" })); s.fit(true); run(s); assert.deepEqual(s.rect(), { x: 900, y: 80, w: 300, h: 430 });
    s.t.to = 1; for (let i = 0; i < 9; i++) s.frame(1 / 60); const w = s.rect().w; assert.ok(w > 320 && w < 1380, `${w}`); s.t.to = 0; s.frame(1 / 240); assert.ok(Math.abs(s.rect().w - w) < 40, "it does not jump"); s.t.to = 1; const n = run(s); assert.ok(n < 120, `${c.b.name} moved for ${n} frames`); assert.deepEqual(s.rect(), WIDE);
    s.all(true); s.frame(1 / 60); s.all(false); run(s); for (const x of p.stations) if (s.has(x.id)) { s.fold(x.id); s.frame(1 / 60); } assert.ok(run(s) < 200); assert.deepEqual([...new Set(bad)], [], c.b.name); }
});
test("what is under the pointer stays there, coming nearer and unfolding", () => {
  const c = CASES.find((x) => x.b.name === "harbour-berths")!, s = scene(path(c.b, known(c))); s.t.x = s.t.to = 1; run(s); const was = s.under(700, 300); s.near(1.8, 700, 300); for (let i = 0; i < 4; i++) s.frame(1 / 60); const mid = s.under(700, 300); assert.ok(Math.hypot(mid[0] - was[0], mid[1] - was[1]) < .01); run(s);
  const id = s.plan!.placed.find((q) => q.folded || q.ground)!.id, at = s.where(id)!; s.fold(id); for (let i = 0; i < 5; i++) { s.frame(1 / 60); const now = s.where(id)!; assert.ok(Math.hypot(now[0] - at[0], now[1] - at[1]) < .5, `${id} moved by ${Math.hypot(now[0] - at[0], now[1] - at[1])}`); }
});
test("from far there are fewer words and never smaller ones; those that stand do not touch", () => { const all = Array.from({ length: 40 }, (_, i) => ({ rank: i % 7, box: { x: i * 30, y: 0, w: 90, h: 17 } })), on = room(all, []); assert.ok(on.filter(Boolean).length > 9); const here = all.filter((_, i) => on[i]); for (const a of here) for (const b of here) if (a !== b) assert.ok(a.box.x + 90 <= b.box.x || b.box.x + 90 <= a.box.x); });
test("200 stations: a frame of moving it about costs little", () => {
  const p = path(large(200), {}), count = { n: 0 }, s = scene(p, [], count); s.t.x = s.t.to = 1; s.all(true); run(s); for (const z of [.12, .5, 1]) { s.look(layout(p).w / 3, 200, z, true); run(s); const t = performance.now(); count.n = 0; for (let i = 0; i < 60; i++) { s.pan(i % 2 ? 9 : -9, 0); s.frame(1 / 60); } console.log(`near ${z}: ${((performance.now() - t) / 60).toFixed(2)} ms and ${Math.round(count.n / 60)} strokes a frame, without the drawing itself`); assert.ok((performance.now() - t) / 60 < 8); }
});
test("pieces along the row keep their order and never stand on each other", () => { const x = spread([500, 510, 520, 900], [100, 100, 100, 100], 0, 1000); for (let i = 1; i < 4; i++) assert.ok(x[i]! - x[i - 1]! >= 114); assert.ok(x[3]! + 100 <= 1000); });
test("however far away, a reason stands whole or not at all, and at rest every word stands", () => {
  for (const c of CASES) { const s = scene(path(c.b, known(c))); s.calm = true; s.t.x = s.t.to = 1; s.fit(true); run(s); const all = () => (s as unknown as { labels: { kind: string; text: string; lines: string[]; to: number }[] }).labels;
    s.look(200, 200, 1, true); run(s); assert.ok(all().every((x) => x.to === 1), c.b.name);
    for (const z of [.85, .7, .5, .35]) { s.look(200, 200, z, true); run(s); for (const x of all()) if (x.to && x.kind !== "title") assert.ok(!x.lines.at(-1)!.endsWith("…") || x.text.endsWith("…"), `${c.b.name} at ${z}: ${x.lines}`); } }
});
test("made to its size: as high as what it shows, and no higher than it may be", () => {
  for (const c of CASES) { const s = scene(path(c.b, known(c))); s.most = 450; s.rooms(WIDE, { ...WIDE, h: 450 }); s.setPath(path(c.b, known(c))); const h = s.tall(); assert.ok(h > 100 && h <= 450, `${c.b.name}: ${h}`); s.rooms(WIDE, { ...WIDE, h }); assert.equal(s.tall(), h, "it stays"); }
});
