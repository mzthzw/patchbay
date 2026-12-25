// Two payments of 400 are one of 800: an amount that decides something is measured with what went to the same place that day.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint, Tool } from "../../src/blueprint/types.ts";
import type { Operation } from "../../src/catalogue/types.ts";
import { amountsRules } from "../../src/guide/amounts.ts";
import { NotTheirs } from "../../src/runtime/agent.ts";
import { added, placesOfPay } from "../../src/runtime/sofar.ts";
import { shelf } from "../help/ledger.ts";
import { LATE, made, model, on as play0, uses } from "../help/play.ts";

const INES = "ines.holm@brightwater.example", OSRIC = { id: "osric.bell", name: "Osric Bell", email: "osric.bell@brightwater.example" };
const calls = () => { const all = shelf(), pay = structuredClone(all.get("ledger.payments.create")!); Object.assign(pay.body!.fields!, { currency: { type: "string" }, customerId: { type: "string" } }); return { ...all, get: (id: string) => (all.get(id)?.id === pay.id ? structuredClone(pay) : all.get(id)) } as never; };
/** Bills with a great deal still owed, so that the platform has nothing against it. */
const OWED = { given: { ...LATE, "ledger.Invoice": ["i-1", "i-2", "i-3"].map((invoiceId, i) => ({ invoiceId, number: `INV-004${i}`, status: "APPROVED", total: 1e5, amountDue: i === 2 ? 140 : 1e5, customerId: "c-1" })) } };
const on = async (...[m, port, more]: Parameters<typeof play0>) => { const w = await play0(m, port, { ...OWED, ...more }); return { ...w, sent: (call: string) => w.sent(call).filter((l) => l.status! < 300) }; };
const text = (required = false) => ({ type: "text", about: "It", required }), PAY = { name: "pay", use: "Records a payment", input: { invoice: text(true), amount: { type: "number", about: "How much", required: true }, currency: text(), customer: text() }, steps: [{ id: "pay", call: "ledger.payments.create", with: { invoiceId: "input.invoice", amount: "input.amount", currency: "input.currency", customerId: "input.customer" } }] } as unknown as Tool;
const agent = (more: Partial<Blueprint> & object, tool: object = {}, books?: object[]) => made((b) => {
  b.tools = [{ ...PAY, ...tool } as Tool]; b.platforms.find((p) => p.id === "ledger")!.money = "whole"; b.rules.ask = { ...b.rules.ask, money: "never" }; b.guards = { twice: "mark" } as never; delete b.handover; Object.assign(b, more);
}, { calls: calls(), ...(books ? { books: books as never } : {}) });
type Pay = [amount: number, invoice?: string, currency?: string, customer?: string];
const used = ([amount, invoice = "i-1", currency, customer]: Pay): [string, unknown] => ["pay", { amount, invoice, ...(currency ? { currency } : {}), ...(customer ? { customer } : {}) }];
/** Each payment in a conversation of its own. */
const play = async (made: ReturnType<typeof agent>, ...pays: Pay[]) => {
  const port = model(...pays.flatMap((p) => [uses(used(p)), { say: "Done." }])), w = await on(made, port), out: Awaited<ReturnType<typeof w.say>>[] = [];
  for (const [i] of pays.entries()) out.push(await w.say("Pay", w.me, `t${i}`));
  return { w, out, n: () => w.sent("ledger.payments.create").length, because: (i: number) => JSON.stringify(out[i]!.waiting[0]?.because ?? ""), heard: () => JSON.stringify(port.asks.at(-1)) };
};
const two = { approvals: { two: { over: 1000, currency: "GBP", who: OSRIC.email } } }, book = (...rules: object[]) => [{ patchbay: 1, name: "money", title: "Money", about: "", currency: "GBP", facts: { amount: { type: "money", about: "How much", currency: "GBP" } }, rules: rules.map((r, i) => ({ id: `M-${i + 1}`, says: "The rule.", on: "ledger.payments.create", ...r })) }];
const ask = { do: "ask", who: { group: "finance" } };

describe("the second person", () => {
  it("is asked once the day's payments for one record pass the amount, and not where they come to it exactly", async () => {
    const at = await play(agent(two), [400], [600]); assert.equal(at.n(), 2); assert.equal(at.out[1]!.waiting.length, 0);
    const over = await play(agent(two), [400], [600.01]); assert.equal(over.n(), 1); assert.match(over.because(1), /Two people have to say yes over 1,000 GBP, and it moves 600\.01, which with the 400 moved for i-1 today makes 1,000\.01/);
  });
  it("adds up pence without a rest", async () => assert.equal((await play(agent({ approvals: { two: { over: 0.3, currency: "GBP", who: OSRIC.email } } }), [0.1], [0.2])).n(), 2));
  it("another record, or another day, begins at nought", async () => {
    assert.equal((await play(agent(two), [900], [900, "i-2"])).n(), 2);
    const w = await on(agent(two), model(uses(used([900])), { say: "Done." }, uses(used([900])), { say: "Done." })); await w.say("Pay", w.me, "a"); await w.clock.wait(864e5); await w.say("Pay", w.me, "b"); assert.equal(w.sent("ledger.payments.create").length, 2);
  });
  it("the day ends at midnight in the agent's own time zone", async () => {
    const b = agent({ ...two, starts: [{ on: "schedule", cron: "0 9 * * *", zone: "America/New_York", do: { say: "Look" } }] as never }), w = await on(b, model(uses(used([900])), { say: "Done." }, uses(used([900])), uses(used([900])), { say: "Done." }), { today: "2026-03-02" });
    const to = (at: string) => w.clock.wait(Date.parse(at) - w.clock.now());
    await to("2026-03-03T01:00:00Z"); await w.say("Pay", w.me, "a"); assert.equal(w.sent("ledger.payments.create").length, 1);
    await to("2026-03-03T04:30:00Z"); assert.equal((await w.say("Pay", w.me, "b")).waiting.length, 1);
    await to("2026-03-03T05:30:00Z"); await w.say("Pay", w.me, "c"); assert.equal(w.sent("ledger.payments.create").length, 2);
  });
  it("one supplier under two bills is one supplier", async () => { const r = await play(agent(two), [900, "i-1", "GBP", "c-1"], [900, "i-2", "GBP", "c-1"]); assert.equal(r.n(), 1); assert.match(r.because(1), /900 GBP moved for c-1 today makes 1,800 GBP/); });
  it("what was refused or not done does not count", async () => {
    const r = await play(agent({ ...two, limits: { amount: { most: 950, currency: "GBP" } } }), [960], [900]); assert.equal(r.n(), 1);
    const none = await play(agent(two), [900, "i-none"], [900, "i-none"]); assert.equal(none.n(), 0); assert.equal(none.out[1]!.waiting.length, 0);
  });
  it("three in one go are told apart as they are made", async () => {
    const w = await on(agent(two), model(uses(used([400]), used([401]), used([402])), { say: "Done." })), r = await w.say("Pay"); assert.equal(w.sent("ledger.payments.create").length, 2); assert.equal(r.waiting.length, 1);
  });
});
describe("two currencies", () => {
  it("are not added up: somebody is asked, and told why", async () => { const r = await play(agent({ limits: { amount: { most: 1000, currency: "GBP" } } }), [10, "i-1", "GBP"], [10, "i-1", "GBP"]); assert.equal(r.n(), 2); const m = await play(agent({}, { ask: { over: 1000, field: "input.amount" } }), [10, "i-1", "EUR"], [10, "i-1", "GBP"]); assert.equal(m.n(), 1); assert.match(m.because(1), /10 EUR was moved for i-1 today already, and two currencies are not added up/); });
  it("and nobody is asked where no amount decides anything", async () => { const r = await play(agent({}), [10, "i-1", "EUR"], [10, "i-1", "GBP"]); assert.equal(r.n(), 2); });
  it("a call that names none goes with the one there is", () => {
    assert.deepEqual(added({ GBP: 5 }, { amount: 1 }), { before: 5 }); assert.deepEqual(added({ GBP: 5, "": 2 }, { amount: 1, currency: "GBP" }), { before: 7 });
    assert.equal(added({ GBP: 5, EUR: 2 }, { amount: 1 }).cannot, "currency"); assert.equal(added({ GBP: 5, EUR: 0 }, { amount: 1, currency: "GBP" }).cannot, undefined); assert.equal(added({ "?": 1 }, { amount: 1 }).cannot, "unknown");
  });
});
describe("the largest amount, a tool's own asking and handing over", () => {
  it("never moves more than that for one place in a day", async () => {
    const most = { limits: { amount: { most: 1000, currency: "GBP" } } }; assert.equal((await play(agent(most), [400], [600])).n(), 2);
    const r = await play(agent(most), [400], [600.01]); assert.equal(r.n(), 1); assert.equal(r.out[1]!.waiting.length, 0); assert.match(r.heard(), /which with the 400 moved for i-1 today makes 1,000\.01, and this agent never moves more than 1,000 GBP/);
  });
  it("a tool that asks over an amount asks for the day's", async () => { const t = { ask: { over: 500, field: "input.amount", currency: "GBP" } }; assert.equal((await play(agent({}, t), [250], [250])).n(), 2); const r = await play(agent({}, t), [400], [400]); assert.equal(r.n(), 1); assert.match(r.because(1), /With the 400 moved for i-1 today, this makes 800/); });
  it("what a person has to do goes to them", async () => { const h = { handover: { to: [{ who: "Finance", where: { front: "web", channel: "#finance" } }], over: { amount: 500, currency: "GBP" } } as never }; assert.equal((await play(agent(h), [250], [250])).n(), 2); assert.equal((await play(agent(h), [400], [400])).n(), 1); });
});
describe("a rule book", () => {
  it("asks for the day's amount where it is held against a fixed one", async () => {
    for (const when of ["amount > 1000 GBP", "1000 GBP < amount", "amount + 0 GBP > 1000 GBP", "amount > 500 GBP * 2"]) { const at = await play(agent({}, {}, book({ when, then: ask })), [400], [600]); assert.equal(at.n(), 2, when); const r = await play(agent({}, {}, book({ when, then: ask })), [400], [601]); assert.equal(r.n(), 1, when); assert.match(r.because(1), /With the 400/); }
  });
  it("counts as the call does where no fact says what the number is", async () => { const plain = [{ ...book({ when: "amount > 1000", then: ask })[0]!, facts: undefined }]; assert.equal((await play(agent({}, {}, plain), [400], [601])).n(), 1); });
  it("stops for it, and lets go only what is small with the rest of the day", async () => {
    const stop = await play(agent({}, {}, book({ when: "amount > 1000 GBP", then: { do: "stop", tell: "Too much." } })), [400], [601]); assert.equal(stop.n(), 1); assert.match(stop.heard(), /Too much/);
    const small = agent({}, {}, book({ when: "amount <= 500 GBP", then: { do: "allow" } })); small.blueprint.rules.ask = { ...small.blueprint.rules.ask, money: "always" }; const r = await play(small, [300], [300]); assert.equal(r.n(), 1); assert.equal(r.out[1]!.waiting.length, 1);
  });
  it("the one amount alone is held against what the invoice is for", async () => {
    const b = book({ when: "amount > due", then: { do: "stop", tell: "More than is owed." } }); (b[0]!.facts as Record<string, unknown>).due = { type: "money", about: "Owed", currency: "GBP", read: { call: "ledger.invoices.get", with: { invoiceId: "= invoiceId" }, give: "amountDue" } };
    const r = await play(agent({}, {}, b), [70, "i-3"], [70, "i-3"]); assert.equal(r.n(), 2);
  });
  it("bands ask whoever the day's amount belongs to, and not both", async () => {
    const r = await play(agent({}, {}, book({ when: "amount <= 500 GBP and amount > 300 GBP", then: { do: "ask", who: { group: "team" } } }, { when: "amount > 500 GBP", then: { do: "ask", who: { group: "board" } } })), [200], [400]); assert.equal(r.n(), 1); assert.match(JSON.stringify(r.out[1]!.waiting[0]!.who), /board/); assert.doesNotMatch(JSON.stringify(r.out[1]!.waiting[0]), /team/);
    const gap = await play(agent({}, {}, book({ when: "amount <= 500 GBP and amount > 300 GBP", then: ask })), [200], [400]); assert.equal(gap.n(), 1);
  });
  it("the table of amounts names whoever agrees to the day's", async () => {
    const t = amountsRules("late-invoice-chaser", "Money", [{ most: 500, who: INES }, { most: "more", who: OSRIC.email }], { "ledger.payments.create": "amount" }, "GBP");
    const w = await on(agent({}, {}, [t]), model(uses(used([400])), { say: "Done." }, uses(used([101])), { say: "Done." })), a = await w.say("Pay", w.me, "a"); await w.agent.answer(a.waiting[0]!.id, { person: { id: "ines.holm", name: "Ines Holm", email: INES }, yes: true }); assert.equal(w.sent("ledger.payments.create").length, 1);
    const b = await w.say("Pay", w.me, "b"); await assert.rejects(w.agent.answer(b.waiting[0]!.id, { person: { id: "ines.holm", name: "Ines Holm", email: INES }, yes: true }), NotTheirs); await w.agent.answer(b.waiting[0]!.id, { person: OSRIC, yes: true }); assert.equal(w.sent("ledger.payments.create").length, 2);
  });
});
describe("whom a call names", () => {
  const op = (path: string, record = "Payment", params: string[] = []) => ({ id: "x.y.z", record, effect: "money", call: { protocol: "rest", method: "POST", path }, params: params.map((name) => ({ name, in: "path", required: true, type: "string" })) }) as unknown as Operation, names = (o: Operation, given: object) => placesOfPay(o, { id: "x", as: "service", auth: "key" }, given).map((p) => p.says);
  it("the recipient and the record, wherever they stand, and not the account it is paid from", () => {
    assert.deepEqual(names(op("/v1/refunds"), { charge: "ch_1", amount: 5, metadata: { order: "o-1" } }), ["ch_1"]);
    assert.deepEqual(names(op("/Payments"), { Payments: [{ Invoice: { InvoiceID: "inv-1" }, Account: { AccountID: "bank-1" }, Amount: 5 }] }), ["inv-1"]);
    assert.deepEqual(names(op("/account/{accountId}/transactions", "Transaction", ["accountId"]), { accountId: "acc-1", recipientId: "r-1", amount: 5 }), ["r-1"]);
    assert.deepEqual(names(op("/customers/{id}/credit", "Credit", ["id"]), { id: "cus_9", amount: 5 }), ["cus_9"]);
    assert.deepEqual(names(op("/pay"), { VendorRef: { value: "56", name: "Alderfinch Joinery" }, TotalAmt: 5 }), ["56"]);
    assert.deepEqual(names(op("/pay"), { from_account: "a", creditorAccount: { iban: "GB00TEST" }, payment: 50 }), ["GB00TEST"]);
  });
  it("a lone account counts, and an amount by itself names nobody", () => { assert.deepEqual(names(op("/transfers"), { account: "acc_1", amount: 5 }), ["acc_1"]); assert.deepEqual(names(op("/transfers"), { amount: 5, currency: "GBP" }), []); });
  it("one person is one, however the field is called", () => { const k = (g: object) => placesOfPay(op("/p"), { id: "x", as: "service", auth: "key" }, g)[0]!.key; assert.equal(k({ vendor_id: "v-1" }), k({ Vendor: { id: "V-1" } })); assert.notEqual(k({ vendor_id: "12" }), k({ bill_id: "12" })); });
});
