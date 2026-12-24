import assert from "node:assert/strict";
import test from "node:test";
import { path } from "../../src/path/index.ts";
import { CASES } from "../../test/path/agents.ts";

// The board's own engine and the panel together, run by hand.
let next: ((t: number) => void) | null = null, now = 0; const nothing = () => new Proxy({}, { get: (_, k) => k === "canvas" ? {} : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
Object.assign(globalThis, { devicePixelRatio: 2, innerWidth: 1440, innerHeight: 900, Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} }, requestAnimationFrame: (f: (t: number) => void) => { next = f; return 1; }, cancelAnimationFrame: () => { next = null; } });
const { engine } = await import("../src/data/ui.ts"), { lanes, lead, place, plate } = await import("../src/path/stage.ts"), { Scene } = await import("../src/path/scene.ts"), { faceOf } = await import("../src/path/face.ts"), { plan } = await import("../src/board/plan.ts");
const frames = (most: number) => { let n = 0; while (next && n < most) { const f = next; next = null; f(now += 1000 / 60); n++; } return n; }, canvas = () => ({ getContext: nothing, width: 0, height: 0, style: {} }) as unknown as HTMLCanvasElement;

const jackOf = (side: "left" | "right" | "under", w: number, h: number, k: number) => ({ x: side === "left" ? w - 9 * k : side === "right" ? 9 * k : w / 2, y: side === "under" ? 9 * k : h / 2 }), spot = (side: "left" | "right" | "under", w: number, h: number, k: number) => ({ w, h, name: 60, logo: side === "under" ? { x: 14 * k, y: 43 * k } : { x: (side === "left" ? 14 : 42) * k, y: h / 2 }, jack: jackOf(side, w, h, k) });
test("the panel opens with every cable in its jack at each frame, pieces above it in a row, and all goes back", () => {
  const c = CASES.find((x) => x.b.platforms.length === 3)!, ids = c.b.platforms.map((x) => x.id), p = plan(835, 756, ids.length, 1), all = path(c.b, {}), f = faceOf(all, { w: p.agent.w, h: p.agent.h, k: p.k, platforms: ids, fronts: ["teams"], host: "docker" });
  engine.attach(canvas()); plate.attach(canvas()); lead(); const piece = (id: string, side: "left" | "right" | "under", at: { x: number; y: number }, w: number) => ({ id, ...at, jack: { x: side === "left" ? w - 9 * p.k : side === "right" ? 9 * p.k : w / 2, y: side === "under" ? 9 * p.k : p.strip.h / 2 }, side, colour: "#13b5ea", pivot: { x: 14 * p.k, y: p.strip.h / 2 }, slot: f.plugs.get(id)!, seat: 0 });
  engine.sync(p.agent, [...ids.map((id, i) => piece(id, "left", p.left[i]!, p.strip.w)), piece("front:teams", "right", p.right[0]!, p.front.w), piece("host:docker", "under", p.host, p.host.w)]);
  plate.setPath(all); plate.setFace(f); plate.rooms({ ...p.agent }, { x: -587, y: 100, w: 1404, h: 540 }); place([...ids.map((id, i) => ({ key: id, side: "left" as const, ...p.left[i]!, ...spot("left", p.strip.w, p.strip.h, p.k) })), { key: "front:teams", side: "right", ...p.right[0]!, ...spot("right", p.front.w, p.strip.h, p.k) }, { key: "host:docker", side: "under", ...p.host, ...spot("under", p.host.w, 62 * p.k, p.k) }], p.k); plate.fit(true);
  assert.ok(frames(900) < 400); const end = (id: string) => engine.ends(id)!.b, at = (id: string) => [p.agent.x + f.plugs.get(id)!.x, p.agent.y + f.plugs.get(id)!.y], close = (a: number[], b: number[], by: number, says: string) => assert.ok(Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) < by, `${says}: ${a} for ${b}`);
  for (const id of [...ids, "front:teams", "host:docker"]) close(end(id), at(id), .2, `${id} shut`);
  plate.t.to = 1; plate.touch(); let was = ids.map(end); for (let i = 0; i < 40; i++) { frames(1); const is = ids.map(end); is.forEach((q, n) => assert.ok(Math.hypot(q[0]! - was[n]![0]!, q[1]! - was[n]![1]!) < 160, `${ids[n]} jumps in frame ${i}`)); was = is; const r = plate.rect(); for (const q of is) assert.ok(q[0]! > r.x - 60 && q[0]! < r.x + r.w + 60 && q[1]! > r.y - 60 && q[1]! < r.y + r.h + 60, `a plug is off the panel in frame ${i}`); }
  assert.ok(frames(900) < 500, "comes to rest"); for (const j of plate.jacks) close(end(j.key), [-587 + j.x, 100 + plate.band / 2], .5, `${j.key} open`);
  // Each hangs straight from its own piece, in the order the pieces stand, and none lies on the next one.
  { const x = plate.jacks.map((j) => j.x); assert.deepEqual(x, x.toSorted((a, b) => a - b)); for (const j of plate.jacks) { const e = engine.ends(j.key)!; assert.ok(Math.abs(e.a[0]! - e.b[0]!) < 1, `${j.key} hangs straight: ${e.a} to ${e.b}`); assert.ok(e.a[1]! < 100, `${j.key} hangs from above`); } }
  plate.t.to = 0; plate.touch(); assert.ok(frames(900) < 600, "comes to rest again"); for (const id of [...ids, "front:teams", "host:docker"]) close(end(id), at(id), .5, `${id} shut again`);
});

test("pieces go from their columns to the row with no logo over another, whichever way they are mixed", () => {
  let seed = 7; const some = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let round = 0; round < 60; round++) {
    const n = 2 + Math.floor(some() * 7), rights = 1 + Math.floor(some() * 2), order = Array.from({ length: n }, (_, i) => i).sort(() => some() - .5), all = [...Array.from({ length: n }, (_, i) => ({ x: 40, y: 160 + i * 62, at: 30 + order[i]! * 150 })), ...Array.from({ length: rights }, (_, i) => ({ x: 760, y: 160 + i * 62, at: 1240 + i * 120 }))].map((p) => ({ x: p.x, y: p.y, dx: p.at - 600 - p.x, dy: 24 - p.y })), ways = lanes(all, 31);
    for (let t = 0; t <= 1.0001; t += .01) { const at = all.map((p, i) => { const [x, y] = ways[i]!(t); return [p.x + p.dx * x, p.y + p.dy * y] as const; }); for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.max(Math.abs(at[i]![0] - at[j]![0]), Math.abs(at[i]![1] - at[j]![1])) >= 28, `round ${round}, ${order}: ${i} over ${j} at ${t.toFixed(2)}`); }
    for (const w of ways) { assert.deepEqual(w(0).map((v) => v + 0), [0, 0]); assert.ok(w(1).every((v) => Math.abs(v - 1) < 1e-9)); }
  }
});

test("a place that unfolds is shown only once it is clear of the others on their way", () => {
  for (const c of CASES.slice(0, 12)) {
    const s = new Scene(), all = path(c.b, {}), f = faceOf(all, { w: 230, h: 420, k: 1, platforms: c.b.platforms.map((x) => x.alias ?? x.id), fronts: [] }); s.attach(canvas()); s.setPath(all); s.setFace(f); s.rooms({ x: 200, y: 60, w: 230, h: 420 }, { x: -587, y: 100, w: 1404, h: 540 }); s.fit(true); s.t.to = 1; const rows = new Set(f.rows.map((r) => r.station)), in_ = s as unknown as { marks: Map<string, { to: [number, number]; r: number }>; at(p: [number, number], h: unknown): [number, number]; home(id: string): unknown; shown(id: string, e: number): number; radius(m: unknown, z: number): number };
    for (let i = 0; i < 200 && s.t.x < 1; i++) { s.frame(1 / 60); const e = s.t.x; if (e >= .8) break; const on = [...in_.marks].filter(([id]) => rows.has(id) || in_.shown(id, e) > .04).map(([id, m]) => ({ id, p: in_.at(m.to, in_.home(id)), r: in_.radius(m, s.zoom) })); for (const a of on) for (const b of on) if (a.id < b.id && !(rows.has(a.id) && rows.has(b.id))) assert.ok(Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) > a.r + b.r, `${c.b.name}: ${a.id} over ${b.id} at ${e.toFixed(2)}`); }
  }
});
test("a step taken out by hand says which gap it is over, and goes home from where it is let go", () => {
  const p = path(CASES.find((c) => c.b.name === "rental-returns")!.b, {}), s = new Scene(), r = { x: 0, y: 0, w: 1404, h: 540 }; s.attach(canvas()); s.t.x = s.t.to = 1; s.rooms(r, r); s.setPath(p); const rest = () => { let n = 0; while (s.frame(1 / 60) && n < 900) n++; return n; }; rest();
  const at = ["label", "back"].map((x) => p.stations.find((q) => q.at === `flows.return.steps.${x}`)!.id), [a, b] = at.map((id) => s.where(id)!) as [[number, number], [number, number]];
  s.raise(at[0]!, 4, 3); assert.equal(s.gap(at, at[0]!), 0); assert.equal(s.slot, null, "a small pull changes nothing"); s.raise(at[0]!, b[0] - a[0] + 60, b[1] - a[1]); assert.equal(s.gap(at, at[0]!), 2); assert.ok(s.slot); rest(); assert.equal(s.gap(at, at[0]!), 2, "it stays in the hand"); s.lower(); assert.equal(s.slot, null); assert.ok(rest() < 200); s.raise(at[0]!, 0, 0); assert.equal(s.gap(at, at[0]!), 0);
});
