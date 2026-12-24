import assert from "node:assert/strict";
import { test } from "node:test";
import type { Operation } from "../../src/catalogue/types.ts";
import { lets, letting, sendsOf, valueOf, wordsOf } from "../src/lib/shape.ts";

test("a call's fields, laid flat", () => {
  const op = { params: [{ name: "id", in: "path", required: true, type: "string" }], body: { type: "object", required: ["Contact"], fields: { Contact: { type: "object", fields: { Name: { type: "string" }, Made: { type: "string", readOnly: true } } }, Lines: { type: "array", items: { type: "object", fields: { Amount: { type: "number" } } } } } } } as unknown as Operation;
  assert.deepEqual(sendsOf(op).map((r) => [r.path, r.depth, r.type, r.must]), [["id", 0, "text", true], ["Contact", 0, "group", true], ["Contact.Name", 1, "text", false], ["Lines", 0, "list of group", false], ["Lines.Amount", 1, "number", false]]);
});
test("fields are kept back and let through", () => {
  const no = letting(undefined, "Contact.Phone", false); assert.deepEqual(no, { never: ["Contact.Phone"] }); assert.equal(lets(no, "Contact.Phone"), false); assert.equal(lets(no, "Contact.Name"), true); assert.deepEqual(letting(no, "Contact.Phone", true), {});
  assert.equal(lets({ never: ["phone"] }, "Contact.Phone"), false); assert.deepEqual(letting({ never: ["phone"] }, "Contact.Phone", true), {}); assert.equal(lets({ never: ["Contact"] }, "Contact.Phone"), false);
  const only = { only: ["Contact.Name", "Total"] }; assert.equal(lets(only, "Contact"), true); assert.equal(lets(only, "Due"), false); assert.deepEqual(letting(only, "Due", true), { only: ["Contact.Name", "Total", "Due"] }); assert.deepEqual(letting(only, "Total", false), { only: ["Contact.Name"] });
});
test("values as people type them", () => { assert.deepEqual(["12,500", "x"].map((v) => valueOf(v, "number")), [12500, "x"]); assert.equal(valueOf("Yes", "yes or no"), true); assert.deepEqual(valueOf("a, b", "list of text"), ["a", "b"]); assert.equal(valueOf(" ", "text"), undefined); assert.equal(wordsOf(["a", "b"]), "a, b"); assert.equal(wordsOf(false), "no"); });
