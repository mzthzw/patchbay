// Rule books held against the calls an agent makes as it runs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../../src/rules/check.ts";
import { knownCall } from "../../src/rules/known.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { shelf } from "../help/ledger.ts";
import { made, model, on } from "../help/play.ts";

const back = { use: "chase", with: { invoice: "i-1" } };
const book = (when: string): RuleBook => ({ patchbay: 1, name: "back", title: "Money back", rules: [{ id: "B-1", says: "No more than 100 at once.", on: "chat.messages.send", when, then: { do: "stop", tell: "That is over 100" } }] }) as unknown as RuleBook;
/** A call that has a field of its own called `input`, as every write of Shopify has. */
function own() { const calls = shelf(); calls.get("chat.messages.send")!.body!.fields!.input = { type: "object", fields: { amount: { type: "number" } } }; return calls; }
const gives = (amount: number) => (b: ReturnType<typeof made>["blueprint"]) => { const tell = (b.tools.find((t) => t.name === "chase")!.steps as { id: string; with?: Record<string, unknown> }[]).find((s) => s.id === "tell")!; tell.with!.input = { amount }; };

test("a rule on a call with a field called input reads that field, and not what the tool was given", async () => {
  for (const [amount, stopped] of [[100, false], [101, true]] as const) {
    const w = await on(made(gives(amount), { calls: own(), books: [book("input.amount > 100")] }), model(back, { say: "Done." })), r = await w.say("Chase it");
    assert.equal(r.run.state === "waiting", !stopped, JSON.stringify(r.run.state)); assert.equal(JSON.stringify(r.run).includes("That is over 100"), stopped);
  }
});
test("where a call has no such field, input is what the tool was given", async () => {
  const w = await on(made(() => {}, { books: [book('input.invoice == "i-1"')] }), model(back, { say: "Done." })), r = await w.say("Chase it");
  assert.match(JSON.stringify(r.run), /That is over 100/);
});
test("the check reads it the same way", () => {
  const calls = own(), known = { calls: [knownCall(calls.get("chat.messages.send")!)], today: "2026-06-15" } as never;
  const stops = (b: RuleBook, k: never) => check([b], k).findings.filter((f) => f.level === "stop");
  assert.deepEqual(stops(book("input.amount > 100"), known), []);
  const [f] = stops(book('input.invoice == "i-1"'), known); assert.equal(f!.level, "stop"); assert.match(f!.says, /field of its own called "input".*watch the tool/);
  assert.deepEqual(stops(book('input.invoice == "i-1"'), { calls: [knownCall(shelf().get("chat.messages.send")!)], today: "2026-06-15" } as never), []);
});
