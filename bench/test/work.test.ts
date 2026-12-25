import assert from "node:assert/strict";
import test from "node:test";
import { path, SIZE, unfolded } from "../../src/path/index.ts";
import { CASES, large } from "../../test/path/agents.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { Desk, lays, tallFor, works, type Answer, type Job, type Port } from "../src/path/work.ts";

// A worker that answers only when it is told to, with everything copied on the way as a real one does.
const nothing = () => new Proxy({}, { get: (_, k) => k === "canvas" ? {} : k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
let queue: (() => void)[] = [], jobs: Job["do"][] = [], broken = false; const flush = () => { while (queue.length) queue.shift()!(); };
class Beside { onmessage: ((e: { data: Answer }) => void) | null = null; onerror: (() => void) | null = null; private take = works(SIZE.font);
  postMessage(j: Job) { jobs.push(j.do); const k = structuredClone(j); queue.push(() => { if (broken) return void this.onerror?.(); const a = this.take(k); if (a) this.onmessage?.({ data: structuredClone(a) }); }); } terminate() {} }
Object.assign(globalThis, { Worker: Beside, devicePixelRatio: 1, Path2D: class { moveTo() {} lineTo() {} } });
const { Scene } = await import("../src/path/scene.ts"), { want, showing } = await import("../src/path/data.ts"), canvas = () => ({ getContext: nothing, width: 0, height: 0, style: {} }) as unknown as HTMLCanvasElement;
const asks = (b: Blueprint, known = {}) => { const got: (ReturnType<typeof path> | null)[] = []; want(b, known, (p) => void got.push(p)); return got; }, WIDE = { x: 0, y: 0, w: 1404, h: 540 }, SHUT = { x: 0, y: 0, w: 230, h: 420 };

test("while the worker is still starting nothing waits for it, and what was made goes to it after", async () => {
  const b = { ...CASES[2]!.b, title: "The first" }, got = asks(b); await null; await null; assert.equal(got[0]?.title, "The first"); assert.deepEqual(jobs.slice(0, 2), ["hello", "letters"]); const s = new Scene(); s.attach(canvas()); s.t.x = s.t.to = 1; s.rooms(WIDE, WIDE); s.setPath(got[0]!); assert.ok(s.plan!.w, "drawn at once");
  flush(); jobs = []; s.rooms(WIDE, { ...WIDE, w: 900 }); assert.deepEqual(jobs, ["lay"], "from now on beside the page"); flush(); assert.ok(s.plan!.w);
});
test("a path made beside the page is the one made in it, and comes arranged for the scene that shows it", () => {
  const s = new Scene(); s.attach(canvas()); s.rooms(SHUT, WIDE); showing.add(s);
  for (const c of CASES.slice(0, 10)) { const got = asks(c.b); assert.equal(got.length, 0); flush(); assert.deepEqual(got[0], JSON.parse(JSON.stringify(path(c.b, {})))); jobs = []; s.setPath(got[0]!); assert.ok(s.plan && !queue.length, `${c.b.name}: it was arranged already`); assert.ok(s.plan!.placed.length); }
  showing.delete(s);
});
test("a newer change takes the place of an older one, whatever comes back first", () => {
  const b = CASES[1]!.b, all = [1, 2, 3, 4].map((n) => ({ ...b, title: `Version ${n}` })), known = {}; jobs = []; const got = all.map((x) => asks(x, known)); flush();
  assert.deepEqual(got.map((g) => g.at(-1)?.title ?? null), [null, null, null, "Version 4"]); assert.equal(jobs.filter((j) => j === "make").length, 2, "those in between are never made");
});
test("folding and sizing wait for the answer with the picture as it was, and only the newest counts", () => {
  const s = new Scene(), b = CASES.map((c) => c.b).find((x) => { const p = path(x, {}), on = unfolded(p); return p.stations.some((y) => y.in && !on.has(y.in)); })!, got = asks({ ...b, title: "Once more" }); s.attach(canvas()); s.t.x = s.t.to = 1; flush(); s.setPath(got[0]!); s.rooms(WIDE, WIDE); assert.equal(s.plan, null, "nothing is drawn in the wrong room"); for (let i = 0; i < 3; i++) s.frame(1 / 60); flush(); assert.ok(s.plan!.w);
  const was = s.plan, box = got[0]!.stations.find((x) => got[0]!.stations.some((y) => y.in === x.id) && !s.open.has(x.id))!; let told = 0; s.fold(box.id); s.ready(() => told++); assert.equal(s.plan, was); assert.equal(told, 0); s.rooms(WIDE, { ...WIDE, w: 900 }); s.frame(1 / 60); flush(); assert.notEqual(s.plan, was); assert.equal(told, 1); assert.ok(s.open.has(box.id));
  const same = new Scene(); same.attach(canvas()); same.t.x = same.t.to = 1; same.rooms(WIDE, { ...WIDE, w: 900 }); same.setPath(got[0]!); flush(); same.fold(box.id); flush(); assert.deepEqual(s.plan!.placed.map((q) => q.id), same.plan!.placed.map((q) => q.id));
});
test("one question at a time for each matter", () => {
  const sent: Job[] = [], port: Port = { post: (j) => void sent.push(j), got: () => {} }, d = new Desk(port), seen: string[] = [], hello = sent.length, room = { open: [], w: 1, h: 1, flat: false }; for (const n of ["a", "b", "c"]) d.ask("x", { do: "lay", as: 1, room }, () => void seen.push(n)); d.ask("y", { do: "lay", as: 1, room }, () => void seen.push("y"));
  assert.equal(sent.length - hello, 2); port.got({ id: 1 }); assert.deepEqual(seen, []); assert.equal(sent.length - hello, 3); port.got({ id: 4 }); port.got({ id: 3 }); assert.deepEqual(seen, ["y", "c"]);
});
test("a worker that fails leaves nothing undone", () => {
  const got = asks({ ...large(30), title: "Without help" }); broken = true; flush(); assert.equal(got[0]?.title, "Without help"); const s = new Scene(); s.attach(canvas()); s.rooms(SHUT, WIDE); s.setPath(got[0]!); assert.ok(s.plan!.w);
});
test("two versions over each other are arranged beside the page, and what is folded says that something in it is different", async () => {
  const { both } = await import("../../src/path/index.ts"), { made } = await import("../src/path/data.ts"), a = CASES.map((c) => path(c.b, {})).find((p) => p.stations.some((x) => x.in && !unfolded(p).has(x.in)))!, inner = a.stations.find((x) => x.in && !unfolded(a).has(x.in))!; broken = false; flush();
  const z = { ...a, revision: "2", stations: a.stations.map((x) => x.id === inner.id ? { ...x, title: "Called something else" } : x) }, two = both(a, z); assert.deepEqual(two.order, [inner.id]); jobs = []; made(two.path); flush();
  const s = new Scene(); s.attach(canvas()); s.t.x = s.t.to = 1; s.rooms(WIDE, WIDE); s.over = two; s.setPath(two.path); flush(); assert.ok(s.plan!.w); const news = (s as unknown as { news: Map<string, string> }).news; assert.equal(news.get(inner.in!), "changed"); for (let i = 0; i < 5; i++) s.frame(1 / 60); s.reveal([inner.id]); flush(); assert.equal(news === (s as unknown as { news: Map<string, string> }).news, false); assert.ok(!(s as unknown as { news: Map<string, string> }).news.has(inner.in!), "once it is unfolded only the place itself");
});
test("as part of a page the drawing's window is as high as the folded drawing needs, within what the page has for it", () => {
  let whole = 0; for (const c of [...CASES.map((x) => path(x.b, { ...(x.books ? { books: x.books } : {}), ...(x.agents ? { agents: x.agents } : {}) }))]) for (const w of [900, 1100]) {
    const open = [...unfolded(c)], most = 540, l = lays(c, { open, w, h: most, flat: true }), h = tallFor(l, 300, most); assert.ok(h >= 300 && h <= most); const there = lays(c, { open, w, h, flat: false }); if (l.plan.h <= most) { whole++; assert.ok(there.plan.h <= h + 1, `${c.agent}: ${there.plan.h} in ${h}`); }
  } assert.ok(whole > 20, `${whole} go in whole`);
});
