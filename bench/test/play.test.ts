import assert from "node:assert/strict";
import test from "node:test";
import { path, planned } from "../../src/path/index.ts";
import { CASES } from "../../test/path/agents.ts";
import type { Beat } from "../../src/path/index.ts";
import { paths, ran } from "../dev/path/routes.ts";
import { answered, cut, Player } from "../src/path/player.ts";
import { fitted, first, named } from "../src/path/playing.ts";
import { came, changeable, read, told, typed, worded } from "../src/path/values.ts";
import type { Scene } from "../src/path/scene.ts";

const withAsk = CASES.flatMap((c) => { const p = path(c.b, { books: c.books, agents: c.agents } as never); return c.b.tests.map((t) => ({ b: c.b, p, t, q: planned(p, t) })); }), asked = withAsk.find((x) => x.q.beats.slice(0, -1).some((b) => x.p.stations.find((s) => s.id === b.station)?.kind === "ask"))!;
// Only what the player needs of a scene.
const scene = (p: typeof asked.p) => { const s = { path: p, trail: null as Scene["trail"], lead: null as Scene["lead"], byHand: () => {}, calm: false, followed: 0, long: () => 230, reveal() {}, ready(f: () => void) { f(); }, touch() {}, follow() { s.followed++; } }; return s; };
const frames = (s: ReturnType<typeof scene>, secs: number, dt = 1 / 60) => { for (let t = 0; t < secs; t += dt) s.lead?.(dt); };

test("a case is there to play, with a person on its way", () => { assert.ok(asked, "no case asks a person"); assert.ok(withAsk.every((x) => x.q.beats.length > 0)); });
test("time is cut by the length of the way and never stands still or runs back", () => {
  const s = cut(asked.q.beats, () => 230); assert.equal(s.length, asked.q.beats.length); s.forEach((q, i) => { assert.ok(q.stand > 0 && q.go >= 0 && q.go <= 1.5); if (i) assert.ok(Math.abs(q.from - (s[i - 1]!.from + s[i - 1]!.go + s[i - 1]!.stand)) < 1e-9); });
});
test("the signal goes on by itself, stops at the person, and goes on once answered", () => {
  const s = scene(asked.p), pl = new Player(s as unknown as Scene), got: string[] = [], at = asked.q.beats.findIndex((b) => asked.p.stations.find((x) => x.id === b.station)?.kind === "ask"); pl.reached = (b, how) => void got.push(`${how} ${b.station}`);
  pl.load(asked.q, { test: asked.t }); assert.equal(pl.shown.get().on, true); frames(s, 200); let now = pl.shown.get(); assert.deepEqual([now.waiting, now.on, now.i], [true, false, at]); const held = pl.at; frames(s, 3); assert.equal(pl.at, held, "nothing moves while it waits");
  for (let n = 0; n < 20 && !pl.shown.get().end; n++) { pl.play(); frames(s, 200); } now = pl.shown.get(); assert.ok(now.end && !now.on); assert.equal(now.i, asked.q.beats.length - 1);
  assert.deepEqual(got.filter((x) => x.startsWith("out ")).map((x) => x.slice(4)), asked.q.beats.map((b) => b.station), "every place is left once, in order");
});
test("a very long frame does not jump over a person", () => { const s = scene(asked.p), pl = new Player(s as unknown as Scene); pl.load(asked.q, {}); s.lead!(500); assert.equal(pl.shown.get().waiting, true); });
test("steps, ends and pulling stand it where they say, stopped", () => {
  const s = scene(asked.p), pl = new Player(s as unknown as Scene), last = asked.q.beats.length - 1; pl.load(asked.q, {}); pl.to(last); assert.deepEqual([pl.shown.get().i, pl.shown.get().on], [last, false]); pl.by(1); assert.equal(pl.shown.get().i, last); pl.by(-1); assert.equal(pl.shown.get().i, last - 1); pl.pull(0); assert.equal(pl.shown.get().i, 0); pl.pull(1); assert.equal(pl.shown.get().i, last);
  const seen: number[] = []; pl.moved = (x) => void seen.push(x); for (let x = 0; x <= 1; x += .01) pl.pull(x); assert.ok(seen.every((x, i) => x >= 0 && x <= 1 && (!i || x >= seen[i - 1]!)));
});
test("moved by hand, the picture stays where the hand put it until it is played again", () => { const s = scene(asked.p), pl = new Player(s as unknown as Scene); pl.load(asked.q, {}); s.byHand(); const n = s.followed; frames(s, .2); assert.equal(s.followed, n); pl.pause(); pl.play(); frames(s, .1); assert.ok(s.followed > n); });
test("without movement the signal stands at its place, and nothing drives it once it is over", () => { const s = scene(asked.p), pl = new Player(s as unknown as Scene); s.calm = true; pl.load(asked.q, {}); frames(s, .05); assert.equal(s.trail!.share, 1); pl.end(); assert.equal(s.lead, null); assert.equal(s.trail, null); });
test("another answer sends it another way", () => {
  const at = asked.q.beats.find((b) => asked.p.stations.find((x) => x.id === b.station)?.kind === "ask")!; for (const is of ["yes", "no", "nobody"] as const) { const b = planned(asked.p, asked.t, { station: at.station, answer: is }).beats.find((x) => x.station === at.station)!; assert.equal(answered(b), is); }
});
test("values are read as words, with where they came from", () => {
  assert.deepEqual(read({ invoice: { number: "INV-0042", due: "2026-11-03", lines: [{ amount: 1240.5 }] }, copies: [], tags: ["late", "second"], ok: true }, { number: "s1" }).map((v) => [v.path, v.says, v.from ?? null]), [["invoice.number", "INV-0042", "s1"], ["invoice.due", "3 Nov 2026", null], ["invoice.lines.0.amount", "1,240.5", null], ["copies", "none", null], ["tags", "late, second", null], ["ok", "yes", null]]);
  assert.equal(read([{ a: 1 }, { a: 2 }, { a: 3 }])[0]!.says, "3"); assert.equal(worded("2026-11-03T09:30:00Z"), "3 Nov 2026, 09:30"); assert.ok(worded("x".repeat(200)).length <= 44);
  assert.equal(typed("1,300", 5), 1300); assert.equal(typed("lots", 5), undefined); assert.equal(typed("no", true), false); assert.equal(typed(" ", "a"), undefined); for (const x of withAsk) for (const v of changeable(x.t)) assert.notEqual(typeof v.raw, "object");
});
test("each place is told in one line", () => { for (const { p, q } of withAsk) q.beats.forEach((_, i) => { const t = told(p, q.beats, i); assert.match(t, new RegExp(`^${i + 1} of ${q.beats.length}\\. `)); assert.doesNotMatch(t, /undefined|\[object/); }); });
test("steps that are gone from the agent are left out and counted", () => { const { p, q } = asked, odd: Beat = { ...q.beats[1]!, station: "gone" }, f = fitted(p, { ...q, beats: [q.beats[0]!, odd, ...q.beats.slice(1)] }); assert.equal(f.lost, q.lost + 1); assert.deepEqual(f.beats.map((b) => b.station), q.beats.map((b) => b.station)); });
test("with no tests there is still the usual way to play, and a new test never takes the name of another", () => {
  let some = 0; for (const c of CASES) { const known = { ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }, b = { ...c.b, tests: [] }, p = path(b, known), t = first(p, b, known); if (t) { some++; assert.ok(planned(p, t).beats.length > 1); } } assert.ok(some > CASES.length / 2, `only ${some} of ${CASES.length}`);
  const t = asked.t, n = named(t, asked.b); assert.notEqual(n.name, t.name); assert.ok(!asked.b.tests.some((x) => x.name === n.name));
});
test("the stand-in plays a test, tries it, and gives the try back", async () => {
  const w = { agents: new Map(), call: () => undefined, name: (x: string) => x }, go = paths(w as never), call = (method: string, at: string, body?: unknown) => new Promise<{ body: any; status: number }>((done) => { const u = new URL(`http://x${at}`); assert.ok(go({ path: u.pathname, q: u.searchParams, method, body, send: (b, status = 200) => done({ body: b, status }) })); });
  const made = asked.b.tests[0]!, name = "with-a-test"; w.agents.set(name, { blueprint: asked.b, revision: 1, changed: 0 }); const t = made.name, a = `/api/agents/${name}/path`; const p = await call("GET", `${a}/play?test=${encodeURIComponent(t)}`); assert.equal(p.body.planned, true); const r = await call("POST", `${a}/try`, { test: t }), q = await call("GET", `${a}/play?try=${r.body.run}`); assert.ok(!q.body.planned && q.body.beats.length === p.body.beats.length); assert.equal((await call("GET", `${a}/play?test=none`)).status, 404); assert.ok(ran(asked.q, "x", "y").beats.every((b, i, all) => !i || b.at >= all[i - 1]!.at));
});
test("at its end a case says what it answered and what it did elsewhere", () => {
  for (const { p, t, q } of withAsk) { const c = came(p, q, t); assert.ok(!/undefined|\[object/.test(c.says + c.what), c.says); }
  const { b, p, t } = withAsk.find((x) => x.b.name === "quote-chaser")!, yes = came(p, planned(p, t), t), no = came(p, planned(p, b.tests[1]!), b.tests[1]!); assert.match(yes.what, /Create quotes/); assert.equal(no.what, "");
  const said = { ...t, script: [{ say: "It is   on its way" }] }; assert.deepEqual(came(p, planned(p, said), said), { answer: true, says: "“It is on its way”", what: yes.what });
});
test("an answer that the case has is seen first, and it goes on after that", async () => {
  const s = scene(asked.p), p = new Player(s as never); p.load(asked.q, { test: asked.t }); frames(s, 60); assert.ok(p.shown.get().waiting); const { i } = p.shown.get(); p.answer(); assert.equal(p.shown.get().waiting, false); assert.equal(p.shown.get().on, false); await new Promise((go) => setTimeout(go, 20)); assert.ok(p.shown.get().on); assert.equal(p.shown.get().i, i); frames(s, 4); assert.ok(p.shown.get().i > i || p.shown.get().end);
  p.load(asked.q, { test: asked.t }); frames(s, 60); assert.ok(p.shown.get().waiting); p.answer(); p.stop(); await new Promise((go) => setTimeout(go, 20)); assert.equal(p.shown.get().on, false);
});
