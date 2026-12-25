// One platform that is reached in two ways, and calls that are named after something else than the record they work on.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { notesFor } from "../../src/practice/notes.ts";
import { PracticePlatform, TOKEN } from "../../src/practice/platform.ts";
import { signed } from "../../src/runtime/signed.ts";
import { answer, blanksOf, build } from "../../src/runtime/wire.ts";

const shelf = shelfAt(join(import.meta.dirname, "../.."));
function on(id: string, calls: string[], given: Record<string, unknown[]>) {
  const platform = shelf.platform(id)!, ops = calls.map((c) => shelf.get(`${id}.${c}`) ?? assert.fail(`no ${id}.${c}`)), p = new PracticePlatform({ platform, operations: ops, facts: shelf.facts(id), today: "2026-11-20", seed: "both", me: { name: "Ada Quill", email: "ada@quillhouse.example" } });
  for (const [kind, list] of Object.entries(given)) p.give(kind, list);
  return async (call: string, input: Record<string, unknown>) => {
    const op = ops[calls.indexOf(call)]!, where = Object.fromEntries(blanksOf(op, platform).map((n) => [n, "quillhouse"]));
    return answer(op, await p.send(signed(build(op, platform, input, { where, always: (shelf.facts(id)?.always ?? []).filter((a) => a.in !== "path").map((a) => ({ in: a.in, name: a.name, value: "1" })) }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN }), op)) as { ok: boolean; value: any };
  };
}

test("NetSuite's REST service gives a record as it is, and its SOAP service gives the same one in its wrapping", async () => {
  const ask = on("netsuite", ["customer.get", "soap.customer.get", "vendor.get"], { Customer: [{ id: "1201", companyName: "Larder on the Quay", email: "goods@larderquay.example" }], Vendor: [{ id: "31", companyName: "Quillmere Orchards" }] });
  const rest = await ask("customer.get", { id: "1201" }), soap = await ask("soap.customer.get", { baseRef: { "@internalId": "1201" } });
  assert.equal(rest.value.companyName, "Larder on the Quay"); assert.equal(rest.value.readResponse, undefined);
  assert.equal(soap.value.readResponse.record.companyName, "Larder on the Quay"); assert.equal(soap.value.companyName, undefined);
  assert.equal((await ask("vendor.get", { id: "31" })).value.companyName, "Quillmere Orchards");
});
test("no other platform that speaks SOAP and something else is given a wrapping in our notes", () => {
  const both = shelf.platforms().map((p) => p.id).filter((id) => { const how = new Set(shelf.calls(id).map((o) => o.call.protocol)); return how.size > 1 && how.has("soap"); });
  assert(both.includes("netsuite")); for (const id of both) if (notesFor(id).gives) assert.equal(notesFor(id).shared, true, id);
});
test("what stands only in NetSuite's tables is found by a query", async () => {
  const ask = on("netsuite", ["suiteql.query"], { InventoryAssignment: [{ id: "1", transaction: "601", inventorynumber: "88", quantity: 480 }, { id: "2", transaction: "602", inventorynumber: "91", quantity: 3 }], Transaction: [{ id: "601", tranid: "AB601", type: "Build", trandate: "2026-11-08" }, { id: "602", tranid: "IR602", type: "ItemRcpt", entity: "31" }], Item: [{ id: "410", itemid: "LP-ALM-340" }], TransactionLine: [{ id: "1", transaction: "601", item: "410", mainline: "T" }, { id: "2", transaction: "601", item: "501", mainline: "F" }] });
  const of = async (q: string) => (await ask("suiteql.query", { Prefer: "transient", q })).value.items;
  assert.deepEqual(await of("SELECT transaction FROM inventoryassignment WHERE inventorynumber IN (88, 90)"), [{ transaction: "601" }]);
  assert.deepEqual(await of("SELECT id, tranid FROM transaction WHERE type = 'Build' AND id IN (601, 602)"), [{ id: "601", tranid: "AB601" }]);
  assert.deepEqual(await of("SELECT item FROM transactionline WHERE mainline = 'F' AND transaction IN (601)"), [{ item: "501" }]); assert.deepEqual(await of("SELECT itemid FROM item WHERE id IN (410)"), [{ itemid: "LP-ALM-340" }]);
});
test("letting go of a hold in Shopify works on the order that is held", async () => {
  const id = "gid://shopify/FulfillmentOrder/71", ask = on("shopify", ["admin.fulfillment-order.get", "admin.fulfillment-order-release.hold"], { FulfillmentOrder: [{ id, status: "ON_HOLD" }] });
  assert.equal((await ask("admin.fulfillment-order-release.hold", { id })).ok, true);
  assert.equal((await ask("admin.fulfillment-order-release.hold", { id: "gid://shopify/FulfillmentOrder/72" })).ok, false);
});
test("a table that only a query reaches changes nothing in what the other calls give", async () => {
  const line = { item: { id: "410" }, quantity: 24 }, ask = on("netsuite", ["item-fulfillment.get", "suiteql.query"], { ItemFulfillment: [{ id: "5021", tranId: "IF5021", entity: { id: "1201" }, item: { items: [line] } }], Item: [{ id: "410", itemid: "LP-ALM-340" }] });
  const lines = async () => (await ask("item-fulfillment.get", { id: "5021", expandSubResources: true })).value.item.items;
  assert.deepEqual(await lines(), [line]); assert.deepEqual((await ask("suiteql.query", { Prefer: "transient", q: "SELECT itemid FROM item WHERE id = 410" })).value.items, [{ itemid: "LP-ALM-340" }]); assert.deepEqual(await lines(), [line]);
});
