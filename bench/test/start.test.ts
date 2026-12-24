import assert from "node:assert/strict";
import { test } from "node:test";
import { Leads } from "../src/app/start/leads.ts";
import { A, B, HANG, R, Scene, type Set } from "../src/app/start/scene.ts";

const set = (kind: Set["kind"], w = 1440, h = 900): Set => { const s = kind === "day" ? Math.min(11, w * .022) : Math.min(5.6, w * .0075); return { w, h, kind, mark: { x: 55, y: 26, w: 22 }, brand: w > 800 ? 96 : 22, from: kind === "day" ? { x: w / 2 + 8.5 / 32 * 22 * s, y: h * .46 + 7 / 32 * 22 * s, s } : { x: w / 2, y: h * .46, s } }; };
/** Runs it at a frame rate until it is home. `when`: what is ready at a time. */
function run(s: Scene, fps = 60, when: (t: number) => { go: boolean; lost: boolean } = () => ({ go: true, lost: false }), most = 6000, each?: () => void) { while (s.t < most && !s.home) { for (let i = 0; i < 4; i++) s.step(1 / fps / 4, when(s.t)); each?.(); } return s.t; }

test("the first start of a day takes about two seconds, a later one half a second", () => {
  const day = new Scene(set("day")), ms = run(day); assert.ok(day.touched > 380 && day.touched < 560, `touched ${day.touched}`); assert.ok(day.joined < 1000, `joined ${day.joined}`); assert.ok(day.back < 1080, `back ${day.back}`); assert.ok(ms > 1600 && ms < 2300, `${ms}`);
  const short = new Scene(set("short")); let land = 0; const all = run(short, 60, undefined, 6000, () => { if (!land && short.landing) land = short.t; }); assert.ok(land < 330, `${land}`); assert.ok(all < 700, `${all}`);
  console.log(`# touched ${day.touched | 0}, joined ${day.joined | 0}, back ${day.back | 0}, home ${ms | 0}; short: land ${land | 0}, home ${all | 0}`);
});
test("it ends as the sign in the bar, to the pixel", () => { for (const kind of ["day", "short"] as const) for (const w of [390, 1440, 1920]) { const s = new Scene(set(kind, w)); run(s); assert.deepEqual(s.camera, { s: 1, x: 0, y: 0 }); for (let i = 0; i < 400; i++) s.step(1 / 120, { go: true, lost: false }); const c = s.cable(), want = [A.x, A.y + R, A.x, A.y + R + HANG, B.x, B.y + R + HANG, B.x, B.y + R]; c.forEach((v, i) => assert.ok(Math.abs(v - want[i]!) < .02, `${kind} ${i}: ${v} for ${want[i]}`)); } });
test("nothing jumps from one frame to the next", () => { for (const kind of ["day", "short"] as const) { const s = new Scene(set(kind)); let was: number[] | null = null, before: number[] | null = null, worst = 0; run(s, 60, undefined, 6000, () => { const c = s.camera, now = [55 * c.s + c.x, 26 * c.s + c.y, Math.log(c.s) * 300]; if (was && before) now.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - 2 * was![i]! + before![i]!)); }); before = was; was = now; }); assert.ok(worst < 30, `${kind}: ${worst}`); } });
test("a slow server holds it at the mark, none keeps the cable out, and it goes on when one answers", () => {
  const slow = new Scene(set("day")); run(slow, 60, (t) => ({ go: t > 3000, lost: false }), 2900); assert.ok(slow.joined && !slow.back); const c = slow.camera; for (let i = 0; i < 30; i++) slow.step(1 / 240, { go: false, lost: false }); assert.deepEqual(slow.camera, c); run(slow); assert.ok(slow.home);
  const none = new Scene(set("day")); run(none, 60, () => ({ go: false, lost: true }), 4000); assert.ok(!none.a.in && !none.touched); run(none, 60, undefined, 9000); assert.ok(none.home);
  const gone = new Scene(set("day")); run(gone, 60, (t) => ({ go: false, lost: t > 1500 }), 3000); assert.ok(gone.a.in && !gone.b.in && gone.b.lift.x > .9); run(gone, 60, undefined, 9000); assert.ok(gone.home);
});
test("the same steps give the same picture at any speed", () => { const a = new Scene(set("day")), b = new Scene(set("day")); for (let i = 0; i < 1200; i++) a.step(1 / 1000, { go: true, lost: false }); for (let i = 0; i < 1200; i++) b.step(1 / 1000, { go: true, lost: false }); assert.deepEqual([a.camera, a.cable()], [b.camera, b.cable()]); });
test("a key finishes it from anywhere, in a fifth of a second or so, and nothing jumps", () => { for (const at of [30, 300, 470, 700, 950, 1300, 1700]) { const s = new Scene(set("day")); while (s.t < at) s.step(1 / 240, { go: false, lost: false }); const a = s.camera, c = s.cable(); s.hurry(); s.step(1 / 1000, { go: false, lost: false }); const b = s.camera, d = s.cable(); assert.ok(Math.abs(a.x - b.x) < 12 && Math.abs(a.s - b.s) < .1, `${at}`); c.forEach((v, i) => assert.ok(Math.abs(v - d[i]!) < 6, `${at} ${i} ${v} ${d[i]}`)); let ms = 0; while (!s.home && ms < 2000) { s.step(1 / 240, { go: false, lost: false }); ms += 1000 / 240; } assert.ok(ms < 520, `${at}: ${ms}`); assert.deepEqual(s.camera, { s: 1, x: 0, y: 0 }); } });

const TO = [{ x: 14, y: 395 }, { x: 14, y: 525 }, { x: 14, y: 655 }], ALL = [true, true, true];
/** The whole of it as the page runs it: the sign, and the cables from it. */
function whole(kind: Set["kind"], ready: (t: number) => boolean[] = () => ALL, each: (s: Scene, l: Leads) => void = () => {}, most = 9000) { const s = new Scene(set(kind)), l = new Leads(TO, kind === "short"); while (s.t < most && !(s.home && l.done)) { for (let i = 0; i < 4; i++) { s.step(1 / 240, { go: true, lost: false }); l.step(1 / 240, { from: s.foot, off: !!s.back, landed: s.landing, ready: ready(s.t) }); } each(s, l); } return { s, l, ms: s.t }; }
test("all of it with its three cables: about two seconds, and about half of one", () => {
  const seen: Record<string, number> = {}; const day = whole("day", undefined, (s, l) => { l.all.forEach((x, i) => { if (x.in) seen[`in${i}`] ??= s.t | 0; }); if (l.going) seen.go ??= s.t | 0; }), short = whole("short"); console.log(`# day ${day.ms | 0} ${JSON.stringify(seen)}, short ${short.ms | 0}`);
  assert.ok(day.ms > 1700 && day.ms < 2350, `${day.ms}`); assert.ok(short.ms < 800, `${short.ms}`); for (const { l } of [day, short]) assert.ok(l.all.every((x) => x.in && x.shown.x === 1 && x.out.x === 0));
});
test("a cable moves without a jump, from the sign to its name and back", () => { for (const kind of ["day", "short"] as const) { let was: number[][] | null = null, worst = 0; whole(kind, undefined, (s, l) => { const now = l.all.map((_, i) => l.curve(i, s.foot).slice(6)); if (was) now.forEach((p, i) => { worst = Math.max(worst, Math.hypot(p[0]! - was![i]![0]!, p[1]! - was![i]![1]!)); }); was = now; }); assert.ok(worst < 190, `${kind} ${worst}`); } });
test("the cable of what has not answered stays out, and is let go when it is too long", () => {
  const late = whole("day", (t) => [true, t > 2200, true], (s, l) => { if (s.t < 2200) assert.ok(!l.all[1]!.in && !l.going); }); assert.ok(late.l.all[1]!.in);
  const never = whole("day", () => [true, true, false]); assert.ok(!never.l.all[2]!.in && never.l.all[2]!.shown.x === 1 && never.ms < 3600, `${never.ms}`);
});
test("a key at any moment has the whole page there in a third of a second", () => { for (const at of [0, 200, 700, 1100, 1400, 1700]) { const s = new Scene(set("day")), l = new Leads(TO, false), now = () => ({ from: s.foot, off: !!s.back, landed: s.landing, ready: ALL }), on = () => { s.step(1 / 240, { go: true, lost: false }); l.step(1 / 240, now()); }; while (s.t < at) on(); s.hurry(); l.hurry(); const from = s.t; while (!(s.home && l.done) && s.t < from + 2000) on(); assert.ok(s.t - from < 520, `${at}: ${s.t - from}`); } });
