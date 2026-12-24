import assert from "node:assert/strict";
import test from "node:test";
import { path } from "../../src/path/index.ts";
import { CASES } from "../../test/path/agents.ts";

// The board's own engine and the panel together, run by hand.
let next: ((t: number) => void) | null = null, now = 0; const nothing = () => new Proxy({}, { get: (_, k) => k === "canvas" ? {} : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
Object.assign(globalThis, { devicePixelRatio: 2, innerWidth: 1440, innerHeight: 900, Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} }, requestAnimationFrame: (f: (t: number) => void) => { next = f; return 1; }, cancelAnimationFrame: () => { next = null; } });
const { engine } = await import("../src/data/ui.ts"), { lead, place, plate } = await import("../src/path/stage.ts"), { faceOf } = await import("../src/path/face.ts"), { plan } = await import("../src/board/plan.ts");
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
