import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { readBook } from "../../src/rules/file.ts";
import { fieldsFor, factsOf, judged, lookAt, mistakes, needed, NOTHING, offers, tested, type Place } from "../src/lib/rulings.ts";

const open = (p: string) => { const f = readBook(readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8")); assert.deepEqual(f.faults, []); return f.book!; };
const b = open("../dev/books/reminders.yaml"), mail: Place = { call: "microsoft-graph.mail.messages.send", platform: "microsoft-graph", record: "Message", effect: "send" };
const op = { id: "xero.accounting.invoices.update", record: "Invoice", effect: "change", params: [], body: { type: "object", fields: { Reference: { type: "string" }, Status: { type: "string", choices: ["DRAFT", "PAID"] } } } } as never;

test("a mistake in a condition is said at its own place", () => {
  assert.deepEqual(mistakes("days_late > 7 and owed > 10000 GBP", b, NOTHING), []);
  const [slip] = mistakes("days_lat > 7", b, NOTHING); assert.deepEqual([slip!.at, slip!.to, slip!.fix], [0, 8, "days_late"]);
  const [end] = mistakes("days_late >", b, NOTHING); assert.ok(end!.at <= 11 && end!.to > end!.at && !end!.note);
  assert.equal(mistakes("days_late > 7 && owed > 5", b, NOTHING)[0]!.at, 14);
  assert.deepEqual(mistakes("", b, NOTHING), []);
  const f = fieldsFor("xero.accounting.invoices.update", () => op); assert.match(mistakes('Status == "PAYD"', b, f)[0]!.says, /not one of DRAFT, PAID/); assert.deepEqual(f.names(), ["Reference", "Status"]);
});
test("what may be written at the caret", () => {
  const f = fieldsFor("xero.accounting.invoices.update", () => op), ids = (s: string, x = NOTHING) => offers(s, s.length, b, x).list.map((o) => o.says);
  assert.ok(ids("").includes("a large sum") && ids("").includes("days_late")); assert.equal(ids("day")[0], "days_late"); assert.deepEqual(ids("Status == ", f), ["DRAFT", "PAID"]); assert.deepEqual(ids('Status in ["DRAFT", "P', f), ["PAID"]);
  assert.equal(ids("days_late ")[0], ">"); assert.deepEqual(ids("days_late > 7 "), ["and", "or"]); assert.ok(ids("agreed").includes("agreed_until")); assert.ok(ids("regular").includes("customer.regular"));
  const o = offers("x and owe > 5", 9, b, NOTHING); assert.deepEqual([o.from, o.to], [6, 9]); assert.equal(o.list[0]!.says, "owed");
});
test("a case is judged by the whole book", async () => {
  assert.deepEqual(needed(b, mail, "2026-12-14").toSorted(), ["agreed_until", "customer.regular", "days_late", "owed", "reminders"]);
  const all = { agreed_until: "2026-01-01", days_late: 23, owed: { amount: 4180, currency: "GBP" }, reminders: 0, "customer.regular": false };
  const late = await judged(b, mail, { ...all, days_late: 3 }, "2026-12-14"); assert.equal(late.go, "stop"); assert.ok(late.rulings.some((r) => r.rule === "LP-02" && r.outcome === "stopped"));
  const big = await judged(b, mail, { ...all, owed: { amount: 12650, currency: "GBP" } }, "2026-12-14"); assert.ok(big.rulings.some((r) => r.rule === "LP-04"));
  const none = await judged(b, mail, {}, "2026-12-14"); assert.equal(none.go, "stop"); assert.ok(none.rulings.some((r) => r.unclear));
});
test("a rule's own tests, and the facts it turns on", () => {
  const by = (id: string) => b.rules.find((r) => r.id === id)!; assert.deepEqual(factsOf(b, by("LP-04")), ["owed"]);
  for (const r of b.rules) for (const t of r.tests ?? []) assert.equal(tested(b, r, t, "2026-12-14").is, true, r.id); assert.equal(tested(b, by("LP-02"), { given: { days_late: 3 }, is: "not" }, "2026-12-14").is, false);
});
test("a table's gap comes with the row that fills it", () => {
  const t = b.tables![0]!, got = lookAt(t), gap = got.found.find((f) => f.kind === "gap")!, over = got.found.find((f) => f.kind === "overlap")!; assert.equal(got.cells.size, 0); assert.deepEqual(over.rows, [2, 3]);
  assert.ok(gap.row, gap.says); const next = lookAt({ ...t, rows: [...t.rows, { if: gap.row!, then: { stop: "No" } }] }); assert.ok(!next.found.some((f) => f.kind === "gap"), JSON.stringify(next.found));
  const bad = lookAt({ ...t, rows: [{ if: { more_days: "plenty" }, then: {} }] }); assert.ok(bad.cells.has("0 more_days")); assert.deepEqual(bad.found, []);
});
