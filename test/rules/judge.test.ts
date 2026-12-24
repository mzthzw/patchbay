import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryStore } from "../../src/flows/store.ts";
import { openKeeper, type Past, type RuleMoment, type RuleUses } from "../../src/rules/judge.ts";
import { scriptedReader } from "../../src/rules/reader.ts";
import type { Rule, RuleBook } from "../../src/rules/types.ts";

const CREATE = { call: "xero.accounting.invoices.create", platform: "xero", record: "Invoice", effect: "create" as const };
const PAY = { call: "xero.accounting.payments.create", platform: "xero", record: "Payment", effect: "money" as const };
const book = (rules: Partial<Rule>[], more: Partial<RuleBook> = {}): RuleBook => ({
  patchbay: 1, name: "pay", title: "Payables", about: "", currency: "GBP",
  facts: { amount: { type: "money", about: "", at: "money(Total, CurrencyCode)" }, "supplier.new": { type: "yes/no", about: "", read: { call: "xero.accounting.contacts.get", with: { ContactID: "= Contact.ContactID" }, give: "count(Contacts[0].Payments) == 0" } }, reference: { type: "text", about: "", at: "InvoiceNumber" }, ...more.facts },
  ...more, rules: rules.map((r, i) => ({ id: `R-${i + 1}`, says: `Rule ${i + 1}.`, on: "xero.accounting.invoices.create", then: { do: "stop", tell: "No" }, ...r }) as Rule),
});
const moment = (fields: Record<string, unknown>, more: Partial<RuleMoment> = {}): RuleMoment => ({ on: CREATE, fields, agent: "a", conversation: "c-1", person: { id: "p-1", name: "Ada Finch", email: "ada.finch@example.com" }, today: "2026-06-15", before: [], ...more });
const keeper = (b: RuleBook | RuleBook[], uses: Partial<RuleUses> = {}) => { const reads: unknown[] = []; const k = openKeeper([b].flat(), { store: memoryStore(), read: async (call, given) => { reads.push([call, given]); return { Contacts: [{ Payments: [] }] }; }, ...uses }); assert.deepEqual(k.faults, []); return Object.assign(k, { reads }); };
const bill = { Total: 6000, CurrencyCode: "GBP", InvoiceNumber: "INV-0042", Contact: { ContactID: "c-9" } };

test("stops, and says which rule and why", async () => {
  const k = keeper(book([{ id: "PAY-04", when: "amount > 5000", then: { do: "stop", tell: "Bills over 5,000 are paid by hand." }, from: { file: "policy.md", at: "4.2" } }]));
  const v = await k.judge(moment(bill));
  assert.equal(v.go, "stop"); assert.equal(v.tell, "Bills over 5,000 are paid by hand. (PAY-04)");
  assert.deepEqual(v.rulings.map((r) => [r.rule, r.outcome, r.saw, r.from]), [["PAY-04", "stopped", { amount: { amount: 6000, currency: "GBP" } }, "policy.md, 4.2"]]);
  assert.equal((await k.judge(moment({ ...bill, Total: 5000 }))).go, "yes");
});
test("fails shut: missing, unknown, wrong currency, a broken read", async () => {
  const k = keeper(book([{ when: "amount > 5000" }]));
  for (const [fields, why] of [[{ CurrencyCode: "GBP" }, /not there/], [{ Total: "lots", CurrencyCode: "GBP" }, /lots/], [{ Total: 6000, CurrencyCode: "EUR" }, /EUR/]] as const) { const v = await k.judge(moment(fields)); assert.equal(v.go, "stop"); assert.match(v.tell!, why); assert.equal(v.rulings[0]!.unclear, true); }
  const broken = keeper(book([{ when: "supplier.new" }]), { read: async () => { throw new Error("Xero did not answer"); } });
  const v = await broken.judge(moment(bill));
  assert.equal(v.go, "stop"); assert.match(v.tell!, /supplier.new could not be read: Xero did not answer/);
  const bad = openKeeper([book([{ when: "amount >> 5" }])], { store: memoryStore(), read: async () => ({}) });
  assert.equal(bad.faults.length, 1); assert.equal((await bad.judge(moment(bill))).go, "stop");
});
test("a read is made once, and only when a rule comes to need it", async () => {
  const k = keeper(book([{ when: "amount > 5000 and supplier.new", then: { do: "ask", who: { group: "finance" } } }, { when: "supplier.new and amount > 9000" }], { groups: { finance: { about: "" } } }));
  assert.equal((await k.judge(moment({ ...bill, Total: 10 }))).go, "yes"); assert.equal(k.reads.length, 0);
  const v = await k.judge(moment(bill));
  assert.equal(v.go, "ask"); assert.deepEqual(v.ask, [{ rule: "R-1", says: "Rule 1.", who: { group: "finance" } }]); assert.equal(k.reads.length, 1);
});
test("asks, then counts the yes of whoever may give it", async () => {
  const k = keeper(book([{ id: "PAY-07", when: "amount > 5000", then: { do: "ask", who: [{ group: "finance" }, { group: "board" }], not: "person.email" } }], { groups: { finance: { about: "" }, board: { about: "" } } }));
  const ada = { id: "p-1", name: "Ada Finch", email: "Ada.Finch@example.com" }, tom = { id: "p-2", name: "Tom Reed" }, eve = { id: "p-3", name: "Eve Lund" }, yes = (...by: { id: string; name: string }[]) => by.map((p) => ({ rule: "PAY-07", by: p, at: "2026-06-15T09:00:00Z" }));
  assert.deepEqual((await k.judge(moment(bill))).ask![0]!.not, ["ada.finch@example.com"]);
  assert.equal((await k.judge(moment(bill, { yes: yes(ada, tom) }))).go, "ask");
  assert.equal((await k.judge(moment(bill, { yes: yes(tom, tom) }))).go, "ask");
  assert.equal((await k.judge(moment(bill, { yes: yes(tom, eve) }))).go, "yes");
});
test("what is set is what the other rules see", async () => {
  const k = keeper(book([{ when: "Status is empty", then: { do: "set", field: "Status", to: "DRAFT" } }, { then: { do: "set", field: "DueDate", to: "= today + 30 days" } }, { when: "Status != \"DRAFT\"" }], { facts: { Status: { type: "text", about: "" } } }));
  const v = await k.judge(moment({ Total: 1 }));
  assert.equal(v.go, "yes", v.tell); assert.deepEqual(v.set, { Status: "DRAFT", DueDate: "2026-07-15" });
  const two = keeper(book([{ then: { do: "set", field: "Status", to: "A" } }, { then: { do: "set", field: "Status", to: "B" } }]));
  assert.equal((await two.judge(moment({}))).go, "stop");
});
test("needs something done first, with the right record and the right answer", async () => {
  const k = keeper(book([{ on: "money", then: { do: "need", call: "xero.accounting.invoices.get", with: { InvoiceID: "= Invoice.InvoiceID" }, that: "Status == \"AUTHORISED\" and AmountDue >= pay", tell: "Read the bill first." } }], { facts: { pay: { type: "number", about: "", at: "Amount" } } }));
  const pay = { Invoice: { InvoiceID: "i-1" }, Amount: 90 }, read = (id: string, got: unknown) => ({ call: "xero.accounting.invoices.get", given: { InvoiceID: id }, got, at: "" });
  const go = async (...before: RuleMoment["before"]) => (await k.judge(moment(pay, { on: PAY, before }))).go;
  assert.equal(await go(), "stop"); assert.equal(await go(read("i-2", { Status: "AUTHORISED", AmountDue: 90 })), "stop"); assert.equal(await go(read("i-1", { Status: "DRAFT", AmountDue: 90 })), "stop"); assert.equal(await go(read("i-1", { Status: "AUTHORISED", AmountDue: 90 })), "yes");
});
test("limits hold when many ask at once, and count only what was done", async () => {
  const store = memoryStore(), b = book([{ then: { do: "limit", most: 10000, of: "amount", per: "day" } }]);
  const [a, c] = [keeper(b, { store }), keeper(b, { store })];
  const m = (n: number) => moment({ ...bill, Total: 3000, InvoiceNumber: `INV-${n}` });
  const all = await Promise.all([1, 2, 3, 4, 5, 6].map((n) => (n % 2 ? a : c).judge(m(n))));
  assert.equal(all.filter((v) => v.go === "yes").length, 3); assert.match(all.find((v) => v.go === "stop")!.tell!, /GBP/);
  const done = all.findIndex((v) => v.go === "yes") + 1;
  await (done % 2 ? a : c).done(m(done), {});
  const held = await store.get((await store.list("rules/limit/"))[0]!);
  assert.equal((held!.value as { used: number }).used, 3000);
  // The two that were let go but never done are free again after a quarter of an hour, and another day starts afresh.
  assert.equal((await a.judge({ ...m(9), now: Date.now() + 16 * 6e4 })).go, "yes");
  assert.equal((await a.judge({ ...m(10), today: "2026-06-16" })).go, "yes");
});
test("a rule that is beaten falls away, and a member's rule never loosens the lead's", async () => {
  const groups = { finance: { about: "" } }, lead = book([{ id: "A", when: "amount > 100", then: { do: "ask", who: { group: "finance" } } }, { id: "B", when: "amount > 5000", beats: ["A"] }, { id: "C", when: "reference like \"TEST*\"", beats: ["A", "B"], then: { do: "allow" } }], { groups });
  assert.deepEqual((await keeper(lead).judge(moment(bill))).rulings.map((r) => [r.rule, r.outcome]), [["A", "beaten"], ["B", "stopped"]]);
  const free = await keeper(lead).judge(moment({ ...bill, InvoiceNumber: "TEST-1" }));
  assert.equal(free.go, "yes"); assert.equal(free.free, true);
  const member = { ...book([{ id: "M", when: "amount > 0", beats: ["A", "pay/B"], then: { do: "allow" } }]), name: "extra" };
  const v = await keeper([lead, member], { lead: ["pay"] }).judge(moment(bill));
  assert.equal(v.go, "stop"); assert.equal(v.free, undefined);
  const ring = book([{ id: "A", beats: ["B"] }, { id: "B", beats: ["A"], then: { do: "allow" } }]);
  assert.equal((await keeper(ring).judge(moment(bill))).go, "stop");
});
test("sentences are read by a second reader, and an unsure one stops it", async () => {
  const b = book([{ id: "TALK-1", on: "answer", says: "Never promise a payment date.", then: { do: "stop", tell: "It promises a date." } }]);
  const say = (answer: string) => moment({}, { on: { answer } }), reader = scriptedReader({ "TALK-1": (a) => ("answer" in a.about && /Friday/.test(a.about.answer) ? "broken" : /maybe/.test(JSON.stringify(a.about)) ? "unsure" : "kept") });
  const k = keeper(b, { reader });
  assert.equal((await k.judge(say("It is with finance."))).go, "yes"); assert.match((await k.judge(say("You will have it on Friday."))).tell!, /promises a date/); assert.equal((await k.judge(say("maybe"))).go, "stop");
  assert.equal((await keeper(b).judge(say("It is with finance."))).go, "stop");
  assert.equal((await keeper(b, { reader: async () => { throw new Error("503"); } }).judge(say("x"))).go, "stop");
  assert.match(k.prompt, /TALK-1: Never promise a payment date/);
});
test("hides and adds in an answer", async () => {
  const k = keeper(book([{ on: "answer", held: "code", then: { do: "hide", fields: ["BankAccountDetails"] } }, { on: "answer", held: "code", then: { do: "say", text: "Figures are as of this morning." } }]));
  const v = await k.judge(moment({}, { on: { answer: "Paid to 20-11-12 55500011." }, before: [{ call: "xero.accounting.contacts.get", given: {}, got: { Contacts: [{ BankAccountDetails: "20-11-12 55500011" }] }, at: "" }] }));
  assert.equal(v.go, "yes"); assert.equal((v.set as { text: string }).text, "Paid to (not shown).\n\nFigures are as of this morning.");
});
test("a table names who must say yes", async () => {
  const k = keeper(book([{ then: { do: "look", table: "sign" } }], { tables: [{ id: "sign", about: "", in: [{ name: "amount", type: "money", currency: "GBP" }], out: [{ name: "ask", type: "who" }, { name: "stop", type: "text" }], pick: "first", rows: [{ if: { amount: "up to 500" }, then: {} }, { if: { amount: "up to 10000" }, then: { ask: "finance, board" } }, { if: {}, then: { stop: "Too much for an agent." } }] }] }));
  assert.equal((await k.judge(moment({ ...bill, Total: 500 }))).go, "yes"); assert.deepEqual((await k.judge(moment(bill))).ask![0]!.who, [{ group: "finance" }, { group: "board" }]); assert.match((await k.judge(moment({ ...bill, Total: 10000.01 }))).tell!, /Too much/);
});
test("what was judged can be kept", async () => { const kept: Past[] = []; await keeper(book([{ when: "supplier.new and amount > 5000" }]), { past: (p) => void kept.push(p) }).judge(moment(bill)); assert.equal(kept[0]!.go, "stop"); assert.deepEqual(kept[0]!.read, { "supplier.new": true }); });
test("500 rules against one call", async () => {
  const facts = { amount: { type: "money", about: "", at: "money(Total, CurrencyCode)" }, reference: { type: "text", about: "", at: "InvoiceNumber" }, "supplier.country": { type: "choice", about: "", choices: ["GB", "IE", "FR"] } } as RuleBook["facts"];
  const b = book(Array.from({ length: 500 }, (_, i) => ({ when: `amount > ${5000 + i * 10} GBP and supplier.country in ["GB", "IE"] and count(LineItems, UnitAmount > ${i + 1}) > 2 and today < 2030-01-01 and reference like "INV-${i}*"` })), { facts });
  const k = keeper(b), given = { ...bill, Total: 9e6, "supplier.country": "GB", LineItems: Array.from({ length: 12 }, (_, i) => ({ UnitAmount: i * 400 })) };
  // Time on the processor, and the best of several goes, so that a busy machine does not decide it.
  const time = async (m: RuleMoment) => {
    for (let i = 0; i < 300; i++) await k.judge(m);
    const goes: number[] = [];
    for (let g = 0; g < 6; g++) { const from = process.cpuUsage(); for (let i = 0; i < 50; i++) await k.judge(m); const used = process.cpuUsage(from); goes.push((used.user + used.system) / 50e3); }
    return Math.min(...goes);
  };
  const usual = moment(given), v = await k.judge(usual); assert.equal(v.go, "stop"); assert.deepEqual([...new Set(v.rulings.map((r) => r.unclear))], [undefined]);
  // The most work there can be: none of the 500 can be worked out, and each says why.
  const worst = moment({ ...given, Total: undefined, InvoiceNumber: undefined }), w = await k.judge(worst); assert.equal(w.rulings.length, 500); assert.ok(w.tell!.length < 1500, `${w.tell!.length} letters`); assert.match(w.tell!, /and 494 more/);
  const a = await time(usual), z = await time(worst);
  console.log(`500 rules: ${a.toFixed(2)} ms of processor for each call; ${z.toFixed(2)} ms where not one can be worked out`);
  assert.ok(a < 5, `${a} ms`);
});
