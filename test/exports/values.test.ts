import assert from "node:assert/strict";
import { test } from "node:test";
import { condition, expression, gapOf, gapsOf, helpersOf, value } from "../../src/exports/code/values.ts";
import { evaluate, gap, gaps, told, fill, holds } from "../../src/runtime/values.ts";

const scope = {
  input: { amount: "1,250.50", supplier: "Larkfield Paper", lines: [{ code: "A1", qty: 3, price: 2.5, tags: ["x", "y"] }, { code: "B2", qty: 0, price: null }, { code: "C3", qty: "12", price: 1.005, person: "someone" }], none: "", zero: 0, word: "abc", on: true, no: "false", from: "2026-01-31", at: "2026-03-31T09:30:00Z", xero: "/Date(1774915200000)/", deep: { a: { b: [1, 2, 3] } }, "odd name": 5, list: [3, 1, 2, 3], nested: [{ id: 1, of: [{ id: 2, n: 5 }, { id: 1, n: 6 }] }, { id: 2, of: [] }], people: [{ name: "Ada Moss", email: "ada@larkfield.example" }, { name: "Ben Hale" }] },
  steps: { find: { Invoices: [{ InvoiceID: "1", AmountDue: 0, DueDate: "/Date(1774915200000)/", Contact: { Name: "Larkfield Paper" } }, { InvoiceID: "2", AmountDue: 340.2, DueDate: "2026-02-28", Contact: { Name: "Orme & Pell" } }, { InvoiceID: "3", AmountDue: 90, Contact: { Name: "larkfield paper" } }] } },
  person: { id: "p1", name: "Ada Moss", email: "ada@larkfield.example", groups: ["finance"] }, item: { id: 9, email: "x@y.example" }, event: {}, memory: { last: "blue" }, setting: { days: 14 }, today: "2026-03-31", now: "2026-03-31T10:00:00.000Z",
};
const EXPRESSIONS = `input.amount|input.amount > 1000|input.amount * 2|input.amount + 1|input.word + 1|input.none + "x"|input.missing + 1|input.zero|not input.zero|input.no|not input.no|-input.zero|-input.amount|input.on and input.word|input.none or input.zero|input.none or input.word
input.lines.code|input.lines[0].code|input.lines[-1].qty|input.lines[7]|input.lines[qty > 0]|input.lines[qty > 0].code|input.lines[not price]|input.lines[price is empty].code|input.lines[tags contains "x"]|input.lines.tags|input.lines[*].code|input.deep[*]|input.deep["a"].b[1]|input["odd name"]|input.lines.{code, how: qty * 2}|input.lines.{code, price}|input.deep.{x: a.b}|input.none.{a}
steps.find.Invoices[AmountDue > 0 and DueDate < today - 14 days].{InvoiceID, days: days(DueDate, today)}|steps.find.Invoices[Contact.Name == input.supplier]|steps.find.Invoices[Contact.Name contains "larkfield"].InvoiceID|sum(steps.find.Invoices.AmountDue)|count(steps.find.Invoices[AmountDue > 50])|largest(steps.find.Invoices.AmountDue)|smallest(steps.find.Invoices.DueDate)|largest(input.none)|first(steps.find.Invoices).InvoiceID|last(input.list)|first(input.word)|join(input.list)|join(input.lines.code, " and ")|unique(input.list)|round(input.amount, 1)|round(1.005, 2)|round(input.none)|lower(input.supplier)|upper(input.none)|date(input.xero)|date(input.at)|date(input.none)|days(input.from, today)|days(input.none, today)|or(input.none, "nothing")|or(input.zero, 4)|count(input.none)|count("a")|count(input.lines)
input.at + input.amount * 1 hour|today + 2 * 1 week|today - 1 day * input.zero|now + 1 day / 2|now + 1 month / 2|input.from + input.none * 1 day|input.from + 3 * 1 month|input.from + 1 month|input.from + 1 year|input.from - 1 month|today + 2 weeks|today + 3 hours|now - 90 minutes|input.at + 1 day|input.xero + 1 day|input.none + 1 day|today - 14 days > input.from|input.from == "2026-01-31T18:00:00Z"|input.at == "2026-03-31"|input.xero > input.from|input.missing > 1|input.missing < 1|input.missing <= 1|input.missing >= input.missing|input.missing == input.none|"5" == 5|"Abc" == "abc"|input.word in ["abc", "d"]|"BC" in input.word|input.list contains 2|input.list contains "2"|person.groups contains "finance"|input.word is not empty|input.missing is empty|input.deep is empty|input.supplier is "Larkfield Paper"|input.zero is not 0
input.lines[person == "someone"].code|input.lines[person.id == "p1"].code|input.people[email == person.email].name|input.nested[of[id == 2]].id|input.nested.{id, of: of[id == item.id].n}|input.nested[id == 1].of[n > 5]|item.id|item|input.lines[item.qty > 1].code|input.list[item > 1]|[input.zero, input.word]|input.amount / 4 - 2 * 3|(1 + 2) * 3|10 / 4|input.on == true|input.word + ", " + input.supplier|not (input.on and input.zero)|input.on and (input.zero or input.word)|(input.on or input.zero) and input.none|setting.days * 2|memory.last|event.nothing|input.word + 1 day|input.word * 2|days(input.word, today)|input.deep + "x"
input.from - input.none * 1 day|input.from + input.word * 1 day|input.from - input.word * 1 day|input.from + input.missing * 2 weeks|input.from + 1 day / input.zero|input.from + input.amount|input.from + "30 days"|input.from + input.missing|input.missing + input.from|input.none + 1|"100" + input.missing|"100" + "5"|"1,200.50" + 1|input.word + input.missing|input.missing - 1|input.missing * 2|input.amount / input.missing|input.amount / input.zero|100 * input.missing / input.amount|-input.missing|round(input.amount, input.missing)
sum(input.missing)|sum(input.lines.price)|sum(input.lines.qty)|sum(steps.find.Invoices.DueDate)|sum(steps.none.Invoices.AmountDue)|sum(input.lines[qty > 100].qty)|sum(input.missing[qty > 1].qty)|sum([input.amount, input.missing])|sum([1, 2])|count(input.missing)|count(input.missing[a > 1])|count(input.missing[*])|count(input.lines[qty > 100])|count(steps.find.Nothing)|count(unique(input.missing))|unique(input.missing)|count(input.lines.price)|sum(unique(input.lines.qty))|input.lines[sum(tags) > 1]|input.people[count(tags) == 0].name|input.nested[sum(of.n) > 1].id|count(or(input.missing, []))`.split(/[|\n]/);

const names = Object.keys(scope), runs = (code: string) => new Function(...names, `${helpersOf(code)}\nreturn (${code});`)(...Object.values(scope));
const said = (go: () => unknown) => { try { return JSON.stringify([go()]) ?? "undefined"; } catch (e) { return `says ${(e as Error).message}`; } };

test("expressions give the same as in the engine", () => {
  for (const s of EXPRESSIONS) {
    assert.equal(said(() => runs(expression(s))), said(() => evaluate(s, scope)), `${s}  as  ${expression(s)}`);
    assert.equal(said(() => runs(condition(s))), said(() => holds(s, scope)), `whether ${s}  as  ${condition(s)}`);
  }
});
test("what could not be worked out is said alike, and why", () => {
  for (const s of EXPRESSIONS) { let want: string | undefined; try { want = gap(s, scope, true); } catch { continue; } assert.equal(said(() => runs(gapOf(s, true) ?? "undefined")), said(() => want), `${s}  as  ${gapOf(s, true)}`); }
  const give = { due: "= input.from + input.none * 1 day", owes: "{sum(input.lines.price)} GBP", code: "= input.word", late: "= date(input.from + input.none * 1 day) < today", big: "= input.lines[qty * price > 1].code", later: ["today + 1 day"] };
  assert.deepEqual(gaps(give, scope), ["due: input.none is missing", "owes: input.lines.price is missing", "late: input.none is missing"]);
  assert.equal(said(() => runs(`withGaps(${value(give)}, ${gapsOf(give, true)})`)), said(() => told(fill(give, scope), gaps(give, scope, true))));
  assert.deepEqual(gaps(give, scope, true).at(-1), "big: 1 of the 3 in input.lines could not be told: price is missing"); assert.equal("late" in (told(fill(give, scope), gaps(give, scope)) as object), false);
  assert.equal(gap("input.from + input.word * 1 day < today", scope), 'input.word is "abc"'); assert.equal(gap("input.missing is empty or today + input.missing * 1 day > now", scope), undefined, "what nobody needed is not missed");
});
test("values of any shape are filled in alike", () => {
  for (const v of ["input.amount", "Dear {input.people[0].name}, `you` owe {sum(steps.find.Invoices.AmountDue)} \\ ${x}", "a plain sentence", "today - 14 days", "= 1 + 1", { a: "input.missing", b: ["input.missing", "input.word", 4, null], c: { "odd-key": "{input.lines[0].tags}", d: true } }, [], {}, "input.lines", { where: "Status==\"AUTHORISED\" AND Name==\"{input.supplier}\"" }])
    assert.equal(said(() => runs(value(v))), said(() => fill(v, scope)), value(v));
});
test("only the helpers in use are written out", () => {
  assert.equal(helpersOf("1 + 1"), "");
  assert.match(helpersOf(expression("sum(input.a)")), /function list[\s\S]*function sum/);
  assert.doesNotMatch(helpersOf(expression("input.a")), /function compare/);
});
