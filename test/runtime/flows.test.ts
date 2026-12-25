// Flows in an agent at work: their calls are made as a tool's are, and a run that sleeps goes on.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint, Test, Turn } from "../../src/blueprint/types.ts";
import type { Flow, FlowStep } from "../../src/flows/types.ts";
import { NotTheirs, TooLate } from "../../src/runtime/agent.ts";
import { scripted } from "../../src/runtime/model.ts";
import { happened, tick } from "../../src/runtime/starts.ts";
import { toldBy } from "../../src/runtime/telling.ts";
import { runTest } from "../../src/runtime/trial.ts";
import { made, model, on } from "../help/play.ts";

const INVOICE = { invoice: { type: "text" as const, about: "Its id", required: true } };
const look = { id: "look", title: "Look it up", do: [{ id: "it", call: "ledger.invoices.get", with: { invoiceId: "input.invoice" } }] } as FlowStep;
const say = (id: string, text: string, more = {}) => ({ id, title: `Say ${id}`, do: [{ id: "say", call: "chat.messages.send", with: { channel: "setting.channel", text } }], ...more }) as FlowStep;
const flow = (steps: FlowStep[], more: Partial<Flow> = {}): Flow => ({ id: "collect", title: "Collect a late invoice", about: "Follows one late invoice", starts: [], input: INVOICE, stuck: "person", steps, ...more });
const withFlow = (f: Flow | Flow[], change: (b: Blueprint) => void = () => {}) => made((b) => { b.flows = [f].flat(); for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never; change(b); });
const free = (b: Blueprint) => { b.rules.ask = { read: "never", send: "never", money: "never", create: "never", change: "never" }; };
const START: Turn[] = [{ use: "collect", with: { invoice: "i-1" } }, { say: "It is under way" }];
const DAY = 864e5;

test("the agent starts one in a conversation, its write waits for a yes, and it is one run in the record", async () => {
  const p = model(...START), x = await on(withFlow(flow([look, say("tell", "{steps.look.it.number} is late")])), p), r = await x.say("Collect INV-0042");
  assert.equal(r.text, "It is under way"); assert.equal(x.sent("chat.messages.send").length, 0);
  assert.match(x.results(p.asks[1]!)[0]!.content, /"state":\s*"waiting"/);
  const [w] = await x.agent.waiting();
  assert.equal(w!.flow!.step, "tell.say"); assert.equal((w!.writes[0]!.send as { text: string }).text, "INV-0042 is late"); assert.equal(w!.who, x.me.name);
  assert.equal(x.parts("approval").length, 1);
  await assert.rejects(x.agent.answer(w!.id, { person: { id: "eve", name: "Eve Marsh" }, yes: true }), NotTheirs);
  const done = await x.agent.answer(w!.id, { person: x.me, yes: true });
  assert.equal(done.run.state, "done"); assert.equal(done.run.flow!.state, "done"); assert.equal(done.run.writes, 1); assert.equal(done.run.asked, 1); assert.equal(done.run.title, "Collect a late invoice");
  assert.equal(x.sent("chat.messages.send").length, 1); assert.equal(done.run.changed.length, 1);
  assert.deepEqual(await x.agent.waiting(), []);
  await assert.rejects(x.agent.answer(w!.id, { person: x.me, yes: true }), TooLate);
});
test("a no ends it, and nothing is written", async () => {
  const x = await on(withFlow(flow([look, say("tell", "Late")])), model(...START)); await x.say("Collect it");
  const r = await x.agent.answer((await x.agent.waiting())[0]!.id, { person: x.me, yes: false });
  assert.equal(r.run.state, "failed"); assert.match(r.run.flow!.says!, /said no/); assert.equal(x.sent("chat.messages.send").length, 0);
});
test("one that sleeps goes on when the clock is there, from another copy of the agent", async () => {
  const x = await on(withFlow(flow([say("first", "One"), { id: "week", title: "A week", wait: { for: "7 days" } }, say("second", "Two")]), free), model(...START)); await x.say("Collect it");
  assert.equal(x.sent("chat.messages.send").length, 1);
  x.clock.move(6 * DAY); await tick(x.agent); assert.equal(x.sent("chat.messages.send").length, 1);
  x.clock.move(DAY + 1); const again = new (x.agent.constructor as new (w: unknown) => typeof x.agent)(x.agent.w); await tick(again);
  assert.equal(x.sent("chat.messages.send").length, 2);
  const [run] = await x.agent.flows().keeper.runs(); assert.equal(run!.state, "done");
});
test("what is shown for a yes is what is written: a change in between is asked about again", async () => {
  const x = await on(withFlow(flow([{ id: "tell", title: "Tell", do: [{ id: "say", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: "setting.sum" } }] } as FlowStep]), (b) => { b.settings!.sum = { about: "How much", value: 10 }; }), model(...START)); await x.say("Pay it");
  const [w] = await x.agent.waiting(); x.agent.w.settings = { ...x.agent.w.settings, sum: 90 };
  const r = await x.agent.answer(w!.id, { person: x.me, yes: true });
  assert.equal(x.sent("ledger.payments.create").length, 0); assert.equal(r.waiting.length, 1); assert.equal((r.waiting[0]!.writes[0]!.send as { amount: number }).amount, 90); assert.notEqual(r.waiting[0]!.id, w!.id);
  assert.equal((await x.agent.answer(r.waiting[0]!.id, { person: x.me, yes: true })).run.state, "done"); assert.equal(x.sent("ledger.payments.create").length, 1);
});
test("an event starts one with what it takes from it, and one it waits for wakes it", async () => {
  const x = await on(withFlow(flow([look, { id: "paid", title: "Paid", wait: { event: "ledger.invoice.paid", that: "event.data.id = input.invoice", within: "30 days" } }, say("thanks", "Thank you for {steps.look.it.number}")], { starts: [{ on: "event", platform: "ledger", event: "invoice.overdue", do: "Collect it", input: { invoice: "event.data.id" } }] }), free), model());
  const [r] = await happened(x.agent, "ledger", "invoice.overdue", { data: { id: "i-1" } }, "e1");
  assert.equal(r!.run.state, "waiting"); assert.equal(r!.run.start.on, "event"); assert.equal((await happened(x.agent, "ledger", "invoice.overdue", { data: { id: "i-1" } }, "e1")).length, 0);
  await happened(x.agent, "ledger", "invoice.paid", { data: { id: "i-2" } }); assert.equal(x.sent("chat.messages.send").length, 0);
  await happened(x.agent, "ledger", "invoice.paid", { data: { id: "i-1" } }); assert.equal(x.sent("chat.messages.send").length, 1);
});
test("sent and no answer: with a key the service knows it is sent again, without one a person is asked", async () => {
  const pay = flow([{ id: "pay", title: "Pay", do: [{ id: "it", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: 5 } }] } as FlowStep]);
  const a = await on(withFlow(pay, free), model(...START), { weather: [{ platform: "ledger", does: "is down", call: "ledger.payments.create", times: 2 }] }); await a.say("Pay it");
  assert.equal((await a.agent.flows().keeper.runs())[0]!.state, "done");
  const b = await on(withFlow(flow([say("tell", "Late")]), free), model(...START), { weather: [{ platform: "chat", does: "answers twice", call: "chat.messages.send" }] }); await b.say("Tell them");
  const [w] = await b.agent.waiting(); assert.match(w!.says, /Was it done\?/);
  assert.equal((await b.agent.answer(w!.id, { person: b.me, yes: true })).run.state, "done"); assert.equal(b.sent("chat.messages.send").length, 1);
});
test("who is asked may be found with what the run is about", async () => {
  const x = await on(withFlow(flow([look, { id: "ok", title: "Ask", ask: "Chase {steps.look.it.number}?", who: { platform: "ledger", call: "ledger.customers.get", with: { customerId: "steps.look.it.customerId" }, field: "email" } } as FlowStep])), model(...START), { given: { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-0042", customerId: "c-1", status: "APPROVED", amountDue: 5 }], "ledger.Customer": [{ customerId: "c-1", name: "Northwind Office Supplies", email: "mara@northwind.example" }, { customerId: "c-2", name: "Tarn Bakery", email: "olu@tarn.example" }] } }); await x.say("Collect it");
  const [w] = await x.agent.waiting(); assert.equal(w!.who, "mara@northwind.example");
  await assert.rejects(x.agent.answer(w!.id, { person: { id: "olu", name: "Olu Tarn", email: "olu@tarn.example" }, yes: true }), NotTheirs);
  assert.equal((await x.agent.answer(w!.id, { person: { id: "mara", name: "Mara Voss", email: "mara@northwind.example" }, yes: true })).run.flow!.state, "done");
});
test("a step that thinks gives fields; with tools it may wait for a yes of its own, and the run waits with it", async () => {
  const gives = { late: { type: "yes/no" as const, about: "Whether it is late", required: true } };
  const x = await on(withFlow(flow([{ id: "judge", title: "Judge", think: "Is {input.invoice} late?", gives }, { id: "act", title: "Act", think: "Chase {input.invoice}", tools: ["chase"], gives: { sent: { type: "text", about: "What was sent" } } }, say("end", "{steps.act.sent}")] as FlowStep[]), (b) => { b.tools[1]!.steps[2] = { id: "tell", call: "chat.messages.send", with: { channel: "setting.channel", text: "late" } } as never; }),
    model({ use: "collect", with: { invoice: "i-1" } }, { give: { late: true } }, { use: "chase", with: { invoice: "i-1" } }, { say: "It is under way" }, { say: "I told the channel" }, { give: { sent: "a word to the channel" } }));
  await x.say("Collect it");
  const [w] = await x.agent.waiting(); assert.equal(w!.flow, undefined); assert.equal((await x.agent.flows().keeper.runs())[0]!.state, "waiting");
  await x.agent.answer(w!.id, { person: x.me, yes: true });
  const [v] = await x.agent.waiting(); assert.equal((v!.writes[0]!.send as { text: string }).text, "a word to the channel");
});

// ---- as a test in the agent's own file

const LONG = flow([
  look, { id: "count", title: "Start counting", clock: "reply", set: "start" } as FlowStep,
  { id: "dispute", title: "Ask", ask: "Is {steps.look.it.number} in dispute?", who: "person", form: { why: { type: "text", about: "What about", required: true } }, within: "5 working days", late: { go: "give_up" }, no: { go: "chase" } } as FlowStep,
  { id: "chase", title: "Chase", do: [{ id: "say", call: "chat.messages.send", with: { channel: "setting.channel", text: "It was about {steps.dispute.why}, due on {dates.due}" } }] } as FlowStep,
  { id: "weeks", title: "Two weeks", wait: { for: "10 working days" } } as FlowStep, say("last", "Last word on {steps.look.it.number}", { then: "end" }), { id: "give_up", title: "Give up", stop: "Nobody answered in time" } as FlowStep,
], { dates: { due: { about: "Due", is: "input.due" } }, input: { ...INVOICE, due: { type: "date", about: "When it is due", required: true } }, clocks: { reply: { about: "Time to answer", lasts: "15 working days", warn: { before: ["3 working days"], who: "person" }, out: { tell: "person" } } } });
const T = (more: Partial<Test>): Test => ({ name: "three weeks", given: { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-0042", status: "APPROVED", amountDue: 5 }] }, say: ["Collect it"], script: [{ use: "collect", with: { invoice: "i-1", due: "2026-06-20" } }, { say: "Under way" }], then: [], ...more });
const played = async (t: Partial<Test>) => { const r = await runTest(withFlow(LONG), T(t)); return { ...r, bad: r.met.filter((m) => !m.ok).map((m) => m.says) }; };

test("a test lets weeks pass: answers with a form, a moved date, and where the run got to", async () => {
  const r = await played({ later: [{ after: "2 working days" }, { moves: "due", to: "2026-07-01" }, { answers: "dispute", form: { why: "the price" } }, { after: "3 weeks" }], then: [{ calls: "chat.messages.send", times: 2 }, { calls: "chat.messages.send", with: { text: "It was about the price, due on 2026-07-01" } }, { run: "collect", is: "done" }, { asks: true }] });
  assert.deepEqual(r.bad, []); assert.deepEqual(r.notes, []);
});
test("with no later it runs to its end by itself, and says which form a test has to fill", async () => {
  const late = await played({ approve: "wait", then: [{ run: "collect", is: "stopped", says: "Nobody answered" }, { never: "chat.messages.send" }] }); assert.deepEqual(late.bad, []);
  const lacks = await played({ then: [] }); assert.match(lacks.bad.join(), /asks .* for why.*answers: dispute/);
  const early = await played({ later: [{ after: "1 day" }], approve: "wait", then: [{ run: "collect", is: "waiting", at: "dispute" }] }); assert.deepEqual(early.bad, []);
});
test("a script that does not fit says so", async () => {
  const p = scripted([{ say: "x" }]);
  await assert.rejects(p.turn({ system: "", tools: [], messages: [], model: { id: "claude-opus-5-6" }, key: "k", gives: { a: { type: "text", about: "A" } } }, () => {}), /Fields are wanted here \(a\)/);
});

const THINKS = flow([{ id: "days", title: "A day", wait: { for: "1 day" } }, { id: "act", title: "Act", think: "Chase {input.invoice}", tools: ["chase"], gives: { sent: { type: "text", about: "What was sent", required: true } } }, { id: "long", title: "Six weeks", wait: { for: "6 weeks" } }] as FlowStep[]);
test("the yes a thinking step waits for is answered by the step's name, what it gives ends its work, and what it called still counts weeks later", async () => {
  const r = await runTest(withFlow(THINKS), T({ approve: "wait", script: [{ use: "collect", with: { invoice: "i-1" } }, { say: "Under way" }, { use: "chase", with: { invoice: "i-1" } }, { give: { sent: "INV-0042" } }], later: [{ after: "1 day" }, { answers: "act" }, { after: "50 days" }], then: [{ calls: "chat.messages.send", times: 1 }, { run: "collect", is: "done" }] }));
  assert.deepEqual(r.met.filter((m) => !m.ok).map((m) => m.says), []); assert.deepEqual(r.notes, []);
});
test("a script that does not fit a step is told, and not hidden behind a run that waits to try again", async () => {
  const f = structuredClone(THINKS); f.steps.splice(1, 1, { id: "act", title: "Act", think: "Is it late?", gives: { late: { type: "yes/no", about: "Whether it is", required: true } }, again: { times: 3, wait: "1 hour" } } as FlowStep);
  const r = await runTest(withFlow(f), T({ script: [{ use: "collect", with: { invoice: "i-1" } }, { say: "Under way" }, { say: "It is" }], later: [{ after: "1 day" }], then: [] }));
  assert.equal(r.ok, false); assert.match(r.met.filter((m) => !m.ok).map((m) => m.says).join(), /Fields are wanted here \(late\)/);
});

// ---- time, where work also starts by the clock

const every = (steps: FlowStep[], more: Partial<Flow> = {}): Flow => flow(steps, { id: "rounds", title: "Make the rounds", input: {}, starts: [{ on: "schedule", cron: "0 9 * * 1", zone: "UTC" }] as never, ...more });
test("what starts by the clock starts on the way, in turn with what waits, and only where an end is given", async () => {
  const agent = withFlow([every([say("round", "Monday round")]), flow([say("first", "First"), { id: "days", title: "Ten days", wait: { for: "10 days" } }, say("last", "Last")], { id: "collect" })], free);
  const r = await runTest(agent, { ...T({ later: [{ after: "3 weeks" }] }), today: "2026-06-17", script: [{ use: "collect", with: { invoice: "i-1" } }, { say: "Under way" }], then: [{ calls: "chat.messages.send", with: { text: "Monday round" }, times: 3 }, { calls: "chat.messages.send", times: 5 }, { run: "rounds", is: "done" }] });
  assert.deepEqual(r.met.filter((m) => !m.ok).map((m) => m.says), []);
  assert.equal(r.runs.filter((x) => x.flow?.flow === "rounds").length, 3);
  const none = await runTest(agent, { ...T({}), today: "2026-06-17", script: [{ use: "collect", with: { invoice: "i-1" } }, { say: "Under way" }], then: [{ calls: "chat.messages.send", times: 2 }] });
  assert.deepEqual(none.met.filter((m) => !m.ok).map((m) => m.says), []);
});
test("a start the model has to read is not played on the way in a scripted test, and says so", async () => {
  const r = await runTest(withFlow(flow([say("first", "First"), { id: "days", title: "Ten days", wait: { for: "10 days" } }]), (b) => { free(b); b.starts.push({ on: "schedule", cron: "0 9 * * 1", zone: "UTC", do: "Look round" }); }), T({ later: [{ after: "3 weeks" }], script: [{ use: "collect", with: { invoice: "i-1" } }, { say: "Under way" }] }));
  assert.match(r.notes.join(), /Every Monday at 09:00.*did not play that/);
});
test("one that is stuck is told to whoever watches, once, and a no is not", async () => {
  const watched = (b: Blueprint) => { b.watch = { tell: { who: "Ops", where: { front: "web", channel: "#ops" } } }; };
  const x = await on(withFlow(flow([look, say("tell", "Late")]), (b) => { free(b); watched(b); }), model(...START), { weather: [{ platform: "chat", does: "says no" }] } as never); await x.say("Collect it");
  const [run] = await x.agent.flows().keeper.runs(); assert.equal(run!.state, "stuck");
  await tick(x.agent); const told = (await toldBy(x.agent.w)).filter((t) => /is stuck/.test(t.text)); assert.equal(told.length, 1); assert.match(told[0]!.text, /Collect a late invoice for Jo Hale is stuck/);
  const y = await on(withFlow(flow([look, say("tell", "Late")]), watched), model(...START)); await y.say("Collect it");
  await y.agent.answer((await y.agent.waiting())[0]!.id, { person: y.me, yes: false }); assert.equal((await toldBy(y.agent.w)).length, 0);
});
test("the yes to take a step back is answered under the name of the call that does it, as the run says", async () => {
  const f = flow([say("first", "First", { undo: [{ id: "gone", call: "chat.messages.send", with: { channel: "setting.channel", text: "Forget it" } }] }), { id: "day", title: "A day", wait: { for: "1 day" } } as FlowStep, { id: "pay", title: "Pay", do: [{ id: "it", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: 5 } }] } as FlowStep]);
  const play = async (yes: boolean, says: string) => { const r = await runTest(withFlow(f), T({ approve: "wait", weather: [{ platform: "ledger", does: "says no", call: "ledger.payments.create" }] as never, script: [{ use: "collect", with: { invoice: "i-1" } }, { say: "Under way" }], later: [{ answers: "first" }, { after: "1 day" }, { answers: "pay" }, { answers: "gone", yes }], then: [{ calls: "chat.messages.send", times: yes ? 2 : 1 }, { run: "collect", is: "stuck", says }] })); return r.met.filter((m) => !m.ok).map((m) => m.says); };
  assert.deepEqual(await play(true, "undone: Say first"), []); assert.deepEqual(await play(false, "could not undo"), []);
});
