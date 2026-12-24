import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { placedPatch, placeAt, placesOf, short, toldOf } from "../src/app/plan/placed.ts";
import { merge } from "../src/lib/patch.ts";

const agent = (more: object = {}) => ({ name: "x", title: "Late invoices", instructions: "How to go about it:\n- Look first.\n", platforms: [], tools: [], ...more }) as unknown as Blueprint;
test("each place is told to the agent in a way that can be acted on", () => {
  assert.equal(toldOf("Pond.", { in: "platform", platform: "xero", name: "Xero", added: true }), "“Pond” is about Xero. Look there for it.");
  assert.equal(toldOf("Pond", { in: "platform", platform: "", name: "", added: false }), undefined);
  assert.equal(toldOf("Never ring before nine", { in: "rule", says: "" }), "Never ring before nine."); assert.match(toldOf("Pond", { in: "person", says: "Maren" })!, /done by Maren, not by you/); assert.match(toldOf("Pond", { in: "out" })!, /not part of this work/);
  assert.equal(toldOf("Pond", { in: "step", says: "Looks" }), undefined);
});
test("they go in after what is there, once, and nothing goes in where nothing was placed", () => {
  const b = agent(), by = { Pond: { in: "out" }, "Be brief": { in: "rule", says: "Be brief" } } as const, once = merge(b, placedPatch(b, by));
  assert.equal(once.instructions, "How to go about it:\n- Look first.\n- “Pond” is not part of this work. Leave it alone.\n- Be brief.\n"); assert.deepEqual(placedPatch(once, by), {}); assert.deepEqual(placedPatch(b, {}), {});
  assert.equal(merge(agent({ instructions: "" }), placedPatch(agent({ instructions: "" }), { a: { in: "out" } })).instructions, "- “a” is not part of this work. Leave it alone.\n");
});
test("a step goes last, but before the step the work ends with, and a flow is begun where there is none", () => {
  const by = { "the old ledger wants looking at": { in: "step", says: "the old ledger wants looking at" }, Pond: { in: "step", says: "Pond" } } as const, new_ = merge(agent(), placedPatch(agent(), by));
  assert.deepEqual(new_.flows!.map((f) => [f.title, f.steps.map((s) => s.title)]), [["Late invoices", ["The old ledger wants looking at", "Pond"]]]); assert.equal(new Set(new_.flows![0]!.steps.map((s) => s.id)).size, 2);
  assert.equal(new_.flows![0]!.id, "late_invoices");
  const b = agent({ flows: [{ id: "the_work", title: "W", about: "", starts: [], input: {}, stuck: "person", steps: [{ id: "a", title: "A", do: [] }, { id: "end_", title: "End", stop: "Done" }] }] });
  assert.deepEqual(merge(b, placedPatch(b, { Pond: { in: "step", says: "Pond" } })).flows![0]!.steps.map((s) => s.title), ["A", "Pond", "End"]);
});
test("places belong to one agent, and long words are cut at a space", () => {
  placeAt("a", "Pond", { in: "out" }); assert.ok(placesOf("a").Pond); assert.deepEqual(placesOf("b"), {}); placeAt("a", "Pond", undefined); assert.deepEqual(placesOf("a"), {});
  assert.equal(short("the old ledger wants looking at before spring.", 20), "The old ledger wants");
});
