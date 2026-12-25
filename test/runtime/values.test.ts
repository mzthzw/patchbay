import assert from "node:assert/strict";
import { test } from "node:test";
import { dayIn, isZone, nextTime, readCron } from "../../src/runtime/clock.ts";
import { evaluate, expressions, fill, holds, paths, reading } from "../../src/runtime/values.ts";

const scope = { today: "2026-06-15", now: "2026-06-15T09:00:00Z", input: { over: 50, name: "Orla" }, item: { n: 2 }, steps: { find: { invoices: [{ number: "A", due: 60, day: "2026-06-01" }, { number: "B", due: 20, day: "2026-06-20" }, { number: "C", due: 90.1, day: "2026-05-01" }], next: "" } } };
const is = (source: string, value: unknown) => assert.deepEqual(evaluate(source, scope), value, source);

test("reads, filters, picks and counts", () => {
  is("input.over", 50); is("steps.find.invoices.0.number", "A");
  is("steps.find.invoices[due > input.over].number", ["A", "C"]);
  is("count(steps.find.invoices[day < today])", 2); is("sum(steps.find.invoices[*].due)", 170.1);
  is('join(steps.find.invoices[*].number, " / ")', "A / B / C"); is("largest(steps.find.invoices[*].due)", 90.1);
  is("first(steps.find.invoices).number", "A"); is("or(steps.find.next, \"none\")", "none"); is("round(2.345, 2)", 2.35);
});
test("days move on and back and are compared as days", () => {
  is("date(today - 14 days)", "2026-06-01"); is("date(today + 1 month)", "2026-07-15"); is("days(steps.find.invoices.0.day, today)", 14);
  assert.equal(holds("steps.find.invoices.0.day < today - 7 days", scope), true); assert.equal(holds("steps.find.invoices.1.day < today", scope), false);
});
test("what is not there is empty, not an error", () => {
  is("steps.find.nothing.deeper", undefined); assert.equal(holds("steps.find.nothing is empty", scope), true); assert.equal(holds("not (input.over > 60) and input.name is not empty", scope), true);
});
test("text with values inside, whole values, and plain text are told apart", () => {
  assert.equal(fill("{steps.find.invoices.0.number} is late, {input.name}", scope), "A is late, Orla");
  assert.deepEqual(fill({ a: "input.over", b: ["today"], c: "Hello there", d: 5 }, scope), { a: 50, b: ["2026-06-15"], c: "Hello there", d: 5 });
  assert.equal(reading("Dear customer").kind, "text"); assert.equal(reading("input.over").kind, "value"); assert.equal(reading("x {today}").kind, "mix");
  assert.deepEqual(paths("steps.find.invoices[due > input.over]").some((p) => p.join(".") === "input.over"), true);
  assert.equal(expressions({ a: "input.over", b: "hello" }).length, 1);
});
test("it cannot reach outside the scope or run anything", () => {
  for (const s of ["constructor", "input.constructor", "input.__proto__"]) { let got: unknown; try { got = evaluate(s, scope); } catch { got = undefined; } assert.equal(got, undefined, s); }
  assert.throws(() => evaluate("process.exit()", scope)); assert.throws(() => evaluate("input.over +", scope));
});

test("a timetable gives its next time in its own zone, across the change of the clocks", () => {
  const at = (cron: string, zone: string, after: string) => { const t = nextTime(readCron(cron), zone, Date.parse(after)); return t === undefined ? undefined : new Date(t).toISOString(); };
  assert.equal(at("0 8 * * 1-5", "Europe/London", "2026-06-12T08:00:00Z"), "2026-06-15T07:00:00.000Z");
  assert.equal(at("0 8 * * *", "Europe/London", "2026-10-24T08:00:00Z"), "2026-10-25T08:00:00.000Z");
  assert.equal(at("0 9 1 * *", "UTC", "2026-06-15T00:00:00Z"), "2026-07-01T09:00:00.000Z");
  assert.equal(at("0 0 31 2 *", "UTC", "2026-06-15T00:00:00Z"), undefined);
  assert.equal(dayIn("Pacific/Auckland", Date.parse("2026-06-15T13:00:00Z")), "2026-06-16");
  assert.equal(isZone("Europe/Belfast"), true); assert.equal(isZone("Mars/Base"), false); assert.throws(() => readCron("61 * * * *"));
});

test("a length of time is multiplied by a number, and only that", () => {
  const at = { today: "2026-06-15", now: "2026-06-15T09:00:00Z", steps: { c: { h: 3 } } };
  assert.equal(evaluate("now + steps.c.h * 1 hour", at), "2026-06-15T12:00:00.000Z"); assert.equal(evaluate("date(today + 2 * 1 week)", at), "2026-06-29");
});
