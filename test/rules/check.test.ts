import { test } from "node:test";
import assert from "node:assert/strict";
import { ready } from "../../src/rules/book.ts";
import { check, exampleText, type Finding, type Known, type KnownCall } from "../../src/rules/check.ts";
import { parse } from "../../src/rules/language.ts";
import { Reasoner } from "../../src/rules/reason.ts";
import type { Rule, RuleBook } from "../../src/rules/types.ts";
import { context, evaluate, unclear } from "../../src/rules/work.ts";

const book = (rules: Partial<Rule>[], more: Partial<RuleBook> = {}): RuleBook => ({
  patchbay: 1, name: "pay", title: "Payables", about: "", currency: "GBP", groups: { finance: { about: "" }, board: { about: "" } },
  facts: { amount: { type: "money", about: "" }, "supplier.new": { type: "yes/no", about: "" }, country: { type: "choice", about: "", choices: ["GB", "IE", "FR", "DE"] }, due: { type: "date", about: "" }, tax_rate: { type: "number", about: "", range: [0, 1] }, memo: { type: "text", about: "" }, lines: { type: "list", about: "", of: { net: { type: "money", about: "", currency: "GBP" }, code: { type: "text", about: "" } } } },
  ...more, rules: rules.map((r, i) => ({ id: `R-${i + 1}`, says: `Rule ${i + 1}.`, on: "xero.accounting.invoices.create", then: { do: "stop", tell: "No" }, ...r }) as Rule),
});
const known: Known = { today: "2026-06-15" };
const ask = (group = "finance") => ({ do: "ask" as const, who: { group } });
const found = (b: RuleBook | RuleBook[], k = known) => check([b].flat(), k).findings;
const kinds = (f: Finding[]) => f.map((x) => x.kind);

test("two rules that disagree, with a case that shows it", () => {
  const f = found(book([{ when: "amount > 5000 and country == \"GB\"", then: ask() }, { when: "amount > 20000 or supplier.new", then: ask("board") }]));
  assert.deepEqual(kinds(f), ["disagree"]); assert.deepEqual(f[0]!.rules, ["R-1", "R-2"]);
  const e = f[0]!.example as { amount: { amount: number }; country: string };
  assert.ok(e.amount.amount > 5000); assert.equal(e.country, "GB"); assert.match(f[0]!.says, /R-1 asks finance, R-2 asks board/);
});
test("no quarrel where the two can never meet", () => {
  for (const [a, b] of [["amount <= 5000", "amount > 5000"], ["country in [\"GB\", \"IE\"]", "country not in [\"GB\", \"IE\"]"], ["due < today", "due >= today + 1 day"], ["amount * 1.2 > 1200", "amount < 1000"], ["supplier.new", "not supplier.new"], ["amount > 5000 GBP", "amount < 9000 EUR"], ["count(lines) > 3", "count(lines) <= 3"], ["memo is empty", "memo contains \"x\""], ["every(lines, net < 100)", "any(lines, net >= 100)"], ["amount between 1 and 10", "amount > 10"], ["tax_rate > 20%", "tax_rate <= 0.2"]] as const) {
    const f = found(book([{ when: a, then: ask() }, { when: b, then: ask("board") }])).filter((x) => x.kind === "disagree" || x.kind === "cannot tell");
    assert.deepEqual(f, [], `${a} | ${b}: ${f[0]?.says} ${exampleText(f[0]?.example ?? {})}`);
  }
});
test("finds the one case where they meet", () => {
  for (const [a, b] of [["amount <= 5000", "amount >= 5000"], ["due <= today", "due >= today"], ["days(today, due) < 3", "due > today + 1 day"], ["sum(lines, net) > 100", "count(lines) == 2"], ["any(lines, code == \"6100\")", "every(lines, net > 50)"], ["memo contains \"rush\"", "amount > 1"], ["weekday(due) == \"Friday\"", "due > 2027-01-01"], ["amount - 100 > 20", "abs(amount) < 121"], ["or(tax_rate, 0) == 0", "amount > 0"], ["largest(amount, 50 GBP) > 60", "amount < 61"]] as const) {
    const f = found(book([{ when: a, then: ask() }, { when: b, then: ask("board") }]));
    assert.deepEqual(kinds(f), ["disagree"], `${a} | ${b}: ${JSON.stringify(f)}`);
  }
});
test("says when it cannot tell", () => {
  const f = found(book([{ when: "memo like \"INV-*\" and length(memo) < 3", then: ask() }, { when: "amount > 1", then: ask("board") }]));
  assert.deepEqual(kinds(f), ["cannot tell"]);
});
test("beats and also settle it, and different subjects are only counted", () => {
  assert.deepEqual(found(book([{ when: "amount > 5000", then: ask() }, { when: "amount > 20000", then: ask("board"), beats: ["R-1"] }, { when: "amount > 50000", then: ask("board"), also: ["R-1"] }])), []);
  const f = check([book([{ when: "amount > 5000", then: ask() }, { when: "supplier.new" }])], known);
  assert.deepEqual(kinds(f.findings), ["settled"]); assert.equal(f.pairs.settled, 1);
  assert.deepEqual(kinds(found(book([{ when: "amount > 5000", then: ask() }, { when: "amount > 90000" }]))), ["disagree"]);
});
test("two that set one field", () => {
  const set = (to: unknown) => ({ do: "set" as const, field: "due", to });
  assert.deepEqual(kinds(found(book([{ then: set("= today + 30 days") }, { when: "supplier.new", then: set("= today + 14 days") }]))), ["disagree"]);
  assert.deepEqual(found(book([{ then: set("= today + 14 days") }, { when: "supplier.new", then: set("= today + 2 weeks") }])), []);
});
test("rules that can never apply", () => {
  const f = found(book([{ when: "amount > 100 and amount < 50" }, { when: "tax_rate > 1.5" }, { when: "country == \"GB\" and country == \"IE\"" }, { starts: "2026-02-01", ends: "2026-01-01" }, { ends: "2026-01-01" }]));
  assert.deepEqual(f.map((x) => [x.kind, x.at[1], x.level]), [["never", "R-4", "stop"], ["never", "R-1", "stop"], ["never", "R-2", "stop"], ["never", "R-3", "stop"], ["never", "R-5", "note"]]);
  assert.match(found(book([{ when: "amount > 100", beats: ["R-2"] }, { when: "amount > 500", then: ask() }]))[0]!.says, /R-2 never decides anything: whenever it applies, so does R-1/);
});
test("names, kinds and choices that are wrong, with what was likely meant", () => {
  const one = (when: string) => found(book([{ when }]))[0]!;
  assert.deepEqual(one("suplier.new").fixes, ["supplier.new"]); assert.match(one("country == \"UK\"").says, /not one of GB, IE, FR, DE/); assert.match(one("amount").says, /money/); assert.match(one("due > 30").says, /./); assert.match(one("lines > 3").says, /./); assert.match(one("tax_rate > 5 GBP").says, /./); assert.match(one("any(lines, nett > 3 GBP)").fixes![0]!, /net/); assert.match(one("today + 30 > due").says, /days/); assert.match(one("amount >").pointed!, /\^/);
  const f = found(book([{ then: ask("finanse") }, { beats: ["R-9"] }, { then: { do: "look", table: "x" } }]));
  assert.deepEqual(kinds(f).filter((k) => k !== "settled"), ["unknown", "unknown", "unknown"]);
});
const calls: KnownCall[] = [
  { call: "xero.accounting.invoices.create", platform: "xero", record: "Invoice", effect: "create", fields: { Total: { type: "number" }, Contact: { type: "record" }, "Contact.ContactID": { type: "text" }, amount: { type: "number" } } },
  { call: "xero.accounting.payments.create", platform: "xero", record: "Payment", effect: "money", fields: { Amount: { type: "number" } } },
];
test("places, held against the calls there are", () => {
  const f = found(book([{ on: "xero.accounting.invoice.create" }, { on: "xero.Bill" }, { on: "xero.Payment", when: "amount > 5" }], { facts: { amount: { type: "money", about: "", at: { "xero.accounting.invoices.*": "money(Total, \"GBP\")" } } } }), { ...known, calls });
  assert.deepEqual(kinds(f), ["unknown", "unknown", "stuck"]); assert.equal(f[0]!.fixes![0], "xero.accounting.invoices.create"); assert.match(f[2]!.says, /xero.accounting.payments.create does not carry/);
  // One watches money, the other this call: only the list of calls shows that they meet.
  const g = found(book([{ on: "money", when: "country == \"GB\"", then: ask() }, { on: "xero.accounting.payments.*", when: "country == \"GB\"", then: ask("board") }], { facts: { country: { type: "choice", about: "", choices: ["GB", "FR"], else: "GB" } } }), { ...known, calls });
  assert.deepEqual(kinds(g), ["disagree"]);
});
test("a sentence that code could hold to", () => { const f = found(book([{ on: "answer", says: "Never approve a bill over £5,000 without finance." }])); assert.deepEqual(kinds(f), ["sentence"]); assert.deepEqual(f[0]!.fixes, ["when: amount > 5000 GBP"]); });
test("a rule's own tests", () => {
  const f = found(book([{ when: "amount > 5000 and not supplier.new", tests: [{ given: { amount: { amount: 5001, currency: "GBP" }, "supplier.new": false }, is: "applies" }, { given: { amount: { amount: 5000, currency: "GBP" }, "supplier.new": false }, is: "applies" }, { given: { "supplier.new": true }, is: "not" }] }]));
  assert.deepEqual(f.map((x) => [x.kind, x.at[3]]), [["test", "2"]]);
});
test("tables that name who, and rows against rules", () => {
  const f = found(book([{ then: { do: "look", table: "sign" } }, { when: "supplier.new", then: { do: "allow" } }], { tables: [{ id: "sign", about: "", in: [{ name: "amount", type: "money", currency: "GBP" }], out: [{ name: "ask", type: "who" }], pick: "first", rows: [{ if: { amount: "up to 500" }, then: {} }, { if: { amount: "over 501" }, then: { ask: "finance" } }] }] }));
  assert.deepEqual(kinds(f).sort(), ["disagree", "gap"]); assert.match(f.find((x) => x.kind === "disagree")!.says, /row 2 of its table/);
});
test("two books at once", () => {
  const f = found([book([{ id: "A-1", when: "amount > 5000", then: ask() }]), { ...book([{ id: "B-1", when: "amount > 100", then: ask("board") }]), name: "extra" }]);
  assert.deepEqual(kinds(f), ["disagree"]); assert.equal(f[0]!.book, "extra");
});

test("held against trying every value: never wrong when it says no, and every yes is one", () => {
  // Small worlds drawn at random, where every case there is can be tried.
  let seed = 11; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n, pick = <T>(l: T[]) => l[rnd(l.length)]!;
  const facts = { a: { type: "whole" as const, about: "", range: [0, 6] as [number, number] }, b: { type: "whole" as const, about: "", range: [0, 6] as [number, number] }, c: { type: "choice" as const, about: "", choices: ["x", "y", "z"] }, d: { type: "yes/no" as const, about: "" } };
  const expr = (deep: number): string => {
    if (deep > 0 && rnd(3)) return `(${expr(deep - 1)} ${pick(["and", "or"])} ${expr(deep - 1)})`;
    const n = () => rnd(9) - 1, op = () => pick(["<", "<=", ">", ">=", "==", "!="]);
    return pick([`a ${op()} ${n()}`, `a ${op()} b`, `a + b ${op()} ${n() + 3}`, `a - 2 * b ${op()} ${n() - 3}`, `c == "${pick(["x", "y", "z"])}"`, `c in ["x", "${pick(["y", "z"])}"]`, "d", "not d", `not (a ${op()} ${n()} and c != "x")`, `abs(a - b) ${op()} ${n()}`, `largest(a, b) ${op()} ${n()}`, `a between ${rnd(4)} and ${rnd(7)}`]);
  };
  const tally = { yes: 0, no: 0, may: 0 };
  for (let i = 0; i < 1500; i++) {
    const s = expr(3), t = expr(2), r = ready({ patchbay: 1, name: "t", title: "", about: "", facts, rules: [] }).ready, env = r.env, q = new Reasoner(env, r.tables, "2026-06-15");
    const got = q.solve([q.read(parse(s), true), q.read(parse(t), false)]);
    const both = (f: Record<string, unknown>) => { const cx = context(env, { fields: f, roots: {}, now: 0, today: "2026-06-15", before: [], known: new Map() }); return evaluate(s, env, cx.case) === true && evaluate(t, env, cx.case) === false; };
    let any = false;
    for (let a = 0; a <= 6 && !any; a++) for (let b = 0; b <= 6 && !any; b++) for (const c of ["x", "y", "z"]) for (const d of [true, false]) if (both({ a, b, c, d })) { any = true; break; }
    tally[got.answer]++;
    if (got.answer === "no") assert.equal(any, false, `${s} and not ${t}`);
    if (got.answer === "yes") { const e = q.example(got.model).facts; const full = { a: 0, b: 0, c: "x", d: true, ...e }; assert.ok(both(full), `${s} and not ${t}: ${JSON.stringify(e)}`); }
    if (got.answer === "may") assert.ok(true);
  }
  console.log(`random worlds: ${JSON.stringify(tally)}`);
  assert.ok(tally.may < 60, `${tally.may} could not be told`);
  void unclear;
});
test("500 rules held against each other", () => {
  const b = book(Array.from({ length: 500 }, (_, i) => ({ when: `amount > ${i * 100} and amount <= ${i * 100 + 100} and country == "${["GB", "IE", "FR"][i % 3]}"`, then: ask(i % 2 ? "finance" : "board") })));
  const t = performance.now(), c = check([b], known);
  console.log(`500 rules held against each other: ${(performance.now() - t).toFixed(0)} ms, ${c.pairs.looked} pairs looked at`);
  assert.deepEqual(c.findings, []);
});
