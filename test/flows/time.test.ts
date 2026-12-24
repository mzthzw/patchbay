import assert from "node:assert/strict";
import { test } from "node:test";
import type { Clock, Flow, Late } from "../../src/flows/index.ts";
import { ada, ben, Bed, call, cat, flow } from "./bed.ts";

const by = { person: ada, start: "message" };

test("many workers on one store: each thing is done once", async () => {
  const b = new Bed(flow({ input: { n: { type: "number", about: "N" } }, steps: [{ id: "a", title: "A", do: [call("x", "p.a.make", { n: "= input.n" })] }, { id: "w", title: "W", wait: { for: "1 hour" } }, { id: "b", title: "B", do: [call("x", "p.b.make", { n: "= input.n" })] }] }));
  b.replies["p.b.make"] = () => new Promise((r) => setTimeout(r, 2));
  for (let n = 0; n < 20; n++) await b.keeper.start("f", { n }, by);
  b.at += 2 * 36e5;
  await Promise.all(Array.from({ length: 8 }, () => b.open().tick(new Date(b.at))));
  const done = b.sent.filter((s) => s.call === "p.b.make").map((s) => s.with.n);
  assert.equal(done.length, 20); assert.equal(new Set(done).size, 20); assert.equal((await b.keeper.runs({ state: "done" })).length, 20);
});

test("a worker that was away too long writes nothing", async () => {
  const b = new Bed(flow({ steps: [{ id: "a", title: "A", do: [call("x", "p.a.make")] }, { id: "b", title: "B", do: [call("x", "p.b.make")] }] }));
  let let1!: () => void; const gate = new Promise<void>((r) => { let1 = r; }); let first = true;
  b.replies["p.a.make"] = async () => { if (first) { first = false; await gate; } };
  const slow = b.keeper.start("f", {}, by); await new Promise((r) => setTimeout(r, 20));
  b.at += 61_000; await b.open().tick(new Date(b.at)); let1(); await slow;
  assert.deepEqual(b.calls().filter((c) => c === "p.b.make"), ["p.b.make"]);
});

const starter: Flow = flow({
  input: { day: { type: "date", about: "First day" } }, dates: { start: { about: "First day", is: "input.day" } }, calendar: { zone: "Europe/London" },
  steps: [
    { id: "book", title: "Book the room", do: [call("room", "rooms.booking.make", { day: "= dates.start" })], moved: [call("shift", "rooms.booking.change", { id: "{steps.book.room.id}", from: "= was.start", to: "= dates.start" })] },
    { id: "before", title: "Wait", wait: { until: "dates.start - 2 working days" } },
    { id: "send", title: "Send", do: [call("mail", "mail.letter.make")] },
  ],
});
test("when the date moves, what waits moves with it and what was arranged is moved", async () => {
  const b = new Bed(starter); b.replies["rooms.booking.make"] = () => ({ id: "R1" });
  const r = await b.keeper.start("f", { day: "2026-03-16" }, by); assert.equal(r.next, "2026-03-12T09:00:00.000Z");
  const m = await b.keeper.date(r.id, "start", "2026-03-30", ben); assert.equal(m.next, "2026-03-26T09:00:00.000Z");
  assert.deepEqual(b.sent[1], { ...b.sent[1], call: "rooms.booking.change", with: { id: "R1", from: "2026-03-16", to: "2026-03-30" } });
  await b.to("2026-03-25T12:00:00Z"); assert.ok(!b.calls().includes("mail.letter.make"));
  // Brought forward past the wait: it is time at once.
  assert.equal((await b.keeper.date(r.id, "start", "2026-03-26")).state, "done"); assert.deepEqual(b.calls().slice(-2), ["rooms.booking.change", "mail.letter.make"]);
});

const law = (out: Clock["out"], more: Partial<Clock> = {}): Flow => flow({
  input: { came: { type: "date", about: "Received" } }, calendar: { zone: "Europe/London", off: ["2026-04-03", "2026-04-06"] },
  clocks: { reply: { about: "Time to reply", lasts: "20 working days", from: "input.came", warn: { before: ["5 working days"], who: { group: "finance" } }, out, ...more } },
  steps: [
    { id: "go", title: "Start", clock: "reply", set: "start" },
    { id: "ask", title: "Ask them what they mean", ask: "What do you mean?", who: "person", pauses: ["reply"] },
    { id: "write", title: "Write", ask: "Write the reply. {clocks.reply.left} working days left.", who: { group: "finance" } },
    { id: "stop", title: "Stop", clock: "reply", set: "stop" },
    { id: "send", title: "Send", do: [call("s", "mail.letter.make")], then: "end" },
    { id: "over", title: "Say it is late", do: [call("l", "mail.late.make")] },
  ],
});
test("a legal clock stands still while the other side is asked, and runs out by the days of the place", async () => {
  const b = new Bed(law({ go: "over" }), "2026-03-09T10:00:00Z"), r = await b.keeper.start("f", { came: "2026-03-09" }, by);
  assert.deepEqual(r.clocks!.reply, { state: "paused", left: "20 working days" });
  b.at = Date.parse("2026-03-16T10:00:00Z"); const s = await b.keeper.answer(r.id, "ask", { person: ada });
  // 20 working days after 16 March, with Good Friday and Easter Monday off.
  assert.deepEqual(s.clocks!.reply, { state: "running", due: "2026-04-15", left: "20 working days" }); assert.match(b.asked.at(-1)!.say, /20 working days left/);
  await b.to("2026-04-15T22:00:00Z"); assert.equal(b.heard.length, 1); assert.match(b.heard[0]!.say, /5 working days left, until 2026-04-15/); assert.deepEqual(b.calls(), []);
  await b.to("2026-04-16T00:00:00Z"); assert.deepEqual(b.calls(), ["mail.late.make"]); assert.equal((await b.keeper.runs())[0]!.state, "done");
});
test("a clock that only tells lets the work go on, and one that stops ends it", async () => {
  const b = new Bed(law({ tell: { group: "directors" } }), "2026-03-09T10:00:00Z"), r = await b.keeper.start("f", { came: "2026-03-09" }, by); await b.keeper.answer(r.id, "ask", { person: ada }); await b.to("2026-04-20T00:00:00Z");
  assert.match(b.heard.at(-1)!.say, /time ran out/); const over = await b.keeper.answer(r.id, "write", { person: ben }); assert.equal(over.state, "done"); assert.equal(over.clocks!.reply!.state, "out");
  const c = new Bed(law({ stop: "The time to reply ran out" }), "2026-03-09T10:00:00Z"), s = await c.keeper.start("f", { came: "2026-03-09" }, by); await c.keeper.answer(s.id, "ask", { person: ada }); await c.to("2026-04-20T00:00:00Z"); assert.equal((await c.keeper.get(s.id))!.says, "The time to reply ran out");
});
test("what fell due while nobody was running happens in its order", async () => {
  const b = new Bed(flow({ clocks: { c: { about: "C", lasts: "5 days", out: { stop: "clock" } } }, steps: [{ id: "s", title: "S", clock: "c", set: "start" }, { id: "w", title: "W", wait: { for: "10 days" } }, { id: "x", title: "X", do: [call("x", "p.x.make")] }] })); await b.keeper.start("f", {}, by);
  b.at += 30 * 864e5; await b.keeper.tick(new Date(b.at)); assert.deepEqual(b.calls(), []); assert.equal((await b.keeper.runs())[0]!.says, "clock");
});
test("hours count only while they are worked", async () => {
  const b = new Bed(flow({ calendar: { zone: "Europe/London", hours: "09:00-17:00" }, clocks: { c: { about: "C", lasts: "6 working hours", out: { stop: "late" } } }, steps: [{ id: "s", title: "S", clock: "c", set: "start" }, { id: "q", title: "Q", ask: "Q?", who: "person", pauses: ["c"] }, { id: "w", title: "W", ask: "W?", who: "person" }] }), "2026-03-06T15:00:00Z");
  const r = await b.keeper.start("f", {}, by); b.at = Date.parse("2026-03-06T16:00:00Z"); assert.equal((await b.keeper.answer(r.id, "q", { person: ada })).clocks!.c!.due, "2026-03-09T14:00:00.000Z");
});

const box: Flow = flow({ input: { sample: { type: "text", about: "Sample" }, from: { type: "text", about: "Who has it", required: false } }, steps: [{ id: "take", title: "Take", hand: "input.sample", to: { group: "finance" }, from: "or(input.from, \"\")", say: "You have {input.sample}?" }] });
test("who held it: one after another, with no gap and nothing altered", async () => {
  const f = flow({ ...box, steps: [{ id: "take", title: "Take", hand: "input.sample", to: { group: "finance" }, say: "You have {input.sample}?" }, { id: "give", title: "Give", hand: "input.sample", to: { group: "people" }, from: "steps.take.email", say: "You have it?" }] });
  const b = new Bed(f), r = await b.keeper.start("f", { sample: "S/1" }, by); await b.keeper.answer(r.id, "take", { person: ada }); b.at += 6e4; assert.equal((await b.keeper.answer(r.id, "give", { person: cat })).state, "done");
  const c = await b.keeper.held("S/1"); assert.deepEqual(c.links.map((l) => [l.n, l.from, l.to]), [[1, undefined, ada.email], [2, ada.email, cat.email]]); assert.equal(c.holder, cat.email); assert.equal(c.broken, undefined);
  const k = (await b.store.list("flow/held/"))[0]!, v = (await b.store.get(k))!.value as object; await b.store.set(k, { ...v, to: "eve@else.example" }); assert.match((await b.keeper.held("S/1")).broken!, /changed after it was written/);
  const s = await b.keeper.start("f", { sample: "S/1" }, by); assert.match((await b.keeper.answer(s.id, "take", { person: ada })).says!, /is broken/);
});
test("a gap in who held it stops the run", async () => {
  const two = flow({ steps: [{ id: "a", title: "A", hand: "\"S2\"", to: { group: "finance" }, say: "A?" }, { id: "b", title: "B", hand: "\"S2\"", to: { group: "people" }, from: "\"ben@northwick.example\"", say: "B?" }] });
  const b = new Bed(two), r = await b.keeper.start("f", {}, by); await b.keeper.answer(r.id, "a", { person: ada }); assert.match((await b.keeper.answer(r.id, "b", { person: cat })).says!, /ben@northwick.example should have S2, and the record says ada@/);
});

test("work done with no signal: in its order, once, judged by when it happened", async () => {
  const f = flow({ clocks: { c: { about: "Visit", lasts: "2 days", out: { stop: "too late" } } }, steps: [{ id: "s", title: "S", clock: "c", set: "start" }, { id: "one", title: "One", ask: "First?", who: "person", form: { t: { type: "number", about: "Temperature" } } }, { id: "two", title: "Two", ask: "Second?", who: "person" }, { id: "e", title: "E", clock: "c", set: "stop" }, { id: "x", title: "X", do: [call("x", "p.x.make", { t: "= steps.one.t" })] }] });
  const b = new Bed(f), r = await b.keeper.start("f", {}, by), n = (i: number, step: string, at: string, form?: Record<string, unknown>): Late => ({ id: `n${i}`, device: "van-3", n: i, at, person: ada, does: { answer: { run: r.id, step, ...(form ? { form } : {}) } } });
  const one = n(1, "one", "2026-03-03T08:00:00Z", { t: 4 }), two = n(2, "two", "2026-03-03T09:00:00Z");
  b.at = Date.parse("2026-03-09T09:00:00Z"); // Nobody ran it for a week.
  const first = await b.keeper.bring([two]); assert.deepEqual([first.done, first.held, first.wants], [[], ["n2"], 1]);
  const then = await b.keeper.bring([two, one]); assert.deepEqual(then.done.sort(), ["n1", "n2"]); assert.deepEqual(then.clash, []);
  assert.equal((await b.keeper.get(r.id))!.state, "done"); assert.deepEqual(b.sent.map((s) => s.with), [{ t: 4 }]);
  await b.keeper.bring([one, two]); assert.equal(b.sent.length, 1);
  const late = await b.keeper.bring([n(3, "two", "2026-03-04T09:00:00Z")]); assert.match(late.clash[0]!.says, /run was over/); assert.match(b.heard.at(-1)!.say, /too late to count/);
});

test("a changed flow: runs finish as they began, or are moved where that can be done", async () => {
  const s = (id: string, to = `p.${id}.make`) => ({ id, title: id, do: [call("x", to)] }), w = { id: "w", title: "W", wait: { for: "1 day" } } as const;
  const old = flow({ steps: [s("a"), w, s("b")] }), good = flow({ steps: [s("a"), w, s("b", "p.new.make")] }), bad = flow({ steps: [s("zero"), s("a"), w, s("b")] }), gone = flow({ steps: [s("c"), w, s("b")] });
  const b = new Bed(old), r = await b.keeper.start("f", {}, by), q = await b.keeper.start("f", {}, by);
  b.flows = [bad]; assert.match(((await b.open().move(r.id)) as { clash: string[] }).clash.join(), /"zero".*is new, and the run is past it/);
  b.flows = [gone]; assert.match(((await b.open().move(r.id)) as { clash: string[] }).clash.join(), /"a" \(a\) is done.*does not come by it/);
  b.flows = [good]; b.keeper = b.open(); assert.ok("run" in (await b.keeper.move(r.id)));
  await b.to("2026-03-04T09:00:00Z"); assert.deepEqual(b.calls().sort(), ["p.a.make", "p.a.make", "p.b.make", "p.new.make"]); assert.equal((await b.keeper.get(q.id))!.state, "done");
});
