// What a description does not know for sure: fields a customer added, values taken in more than one way, and what is known
// only from an example. None of it is refused here, and `check` says that nothing vouches for it.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Operation } from "../../src/catalogue/types.ts";
import { misfits, place } from "../../src/runtime/calls.ts";

const op = (more: Partial<Operation> = {}, body: Operation["body"] = { type: "object", fields: { name: { type: "string" }, tags: { type: "array", or: true }, owner: { type: "object", or: true, fields: { id: { type: "string" } } }, shown: { type: "object", seen: true, fields: { a: { type: "string" } } }, plain: { type: "object", fields: { a: { type: "string" } } } } }): Operation =>
  ({ id: "crm.accounts.create", source: "made-up", title: "Create an account", record: "Account", effect: "create", call: { protocol: "rest", method: "POST", path: "/accounts" }, params: [], body, ...more }) as Operation;
const own = [{ like: "\\w+__c", says: "ends in __c, as the fields you add there do", page: "https://crm.example/fields" }];

test("a field the customer added goes along with a note, and any other unknown one is refused", () => {
  const o = op({ own }), given = { name: "Harrowmere", Region__c: "North", regoin: "x" };
  assert.deepEqual(place(o, given).body, { name: "Harrowmere", Region__c: "North" }); assert.deepEqual(place(o, given).unknown, ["regoin"]);
  const got = misfits(o, given); assert.equal(got.find((m) => m.at[0] === "Region__c")!.maybe, true); assert.equal(got.find((m) => m.at[0] === "regoin")!.maybe, undefined);
  assert.equal(misfits(op(), { Region__c: "North" })[0]!.maybe, undefined);
});
test("another kind of value is taken where the vendor takes one", () => {
  assert.deepEqual(misfits(op(), { tags: "late", owner: "u-1" }), []); assert.equal(misfits(op(), { plain: "u-1" })[0]!.why, "type"); assert.equal(misfits(op(), { owner: { ide: "u-1" } })[0]!.why, "unknown");
});
test("beside the fields of an example others may stand", () => { const [m] = misfits(op(), { shown: { b: 1 } }); assert.equal(m!.maybe, true); assert.equal(misfits(op(), { plain: { b: 1 } })[0]!.maybe, undefined); });

test("a body with nothing laid beside it is sent as it is, and a file fits where bytes are wanted", () => {
  const o = op({}, { type: "string", format: "binary" }), file = { name: "bill.pdf", data: "QQ==" };
  assert.deepEqual(misfits(o, { body: file }), []); assert.deepEqual(place(o, { body: file }).body, file);
});
