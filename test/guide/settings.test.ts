import assert from "node:assert/strict";
import { test } from "node:test";
import { mannersIn } from "../../src/guide/manner.ts";
import { option } from "../../src/options/index.ts";
import { wrong } from "../../src/options/kinds.ts";

test("a manner said plainly becomes its setting, and one with a condition stays in its words", () => {
  assert.deepEqual(mannersIn("Keep it short and formal, no emojis."), [["answers.length", "short"], ["answers.manner", "formal"], ["answers.emoji", "none"]]);
  assert.deepEqual(mannersIn("Please answer in British English"), [["answers.spelling", "uk"]]); assert.deepEqual(mannersIn("Never use emojis"), [["answers.emoji", "none"]]);
  for (const s of ["Keep it short when a child writes", "Send a short summary to Priya", "Be careful with refunds", "Emails"]) assert.equal(mannersIn(s), undefined, s);
});
test("every setting it can hear exists and takes the value", () => {
  for (const s of ["one line", "short", "long", "formal", "warm", "plain", "brisk", "no emojis", "a few emojis", "british english", "american english", "simple words", "no tables", "always cite your sources"]) for (const [id, v] of mannersIn(s) ?? assert.fail(s) as never) assert.equal(wrong(option(id)!.value, v), undefined, s);
});
