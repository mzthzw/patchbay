// What is said to people, and what begins by itself, held to the rules by the code that is written out; and rules that look
// back at what was done earlier.
import assert from "node:assert/strict";
import { test } from "node:test";
import { helpersFor, CHECK } from "../../src/exports/code/js.ts";
import { rulesCode } from "../../src/exports/rules.ts";
import { makers } from "../../src/exports/scopes.ts";
import type { Whole } from "../../src/exports/types.ts";
import type { Rule } from "../../src/rules/types.ts";
import { sample } from "./sample.ts";

const { whole } = sample("disputed-invoices"), scope = { person: { id: "jo", name: "Jo Hale" }, today: "2026-06-15", setting: {}, input: {} };
function checked(w: Whole) { const rules = rulesCode(w, makers(w)); return { rules, check: new Function(`${rules.js}\n${helpersFor(rules.js, ["check"], CHECK)}\nreturn (was) => { let v = check(rules, was, []); while (v.do === "count") v = check(rules, v.state, v.keys.map((key) => ({ key, n: 0 }))); return v; };`)() as (was: object) => any }; }
const { rules, check } = checked(whole), going = (writes: object[], before: object[] = []) => check({ writes, scope, conversation: "c", now: Date.parse("2026-06-15T09:00:00Z"), before });
const answer = (text: string, before: object[] = []) => going([{ at: "answer", answer: text, given: { text } }], before);

test("an answer goes past the rules about answers, and no others", () => {
  assert.deepEqual([rules.answers, rules.starts, rules.back], [true, false, true]);
  assert.equal(answer("They owe 1240.5.").do, "yes");
  const no = answer("INV-0042 is written off."); assert.equal(no.do, "stop"); assert.match(no.tell, /written off/);
});
test("what may not be told is taken out of an answer, where an earlier call gave it", () => {
  const id = "6f0f5a7e-8e52-4f0c-a8a0-2b7f3f1d0042", got = answer(`Its id is ${id}.`, [{ call: "xero.accounting.invoices.list", given: {}, got: { Invoices: [{ InvoiceID: id }] }, at: "2026-06-15T08:59:00Z" }]);
  assert.equal(got.do, "yes"); assert.equal(got.writes[0].given.text, "Its id is (not shown).");
});
test("what must have been done first is looked for in what was done", () => {
  const put = { at: "put", call: "xero.accounting.invoices.history.create", step: "put", given: { InvoiceID: "a", HistoryRecords: [{ Details: "x" }] } }, read = { call: "xero.accounting.invoices.get", given: { InvoiceID: "a" }, got: { Invoices: [] }, at: "2026-06-15T08:00:00Z" };
  assert.match(going([put]).tell, /Read the invoice before writing on it/); assert.equal(going([put], [read]).do, "yes");
});
test("a rule keeps work from starting by itself, and one that asks does too", () => {
  const rule = (then: object): Rule => ({ id: "DI-09", says: "Nothing starts on its own for a small sum.", on: "start", when: "event.amount < 10", then } as Rule);
  for (const [then, says] of [[{ do: "stop", tell: "Too small to start for" }, /Too small/], [{ do: "ask", who: "person" }, /Somebody has to agree to a start/]] as const) {
    const w = { ...whole, books: whole.books.map((b) => ({ ...b, rules: [...b.rules, rule(then)] })) }, c = checked(w), start = (event: object) => c.check({ writes: [{ at: "start", start: true, given: { event } }], scope, conversation: "c", now: Date.parse("2026-06-15T09:00:00Z"), before: [] });
    assert.equal(c.rules.starts, true); assert.equal(start({ amount: 5 }).do, "stop"); assert.match(start({ amount: 5 }).tell, says); assert.equal(start({ amount: 50 }).do, "yes");
    // Where a person writes nothing came in, so a rule about what came in is not theirs, as in the engine.
    assert.equal(c.check({ writes: [{ at: "start", start: true, given: {} }], scope, conversation: "c", now: Date.parse("2026-06-15T09:00:00Z"), before: [] }).do, "yes");
  }
});
