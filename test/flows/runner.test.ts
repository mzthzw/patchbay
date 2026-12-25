import assert from "node:assert/strict";
import { test } from "node:test";
import type { Flow } from "../../src/flows/index.ts";
import { ada, ben, Bed, call, cat, flow, NeedsYes, Refused, Unsure } from "./bed.ts";

const by = { person: ada, start: "message" };

test("steps go in order, and each sees what the ones before gave", async () => {
  const b = new Bed(flow({ input: { id: { type: "text", about: "Which" } }, steps: [
    { id: "find", title: "Find", do: [call("get", "books.bill.get", { id: "{input.id}" })] },
    { id: "big", title: "Big", when: "steps.find.get.total > 500", do: [call("flag", "books.bill.flag", { id: "{steps.find.get.id}" })] },
    { id: "small", title: "Small", when: "steps.find.get.total <= 500", do: [call("tag", "books.bill.tag")] },
  ] }));
  b.replies["books.bill.get"] = (g) => ({ id: g.id, total: 900 });
  const r = await b.keeper.start("f", { id: "B-7" }, by);
  assert.equal(r.state, "done");
  assert.deepEqual(b.sent.map((s) => [s.call, s.with]), [["books.bill.flag", { id: "B-7" }]]);
  assert.deepEqual(r.steps.map((s) => [s.id, s.state]), [["find", "done"], ["big", "done"], ["small", "skipped"]]);
});

test("a condition that cannot be worked out stops the run and tells somebody", async () => {
  const b = new Bed(flow({ steps: [{ id: "a", title: "A", when: "input.nowhere > 5", do: [call("x", "books.bill.pay")] }] }));
  const r = await b.keeper.start("f", {}, by);
  assert.equal(r.state, "stuck");
  assert.match(r.says!, /nowhere/);
  assert.deepEqual(b.sent, []);
  assert.equal(b.heard.length, 1);
});

test("waits by working days, over a weekend and a day off", async () => {
  const b = new Bed(flow({ calendar: { zone: "Europe/London", off: ["2026-04-03", "2026-04-06"] }, steps: [{ id: "w", title: "Wait", wait: { for: "2 working days" } }, { id: "x", title: "X", do: [call("x", "books.bill.pay")] }] }), "2026-04-01T10:00:00Z");
  const r = await b.keeper.start("f", {}, by);
  assert.equal(r.next, "2026-04-07T10:00:00.000Z");
  await b.to("2026-04-07T09:59:00Z"); assert.deepEqual(b.sent, []);
  await b.to("2026-04-07T10:00:00Z"); assert.equal(b.sent.length, 1);
});

test("a day is a day where the clock changes", async () => {
  const b = new Bed(flow({ calendar: { zone: "Europe/London" }, steps: [{ id: "w", title: "Wait", wait: { for: "1 day" } }] }), "2026-03-28T10:00:00Z");
  assert.equal((await b.keeper.start("f", {}, by)).next, "2026-03-29T09:00:00.000Z");
  const c = new Bed(flow({ calendar: { zone: "Europe/London" }, steps: [{ id: "w", title: "Wait", wait: { for: "24 hours" } }] }), "2026-03-28T10:00:00Z");
  assert.equal((await c.keeper.start("f", {}, by)).next, "2026-03-29T10:00:00.000Z");
});

const asking = (more: object = {}): Flow => flow({ steps: [
  { id: "make", title: "Make it", do: [call("make", "books.bill.make")], undo: [call("drop", "books.bill.drop", { id: "{steps.make.make.id}" })] },
  { id: "yes", title: "Say yes", ask: "Pay it?", who: { group: "finance" }, remind: ["1 day", "2 days"], within: "3 days", ...more } as Flow["steps"][number],
  { id: "pay", title: "Pay", do: [call("pay", "books.bill.pay")] },
] });

test("reminds, and once late undoes what it did, and tells who looks after it", async () => {
  const b = new Bed(asking());
  b.replies["books.bill.make"] = () => ({ id: "B-1" });
  await b.keeper.start("f", {}, by);
  await b.to("2026-03-04T12:00:00Z");
  assert.deepEqual(b.asked.map((a) => a.again), [0, 1, 2]);
  await b.to("2026-03-06T12:00:00Z");
  const [r] = await b.keeper.runs();
  assert.equal(r!.state, "stuck");
  assert.deepEqual(b.sent.map((s) => [s.call, s.with]), [["books.bill.make", {}], ["books.bill.drop", { id: "B-1" }]]);
  assert.match(r!.says!, /"Say yes": no answer came in time.*undone: Make it/);
  assert.equal(r!.steps.find((s) => s.id === "make")!.state, "undone");
});

test("late can ask another as well, and either may then answer", async () => {
  const b = new Bed(asking({ late: { ask: { group: "directors" } } }));
  const r = await b.keeper.start("f", {}, by);
  await b.to("2026-03-05T12:00:00Z");
  assert.deepEqual(b.asked.at(-1)!.who, { group: "directors" });
  assert.equal((await b.keeper.answer(r.id, "yes", { person: ben, yes: true })).state, "done");
});

test("late can go elsewhere, and a no has its own way", async () => {
  const two = (more: object): Flow => { const f = asking(more); f.steps[2]!.then = "end"; f.steps.push({ id: "other", title: "Other", do: [call("o", "books.bill.park")] }); return f; };
  const b = new Bed(two({ late: { go: "other" } }));
  await b.keeper.start("f", {}, by); await b.to("2026-03-06T12:00:00Z");
  assert.deepEqual(b.calls(), ["books.bill.make", "books.bill.park"]);
  const c = new Bed(two({ no: { go: "other" } })), r = await c.keeper.start("f", {}, by);
  assert.equal((await c.keeper.answer(r.id, "yes", { person: ada, yes: false })).state, "done");
  assert.deepEqual(c.calls(), ["books.bill.make", "books.bill.park"]);
  const d = new Bed(asking({ no: { stop: "{steps.yes.who} said no" } })), s = await d.keeper.start("f", {}, by), over = await d.keeper.answer(s.id, "yes", { person: ada, yes: false });
  assert.deepEqual([over.state, over.says, d.calls()], ["stopped", "Ada Brook said no", ["books.bill.make"]]);
});

test("only those who were asked may answer, and two means two", async () => {
  const b = new Bed(asking({ who: [{ group: "finance" }, { group: "directors" }] })), r = await b.keeper.start("f", {}, by);
  await assert.rejects(b.keeper.answer(r.id, "yes", { person: cat, yes: true }), /not one of those/);
  assert.equal((await b.keeper.answer(r.id, "yes", { person: ben, yes: true })).state, "waiting");
  await assert.rejects(b.keeper.answer(r.id, "yes", { person: ben, yes: true }), /answered already/);
  await assert.rejects(b.keeper.answer(r.id, "yes", { person: ada, yes: true }), /not one of those/);
  assert.equal(b.sent.length, 1);
});

test("a form is held to its fields", async () => {
  const b = new Bed(asking({ form: { code: { type: "choice", about: "Cost code", choices: ["A", "B"], required: true } } })), r = await b.keeper.start("f", {}, by);
  await assert.rejects(b.keeper.answer(r.id, "yes", { person: ada }), /needs code/);
  await assert.rejects(b.keeper.answer(r.id, "yes", { person: ada, form: { code: "C" } }), /one of A, B/);
  assert.equal((await b.keeper.answer(r.id, "yes", { person: ada, form: { code: "B" } })).state, "done");
});

test("a question with a hole in it is never asked", async () => {
  const b = new Bed(asking({ ask: "Pay {steps.make.make.amount}?" })), r = await b.keeper.start("f", {}, by);
  assert.equal(r.state, "stuck"); assert.deepEqual(b.asked, []);
});

test("words may name a step this run did not come by, and what somebody was free to leave out", async () => {
  const text: Flow["steps"][number] = { id: "last", title: "Last", stop: "Not closed: {steps.quick.why} {steps.slow.why} Noted by {input.by}." };
  const b = new Bed(flow({ input: { by: { type: "text", about: "Who" } }, steps: [
    { id: "way", title: "Way", choose: [{ when: "today is not empty", go: "slow" }], else: "quick" } as Flow["steps"][number],
    { id: "quick", title: "Quick", then: "last", ask: "Q?", who: "person", form: { why: { type: "text", about: "Why" } } },
    { id: "slow", title: "Slow", ask: "S?", who: "person", form: { why: { type: "text", about: "Why" } } }, text,
  ] })), r = await b.keeper.start("f", {}, by), done = await b.keeper.answer(r.id, "slow", { person: ada });
  assert.equal(done.says, "Not closed: not given Noted by not given.");
});

test("a loop among the calls gives each turn's item, and a stop in it ends that turn only", async () => {
  const b = new Bed(flow({ input: { ids: { type: "text", about: "Which" } }, steps: [{ id: "all", title: "All", do: [{ id: "one", each: "input.ids", most: 5, do: [{ id: "no", stop: "{item} is left", when: "item == \"b\"" }, call("pay", "books.bill.pay", { id: "= item" })] }, call("tell", "chat.post", { list: "= steps.one" })] }] }));
  b.replies["books.bill.pay"] = (g) => ({ paid: g.id });
  assert.equal((await b.keeper.start("f", { ids: ["a", "b", "c"] }, by)).state, "done");
  assert.deepEqual(b.sent.filter((s) => s.call === "books.bill.pay").map((s) => s.with.id), ["a", "c"]);
  assert.deepEqual(b.sent.at(-1)!.with, { list: [{ item: "a", pay: { paid: "a" } }, { item: "b", stop: "b is left" }, { item: "c", pay: { paid: "c" } }] });
});

test("an answer nobody gave a sign of: looked for, then asked about, never sent twice", async () => {
  const f = flow({ steps: [{ id: "pay", title: "Pay", do: [call("pay", "books.bill.pay")] }] });
  const b = new Bed(f); b.replies["books.bill.pay"] = () => new Unsure("timed out");
  assert.equal((await b.keeper.start("f", {}, by)).state, "done"); assert.equal(b.sent.length, 1);
  const c = new Bed(f); c.canLook = false; c.replies["books.bill.pay"] = (_g, _s, n) => (n ? { ok: true } : new Unsure("timed out"));
  const r = await c.keeper.start("f", {}, by);
  assert.equal(r.state, "waiting"); assert.match(c.asked[0]!.say, /Was it done/);
  assert.equal((await c.keeper.answer(r.id, "pay.pay", { person: ada, yes: true })).state, "done"); assert.equal(c.sent.length, 1);
});

test("tries again what was not done, and stops at a refusal", async () => {
  const f = flow({ steps: [{ id: "pay", title: "Pay", again: { times: 2, wait: "10 minutes" }, do: [call("pay", "books.bill.pay")] }] });
  let n = 0;
  const b = new Bed(f); b.replies["books.bill.pay"] = () => (++n < 3 ? new Error("busy") : { ok: true });
  await b.keeper.start("f", {}, by); await b.to("2026-03-02T10:00:00Z");
  assert.equal(n, 3); assert.equal((await b.keeper.runs())[0]!.state, "done");
  const c = new Bed(f); let m = 0; c.replies["books.bill.pay"] = () => { m++; return new Refused("the period is closed"); };
  const r = await c.keeper.start("f", {}, by); assert.equal(m, 1); assert.match(r.says!, /period is closed/);
});

test("a rule that wants a yes gets it, and the call goes back with it", async () => {
  const b = new Bed(flow({ steps: [{ id: "pay", title: "Pay", do: [call("pay", "books.bill.pay")] }] })), seen: unknown[] = [];
  b.more = { do: async ([s], scope) => { seen.push(scope.yes); if (!scope.yes) throw new NeedsYes([{ rule: "PAY-01", says: "Over 1,000 needs a director", who: { group: "directors" }, not: ["ada"] }]); return { [s!.id]: { ok: true } }; } };
  b.keeper = b.open();
  const r = await b.keeper.start("f", {}, by);
  await assert.rejects(b.keeper.answer(r.id, "pay.pay", { person: ada, yes: true }), /does not count/);
  assert.equal((await b.keeper.answer(r.id, "pay.pay", { person: ben, yes: true })).state, "done");
  assert.deepEqual((seen[1] as { rule: string; by: { id: string } }[]).map((y) => [y.rule, y.by.id]), [["PAY-01", "ben"]]);
});

test("undoes the last first, and goes on undoing past one that cannot be", async () => {
  const s = (id: string) => ({ id, title: id.toUpperCase(), do: [call("go", `p.${id}.make`)], undo: [call("back", `p.${id}.drop`)] });
  const b = new Bed(flow({ steps: [s("a"), s("b"), s("c"), { id: "d", title: "D", do: [call("go", "p.d.make")] }] }));
  b.replies["p.d.make"] = () => new Refused("no"); b.replies["p.b.drop"] = () => new Refused("locked");
  const r = await b.keeper.start("f", {}, by);
  assert.deepEqual(b.calls(), ["p.a.make", "p.b.make", "p.c.make", "p.c.drop", "p.a.drop"]);
  assert.match(r.says!, /undone: C, A/); assert.match(r.says!, /could not undo "B": locked/);
});

test("side by side: all, any, and a lane that waits", async () => {
  const lanes = (need: "all" | "any") => flow({ steps: [{ id: "t", title: "T", need, together: [[{ id: "a", title: "A", ask: "A?", who: { group: "finance" } }], [{ id: "b", title: "B", wait: { for: "2 days" } }, { id: "b2", title: "B2", do: [call("x", "p.b.make")] }]] }, { id: "z", title: "Z", do: [call("z", "p.z.make")] }] });
  const b = new Bed(lanes("all")), r = await b.keeper.start("f", {}, by);
  assert.deepEqual(r.at.sort(), ["a", "b"]);
  await b.to("2026-03-05T09:00:00Z"); assert.deepEqual(b.calls(), ["p.b.make"]);
  assert.equal((await b.keeper.answer(r.id, "a", { person: ada })).state, "done"); assert.deepEqual(b.calls(), ["p.b.make", "p.z.make"]);
  const c = new Bed(lanes("any")), s = await c.keeper.start("f", {}, by);
  assert.equal((await c.keeper.answer(s.id, "a", { person: ada })).state, "done"); await c.to("2026-03-09T09:00:00Z"); assert.deepEqual(c.calls(), ["p.z.make"]);
});

test("each: every item once, no more than so many, and all undone when one fails", async () => {
  const f = (most: number) => flow({ input: { lines: { type: "list", about: "Lines" } }, steps: [{ id: "e", title: "E", each: "input.lines", at: 2, most, steps: [{ id: "post", title: "Post", do: [call("p", "p.line.make", { n: "= item.n" })], undo: [call("u", "p.line.drop", { n: "= item.n" })] }] }] });
  const lines = [1, 2, 3].map((n) => ({ n }));
  const b = new Bed(f(3)); assert.equal((await b.keeper.start("f", { lines }, by)).state, "done"); assert.deepEqual(b.sent.map((s) => s.with.n).sort(), [1, 2, 3]);
  const c = new Bed(f(2)); assert.match((await c.keeper.start("f", { lines }, by)).says!, /3, and it may do 2/); assert.deepEqual(c.sent, []);
  const d = new Bed(f(3)); d.replies["p.line.make"] = (g) => (g.n === 3 ? new Refused("bad line") : { ok: true }); await d.keeper.start("f", { lines }, by);
  assert.deepEqual(d.sent.filter((s) => s.call === "p.line.drop").map((s) => s.with.n).sort(), [1, 2]);
});

test("one run for each value, and once for each message", async () => {
  const b = new Bed(flow({ input: { bill: { type: "text", about: "Bill" } }, one: "input.bill", steps: [{ id: "make", title: "M", do: [call("m", "p.a.make")] }, { id: "w", title: "W", wait: { for: "1 day" } }] }));
  const all = await Promise.all([1, 2, 3, 4].map(() => b.open().start("f", { bill: "B-1" }, by)));
  assert.equal(new Set(all.map((r) => r.id)).size, 1); assert.equal(b.sent.length, 1);
  await b.keeper.start("f", { bill: "B-2" }, by); assert.equal(b.sent.length, 2);
  await b.to("2026-03-04T09:00:00Z"); assert.notEqual((await b.keeper.start("f", { bill: "B-1" }, by)).id, all[0]!.id);
  const c = new Bed(flow({ steps: [{ id: "make", title: "M", do: [call("m", "p.a.make")] }] }));
  for (let i = 0; i < 3; i++) await c.keeper.start("f", {}, { ...by, once: "msg-1" }); assert.equal(c.sent.length, 1);
});

test("events: the right one, one that came early, and none in time", async () => {
  const f = flow({ steps: [{ id: "make", title: "M", do: [call("m", "p.sign.make")] }, { id: "signed", title: "S", wait: { event: "sign.done", that: "event.id == steps.make.m.id", within: "5 days", late: { go: "chase" } }, then: "end" }, { id: "chase", title: "C", do: [call("c", "p.chase.make")] }] });
  const b = new Bed(f); b.replies["p.sign.make"] = () => ({ id: "E1" }); await b.keeper.start("f", {}, by);
  await b.keeper.event("sign", "done", { id: "E2" }); await b.keeper.event("sign", "done", { other: 1 }); assert.equal((await b.keeper.runs())[0]!.state, "waiting");
  await b.keeper.event("sign", "done", { id: "E1" }); assert.equal((await b.keeper.runs())[0]!.state, "done");
  const c = new Bed(f); c.replies["p.sign.make"] = async () => { await c.keeper.event("sign", "done", { id: "E1" }); return { id: "E1" }; };
  assert.equal((await c.keeper.start("f", {}, by)).state, "done"); assert.deepEqual(c.calls(), ["p.sign.make"]);
  const d = new Bed(f); d.replies["p.sign.make"] = () => ({ id: "E1" }); await d.keeper.start("f", {}, by); await d.to("2026-03-09T09:00:00Z"); assert.deepEqual(d.calls(), ["p.sign.make", "p.chase.make"]);
});

test("a run starts another, waits for it, and hears how it ended", async () => {
  const kid = flow({ id: "kid", input: { n: { type: "number", about: "N" } }, steps: [{ id: "ok", title: "OK", ask: "OK {input.n}?", who: { group: "finance" }, form: { note: { type: "text", about: "Note" } } }] });
  const top = flow({ id: "top", steps: [{ id: "go", title: "Go", run: "kid", with: { n: 4 }, ends: true }, { id: "x", title: "X", do: [call("x", "p.x.make")] }] });
  const b = new Bed([kid, top]), r = await b.keeper.start("top", {}, by); assert.equal(r.state, "waiting");
  const [k] = await b.keeper.runs({ flow: "kid" }); await b.keeper.answer(k!.id, "ok", { person: ada, form: { note: "fine" } });
  assert.equal((await b.keeper.get(r.id))!.state, "done"); assert.deepEqual(b.calls(), ["p.x.make"]);
  const c = new Bed([kid, top]), s = await c.keeper.start("top", {}, by), [q] = await c.keeper.runs({ flow: "kid" }); await c.keeper.stop(q!.id, "not now"); assert.match((await c.keeper.get(s.id))!.says!, /was stopped: not now/);
});

test("a way back is taken again, with its question asked anew", async () => {
  const b = new Bed(flow({ steps: [{ id: "fix", title: "Fix", ask: "Fix it", who: "person", form: { v: { type: "number", about: "Value" } } }, { id: "test", title: "Test", choose: [{ when: "steps.fix.v < 10", go: "fix" }], else: "pay" }, { id: "pay", title: "Pay", do: [call("p", "p.pay.make", { v: "= steps.fix.v" })] }] })), r = await b.keeper.start("f", {}, by);
  await b.keeper.answer(r.id, "fix", { person: ada, form: { v: 3 } }); await b.keeper.answer(r.id, "fix", { person: ada, form: { v: 12 } });
  assert.deepEqual(b.sent.map((s) => s.with), [{ v: 12 }]); assert.equal(b.asked.length, 2);
});

test("limits stop it: days and calls", async () => {
  const b = new Bed(flow({ most: { days: 3 }, steps: [{ id: "a", title: "A", ask: "A?", who: "person" }] })); await b.keeper.start("f", {}, by); await b.to("2026-03-06T09:00:00Z"); const [r] = await b.keeper.runs(); assert.match(r!.says!, /not done in 3 days/);
  assert.equal((await b.keeper.again(r!.id)).state, "waiting"); assert.equal((await b.keeper.answer(r!.id, "a", { person: ada })).state, "done");
  const c = new Bed(flow({ most: { calls: 2 }, steps: ["a", "b", "c"].map((id) => ({ id, title: id, do: [call("x", `p.${id}.make`)] })) })); assert.match((await c.keeper.start("f", {}, by)).says!, /2 calls/); assert.equal(c.sent.length, 2);
});

test("a stuck run goes on once it is put right, and repeats nothing", async () => {
  let shut = true; const b = new Bed(flow({ steps: [{ id: "a", title: "A", do: [call("x", "p.a.make")] }, { id: "b", title: "B", do: [call("x", "p.b.make"), call("y", "p.c.make")] }] }));
  b.replies["p.c.make"] = () => (shut ? new Refused("closed") : { ok: true });
  const r = await b.keeper.start("f", {}, by); assert.match(r.says!, /done before it failed, and left so: x/); shut = false;
  assert.equal((await b.keeper.again(r.id)).state, "done"); assert.deepEqual(b.calls(), ["p.a.make", "p.b.make", "p.c.make"]);
});

test("a long answer is kept beside the run", async () => {
  const b = new Bed(flow({ steps: [{ id: "a", title: "A", do: [call("x", "p.a.get")] }, { id: "w", title: "W", wait: { for: "1 day" } }, { id: "b", title: "B", do: [call("y", "p.b.make", { n: "= count(steps.a.x)" })] }] })); b.replies["p.a.get"] = () => Array.from({ length: 5000 }, (_, n) => ({ n }));
  const r = await b.keeper.start("f", {}, by); assert.ok(JSON.stringify((await b.store.get(`flow/run/${r.id}`))!.value).length < 4000); await b.to("2026-03-04T09:00:00Z"); assert.deepEqual(b.sent[0]!.with, { n: 5000 });
});

test("what side-by-side lines gave is still there after the run has slept", async () => {
  const bed = new Bed(flow({ steps: [
    { id: "both", title: "Both", need: "all", together: [
      [{ id: "a", title: "A", do: [call("x", "p.a.make")] }, { id: "deep", title: "Deep", need: "any", together: [[{ id: "b", title: "B", do: [call("x", "p.b.make")] }]] }],
      [{ id: "c", title: "C", do: [call("x", "p.c.make")] }],
    ] },
    { id: "night", title: "Sleep", wait: { for: "1 day" } },
    { id: "use", title: "Use", do: [call("y", "p.use", { a: "= steps.a.x.id", b: "= steps.b.x.id", c: "= steps.c.x.id" })] },
  ] }));
  for (const k of ["a", "b", "c"]) bed.replies[`p.${k}.make`] = () => ({ id: k });
  await bed.keeper.start("f", {}, { start: "message" });
  await bed.to("2026-03-04T09:00:00Z");
  assert.deepEqual(bed.sent.at(-1)!.with, { a: "a", b: "b", c: "c" });
});
