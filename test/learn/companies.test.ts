import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { actIn, inDigits } from "../../src/learn/acts.ts";
import { rowsOf } from "../../src/learn/cases.ts";
import { document } from "../../src/learn/patterns.ts";
import { caseOf } from "../../src/learn/talk.ts";
import type { Line, Source } from "../../src/learn/types.ts";
import { lay } from "./companies.ts";
import { ALL } from "./firms/all.ts";

const ROOT = join(import.meta.dirname, "../.."), source = (kind: Source["kind"]): Source => ({ id: "x-1", file: "x", title: "X", kind, state: "read" });
const talk = (...l: [Line["who"], string][]) => caseOf({ source: source("call"), opened: { source: "x-1", lines: l.map(([who, words], i) => ({ at: `${i + 1}`, kind: "turn" as const, words, who: who! })) } });
const rulesOf = (...l: string[]) => document({ source: source("policy"), opened: { source: "x-1", lines: l.map((words, i) => ({ at: `${i + 1}`, kind: "item" as const, words })) } }).filter((c) => c.kind === "rule");

test("the companies on disk are what their writer makes, and the answers are apart from them", () => {
  for (const [f, seed, odd] of ALL) {
    const { files, truth } = lay(f, seed, odd), at = join(ROOT, "learn/companies", f.id), had = (readdirSync(at, { recursive: true }) as string[]).filter((n) => /\.\w+$/.test(n)).sort(); assert.deepEqual(had, Object.keys(files).sort());
    for (const [n, text] of Object.entries(files)) assert.equal(readFileSync(join(at, n), "utf8").trimEnd(), text.trimEnd(), `${f.id}/${n}`);
    assert.deepEqual(JSON.parse(readFileSync(join(ROOT, "test/learn/truth", `${f.id}.json`), "utf8")), JSON.parse(JSON.stringify(truth))); assert.ok(!existsSync(join(at, "truth")));
  }
});
test("nothing the finder is made of opens the answers or knows the companies", () => {
  for (const n of readdirSync(join(ROOT, "src/learn"))) { const s = readFileSync(join(ROOT, "src/learn", n), "utf8"); assert.doesNotMatch(s, /test\/learn\/truth|learn\/companies/, n); for (const [f] of ALL) assert.ok(!s.includes(f.title), `${n} names ${f.title}`); }
});
test("numbers in words, and what a sentence does", () => {
  assert.equal(inDigits("three hundred and forty pounds"), "340 pounds"); assert.equal(inDigits("twenty-six days ago"), "26 days ago"); assert.equal(inDigits("that one is fine"), "that one is fine"); assert.equal(inDigits("one day late"), "1 day late");
  for (const [s, is] of [["I'm passing this to my manager.", "passed_on"], ["We'd have to charge you for that, it is charged at £20.", "charged"], ["I've cancelled it and there's nothing to pay.", "not_charged"], ["Send me a copy of the receipt first.", "asked_for_more"], ["Could you give it until Friday?", "asked_to_wait"], ["I'm afraid we can't refund that.", "turned_down"], ["I've put the refund through.", "agreed"], ["Thanks for ringing.", undefined]] as const) assert.equal(actIn(s), is, s);
});
test("the same number is a different fact after a different question", () => {
  assert.equal(talk(["staff", "How late is it now?"], ["customer", "Nine days."]).facts.days_late, 9); assert.equal(talk(["staff", "When did it arrive?"], ["customer", "Nine days ago."]).facts.days_since, 9);
  assert.equal(talk(["customer", "My neighbour had one six weeks old and you paid her."]).facts.days_since, undefined);
});
test("what is taken from late tools is taken past the limit, and what is paid for late parcels only past it", () => {
  assert.equal(rulesOf("Tools that come back more than 2 days late lose the deposit.")[0]?.when, "days_late > 2"); assert.equal(rulesOf("We pay for parcels more than 5 days late.")[0]?.when, "days_late <= 5");
});
test("rows: an empty cell, two amounts and two dates are facts", () => {
  const rows = [["2026-01-01", "2026-01-11", "A-1", "100.00", "110.00", "yes", "paid"], ["2026-01-02", "2026-01-03", "", "", "50.00", "no", "held"], ["2026-01-03", "2026-01-05", "A-3", "200.00", "200.00", "yes", "paid"], ["2026-01-04", "2026-01-05", "", "", "70.00", "yes", "held"], ["2026-01-05", "2026-01-06", "A-5", "80.00", "80.00", "no", "paid"]], columns = ["Ordered on", "Billed on", "Order no", "Order total", "Bill total", "Delivery note", "Decision"];
  const got = rowsOf({ source: { ...source("decisions"), title: "Bills" }, columns, opened: { source: "x-1", lines: rows.map((cells, i) => ({ at: `row ${i + 2}`, kind: "cells" as const, words: cells.join(" | "), cells })) } } as Parameters<typeof rowsOf>[0])!, [a, b] = got.cases;
  assert.equal(a!.facts.order_no_given, true); assert.equal(b!.facts.order_no_given, false); assert.equal(a!.facts.bill_total_over_order_total, 10); assert.equal(b!.facts.bill_total_over_order_total, undefined); assert.equal(a!.facts.delivery_note, true); assert.equal(Object.entries(a!.facts).find(([k]) => k.startsWith("days_from"))?.[1], 10);
});
