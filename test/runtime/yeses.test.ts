// Two people for one yes, and nobody for their own request.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { check } from "../../src/blueprint/check.ts";
import { patched, read } from "../../src/blueprint/file.ts";
import { NotTheirs } from "../../src/runtime/agent.ts";
import { amountsRules } from "../../src/guide/amounts.ts";
import { CHASER, shelf } from "../help/ledger.ts";
import { letPass } from "../../src/runtime/trial.ts";
import { made, model, on } from "../help/play.ts";

const OSRIC = { id: "osric.bell", name: "Osric Bell", email: "osric.bell@brightwater.example" }, INES = { id: "ines.holm", name: "Ines Holm", email: "ines.holm@brightwater.example" };
const book = (who: unknown) => ({ books: [{ patchbay: 1, name: "money", title: "Money", rules: [{ id: "M-1", says: "Finance agrees to payments.", on: "ledger.payments.create", then: { do: "ask", who } }] }] as never });
const agent = (approvals: object, more: Parameters<typeof made>[1] = {}, change: (b: Blueprint) => void = () => {}) => made((b) => {
  b.tools.push({ name: "pay", use: "Records a payment", input: { invoice: { type: "text", about: "Its id", required: true }, amount: { type: "number", about: "How much", required: true } }, steps: [{ id: "pay", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: "input.amount" } }] });
  b.platforms.find((p) => p.id === "ledger")!.money = "whole"; (b as { approvals?: object }).approvals = approvals; change(b);
}, more);
const pay = (amount: number) => ({ use: "pay", with: { invoice: "i-1", amount } });
const play = async (amount: number, approvals: object, more?: Parameters<typeof made>[1], change?: (b: Blueprint) => void) => { const w = await on(agent(approvals, more, change), model(pay(amount), { say: "Paid." }, { say: "Not paid." })), r = await w.say("Pay it"); return { w, r, paid: () => w.sent("ledger.payments.create").length }; };
const two = { over: 100, currency: "GBP", who: OSRIC.email };

describe("two people for one yes", () => {
  it("up to the amount one is enough", async () => {
    const { w, r, paid } = await play(100, { two }); await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true }); assert.equal(paid(), 1);
  });
  it("over it a second person is asked, and nothing is paid before", async () => {
    const { w, r, paid } = await play(100.01, { two }); assert.match(JSON.stringify(r.waiting[0]!.because), /Two people have to say yes over 100 GBP, and it moves 100\.01/);
    const half = await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true }); assert.equal(paid(), 0); assert.equal(half.waiting[0]!.who, OSRIC.email);
    await assert.rejects(w.agent.answer(half.waiting[0]!.id, { person: w.me, yes: true }), NotTheirs); assert.equal(paid(), 0);
    await w.agent.answer(half.waiting[0]!.id, { person: OSRIC, yes: true }); assert.equal(paid(), 1);
  });
  it("a no from the second is a no", async () => {
    const { w, r, paid } = await play(500, { two }), half = await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true }); await w.agent.answer(half.waiting[0]!.id, { person: OSRIC, yes: false }); assert.equal(paid(), 0);
  });
  it("in one group it takes two of it, and the same one never twice", async () => {
    const { w, r, paid } = await play(500, { two: { ...two, who: "finance" } }, { ...book({ group: "finance" }) }), osric = { ...OSRIC, groups: ["finance"] }, ines = { ...INES, groups: ["finance"] };
    const half = await w.agent.answer(r.waiting[0]!.id, { person: osric, yes: true }); assert.equal(half.waiting.length, 1); assert.equal(paid(), 0);
    await assert.rejects(w.agent.answer(half.waiting[0]!.id, { person: osric, yes: true }), /has to be somebody else/); await w.agent.answer(half.waiting[0]!.id, { person: ines, yes: true }); assert.equal(paid(), 1);
  });
  it("whoever is the only second does not give the first, and one name for both is refused", async () => {
    const { w, r } = await play(500, { two }, book({ group: "finance" })); await assert.rejects(w.agent.answer(r.waiting[0]!.id, { person: { ...OSRIC, groups: ["finance"] }, yes: true }), NotTheirs);
    const same = await play(500, { two }, book({ group: OSRIC.email })); assert.equal(same.r.waiting.length, 0); assert.equal(same.paid(), 0); assert.match(JSON.stringify(same.r.run.steps), /named for both/);
  });
  it("with nobody named it is refused, and the stand-in serves where there is one", async () => {
    const none = await play(500, { two: { over: 100, currency: "GBP" } }); assert.equal(none.r.waiting.length, 0); assert.equal(none.paid(), 0); assert.match(JSON.stringify(none.r.run.steps), /Nobody is named as the second/);
    const { w, r } = await play(500, { two: { over: 100, currency: "GBP" }, standIn: OSRIC.email }), half = await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true }); assert.equal(half.waiting[0]!.who, OSRIC.email);
  });
  it("holds where the agent asks nobody by itself, and where a rule lets it go", async () => {
    const { r, paid } = await play(500, { two }, {}, (b) => { b.rules.ask = { ...b.rules.ask, money: "never" }; }); assert.equal(paid(), 0); assert.equal(r.waiting.length, 1);
    const small = await play(50, { two }, {}, (b) => { b.rules.ask = { ...b.rules.ask, money: "never" }; }); assert.equal(small.paid(), 1);
  });
  it("what cannot be told counts as more", async () => {
    const all = shelf(), bare = (id: string) => { const op = all.get(id); if (op?.id !== "ledger.payments.create") return op; const x = structuredClone(op); delete x.money; for (const f of Object.values(x.body?.fields ?? {})) delete f.note; for (const f of x.params) delete f.note; return x; };
    const { r } = await play(5, { two }, { calls: { ...all, get: bare } as never }, (b) => { delete b.platforms.find((p) => p.id === "ledger")!.money; }); assert.match(JSON.stringify(r.waiting[0]!.because), /Two people .* and it is not known whether/);
  });
  it("two rules with a person each are the two", async () => {
    const both = { books: [{ patchbay: 1, name: "money", title: "Money", rules: [{ id: "M-1", says: "Finance agrees.", on: "ledger.payments.create", then: { do: "ask", who: { group: "finance" } } }, { id: "M-2", says: "The board agrees.", on: "ledger.payments.create", then: { do: "ask", who: { group: "board" } } }] }] as never };
    const { w, r, paid } = await play(500, { two }, both), osric = { ...OSRIC, groups: ["finance", "board"] }, half = await w.agent.answer(r.waiting[0]!.id, { person: osric, yes: true });
    await assert.rejects(w.agent.answer(half.waiting[0]!.id, { person: osric, yes: true }), NotTheirs); await w.agent.answer(half.waiting[0]!.id, { person: { ...INES, groups: ["board"] }, yes: true }); assert.equal(paid(), 1);
  });
});
describe("nobody for their own request", () => {
  it("whoever asked may not say yes, though they are in the group", async () => {
    const { w, r, paid } = await play(50, { notOwn: "no" }, book({ group: "finance" })); await assert.rejects(w.agent.answer(r.waiting[0]!.id, { person: { ...w.me, groups: ["finance"] }, yes: true }), /somebody else/); await w.agent.answer(r.waiting[0]!.id, { person: { ...INES, groups: ["finance"] }, yes: true }); assert.equal(paid(), 1);
  });
  it("where only they are named it goes to the stand-in, and with none it is refused", async () => {
    const { r } = await play(50, { notOwn: "no", standIn: OSRIC.email }); assert.equal(r.waiting[0]!.who, OSRIC.email);
    const none = await play(50, { notOwn: "no" }); assert.equal(none.r.waiting.length, 0); assert.equal(none.paid(), 0); assert.match(JSON.stringify(none.r.run.steps), /may not say yes to it as well/);
  });
});
describe("in a flow", () => {
  const flowed = (approvals: object) => agent(approvals, {}, (b) => { for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never; b.flows = [{ id: "settle", title: "Settles", starts: [{ on: "message" }], input: { invoice: { type: "text", about: "Which", required: true } }, steps: [{ id: "pay", title: "Pay", do: [{ id: "it", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: 500 } }] }] } as never]; });
  it("a payment takes both there as well, one after the other", async () => {
    const w = await on(flowed({ two }), model({ use: "settle", with: { invoice: "i-1" } }, { say: "Begun." }, { say: "Settled." })); await w.say("Settle it"); const paid = () => w.sent("ledger.payments.create").length;
    const [a] = await w.agent.waiting(); assert.ok(a, "it asks"); await w.agent.answer(a!.id, { person: w.me, yes: true }); assert.equal(paid(), 0);
    const [b] = await w.agent.waiting(); assert.equal(b!.who, OSRIC.email); await assert.rejects(w.agent.answer(b!.id, { person: w.me, yes: true })); assert.equal(paid(), 0); await w.agent.answer(b!.id, { person: OSRIC, yes: true }); assert.equal(paid(), 1);
  });
});
describe("check", () => {
  const says = (approvals: object, rules: object = {}) => check(patched(read(CHASER).blueprint, { approvals, rules, tools: { pay: { name: "pay", use: "Pays an invoice and gives the payment", input: { id: { type: "text", about: "x" } }, steps: [{ id: "p", call: "ledger.payments.create", with: { invoiceId: "input.id", amount: 5 } }] } } }) as never, shelf()).filter((p) => p.at.startsWith("approvals")).map((p) => `${p.level} ${p.says}`);
  it("says when nobody is left to say the second yes, or any", () => {
    assert.deepEqual(says({ two }), []); assert.match(says({ two: { over: 100, currency: "GBP" } })[0]!, /^stop two people have to say yes over 100 GBP, and nobody is named/); assert.deepEqual(says({ two: { over: 100, currency: "GBP" }, standIn: OSRIC.email }), []);
    assert.match(says({ notOwn: "no" })[0]!, /^stop whoever talks to it is the one who says yes/); assert.deepEqual(says({ notOwn: "no", standIn: OSRIC.email }), []); assert.match(says({ notOwn: "no", standIn: OSRIC.email, two })[0]!, /^stop .* never two/);
  });
});
describe("when nobody answers", () => {
  const HOURS = 36e5;
  it("the question ends when its time is up, and nothing is done", async () => {
    const { w, r, paid } = await play(50, { expires: "4 hours", nobody: "stop" }); assert.equal(Date.parse(r.waiting[0]!.until!) - w.clock.now(), 4 * HOURS);
    const [t] = await letPass(w.agent, w.clock, { until: w.clock.now() + 5 * HOURS }); assert.equal(paid(), 0); assert.equal(t!.run.id, r.run.id); assert.match(JSON.stringify(t!.run.steps), /too late/); assert.equal((await w.agent.waiting()).length, 0);
  });
  it("it goes to the stand-in, once, and their yes counts", async () => {
    const o = { expires: "4 hours", nobody: "stand-in", standIn: OSRIC.email }, { w, paid } = await play(50, o); await letPass(w.agent, w.clock, { until: w.clock.now() + 5 * HOURS }); const [q] = await w.agent.waiting(); assert.equal(q!.who, OSRIC.email); await w.agent.answer(q!.id, { person: OSRIC, yes: true }); assert.equal(paid(), 1);
    const no = await play(50, o); await letPass(no.w.agent, no.w.clock, { until: no.w.clock.now() + 9 * HOURS }); assert.equal((await no.w.agent.waiting()).length, 0); assert.equal(no.paid(), 0);
  });
  it("a rule that says how long keeps its word", async () => {
    const { r, w } = await play(50, { expires: "4 hours" }, { books: [{ patchbay: 1, name: "money", title: "Money", rules: [{ id: "M-1", says: "Finance agrees.", on: "ledger.payments.create", then: { do: "ask", who: { group: "finance" }, within: "1 hour" } }] }] as never }); assert.equal(Date.parse(r.waiting[0]!.until!) - w.clock.now(), HOURS);
  });
  it("the second of two still has to be somebody else, after a stand-in as well", async () => {
    const { w, r, paid } = await play(500, { two: { ...two, who: "finance" }, expires: "4 hours", nobody: "stand-in", standIn: OSRIC.email }, book({ group: "finance" })), osric = { ...OSRIC, groups: ["finance"] };
    await w.agent.answer(r.waiting[0]!.id, { person: osric, yes: true }); await letPass(w.agent, w.clock, { until: w.clock.now() + 5 * HOURS }); const [q] = await w.agent.waiting(); if (q) await assert.rejects(w.agent.answer(q.id, { person: osric, yes: true })); assert.equal(paid(), 0);
  });
  it("whoever answers for the agent is told, once", async () => {
    const { w } = await play(50, { expires: "4 hours", nobody: "owner" }, {}, (b) => { b.watch = { tell: { who: "Ops", where: { front: "web", channel: "#ops" } } } as never; });
    await letPass(w.agent, w.clock, { until: w.clock.now() + 9 * HOURS }); const told = JSON.stringify(await Promise.all((await w.store.list("notice/")).map((k) => w.store.get(k)))); assert.equal(told.split("did not answer in time, so it was not done").length, 2);
  });
  it("in a flow it ends as well, or goes to the stand-in", async () => {
    const flowed = (approvals: object) => agent(approvals, {}, (b) => { for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never; b.flows = [{ id: "settle", title: "Settles", starts: [{ on: "message" }], input: { invoice: { type: "text", about: "Which", required: true } }, steps: [{ id: "pay", title: "Pay", do: [{ id: "it", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: 50 } }] }] } as never]; });
    const go = async (approvals: object) => { const w = await on(flowed(approvals), model({ use: "settle", with: { invoice: "i-1" } }, { say: "Begun." }, { say: "x" })); await w.say("Settle it"); await letPass(w.agent, w.clock, { until: w.clock.now() + 5 * HOURS }); return w; };
    const a = await go({ expires: "4 hours", nobody: "stop" }); assert.equal((await a.agent.waiting()).length, 0); assert.equal((await a.agent.flows().keeper.runs())[0]!.state, "stuck"); assert.equal(a.sent("ledger.payments.create").length, 0);
    const b = await go({ expires: "4 hours", nobody: "stand-in", standIn: OSRIC.email }), [q] = await b.agent.waiting(); assert.match(q!.who, /osric\.bell/); await b.agent.answer(q!.id, { person: OSRIC, yes: true }); assert.equal(b.sent("ledger.payments.create").length, 1);
  });
});
describe("who agrees up to which amount", () => {
  const HELENA = { id: "helena.ward", name: "Helena Ward", email: "helena.ward@brightwater.example" }, rows = [{ most: 100, who: INES.email }, { most: 1000, who: OSRIC.email }, { most: "more" as const, who: HELENA.email }];
  const table = (currency = "GBP") => ({ books: [amountsRules("chaser", "Chaser", rows, { "ledger.payments.create": "amount" }, currency)] });
  const asked = async (amount: number, approvals: object = {}, change?: (b: Blueprint) => void, currency?: string) => { const p = await play(amount, approvals, table(currency), change); return { ...p, who: p.r.waiting.map((x) => x.who) }; };
  const only = async (p: Awaited<ReturnType<typeof asked>>, yes: typeof OSRIC, no: typeof OSRIC[]) => {
    const [q] = await p.w.agent.waiting(); assert.ok(q, JSON.stringify(p.r.run.steps)); for (const x of no) await assert.rejects(p.w.agent.answer(q.id, { person: x, yes: true }), NotTheirs);
    assert.equal(p.paid(), 0); await p.w.agent.answer(q.id, { person: yes, yes: true }); assert.equal(p.paid(), 1);
  };
  it("the amount itself belongs to the lower one, and a penny more to the next", async () => {
    await only(await asked(100), INES, [OSRIC, HELENA]); await only(await asked(100.01), OSRIC, [INES, HELENA]); await only(await asked(1000), OSRIC, [INES]); await only(await asked(1000.01), HELENA, [INES, OSRIC]);
  });
  it("where the platform counts in pence, 10000 is 100 pounds", async () => {
    const pence = (b: Blueprint) => { b.platforms.find((p) => p.id === "ledger")!.money = "smallest"; };
    await only(await asked(10000, {}, pence), INES, [OSRIC]); await only(await asked(10001, {}, pence), OSRIC, [INES]);
  });
  it("over the amount for two, whoever the table names is the first, and the second is another", async () => {
    const p = await asked(500, { two: { ...two, who: HELENA.email } }), [a] = await p.w.agent.waiting(); await p.w.agent.answer(a!.id, { person: OSRIC, yes: true }); assert.equal(p.paid(), 0);
    const [b] = await p.w.agent.waiting(); await assert.rejects(p.w.agent.answer(b!.id, { person: OSRIC, yes: true })); await p.w.agent.answer(b!.id, { person: HELENA, yes: true }); assert.equal(p.paid(), 1);
  });
  it("what the table says about waiting goes before the setting", async () => { const { r, w } = await asked(50, { expires: "1 hour" }); assert.ok(Date.parse(r.waiting[0]!.until!) - w.clock.now() >= 2 * 864e5); });
});
describe("check, on a question nobody answers", () => {
  const says = (approvals: object, more: object = {}) => check(patched(read(CHASER).blueprint, { approvals, ...more }) as never, shelf()).filter((p) => p.at.startsWith("approvals")).map((p) => `${p.level} ${p.says}`);
  it("stops where it would go to nobody", () => {
    assert.match(says({ nobody: "stand-in" })[0]!, /^stop .*nobody stands in/); assert.deepEqual(says({ nobody: "stand-in", standIn: OSRIC.email }), []); assert.match(says({ nobody: "owner" })[0]!, /^stop .*nobody is named under watch/); assert.deepEqual(says({ nobody: "stop", expires: "7 days" }), []);
  });
});
