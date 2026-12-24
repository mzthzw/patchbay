import { test } from "node:test";
import assert from "node:assert/strict";
import { LanguageError, parse, print } from "../../src/rules/language.ts";
import { working } from "../../src/rules/days.ts";
import { evaluate, unclear, type Case, type Env } from "../../src/rules/work.ts";
import type { Fact } from "../../src/rules/types.ts";

const facts: Record<string, Fact> = {
  amount: { type: "money", about: "" }, "supplier.new": { type: "yes/no", about: "" }, due: { type: "date", about: "" }, terms: { type: "whole", about: "" },
  country: { type: "choice", about: "", choices: ["GB", "IE", "FR"] },
  lines: { type: "list", about: "", of: { code: { type: "text", about: "" }, net: { type: "money", about: "", currency: "GBP" }, qty: { type: "number", about: "" } } },
};
const env = (more: Partial<Env> = {}): Env => ({ facts, words: new Map([["small bill", parse("amount < 500 GBP")]]), look: () => ({}), currency: "GBP", days: working({ zone: "Europe/London", off: ["2026-12-25", "2026-12-28"] }), ...more });
const fields = { amount: { amount: 7200, currency: "GBP" }, supplier: { new: true }, due: "2026-12-24", terms: 30, country: "GB", note: "Rush, please", lines: [{ code: "6100", net: 0.1, qty: 2 }, { code: "6200", net: 0.2, qty: 1 }, { code: "6100", net: 700, qty: 9 }] };
const one = (more: Partial<Case> = {}): Case => ({ fields, roots: { person: { id: "p-1", email: "ada.finch@example.com", groups: ["finance"] }, setting: { cap: 100 } }, now: Date.parse("2026-12-21T10:00:00Z"), today: "2026-12-21", before: [], known: new Map(), ...more });
const run = (s: string, c = one(), e = env()) => evaluate(parse(s, e.words.keys()), e, c);
const yes = (s: string) => assert.equal(run(s), true, s), no = (s: string) => assert.equal(run(s), false, s);
const stuck = (s: string, why: RegExp) => { const v = run(s); assert.ok(unclear(v), `${s} gave ${JSON.stringify(v)}`); assert.match(v.why, why); };

test("comparisons, and, or, not, in", () => {
  yes("amount > 5000 GBP"); yes("amount > £7,199.99"); no("amount > 7200 GBP"); yes("amount >= 7200"); yes("5000 < amount <= 7200");
  yes("amount between 7200 GBP and 8000 GBP"); yes("supplier.new and country == \"GB\""); no("not supplier.new"); yes("country in [\"GB\", \"IE\"]"); no("country not in (\"GB\", \"IE\")");
  yes("terms is 30"); yes("terms is not 31"); yes("terms is over 29"); yes("supplier.new or missing_thing"); no("country == \"FR\" and missing_thing");
  yes("note contains \"rush\""); yes("note starts with \"Rush\""); yes("note like \"*please\""); yes("\"finance\" in person.groups"); no("small bill"); yes("not small bill"); yes("terms = 30");
});
test("lists: counts, sums, any and every, with exact money", () => {
  yes("count(lines) == 3"); yes("count(lines, code == \"6100\") == 2"); yes("sum(lines, net) == 700.30 GBP"); yes("sum(lines.net) == 700.30 GBP"); yes("sum(lines[qty > 1].net) == 700.10 GBP"); yes("any(lines, net > 500 GBP and qty > 5)"); no("every(lines, code == \"6100\")"); yes("largest(lines.qty) == 9"); yes("sum(lines, net * qty) == 6300.40 GBP");
});
test("dates and working days", () => {
  yes("due == today + 3 days"); yes("today + 3 working days == 2026-12-24"); yes("today + 5 working days == 2026-12-30"); yes("due < today + 1 week"); yes("working_days(today, due) == 3"); yes("due is a working day"); no("2026-12-25 is a working day"); yes("weekday(today) == \"Monday\""); yes("month_end(today) == 2026-12-31"); yes("days(today, due) == 3"); yes("due - today < 4 days");
});
test("money in two currencies", () => {
  stuck("amount > 5000 EUR", /EUR/);
  const e = env({ rates: { to: "GBP", each: { EUR: 0.8 } } });
  assert.equal(run("amount > 9000 EUR", one(), e), false); assert.equal(run("amount == 9000 EUR", one(), e), true);
});
test("what cannot be worked out is never yes or no", () => {
  stuck("missing_thing", /missing_thing is not there/); stuck("missing_thing > 3", /not there/); stuck("not missing_thing", /not there/); stuck("supplier.new and missing_thing", /not there/); stuck("amount > note", /./); stuck("terms / 0 > 1", /./); stuck("due + terms > today", /./);
  yes("missing_thing is empty"); no("amount is empty"); yes("or(missing_thing, 5) == 5");
  const e = env(); const v = evaluate("terms > 1", e, one({ fields: { ...fields, terms: 2.5 } })); assert.ok(unclear(v) && /whole/.test(v.why));
  assert.ok(unclear(evaluate("country == \"GB\"", e, one({ fields: { ...fields, country: "ES" } }))));
});
test("mistakes are pointed at", () => {
  const bad = (s: string, at: number, says: RegExp) => { try { parse(s); assert.fail(`${s} was read`); } catch (e) { assert.ok(e instanceof LanguageError, String(e)); assert.equal(e.at, at, `${s}: ${e.says} at ${e.at}`); assert.match(e.says, says); } };
  bad("amount > ", 9, /./); bad("amount && x", 7, /and/); bad("(amount > 5", 11, /\)/); bad("amount > 5000 QQQ", 14, /QQQ/); bad("due > 2026-02-30", 6, /no day/); bad("cuont(lines) > 2", 0, /count/); bad("\"open", 0, /./); bad("a ? b", 2, /./);
});
test("nothing can go on for ever", () => {
  assert.throws(() => parse("(".repeat(200) + "1" + ")".repeat(200)), LanguageError);
  assert.throws(() => parse("a and ".repeat(3000) + "a"), LanguageError);
  const list = Array.from({ length: 2000 }, (_, n) => ({ n })), v = evaluate("any(xs, any(xs, any(xs, n < 0)))", env({ facts: {} }), one({ fields: { xs: list } }));
  assert.ok(unclear(v) && /too much/.test(v.why));
});
test("a name from the language's own workings is only a name", () => { stuck("constructor", /not there/); stuck("supplier.__proto__", /not there/); stuck("toString == 1", /not there/); });
test("what is printed reads back the same", () => {
  for (const s of ["amount > 5000 GBP and (supplier.new or not country in [\"GB\"])", "sum(lines, net * qty) - 3 GBP >= 5% * amount", "today + 5 working days < due", "a - (b - c) == 1", "any(lines, code like \"61*\")", "lines[code == \"6100\"].net is not empty", "look(\"approvers\", amount: amount * 2).who == \"x\""]) { const p = print(parse(s)); assert.equal(print(parse(p)), p, s); }
});
test("what stands for a field that an item of a list lacks", () => {
  const e = env({ facts: { ...facts, jobs: { type: "list", about: "", of: { state: { type: "choice", about: "", choices: ["open", "shut"], else: "" }, "by.team": { type: "text", about: "", else: "nobody" }, hours: { type: "number", about: "", else: 0 }, name: { type: "text", about: "" } } } } });
  const c = one({ fields: { jobs: [{ name: "a", state: "open", by: { team: "red" }, hours: 2 }, { name: "b", by: {} }, { state: null }] } });
  const is = (s: string, want: unknown) => assert.deepEqual(run(s, c, e), want, s);
  is("jobs.state", ["open", "", ""]); is("jobs.by.team", ["red", "nobody", "nobody"]); is("sum(jobs, hours)", 2); is("sum(jobs.hours)", 2);
  is("count(jobs, state == \"open\")", 1); is("count(jobs, state is empty)", 2); is("jobs[state == \"open\"].name", ["a"]); is("jobs[hours == 0].state", ["", ""]); is("count(jobs, by.team == \"nobody\")", 2); is("any(jobs, item.state == \"shut\")", false); is("count(jobs, item.hours < 1)", 2);
  assert.ok(unclear(run("jobs.name", c, e))); assert.ok(unclear(run("every(jobs, name == \"a\" or name == \"b\")", c, e)));
});
