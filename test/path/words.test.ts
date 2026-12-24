import assert from "node:assert/strict";
import { test } from "node:test";
import { condition, times } from "../../src/path/words.ts";
test("conditions as somebody would say them", () => {
  const all: [string, string][] = [["steps.sign.yes", "the answer is yes"], ["not steps.sign.yes", "the answer is no"], ["steps.sign.yes and amount > 500 GBP", "the answer is yes and amount over 500 GBP"], ["steps.balances.missing.length > 0", "any missing"], ["steps.read.files.length == 0", "no files"], ["due < today - 14 days", "due more than 14 days ago"], ["steps.get.age > 28", "age over 28"]];
  for (const [source, says] of all) assert.equal(condition(source), says);
  for (const s of ["((", "", "a ==", "steps."]) assert.equal(typeof condition(s), "string");
});
test("a timetable in words", () => { assert.equal(times("30 8 * * 1-5"), "Weekdays at 08:30"); assert.equal(times("0 6 1 * *"), "On the 1st at 06:00"); });
