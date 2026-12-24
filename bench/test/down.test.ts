import assert from "node:assert/strict";
import test from "node:test";
import { both, folds, graph, path, planned, type Path } from "../../src/path/index.ts";
import { CASES, large } from "../../test/path/agents.ts";

// The picture on a phone: from top to bottom, every other way folded at the step it leaves from.
const nothing = () => new Proxy({}, { get: (_, k) => k === "canvas" ? {} : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
Object.assign(globalThis, { devicePixelRatio: 2, Path2D: class { moveTo() {} lineTo() {} } });
const { Scene } = await import("../src/path/scene.ts"), { Player } = await import("../src/path/player.ts"), { first } = await import("../src/path/playing.ts");
const ROOM = { x: 0, y: 0, w: 372, h: 520 }, known = (c: typeof CASES[number]) => ({ ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }), all = CASES.map((c) => ({ c, p: path(c.b, known(c)) }));
const phone = (p: Path) => { const s = new Scene(); s.attach({ getContext: nothing, width: 0, height: 0, style: {} } as unknown as HTMLCanvasElement); s.band = 0; s.t.x = s.t.to = 1; s.rooms(ROOM, ROOM); s.setPath(p); return s; }, rest = (s: InstanceType<typeof Scene>) => { let n = 0; while (s.frame(1 / 60) && n < 2000) n++; assert.ok(n < 2000, "comes to rest"); };
const ways = (s: InstanceType<typeof Scene>) => s.plan!.placed.flatMap((q) => q.outs.filter((o) => o.way).map((o) => ({ q, o }))), spot = (s: InstanceType<typeof Scene>, x: number, y: number) => { const { x: a, y: b, z } = s.pose; return [a + x * z, b + y * z] as const; };

test("a way is unfolded where its reason stands, and folded again there, the step staying under the finger", () => {
  let seen = 0; for (const { c, p } of all) {
    const s = phone(p); rest(s); const lead = ways(s).find(({ q, o }) => !o.opened && `way:${o.line.id}` === o.way && folds(p).get(o.line.to)?.from === q.id); if (!lead) continue; seen++; const { q, o } = lead; s.show(q.id); rest(s);
    const at = s.pick(...spot(s, o.words.x + 6, o.words.y - 4)); assert.deepEqual(at, { line: o.line.id, way: o.way, by: q.id }, c.b.name); const before = s.where(q.id)!, n = s.plan!.placed.length; s.turn(at!.way!, at!.by!); rest(s);
    assert.ok(s.plan!.by.has(o.line.to), `${c.b.name}: what it leads to is there`); assert.ok(s.plan!.placed.length > n); const after = s.where(q.id)!; assert.ok(Math.abs(before[1] - after[1]) < 1.5, `${c.b.name}: ${before} ${after}`); assert.ok(s.plan!.by.get(q.id)!.outs.some((x) => x.way === o.way && x.opened));
    s.turn(at!.way!, at!.by!); rest(s); assert.equal(s.plan!.placed.length, n, c.b.name);
  } assert.ok(seen > 12, `${seen}`);
});
test("every way out that can be pressed leads to where it says, from whichever step it is pressed", () => {
  for (const { c, p } of all) for (const { q, o } of ways(phone(p))) { const s = phone(p); s.turn(o.way!, q.id); rest(s); const id = o.line.to; assert.ok(s.open.has(o.way!) , `${c.b.name}: ${o.way}`); assert.ok([...s.plan!.ways].some(([x, f]) => f.ways.at(-1) === o.way && s.plan!.by.has(x)), `${c.b.name}: ${id}`); }
});
test("whatever is asked for is unfolded for it and comes into view", () => {
  for (const { c, p } of all) { const s = phone(p); for (const x of p.stations.filter((x) => !(x.kind === "end" && !s.plan!.by.has(x.id) && !folds(p).has(x.id)))) { s.bring(x.id); if (!s.plan!.by.has(x.id)) { assert.equal(x.kind, "end", `${c.b.name}: ${x.id}`); continue; } rest(s); const [a, b] = s.where(x.id)!; assert.ok(a > 0 && a < ROOM.w && b > 0 && b < ROOM.h, `${c.b.name}: ${x.id} at ${a},${b}`); } }
});
test("it moves up and down only, until it is brought nearer", () => {
  const s = phone(all.find(({ p }) => p.stations.length > 20)!.p); rest(s); const { x } = s.pose; s.pan(-90, -200); rest(s); assert.equal(s.pose.x, x); assert.ok(s.pose.y < -150); s.fling(900, 400); rest(s); assert.equal(s.pose.x, x); s.near(2, 100, 100); rest(s); s.pan(-60, 0); assert.notEqual(s.pose.x, x);
});
test("a case is played down the line with the signal in sight all the way, and what it goes through unfolded", () => {
  for (const { c, p } of all) {
    const t = first(p, c.b, known(c)) ?? c.b.tests[0]; if (!t) continue; const q = planned(p, t), s = phone(p), pl = new Player(s); rest(s); pl.load(q); const g = graph(p);
    for (const b of q.beats) if (!s.plan!.by.has(b.station)) assert.equal(g.by.get(b.station)?.kind, "end", `${c.b.name}: ${b.station} is not there`);
    for (let n = 0, stood = 0; n < 6000 && !pl.shown.get().end; n++) { s.frame(1 / 60); if (pl.shown.get().waiting) pl.play(); const k = s.trail?.here, at = k && s.trail!.share >= 1 ? s.where(k) : null; stood = at ? stood + 1 : 0; if (at && stood > 14) assert.ok(at[1] > -30 && at[1] < ROOM.h + 30 && at[0] > 0 && at[0] < ROOM.w, `${c.b.name}: ${k} at ${at} in frame ${n}`); } assert.ok(pl.shown.get().end, c.b.name);
  }
});
test("in two versions, what is different in a folded way is told at the step it leaves from", () => {
  const c = all.find(({ p }) => [...folds(p).values()].some((f) => f.ways.length))!, [id, f] = [...folds(c.p)].find(([, x]) => x.ways.length)!, now: Path = { ...c.p, stations: c.p.stations.map((x) => x.id === id ? { ...x, title: "Something else" } : x) }, two = both(c.p, now), s = phone(c.p); assert.ok(two.stations[id]); s.over = two; s.setPath(two.path);
  assert.equal((s as unknown as { news: Map<string, string> }).news.get(folds(two.path).get(id)!.from), "changed", f.from);
});
test("two hundred steps are arranged for a phone in time", () => { const p = path(large(200)), t0 = performance.now(); folds(p); const a = performance.now() - t0, s = phone(p), t1 = performance.now(); s.all(true); const b = performance.now() - t1; console.log(`folds ${a.toFixed(0)} ms, all of it ${b.toFixed(0)} ms, ${s.plan!.placed.length} places`); assert.ok(a < 1500 && b < 1500); });
