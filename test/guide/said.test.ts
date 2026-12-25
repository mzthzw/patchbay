// What is read from a sentence, and above all what is not.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint, Field } from "../../src/blueprint/types.ts";
import { amountsOf } from "../../src/guide/amounts.ts";
import { limitsIn } from "../../src/guide/read.ts";
import { amountAnswer, filled, moneyIn } from "../../src/guide/said.ts";
import { plainModel } from "../../src/server/plain.ts";

const f = (type: Field["type"], about: string, more: Partial<Field> = {}): Field => ({ type, about, required: true, ...more });
const PAY = { payment: f("text", "The payment's id, such as ch_Fern0042"), amount: f("number", "How much to give back") };
const got = (input: Record<string, Field>, said: string, verb = "refund") => filled(input, said, verb), full = (input: Record<string, Field>, said: string, verb = "refund") => { const r = got(input, said, verb); assert.equal(r.missing, undefined, `${said}: ${r.missing}`); return r.with; };
const asks = (input: Record<string, Field>, said: string, re: RegExp, verb = "refund") => { const r = got(input, said, verb); assert.match(r.missing ?? `nothing asked: ${JSON.stringify(r.with)}`, re, said); };

test("a number that is not written as money is never an amount", () => {
  for (const s of ["Refund ch_Fern0042 on case 7", "Refund on case 7, payment ch_Fern0042", "Refund payment ch_Fern0042, 7", "Refund ch_Fern0042 #7", "Refund ch_Fern0042 7 days late", "Refund ch_Fern0042 of 5 June 2026", "Refund ch_Fern0042 for 3 jars", "Refund 7% of ch_Fern0042", "Refund 40 on ch_Fern0042"]) { asks(PAY, s, /How much to give back\. Write the amount with its currency/); assert.equal("amount" in got(PAY, s).with, false, s); }
});
test("a sign, a code or the word makes it one, and the case stays a case", () => {
  for (const [s, n] of [["£7", 7], ["£1,200.50", 1200.5], ["20 GBP", 20], ["GBP 20", 20], ["20 pounds", 20], ["€3.50", 3.5], ["50 pence", 0.5], ["50p", 0.5], ["£2k", 2000], ["£1.5 million", 1.5e6]] as const) assert.deepEqual(full(PAY, `Refund ${s} on ch_Fern0042 for case 7`), { payment: "ch_Fern0042", amount: n }, s);
  assert.deepEqual(full(PAY, "Refund ch_Fern0042, amount 40"), { payment: "ch_Fern0042", amount: 40 });
});
test("an amount that can be read two ways is asked for", () => {
  for (const s of ["€1.234", "€1.234,50", "£20-30", "£20 or £30", "-£20", "1 200 €", "£1 200", "£20 of the £100", "20 pounds of flour"]) asks(PAY, `Refund ${s} on ch_Fern0042`, /How much/);
});
test("a sign belongs to the number it stands before, and a rough amount or a not is no amount to pay", () => {
  assert.deepEqual(full({ bill: f("text", "The id that find_bills gives"), amount: f("number", "How much to pay") }, "Pay bill 12 £300", "pay_bill"), { bill: "12", amount: 300 });
  assert.deepEqual(moneyIn("case 7 GBP 20").map((m) => m.amount), [20]); assert.equal(moneyIn("$7 AUD")[0]!.currency, "AUD"); assert.equal(moneyIn("£7 EUR")[0]!.amount, undefined);
  for (const s of ["Refund up to £7 on ch_Fern0042", "Refund less than £7 on ch_Fern0042", "Refund ch_Fern0042, amount 7 of 10"]) asks(PAY, s, /How much/);
  asks(PAY, "Don't refund £7 on ch_Fern0042", /no money is to move/); assert.deepEqual(full({ over: f("number", "Only above this amount") }, "What is over £500", "find_overdue"), { over: 500 });
});
test("a field counted in pence gets pence, and a whole one no half pounds", () => {
  const p = { ...PAY, amount: f("whole", "How much, in pence") }; assert.equal(full(p, "Refund £20 on ch_Fern0042").amount, 2000); assert.equal(full(p, "Refund 50p on ch_Fern0042").amount, 50); assert.equal(full(p, "Refund ¥500 on ch_Fern0042").amount, 500);
  asks(p, "Refund ch_Fern0042, amount 20", /How much/);
  asks({ ...PAY, amount: f("whole", "How much, in pounds") }, "Refund £12.50 on ch_Fern0042", /How much/);
  asks({ ...PAY, amount: f("number", "How much, in GBP") }, "Refund €20 on ch_Fern0042", /How much/); asks({ ...PAY, amount: f("number", "How much, in GBP") }, "Refund $20 on ch_Fern0042", /How much/);
});
test("where the amount may be left out, one that was half said is still asked for", () => {
  const p = { ...PAY, amount: f("number", "How much; all of it where this is left out", { required: false }) };
  assert.deepEqual(full(p, "Refund ch_Fern0042"), { payment: "ch_Fern0042" });
  asks(p, "Refund 40 on ch_Fern0042", /How much/); asks(p, "Refund €1.234 on ch_Fern0042", /How much/);
  asks({ payment: PAY.payment }, "Refund £20 on ch_Fern0042", /without "£20"/);
});
test("an id comes only from what is called that, or has its shape", () => {
  asks(PAY, "Refund £20 on case CASE-7", /payment's id/); asks(PAY, "Refund £20 on case 7", /payment's id/); asks(PAY, "Refund £20", /payment's id/); for (const w of ["ch_1 or ch_2", "payment ch_1 or ch_2", "payments ch_1 and ch_2", "payment ch_1, ch_2"]) asks(PAY, `Refund £20 on ${w}`, /payment's id/);
  const inv = { invoice: f("text", "Its id") }; assert.deepEqual(full(inv, "Chase invoice INV-0042", "chase"), { invoice: "INV-0042" }); assert.deepEqual(full(inv, "Chase INV-0042", "chase"), { invoice: "INV-0042" }); assert.deepEqual(full(inv, "Chase invoice number 42", "chase"), { invoice: "42" });
  asks(inv, "Chase 42", /Its id/, "chase"); asks(inv, "Chase customer C-12", /Its id/, "chase");
  const both = { ticket: f("whole", "The ticket's number, such as 35436"), order: f("text", "The order's id") }; assert.deepEqual(full(both, "Link order A-77 to ticket 35436", "link"), { ticket: 35436, order: "A-77" }); asks(both, "Link A-77 to B-78", /ticket's number/, "link");
});
test("dates are whole dates, each for the field that is called so", () => {
  const span = { from: f("date", "First day"), to: f("date", "Last day") }; assert.deepEqual(full(span, "Book from 5 June 2026 to 2026-06-12", "book"), { from: "2026-06-05", to: "2026-06-12" }); asks(span, "Book 2026-06-12", /First day/, "book");
  const one = { day: f("date", "Which day") }; assert.deepEqual(full(one, "Book June 5, 2026", "book"), { day: "2026-06-05" }); for (const s of ["Book 05/06/2026", "Book 5 June", "Book 2026-02-31", "Book 2026-06-12 or 2026-06-13", "Book 5"]) asks(one, s, /Which day/, "book");
});
test("a quantity stands beside what is counted", () => {
  const q = { sku: f("text", "The jar's code, such as JAR-12"), quantity: f("whole", "How many") }; assert.deepEqual(full(q, "Order 3 jars of JAR-12", "order"), { sku: "JAR-12", quantity: 3 }); assert.deepEqual(full(q, "Order JAR-12, quantity 3", "order"), { sku: "JAR-12", quantity: 3 });
  for (const s of ["Order JAR-12 for case 7", "Order JAR-12 for £7", "Order JAR-12 within 3 days", "Order 2 jars or 3 boxes of JAR-12", "Order 2.5 jars of JAR-12"]) asks(q, s, /How many/, "order");
  assert.deepEqual(full({ days: f("whole", "Only those at least this many days late") }, "What is 10 days late", "find_late"), { days: 10 }); asks({ days: f("whole", "Only those at least this many days late") }, "What is late on case 7", /days late/, "find_late");
});
test("a name is a name, and two of them are asked about", () => {
  const who = { customer: f("text", "The name of the customer") }; assert.deepEqual(full(who, "Look up Alder & Finch Ltd", "look_up"), { customer: "Alder & Finch Ltd" }); assert.deepEqual(full(who, "What does customer Rolf Aske owe", "look_up"), { customer: "Rolf Aske" }); assert.deepEqual(full(who, 'Look up "de Vries"', "look_up"), { customer: "de Vries" });
  assert.deepEqual(full(who, "Look up Marta", "look_up"), { customer: "Marta" });
  for (const s of ["The customer wants a refund", "Look up Rolf Aske and also Ines Holm", "Look up case 7 on Monday"]) asks(who, s, /name of the customer/, "look_up");
});
test("a choice is a whole word, and only one of them", () => {
  const c = { state: f("choice", "Which", { choices: ["open", "closed", "paid", "part paid"] }) }; assert.deepEqual(full(c, "List what is part paid", "list"), { state: "part paid" }); asks(c, "List what was reopened", /Which/, "list"); asks(c, "Change open to closed", /Which/, "change");
});
test("the answer to a question for an amount is that amount and nothing else", () => {
  assert.deepEqual(amountAnswer("£2,000 a day"), { amount: 2000, currency: "GBP" }); assert.deepEqual(amountAnswer("at most 2k"), { amount: 2000 }); assert.deepEqual(amountAnswer("2000 EUR"), { amount: 2000, currency: "EUR" }); assert.deepEqual(amountAnswer("1000"), { amount: 1000 });
  for (const s of ["on case 7", "case 7", "2000 for 3 cases", "1.234", "£20 or £30", "none", "INV 0042", "5 cases"]) assert.equal(amountAnswer(s), undefined, s);
  assert.deepEqual(moneyIn("INV 0042 on 5 June"), []);
});
test("the guide takes no amount that can be read two ways either", () => {
  for (const s of ["up to 1.000 ines@alderfinch.example, above that osric@alderfinch.example", "up to 10,00 ines@alderfinch.example, above that osric@alderfinch.example"]) assert.match((amountsOf(s) as { wrong: string }).wrong, /two amounts/);
  assert.deepEqual(limitsIn("Anything over €1,50 needs a yes"), []); assert.equal(limitsIn("Anything over £1,500 needs a yes")[0]!.amount, 1500);
});
test("with no model, a refund on a case without its amount moves nothing and asks", async () => {
  const b = { tools: [{ name: "refund", use: "Gives money back", input: PAY, steps: [] }], flows: [] } as unknown as Blueprint, say = async (text: string) => (await plainModel(b).turn({ messages: [{ role: "user", content: [{ type: "text", text }] }], tools: [{ name: "refund" }] } as never, () => {}));
  const no = await say("Refund ch_Fern0042 on case 7"); assert.equal(no.stop, "end_turn"); assert.match((no.content[0] as { text: string }).text, /How much to give back/);
  const yes = await say("Refund £12.50 of ch_Fern0042 on case 7"); assert.deepEqual((yes.content[0] as { input: unknown }).input, { payment: "ch_Fern0042", amount: 12.5 });
});
test("a text in quotes goes to the field it is named after, and to none when two need one", () => {
  const input = { ticket: { type: "text", about: "The ticket it was reported in", required: true }, home: { type: "text", about: "The address", required: true } } as never;
  assert.deepEqual(filled(input, 'See a damp home through, ticket HOME-7, home "4 Quay Row"').with, { ticket: "HOME-7", home: "4 Quay Row" });
  const r = filled(input, 'See a damp one through, "4 Quay Row"'); assert.deepEqual(r.with, {}); assert.ok(r.missing);
});
