// The accounts payable example: an invented company's policy, its rule book, and a made-up Xero for the rules to read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { read as readDoc } from "../../src/knowledge/read/index.ts";
import { clauses, found } from "../../src/rules/draft.ts";
import { openBook } from "../../src/rules/file.ts";
import { check } from "../../src/rules/check.ts";
import { openKeeper, type RuleMoment, type RuleUses } from "../../src/rules/judge.ts";
import { memory } from "../../src/rules/memory.ts";
import { scriptedReader } from "../../src/rules/reader.ts";

const root = fileURLToPath(new URL("../../skills/write-a-rule-book/example", import.meta.url)), file = openBook(root, "payables")!, book = file.book!;
const setting = { books_closed: "2026-04-30", payments_account: "090", finance_channel: "C-FINANCE" };
const ada = { id: "p-1", name: "Ada Finch", email: "ada.finch@quillstone.example" }, place = (call: string, record: string, effect: string) => ({ call, platform: call.split(".")[0]!, record, effect }) as RuleMoment["on"];
const ENTER = place("xero.accounting.invoices.create", "Invoice", "create"), APPROVE = place("xero.accounting.invoices.update", "Invoice", "change"), PAY = place("xero.accounting.payments.create", "Payment", "money");

/** Xero, as far as these rules look into it. */
interface World { supplier?: Record<string, unknown>; bill?: Record<string, unknown>; order?: Record<string, unknown>; paidBefore?: number; sameNumber?: string[] }
const xero = (w: World): RuleUses["read"] => async (call, given) => {
  if (call === "xero.accounting.contacts.get") return { Contacts: [{ ContactID: "s-1", ContactStatus: "ACTIVE", TaxNumber: "GB000111222", UpdatedDateUTC: "/Date(1767225600000+0000)/", ContactGroups: [{ Name: "Maker" }], ...w.supplier }] };
  if (call === "xero.accounting.invoices.get") return { Invoices: [{ InvoiceID: "b-1", InvoiceNumber: "QG-1187", Contact: { ContactID: "s-1" }, Status: "AUTHORISED", Total: 480, AmountDue: 480, CurrencyCode: "GBP", DueDate: "2026-06-19", HasAttachments: true, ...w.bill }] };
  if (call === "xero.accounting.purchase-orders.get-by-purchase-order-number") return { PurchaseOrders: [{ Status: "AUTHORISED", Contact: { ContactID: "s-1" }, CurrencyCode: "GBP", Total: 480, ...w.order }] };
  if (call === "xero.accounting.invoices.list") { const g = given as { InvoiceNumbers?: string[]; Statuses?: string[] }; return { Invoices: g.Statuses ? Array(w.paidBefore ?? 3).fill({ Status: "PAID" }) : (w.sameNumber ?? []).map((Status) => ({ Status })) }; }
  throw new Error(`nobody reads ${call} here`);
};
const line = { LineAmount: 400, AccountCode: "310", Description: "Oak worktops" };
const bill = (more: Record<string, unknown> = {}) => ({ Invoices: [{ Type: "ACCPAY", InvoiceNumber: "QG-1187", Contact: { ContactID: "s-1" }, Date: "2026-06-10", DueDate: "2026-07-10", CurrencyCode: "GBP", Total: 480, TotalTax: 80, LineItems: [line], Reference: "PO-0212", ...more }] });
const of = (net: number, more: Record<string, unknown> = {}) => bill({ Total: net * 1.2, TotalTax: net * 0.2, LineItems: [{ ...line, LineAmount: net }], ...more });
const pay = (more: Record<string, unknown> = {}) => ({ Invoice: { InvoiceID: "b-1" }, Account: { Code: "090" }, Date: "2026-06-16", Amount: 480, ...more });

const seen = new Set<string>();
async function judged(on: RuleMoment["on"], fields: Record<string, unknown>, w: World = {}, more: Partial<RuleMoment> = {}, uses: Partial<RuleUses> = {}) {
  const v = await openKeeper([book], { store: memory(), read: xero(w), reader: scriptedReader({}), ...uses }).judge({ on, fields, agent: "payables", conversation: "c-1", person: ada, today: "2026-06-15", before: [], setting, ...more } as RuleMoment);
  const did = v.rulings.filter((r) => ["stopped", "asked", "changed", "told", "hidden"].includes(r.outcome) || r.why?.includes("said yes"));
  for (const r of did) if (!r.unclear) seen.add(r.rule);
  return { ...v, by: did.filter((r) => r.outcome === "stopped" || r.outcome === "asked").map((r) => `${r.rule} ${r.outcome}`), unclear: v.rulings.filter((r) => r.unclear).map((r) => `${r.rule}: ${r.why}`) };
}
async function comes(on: RuleMoment["on"], fields: Record<string, unknown>, by: string[], w: World = {}, more: Partial<RuleMoment> = {}) { const v = await judged(on, fields, w, more); assert.deepEqual([v.by, v.unclear], [by, []], JSON.stringify(v.tell)); return v; }

test("the book reads, has 45 rules and three tables, and the checker finds nothing wrong", () => {
  assert.deepEqual(file.faults, []);
  assert.equal(book.rules.length, 45); assert.equal(book.tables!.length, 3);
  const got = check([book], { today: "2026-06-15" });
  assert.deepEqual(got.findings.filter((f) => f.level === "stop"), []); assert.equal(got.pairs.disagree, 0);
});
test("every rule quotes words that are in the clause it names, and every clause has a rule or a reason", async () => {
  const all = clauses(await readDoc(readFileSync(`${root}/rules/policies/supplier-payments.md`), "supplier-payments.md")), by = new Map(all.map((c) => [c.at, c]));
  for (const r of book.rules) { const c = by.get(r.from!.at); assert.ok(c, `${r.id}: there is no clause ${r.from!.at}`); assert.deepEqual(found(r.from!.quote!, c, all), { is: "here" }, `${r.id}: ${r.from!.quote}`); }
  // What the policy covers, exchange rates (`rates`), who may not approve (`not` on AP-25), when approval lapses (`within`), why (every stop), and the yearly reading.
  assert.deepEqual(all.map((c) => c.at).filter((at) => /^\d/.test(at) && !book.rules.some((r) => r.from!.at === at)), ["1.1", "1.3", "3.2", "5.2", "5.3", "7.5", "8.1"]);
});
test("an ordinary bill is entered, as waiting for approval", async () => {
  const v = await comes(ENTER, bill(), []);
  assert.equal(v.go, "yes"); assert.equal((v.set as unknown as { Invoices: { Status: string; DueDate: string }[] }).Invoices[0]!.Status, "SUBMITTED");
});
test("entering a bill", async () => {
  await comes(ENTER, { Invoices: [...bill().Invoices, ...bill().Invoices] }, ["AP-01 stopped"]);
  await comes(ENTER, bill({ InvoiceNumber: undefined }), ["AP-02 stopped"]);
  await comes(ENTER, bill(), ["AP-03 stopped"], { sameNumber: ["PAID"] });
  await comes(ENTER, bill(), [], { sameNumber: ["VOIDED"] });
  await comes(ENTER, bill({ Date: "2026-06-16" }), ["AP-04 stopped"]);
  await comes(ENTER, bill({ Date: "2025-06-14" }), ["AP-05 asked"], {}, { setting: { ...setting, books_closed: "2025-01-31" } });
  await comes(ENTER, bill({ Total: 480.03 }), ["AP-06 stopped"]);
  await comes(ENTER, bill({ Total: 480.02 }), []);
  await comes(ENTER, bill({ LineItems: [{ ...line, AccountCode: undefined }] }), ["AP-07 stopped"]);
  await comes(ENTER, bill({ LineItems: [{ ...line, Description: "" }] }), ["AP-08 stopped"]);
  await comes(ENTER, bill({ Date: "2026-04-30" }), ["AP-11 stopped"]);
});
test("a due date by the terms for that kind of supplier", async () => {
  for (const [kind, due] of [["Grower", "2026-06-24"], ["Maker", "2026-07-10"], ["Landlord", "2026-06-10"]] as const) {
    const v = await comes(ENTER, bill({ DueDate: undefined }), [], { supplier: { ContactGroups: [{ Name: kind }] } });
    assert.equal((v.set as unknown as { Invoices: { Status: string; DueDate: string }[] }).Invoices[0]!.DueDate, due, kind);
  }
  const v = await judged(ENTER, bill({ DueDate: undefined }), { supplier: { ContactGroups: [] } });
  assert.equal(v.go, "stop"); assert.match(v.unclear[0]!, /AP-10: supplier\.kind/);
});
test("a bill and its order", async () => {
  await comes(ENTER, of(420, { Reference: undefined }), ["AP-13 stopped"]);
  await comes(ENTER, of(420, { Reference: undefined, LineItems: [{ ...line, LineAmount: 420, AccountCode: "461" }] }), []);
  await comes(ENTER, of(300, { Reference: undefined }), []);
  // The order limit is lower from January.
  await comes(ENTER, of(300, { Reference: undefined, Date: "2027-01-08" }), ["AP-14 stopped"], {}, { today: "2027-01-11" });
  await comes(ENTER, bill(), ["AP-15 stopped"], { order: { Status: "DRAFT" } });
  await comes(ENTER, bill(), ["AP-16 stopped"], { order: { Contact: { ContactID: "s-2" } } });
  await comes(ENTER, bill(), ["AP-17 stopped"], { order: { CurrencyCode: "EUR" } });
  await comes(ENTER, bill(), [], { order: { Total: 470.6 } });
  assert.deepEqual((await comes(ENTER, bill(), ["AP-18 asked"], { order: { Total: 460 } })).ask![0]!.who, { group: "buyers" });
  assert.deepEqual((await comes(ENTER, of(5000), ["AP-18 asked"], { order: { Total: 5600 } })).ask![0]!.who, [{ group: "buyers" }, { group: "finance-lead" }]);
  await comes(ENTER, bill(), ["AP-18 stopped"], { order: { Total: 430 } });
});
test("suppliers", async () => {
  const add = place("xero.accounting.contacts.create", "Contact", "create"), change = place("xero.accounting.contacts.update", "Contact", "change");
  await comes(add, { Contacts: [{ Name: "Quarrygate Stone" }] }, ["AP-19 stopped"]);
  await comes(add, { Contacts: [{ Name: "Quarrygate Stone" }] }, [], {}, { before: [{ call: "xero.accounting.contacts.list", given: { searchTerm: "Quarrygate" }, got: { Contacts: [] }, at: "2026-06-15T09:00:00Z" }] } as never);
  await comes(ENTER, bill(), ["AP-20 stopped"], { supplier: { ContactStatus: "ARCHIVED" } });
  const v = await comes(change, { ContactID: "s-1", Contacts: [{ BankAccountDetails: "00-00-00 12345678" }] }, ["AP-21 asked"]);
  assert.deepEqual(v.ask![0]!.who, [{ group: "finance-lead" }, { group: "finance-director" }]); assert.deepEqual(v.ask![0]!.not, [ada.email]);
  await comes(change, { ContactID: "s-1", Contacts: [{ Name: "Quarrygate Stone Co" }] }, []);
  const owed = (Outstanding: number) => ({ before: [{ call: "xero.accounting.contacts.get", given: { ContactID: "s-1" }, got: { Contacts: [{ Balances: { AccountsPayable: { Outstanding } } }] }, at: "2026-06-15T09:00:00Z" }] }) as never;
  await comes(change, { ContactID: "s-1", Contacts: [{ ContactStatus: "ARCHIVED" }] }, ["AP-24 stopped"], {}, owed(120));
  await comes(change, { ContactID: "s-1", Contacts: [{ ContactStatus: "ARCHIVED" }] }, [], {}, owed(0));
});
test("who approves, by the size of the bill and whether the supplier is new", async () => {
  const lead = { group: "finance-lead" }, director = { group: "finance-director" }, md = { group: "managing-director" }, holder = { group: "budget-holders" }, up = { InvoiceID: "b-1", Invoices: [{ Status: "AUTHORISED" }] };
  for (const [Total, paidBefore, who] of [[1000, 1, holder], [1000, 0, lead], [1000.01, 1, lead], [10000, 0, director], [50000, 1, director], [50000, 0, [director, md]], [50000.01, 1, [director, md]]] as const) {
    const v = await comes(APPROVE, up, ["AP-25 asked"], { paidBefore, bill: { Total, Status: "SUBMITTED" } });
    assert.deepEqual(v.ask![0]!.who, who, String(Total)); assert.equal(v.ask![0]!.within, "3 working days");
  }
  // Euros are put into pounds first: 1,200 euros are 1,032 pounds.
  assert.deepEqual((await comes(APPROVE, up, ["AP-25 asked"], { bill: { Total: 1200, CurrencyCode: "EUR", Status: "SUBMITTED" } })).ask![0]!.who, lead);
  const yes = (by: typeof ada) => ({ yes: [{ rule: "AP-25", by, at: "2026-06-15T10:00:00Z" }] }) as never, waiting = { bill: { Status: "SUBMITTED" } };
  assert.equal((await judged(APPROVE, up, waiting, yes({ id: "p-7", name: "Tom Reed", email: "tom.reed@quillstone.example" }))).go, "yes");
  assert.equal((await judged(APPROVE, up, waiting, yes(ada))).go, "ask");
  assert.equal((await judged(APPROVE, up, { bill: { Status: "DRAFT" } })).go, "stop");
  assert.equal((await judged(APPROVE, { InvoiceID: "b-1", Invoices: [{ Total: 900 }] })).go, "stop");
  assert.equal((await judged(APPROVE, { InvoiceID: "b-1", Invoices: [{ Status: "VOIDED" }] })).go, "yes");
  await comes(place("xero.accounting.credit-notes.create", "Credit note", "create"), { CreditNotes: [{ Total: 1200, CurrencyCode: "GBP" }] }, ["AP-28 asked"]);
});
test("paying", async () => {
  const v = await comes(PAY, pay(), []);
  assert.equal(v.go, "yes"); assert.equal((v.set as { Reference: string }).Reference, "QG-1187");
  await comes(PAY, pay(), ["AP-22 stopped"], { supplier: { UpdatedDateUTC: "2026-06-10T08:00:00Z" } });
  await comes(PAY, pay({ Amount: 1200 }), ["AP-23 stopped"], { supplier: { TaxNumber: "" }, bill: { AmountDue: 1200 } });
  await comes(PAY, pay(), ["AP-29 stopped"], { bill: { Status: "SUBMITTED" } });
  await comes(PAY, pay({ Amount: 480.01 }), ["AP-30 stopped"]);
  await comes(PAY, pay({ Amount: 100 }), ["AP-31 asked"]);
  await comes(PAY, pay({ Date: "2026-06-17" }), ["AP-32 stopped"]);
  await comes(PAY, pay(), [], { bill: { DueDate: "2026-06-23" } });
  await comes(PAY, pay(), ["AP-33 stopped"], { bill: { DueDate: "2026-06-24" } });
  await comes(PAY, pay(), ["AP-34 stopped"], { bill: { HasAttachments: false } });
  await comes(PAY, pay({ Amount: 12000 }), ["AP-35 asked"], { bill: { AmountDue: 12000 } });
  await comes(PAY, pay({ Account: { Code: "091" } }), ["AP-36 stopped"]);
  // Zlotys: the book has no rate for them, so the rules that weigh the amount cannot be worked out either, and say so.
  const zloty = await judged(PAY, pay(), { bill: { CurrencyCode: "PLN" } }); assert.equal(zloty.go, "stop"); assert.ok(zloty.by.includes("AP-39 stopped")); assert.match(zloty.unclear.join(" "), /no rate for PLN/);
  await comes(place("xero.accounting.payments.delete", "Payment", "delete"), { PaymentID: "pay-1", Status: "DELETED" }, ["AP-40 asked"]);
});
test("60 bills a day each, and £100,000 a day for all", async () => {
  const keeper = openKeeper([book], { store: memory(), read: xero({ bill: { AmountDue: 9000, Total: 9000 } }) }), moment = (on: RuleMoment["on"], fields: Record<string, unknown>, more: Partial<RuleMoment> = {}) => ({ on, fields, agent: "payables", conversation: "c-1", person: ada, today: "2026-06-15", before: [], setting, ...more }) as RuleMoment;
  for (let i = 0; i < 60; i++) { const m = moment(ENTER, bill({ InvoiceNumber: `QG-${i}` })), v = await keeper.judge(m); assert.equal(v.go, "yes", v.tell); await keeper.done(m, {}); }
  const v = await keeper.judge(moment(ENTER, bill())); assert.equal(v.go, "stop"); assert.match(v.tell!, /AP-12/); seen.add("AP-12");
  for (let i = 0; i < 11; i++) { const m = moment(PAY, pay({ Amount: 9000 })), p = await keeper.judge(m); assert.equal(p.go, "yes", p.tell); await keeper.done(m, {}); }
  const p = await keeper.judge(moment(PAY, pay({ Amount: 9000 }))); assert.equal(p.go, "stop"); assert.match(p.tell!, /AP-37/); seen.add("AP-37");
});
test("what is said, and to whom", async () => {
  const get = await judged(place("xero.accounting.contacts.get", "Contact", "read"), { ContactID: "s-1" }); assert.deepEqual(get.hide, ["Contacts.BankAccountDetails", "Contacts.BatchPayments"]);
  assert.match(JSON.stringify((await judged(place("xero.accounting.invoices.get", "Invoice", "read"), { InvoiceID: "b-1" })).say), /interest/);
  await comes(place("slack.chat.post-message", "Chat", "send"), { channel: "C-GENERAL", text: "Bill QG-1187 is late" }, ["AP-45 stopped"]);
  await comes(place("slack.chat.post-message", "Chat", "send"), { channel: "C-FINANCE", text: "Bill QG-1187 is late" }, []);
  for (const id of ["AP-42", "AP-43"]) { const v = await judged({ answer: "Quarrygate will be paid on Thursday." }, { text: "" }, {}, {}, { reader: scriptedReader({ [id]: "broken" }) }); assert.equal(v.go, "stop", id); }
});
test("every rule has been seen to decide something", () => { assert.deepEqual(book.rules.map((r) => r.id).filter((id) => !seen.has(id)), []); });
