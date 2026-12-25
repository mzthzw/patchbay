// Handing over to a person, and telling somebody by code. Each is judged on what was really said there, and none of it needs
// the model: the ones that matter most are where the model gives no answer at all.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint, Test } from "../../src/blueprint/types.ts";
import type { Handover, Watch } from "../../src/live/types.ts";
import { asksForPerson } from "../../src/runtime/handover.ts";
import { ModelError } from "../../src/runtime/model.ts";
import { tick } from "../../src/runtime/starts.ts";
import { notices, toldBy } from "../../src/runtime/telling.ts";
import { runTest, type Made } from "../../src/runtime/trial.ts";
import { LATE, made, model, on, uses } from "../help/play.ts";

const free = (b: Blueprint) => { b.rules!.ask = { read: "never", send: "never", money: "never", create: "never" }; };
const DESK = { who: "Support", where: { front: "web", channel: "#support" } } as const;
const handing = (h: Partial<Handover> = {}) => (b: Blueprint) => { free(b); b.handover = { to: [DESK], ...h }; };
const WATCH: Watch = { tell: { who: "Ops", where: { front: "web", channel: "#ops" } } };
const watching = (w: Partial<Watch> = {}, more: (b: Blueprint) => void = () => {}) => (b: Blueprint) => { free(b); more(b); b.watch = { ...WATCH, ...w }; };
const down = () => new ModelError("The model gives no answer");
const told = async (w: { agent: { w: Parameters<typeof toldBy>[0] } }) => toldBy(w.agent.w);
const TICKET = { name: "open_ticket", use: "Opens a ticket", input: { title: { type: "text", about: "In a line", required: true }, text: { type: "text", about: "All of it", required: true } }, steps: [{ id: "tell", call: "chat.messages.send", with: { channel: "setting.channel", text: "{input.title}: {input.text}" } }] } as unknown as Blueprint["tools"][number];

describe("asking for a person, in plain words", () => {
  for (const s of ["I want to speak to a human", "can I talk to somebody please?", "Put me through to a manager.", "Human", "transfer me to an agent", "I need a real person", "Could you connect me with your supervisor"]) it(`hears it in: ${s}`, () => assert.equal(asksForPerson(s), true));
  for (const s of ["Which customer talks to a competitor?", "Add a person to the record", "I don't want to speak to a human", "Write to the manager named in INV-0042", "Who is the agent for this account?", "Find the person who approved it"]) it(`does not hear it in: ${s}`, () => assert.equal(asksForPerson(s), false));
});

describe("handover", () => {
  it("tells the desk by code, with what was asked and done, and the model only says so", async () => {
    const port = model({ use: "chase", with: { invoice: "i-1" } }, { say: "Told them." }, { say: "Support has it." }), w = await on(made(handing()), port);
    await w.say("Chase INV-0042"); const r = await w.say("I want to speak to a human");
    const [t] = await told(w), [h] = await w.agent.handovers();
    assert.equal(t!.who, "Support"); assert.match(t!.text, /Chase INV-0042/); assert.match(t!.text, /Done so far:\n- /);
    assert.equal(h!.because.kind, "asked"); assert.equal(h!.done.length, 1); assert.equal(r.run.handed, "Support"); assert.equal(r.text, "Support has it.");
    assert.match(JSON.stringify(port.asks.at(-1)!.messages.at(-1)), /handed this over to a person/);
  });
  it("goes out when the model gives no answer, and the person is told in a fixed sentence", async () => {
    const w = await on(made(handing()), model(down)), r = await w.say("Let me talk to a person");
    assert.equal((await told(w)).length, 1); assert.match(r.text, /passed this on to Support/);
  });
  it("the model failing twice running is enough where the blueprint says so, and once is not", async () => {
    const w = await on(made(handing({ on: ["failed twice"] })), model(down, down));
    await w.say("Which are late?"); assert.equal((await told(w)).length, 0);
    await w.say("Which are late?"); assert.equal((await w.agent.handovers())[0]!.because.kind, "failed twice");
  });
  it("finds a topic by its words, and the desk that is for it", async () => {
    const w = await on(made(handing({ topics: [{ name: "complaint", words: ["ombudsman", "legal action"] }], to: [{ who: "Complaints", where: { front: "web", channel: "#complaints" }, when: 'topic == "complaint"' }, DESK] })), model({ say: "x" }, { say: "x" }));
    await w.say("I will go to the Ombudsman, about this"); assert.equal((await told(w))[0]!.who, "Complaints");
  });
  it("does not make a payment over the line, and hands it on", async () => {
    const w = await on(made((b) => { handing({ over: { amount: 500, currency: "GBP" } })(b); b.tools.push({ name: "pay", use: "Records a payment", input: { invoice: { type: "text", about: "Its id", required: true }, amount: { type: "number", about: "How much", required: true } }, steps: [{ id: "pay", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: "input.amount" } }] }); }), model({ use: "pay", with: { invoice: "i-1", amount: 740 } }, { say: "A person does that." }));
    await w.say("Pay 740 on i-1");
    assert.equal(w.sent("ledger.payments.create").length, 0); assert.equal((await w.agent.handovers())[0]!.because.kind, "amount");
  });
  it("through a tool of its own, though its sends usually ask first", async () => {
    const w = await on(made((b) => { handing({ to: [{ who: "Service desk", where: { tool: "open_ticket" } }] })(b); b.rules!.ask = { send: "always" }; b.tools.push(TICKET); }), model({ say: "A ticket is open." }));
    await w.say("Please escalate this to somebody");
    assert.equal(w.sent("chat.messages.send").length, 1); assert.equal((await w.agent.waiting()).length, 0); assert.equal((await w.agent.handovers())[0]!.live, undefined);
  });
  it("is silent while a person has it, passes on what is written, and hears what was said on getting it back", async () => {
    const port = model({ say: "Support has it." }, { say: "Good that it is sorted." }), w = await on(made(handing({ meanwhile: "silent" })), port);
    await w.say("I need a real person"); const mid = await w.say("Are you there?"), [h] = await w.agent.handovers();
    assert.equal(mid.text, ""); assert.equal(port.asks.length, 1); assert.match((await told(w)).at(-1)!.text, /Are you there\?/);
    await w.agent.handed(h!.id, { act: "say", by: "Ada Quill", text: "I have moved the date." });
    await assert.rejects(w.agent.handed(h!.id, { act: "take", by: "Bo Marr" }), /Ada Quill has it/);
    await w.agent.handed(h!.id, { act: "back", by: "Ada Quill", note: "The date is moved." });
    assert.equal((await w.say("Thanks")).text, "Good that it is sorted.");
    const heard = JSON.stringify(port.asks[1]!.messages.at(-1)); assert.match(heard, /The date is moved/); assert.match(heard, /I have moved the date/); assert.match(heard, /Are you there/);
  });
  it("writes drafts for the colleague, and writes nothing else", async () => {
    const w = await on(made(handing({ meanwhile: "draft" })), model({ say: "Support has it." }, { use: "chase", with: { invoice: "i-1" } }, { say: "I would say: it is due Friday." }));
    await w.say("I need a real person"); const r = await w.say("When is it due?");
    assert.equal(r.text, ""); assert.equal(w.sent("chat.messages.send").length, 0); assert.match((await w.agent.handovers())[0]!.drafts![0]!.text, /due Friday/);
  });
  it("goes to the next desk when nobody takes it, then takes a message", async () => {
    const w = await on(made(handing({ meanwhile: "silent", to: [DESK, { who: "Night team", where: { front: "web", channel: "#night" } }], after: [{ minutes: 10, then: "next" }, { minutes: 20, then: "take a message" }] })), model({ say: "Passed on." }, { say: "Back with you." }));
    await w.say("I need a real person");
    w.clock.move(11 * 6e4); await tick(w.agent); assert.deepEqual((await told(w)).map((t) => t.who), ["Support", "Night team"]);
    w.clock.move(21 * 6e4); const { ran } = await tick(w.agent); assert.match(ran[0]!.text, /left a message for Night team/);
    assert.equal((await w.say("And the other one?")).text, "Back with you.");
  });
  it("says when somebody will be there, and counts only those hours", async () => {
    const hours = { zone: "Europe/London", week: "mon-fri", hours: "09:00-17:00" };
    const w = await on(made(handing({ to: [{ ...DESK, hours }], after: [{ minutes: 30, then: "say so" }] })), model({ say: "Passed on." }), { today: "2026-06-13" });
    await w.say("I need a real person"); const [h] = await w.agent.handovers();
    assert.equal(h!.shut?.until, "2026-06-15T08:00:00.000Z"); assert.equal(h!.next?.at, "2026-06-15T08:30:00.000Z");
  });
  it("where it cannot be said, it is kept, and whoever watches hears of it", async () => {
    const w = await on(made((b) => { handing({ to: [{ who: "Service desk", where: { tool: "open_ticket" } }] })(b); b.tools.push(TICKET); b.watch = WATCH; }), model({ say: "x" }), { weather: [{ platform: "chat", does: "is down" }] } as never);
    await w.say("I need a real person");
    assert.equal((await w.agent.handovers()).length, 1); assert.deepEqual((await told(w)).map((t) => t.who), ["Ops"]);
  });
});

describe("watch", () => {
  it("tells that the model gives no answer, once, then with how often", async () => {
    const w = await on(made(watching()), model(down, down, down, down));
    await w.say("Hi"); await w.say("Hi"); await w.say("Hi"); assert.equal((await told(w)).length, 1);
    w.clock.move(61 * 6e4); await tick(w.agent); const all = await told(w);
    assert.equal(all.length, 2); assert.match(all[1]!.text, /2 times since/);
  });
  it("tells of a platform that is down, and of a write nobody knows about", async () => {
    const w = await on(made(watching()), model({ use: "chase", with: { invoice: "i-1" } }, { say: "It is not known." }), { weather: [{ platform: "chat", does: "is down", call: "chat.messages.send" }] } as never);
    await w.say("Chase it"); const says = (await told(w)).map((t) => t.text).join("\n");
    assert.match(says, /not known whether/); assert.match(says, /does not answer|is not working/);
  });
  it("tells of a limit", async () => {
    const w = await on(made(watching({}, (b) => { b.guards = { limits: [{ calls: 1, per: "day" }] }; })), model(uses(["find_overdue", {}], ["find_overdue", {}]), { say: "x" }));
    await w.say("Which?"); assert.match((await told(w))[0]!.text, /limit of 1 calls/);
  });
  it("tells of a start and a question that came due while nothing ran", async () => {
    const w = await on(made((b) => { b.watch = WATCH; b.starts.push({ on: "schedule", cron: "0 10 * * *", zone: "UTC", do: "Look" } as never); }), model({ use: "chase", with: { invoice: "i-1" } }, { say: "x" }));
    await w.say("Chase it"); await tick(w.agent); w.clock.move(5 * 36e5); await tick(w.agent);
    const says = (await told(w)).map((t) => t.text).join("\n"); assert.match(says, /Nothing was running from 2026-06-15 09:00 UTC to 2026-06-15 14:00 UTC/); assert.match(says, /was due at 2026-06-15 10:00 UTC and was not done/); assert.match(says, /has not answered/);
  });
  it("tells of a run that was cut off in the middle", async () => {
    const w = await on(made(watching()), model({ say: "x" })); const r = await w.say("Hi");
    const run = structuredClone(r.run); run.state = "running"; await w.store.set(`run/invoice-chaser/${run.id}`, run); await w.store.set(`going/invoice-chaser/${run.id}`, { talk: "t", at: w.clock.now() });
    w.clock.move(10 * 6e4); await tick(w.agent); assert.equal((await told(w)).length, 0);
    w.clock.move(40 * 6e4); await tick(w.agent); assert.match((await told(w)).map((t) => t.text).join(), /was cut off in the middle/);
  });
  it("keeps what can wait until the quiet hours are over, and not what cannot", async () => {
    const quiet = { from: "08:00", to: "11:00", zone: "UTC" }, w = await on(made(watching({ quiet })), model({ use: "find_overdue", with: {} }, { say: "x" }, down), { weather: [{ platform: "ledger", does: "is down" }] } as never);
    await w.say("Which?"); assert.equal((await told(w)).length, 0);
    await w.say("Which?"); assert.equal((await told(w)).length, 1);
    w.clock.move(2.1 * 36e5); await tick(w.agent); assert.match((await told(w)).at(-1)!.text, /ledger|Ledger/);
  });
  it("uses the other place when the first cannot be reached, and tries again when neither can", async () => {
    const tool = { who: "Ops", where: { tool: "open_ticket" } as const };
    const both = watching({ tell: { ...tool, or: { front: "web", channel: "#ops" } } }, (b) => { b.platforms.find((p) => p.id === "chat")!.as = "service"; b.tools.push(TICKET); }), w = await on(made(both), model(down), { weather: [{ platform: "chat", does: "is down" }] } as never);
    await w.say("Hi"); assert.deepEqual((await told(w))[0]!.where, { front: "web", channel: "#ops" });
    const v = await on(made(watching({ tell: tool }, (b) => { b.platforms.find((p) => p.id === "chat")!.as = "service"; b.tools.push(TICKET); })), model(down), { weather: [{ platform: "chat", call: "chat.messages.send", does: "is down", times: 1 }] } as never);
    await v.say("Hi"); assert.equal((await told(v)).length, 0); assert.ok((await notices(v.agent.w))[0]!.failed);
    v.clock.move(6 * 6e4); await tick(v.agent); const [left] = await notices(v.agent.w); assert.equal((await told(v)).length, 1, left?.failed);
  });
});

describe("in a test", () => {
  const play = (m: Made, t: Partial<Test>) => runTest(m, { name: "t", then: [], ...t } as Test);
  it("told, handed, a time of day, a model that is down, and that it must not ask", async () => {
    const m = made(watching({}, handing()));
    const r = await play(m, { at: "14:30", say: ["Which are late?", "Get me a human"], script: [{ use: "find_overdue" }, { say: "INV-0042" }, { model: "is down" }], then: [{ asks: false }, { told: "Ops", says: "no answer", times: 1 }, { told: "#support" }, { handed: true, to: "Support", because: "asked" }, { answer: "passed this on" }] });
    assert.deepEqual(r.met.filter((x) => !x.ok), []); assert.match(r.runs[0]!.began, /T14:30/);
    const no = await play(made(), { given: LATE, say: ["Chase it"], script: [{ use: "chase", with: { invoice: "i-1" } }, { say: "x" }], then: [{ asks: false }, { told: "Ops" }, { handed: true }] });
    assert.deepEqual(no.met.map((x) => [x.ok, x.says]), [[false, "It asked first"], [false, "Nobody was told"], [false, "It was not handed to anybody"]]);
  });
  it("lets time pass with no flow at all", async () => {
    const r = await play(made(handing({ after: [{ minutes: 15, then: "say so" }] })), { say: ["Get me a human"], script: [{ say: "Support has it." }], later: [{ after: "1 hour" }], then: [{ answer: "has not answered yet" }] });
    assert.deepEqual(r.met.filter((x) => !x.ok), []);
  });
  it("a step may go on without its platform, says so, and code is given the time", async () => {
    const m = made((b) => { free(b); b.tools = [{ name: "tell_all", use: "Tells everybody", input: {}, steps: [{ id: "who", call: "ledger.invoices.list", failed: "go on" }, { id: "say", code: "say.ts" }, { id: "tell", call: "chat.messages.send", with: { channel: "ops", text: "{steps.say}" } }] }]; }, { code: async () => (g) => `${g.now} ${(g.failed as Record<string, string>).who ? "without the ledger" : "with it"}` });
    const r = await play(m, { weather: [{ platform: "ledger", does: "is down" }], say: ["Tell all"], script: [{ use: "tell_all" }, { say: "Done, without the ledger." }], then: [{ calls: "chat.messages.send", with: { text: "2026-06-15T09:0*" }, times: 1 }] });
    const sent = r.runs[0]!.steps.find((s) => s.call === "chat.messages.send")!; assert.match((sent.send as { text: string }).text, /^2026-06-15T09:\S+ without the ledger$/);
    const stop = await play(made((b) => { free(b); b.tools = [{ name: "tell_all", use: "x", input: {}, steps: [{ id: "who", call: "ledger.invoices.list" }, { id: "tell", call: "chat.messages.send", with: { channel: "ops", text: "x" } }] }]; }), { weather: [{ platform: "ledger", does: "is down" }], say: ["Tell all"], script: [{ use: "tell_all" }, { say: "No." }], then: [{ never: "chat.messages.send" }] });
    assert.equal(stop.ok, true);
  });
});
