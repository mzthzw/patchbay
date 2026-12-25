// A bill whose supplier never gave payment terms. It has no due date, so it is not due, not late and not paid, and the agent
// is told what is missing instead of being left to guess.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { made, model, on } from "../help/play.ts";

const BILLS = { "ledger.Invoice": [
  { invoiceId: "b-1", number: "BILL-0101", status: "APPROVED", date: "2026-05-01", termDays: 30, total: 120, amountDue: 120, customerId: "c-1" },
  { invoiceId: "b-2", number: "BILL-0102", status: "APPROVED", date: "2026-05-01", total: 80, amountDue: 80, customerId: "c-1" },
  { invoiceId: "b-3", number: "BILL-0103", status: "APPROVED", date: "2026-06-10", termDays: 30, total: 60, amountDue: 60, customerId: "c-1" },
] };
const bill = { bill: { type: "text", about: "Its id", required: true } }, get = { id: "get", call: "ledger.invoices.get", with: { invoiceId: "input.bill" } }, due = "steps.get.date + steps.get.termDays * 1 day";
const pay = { id: "pay", call: "ledger.payments.create", with: { invoiceId: "input.bill", amount: "steps.get.amountDue" } };
const agent = () => made((b: Blueprint) => {
  b.tools = [
    { name: "look", use: "Says when a bill is due", input: bill, steps: [get], give: { number: "steps.get.number", due: `= date(${due})`, late: `= ${due} < today` } },
    { name: "due", use: "Lists the bills that are due", input: {}, steps: [{ id: "find", call: "ledger.invoices.list", with: { status: "APPROVED" } }], give: { bills: "= steps.find.invoices[date + termDays * 1 day <= today].number" } },
    { name: "pay_if_due", use: "Pays a bill that is due", input: bill, steps: [get, { ...pay, when: `${due} <= today` }] },
    { name: "pay_unless_early", use: "Pays a bill unless it is early", input: bill, steps: [get, { id: "early", when: `${due} > today`, stop: "It is not due yet" }, pay] },
    { name: "remind", use: "Says when a bill is due in the channel", input: bill, steps: [get, { id: "set", call: "ledger.invoices.update", with: { invoiceId: "input.bill", dueDate: `= date(${due})` } }] },
  ] as unknown as Blueprint["tools"];
  b.rules = { ask: { read: "never", change: "never", money: "never", send: "never" } } as Blueprint["rules"]; b.tests = [];
});
async function use(name: string, input: Record<string, unknown> = {}) {
  const port = model({ use: name, with: input } as never, { say: "Done." }), w = await on(agent(), port, { given: BILLS }); await w.say("Go on");
  return { said: w.results(port.asks.at(-1)!)[0]!.content, paid: w.sent("ledger.payments.create").length, changed: w.sent("ledger.invoices.update").length };
}

test("a bill with no payment terms has no due date, and the agent is told why", async () => {
  const { said } = await use("look", { bill: "b-2" });
  assert.match(said, /not_known/); assert.match(said, /due: steps\.get\.termDays is missing/); assert.doesNotMatch(said, /2026-05-01/); assert.doesNotMatch(said, /"late":/);
  const there = await use("look", { bill: "b-1" }); assert.match(there.said, /2026-05-31/); assert.doesNotMatch(there.said, /not_known/);
});
test("it is not among the bills that are due, and the agent is told that one was left out", async () => {
  const { said } = await use("due"); assert.match(said, /BILL-0101/); assert.doesNotMatch(said, /BILL-0102|BILL-0103/); assert.match(said, /bills: 1 of the 3 in steps\.find\.invoices could not be told: termDays is missing/);
});
test("it is never paid, whichever way round the tool asks, and the agent is told why", async () => {
  for (const name of ["pay_if_due", "pay_unless_early"]) {
    assert.equal((await use(name, { bill: "b-1" })).paid, 1, `${name}: the one that is due`); assert.equal((await use(name, { bill: "b-3" })).paid, 0, `${name}: the one that is not`);
    const { said, paid } = await use(name, { bill: "b-2" }); assert.equal(paid, 0, name); assert.match(said, /steps\.get\.termDays is missing/, name);
  }
});
test("a due date that cannot be worked out is not sent as something else", async () => {
  const { said, changed } = await use("remind", { bill: "b-2" }); assert.equal(changed, 0); assert.match(said, /was not sent: dueDate: steps\.get\.termDays is missing/);
  assert.equal((await use("remind", { bill: "b-1" })).changed, 1);
});
