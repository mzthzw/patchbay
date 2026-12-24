import { needs } from "../../src/rules/needs.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { check, holding, openKeeper, whatIf, why, type Past, type RuleMoment } from "../../src/rules/index.ts";
import { memory } from "../../src/rules/memory.ts";
import type { Rule, RuleBook, Table } from "../../src/rules/types.ts";

const CREATE = { call: "xero.accounting.invoices.create", platform: "xero", record: "Invoice", effect: "create" as const }, LIST = { call: "slack.users.list", platform: "slack", record: "User", effect: "read" as const };
const book = (rules: Partial<Rule>[], more: Partial<RuleBook> = {}): RuleBook => ({ patchbay: 1, name: "pay", title: "Payables", about: "", currency: "GBP", facts: { amount: { type: "money", about: "", at: "money(Total, CurrencyCode)" }, received: { type: "date", about: "", at: "Received" }, release: { type: "moment", about: "", at: "Release" }, kind: { type: "choice", about: "", choices: ["goods", "services"], at: "Kind" } }, ...more, rules: rules.map((r, i) => ({ id: `R-${i + 1}`, says: `Rule ${i + 1}.`, on: CREATE.call, then: { do: "stop", tell: "No" }, ...r }) as Rule) });
const moment = (fields: Record<string, unknown>, more: Partial<RuleMoment> = {}): RuleMoment => ({ on: CREATE, fields, agent: "a", conversation: "c", person: { id: "p-1", name: "Ada Finch", email: "ada@finch.example" }, today: "2026-06-15", before: [], ...more });
const open = (b: RuleBook, kept?: Past[]) => openKeeper([b], { store: memory(), read: async () => { throw new Error("nothing answers"); }, ...(kept ? { past: async (p) => void kept.push(p) } : {}) });
const go = async (b: RuleBook, fields: Record<string, unknown>, more: Partial<RuleMoment> = {}) => (await open(b).judge(moment(fields, more))).go;

test("nothing leaves before an exact moment", async () => {
  const b = book([{ when: "now < release" }]), at = (t: string) => ({ now: Date.parse(t) });
  assert.equal(await go(b, { Release: "2026-06-15T07:00:00+01:00" }, at("2026-06-15T05:59:59Z")), "stop");
  assert.equal(await go(b, { Release: "2026-06-15T07:00:00+01:00" }, at("2026-06-15T06:00:00Z")), "yes");
  assert.equal(await go(book([{ when: "now < release - 2 hours" }]), { Release: "2026-06-15T08:00:00Z" }, at("2026-06-15T06:00:00Z")), "yes");
  assert.equal(await go(book([{ when: "now < 2 hours + release" }]), { Release: "2026-06-15T08:00:00Z" }, at("2026-06-15T09:59:00Z")), "stop");
  assert.equal(await go(b, {}, at("2026-06-15T06:00:00Z")), "stop", "no moment given: held");
});

test("the rule as it stood on the day of the case", async () => {
  const b = book([{ id: "A", when: "amount > 100", ends: "2026-03-31" }, { id: "B", when: "amount > 500", starts: "2026-04-01" }], { day: "received" });
  assert.equal(await go(b, { Total: 300, CurrencyCode: "GBP", Received: "2026-03-31" }), "stop");
  assert.equal(await go(b, { Total: 300, CurrencyCode: "GBP", Received: "2026-04-01" }), "yes");
  assert.equal(await go(b, { Total: 1, CurrencyCode: "GBP" }), "stop", "no day: cannot be told");
  assert.equal(await go(book([{ when: "amount > 100", ends: "2026-03-31" }]), { Total: 300, CurrencyCode: "GBP" }), "yes", "without a day, today");
});

const limits = (most: string, dates: Partial<Table>): Table => ({ id: "limits", about: "", in: [{ name: "amount", type: "money", currency: "GBP" }], out: [{ name: "stop", type: "text" }], pick: "first", rows: [{ if: { amount: `over ${most}` }, then: { stop: `Over ${most}` } }, { if: { amount: "any" }, then: {} }], ...dates });
test("a table that changed, by the day", async () => {
  const b = book([{ then: { do: "look", table: "limits" } }], { day: "received", tables: [limits("100", { ends: "2026-03-31" }), limits("500", { starts: "2026-04-01" })] });
  assert.equal(await go(b, { Total: 300, CurrencyCode: "GBP", Received: "2026-03-31" }), "stop");
  assert.equal(await go(b, { Total: 300, CurrencyCode: "GBP", Received: "2026-04-01" }), "yes");
  const f = (x: Partial<Table>, y: Partial<Table>) => check([book([{ then: { do: "look", table: "limits" } }], { tables: [limits("100", x), limits("500", y)] })], { today: "2026-06-15" }).findings.map((g) => `${g.kind}: ${g.says}`).filter((s) => /version/.test(s));
  assert.equal(f({ ends: "2026-03-31" }, { starts: "2026-04-01" }).length, 0);
  assert.match(f({ ends: "2026-03-31" }, { starts: "2026-04-05" })[0]!, /^gap: .*2026-04-01 to 2026-04-04/);
  assert.match(f({ ends: "2026-04-03" }, { starts: "2026-04-01" })[0]!, /^overlap/);
});

test("each person sees only their part, and what cannot be decided is left out", async () => {
  const b = book([{ on: LIST.call, then: { do: "only", list: "members", where: "owner == person.email" } }, { on: "slack.User", when: "not (\"people\" in person.groups)", then: { do: "hide", fields: ["phone"] } }]);
  const got = { members: [{ id: 1, owner: "ada@finch.example", phone: "1" }, { id: 2, owner: "tom@reed.example", phone: "2" }, { id: 3, phone: "3" }], next: "x" };
  const shown = await open(b).show(moment({}, { on: LIST, person: { id: "p-1", name: "Ada", email: "ada@finch.example", groups: ["sales"] } }), got);
  assert.deepEqual(shown.got, { members: [{ id: 1, owner: "ada@finch.example" }], next: "x" }); assert.equal(shown.left, 2); assert.equal(got.members.length, 3, "what came is not changed");
  const people = await open(b).show(moment({}, { on: LIST, person: { id: "p-1", name: "Ada", email: "ada@finch.example", groups: ["people"] } }), got);
  assert.deepEqual(people.got, { members: [got.members[0]], next: "x" });
  assert.deepEqual((await open(b).show(moment({}, { on: LIST }), { items: got.members })).got, {}, "another shape than it was written for shows nothing");
  assert.deepEqual((await open(b).show(moment({}, { on: LIST, person: { id: "p", name: "No email", groups: ["people"] } }), got)).got, { members: [], next: "x" });
});

test("which rules can hold at a place, without running it", () => {
  const b = book([
    { id: "STOP", when: "amount > 5000" }, { id: "ASK", when: "kind == \"goods\" and amount > 10", then: { do: "ask", who: { group: "finance" }, within: "2 days" } },
    { id: "ALWAYS", then: { do: "set", field: "Status", to: "DRAFT" } }, { id: "LIMIT", then: { do: "limit", most: 5, of: "calls", per: "day" } }, { id: "ELSEWHERE", on: "slack.*" }, { id: "OVER", ends: "2026-01-01" },
  ], { groups: { finance: { about: "" } } });
  const at = (given: Record<string, unknown>) => holding([b], CREATE, { given }, "2026-06-15");
  assert.deepEqual(at({}).map((h) => [h.id, h.does, h.how, h.always]), [["STOP", "stops", "stops it", false], ["ASK", "asks", "asks finance, who has 2 days", false], ["LIMIT", "limits", "up to 5 calls for each day", true], ["ALWAYS", "checks", "sets Status", true]]);
  assert.deepEqual(at({ Kind: "services" }).map((h) => h.id), ["STOP", "LIMIT", "ALWAYS"]);
  assert.deepEqual(at({ Kind: "= input.kind", Total: 6000, CurrencyCode: "GBP" }).map((h) => [h.id, h.always]), [["STOP", true], ["ASK", false], ["LIMIT", true], ["ALWAYS", true]]);
  assert.equal(at({})[0]!.open, "rules/pay.yaml#STOP");
});

test("why, in words", async () => {
  const b = book([{ id: "PAY-04", says: "Bills over 5,000 pounds are paid by hand", when: "amount > 5000", from: { file: "policy.md", at: "4.2" } }]);
  const v = await open(b).judge(moment({ Total: 6000, CurrencyCode: "GBP" })), w = why(v);
  assert.match(w, /was stopped by PAY-04\./); assert.match(w, /amount, which was /); assert.match(w, /policy\.md, 4\.2/);
  assert.match(why(await open(b).judge(moment({}))), /could not be worked out/);
  assert.match(why({ on: "xero.a.b", rulings: [] }), /No rule applied/);
});

test("what a changed book would have done", async () => {
  const facts = { ...book([]).facts, fresh: { type: "yes/no" as const, about: "", read: { call: "xero.accounting.contacts.get", give: "New" } } };
  const was = book([{ id: "A", when: "amount > 5000" }], { facts }), now = book([{ id: "A", when: "amount > 1000" }], { facts }), loose = book([], { facts }), other = book([{ id: "A", when: "fresh" }], { facts });
  const kept: Past[] = [], k = open(was, kept);
  for (const Total of [500, 2000, 6000]) await k.judge(moment({ Total, CurrencyCode: "GBP" }));
  assert.equal(kept.length, 3);
  const r = await whatIf(kept, [now], { was: [was] });
  assert.deepEqual([r.looked, r.same, r.different.map((d) => [d.way, d.was, d.now, d.by])], [3, 2, [["stricter", "goes ahead", "stopped by A", ["A"]]]]);
  assert.deepEqual((await whatIf(kept, [now])).different.length, 1, "the same without the old book");
  assert.deepEqual((await whatIf(kept, [loose], { was: [was] })).different.map((d) => d.way), ["looser"]);
  const u = await whatIf(kept, [other], { was: [was] });
  assert.equal(u.unsure.length, 3); assert.match(u.unsure[0]!.why, /was not read then/); assert.equal(u.different.length, 0);
});

test("the calls a book makes for itself, at the places an agent works", () => {
  const PAY = { call: "ledger.payments.create", platform: "ledger", record: "Payment", effect: "money" as const }, SEND = { call: "chat.messages.send", platform: "chat", record: "Message", effect: "send" as const };
  const rule = (id: string, on: string, more: object) => ({ id, says: id, on, then: { do: "stop" as const, tell: "No" }, ...more });
  const one = {
    patchbay: 1 as const, name: "pay", title: "Pay", about: "", words: { "new supplier": "supplier.age < 30" },
    facts: { "supplier.age": { type: "number" as const, about: "", read: { "ledger.*": { call: "ledger.customers.get", with: { id: "= supplier_id" }, give: "age" } } }, supplier_id: { type: "text" as const, about: "", read: { call: "ledger.invoices.get", give: "customerId" } }, unused: { type: "text" as const, about: "", read: { call: "ledger.nobody.get", give: "x" } }, room: { type: "text" as const, about: "", read: { call: "chat.channels.get", give: "name" } } },
    tables: [{ id: "who", about: "", in: [{ name: "supplier.age", type: "number" as const }], out: [{ name: "ask", type: "who" as const }], pick: "first" as const, rows: [{ if: {}, then: { ask: { platform: "people", call: "people.managers.get", field: "email" } } }] }],
    rules: [rule("A", "money", { when: "new supplier" }), rule("B", "ledger.payments.create", { then: { do: "look", table: "who" } }), rule("C", "chat.messages.send", { when: "room == \"all\"" }), rule("D", "money", { then: { do: "need", call: "ledger.quotes.get", tell: "First" } }), rule("E", "money", { ends: "2026-01-01", when: "unused is empty" })],
  };
  const got = (places: (typeof PAY | typeof SEND)[]) => needs([one], places, "2026-06-15").map((n) => `${n.rule} ${n.call}${n.first ? " first" : ""}`);
  assert.deepEqual(got([PAY]), ["A ledger.customers.get", "A ledger.invoices.get", "B people.managers.get", "D ledger.quotes.get first"]);
  assert.deepEqual(got([SEND]), ["C chat.channels.get"]); assert.deepEqual(got([]), []);
});
