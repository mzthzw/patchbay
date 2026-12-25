// What is asked for over GraphQL: no question too heavy for the vendor, the same fields on practice as live, everything asked
// for through as many pages as it takes, and an outage that is never taken for an empty shop.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { asked, manyOf, rowsOf, weight } from "../../src/runtime/wire.ts";
import { model, on } from "../help/play.ts";

const calls = shelfAt(join(import.meta.dirname, "../.."));
const has = (id: string, ...path: string[]) => path.reduce<any>((s, k) => (s?.items ?? s)?.fields?.[k], asked(calls.get(id)!));

test("a list inside a record comes when the record is opened, and not in a list of them", () => {
  assert.ok(has("shopify.admin.order.get", "lineItems", "nodes", "title")); assert.equal(has("shopify.admin.orders.list", "nodes", "lineItems"), undefined); assert.ok(has("shopify.admin.orders.list", "nodes", "name"));
});

test("no question to Shopify or Linear is worth more than a thousand points", () => {
  for (const id of ["shopify", "linear"]) for (const { id: call } of calls.calls(id)!) {
    const op = calls.get(call)!; if (op.call.protocol !== "graphql") continue;
    const all = op.pages ? weight(asked(op), 1) * rowsOf(op) : weight(asked(op), manyOf(op)); assert.ok(all <= 1000, `${call}: ${all}`);
  }
});

const agent = (list: Record<string, unknown>) => ({ patchbay: 1, name: "shop", title: "Shop", job: "Looks orders up.", instructions: "Look orders up.", model: { id: "claude-opus-5-6", effort: "low", through: "anthropic" }, starts: [{ on: "message" }], platforms: [{ id: "shopify", as: "service", auth: "key" }], tests: [],
  tools: [{ name: "orders", use: "Finds orders", input: {}, steps: [{ id: "all", call: "shopify.admin.orders.list", with: list }], give: { names: "steps.all.nodes.name" } }, { name: "order", use: "Opens an order", input: { id: { type: "text", about: "Its id", required: true } }, steps: [{ id: "one", call: "shopify.admin.order.get", with: { id: "input.id" } }], give: { id: "steps.one.id", lines: "steps.one.lineItems" } }] }) as unknown as Blueprint;
const orders = (n: number) => ({ "shopify.Order": Array.from({ length: n }, (_, i) => ({ id: `gid://shopify/Order/${i + 1}`, name: `#${1001 + i}`, lineItems: { nodes: [{ id: `gid://shopify/LineItem/${i + 1}`, title: "Rose jam", quantity: 2 }] } })) });
const heard = (port: ReturnType<typeof model>) => JSON.stringify(port.asks.at(-1)!.messages);

test("all that was asked for comes, a page at a time", async () => {
  const port = model({ use: "orders", with: {} }, { say: "Done." }), w = await on({ blueprint: agent({ first: 60 }), version: "v1", calls }, port, { given: orders(75) });
  const r = await w.say("Which orders?"); assert.equal(r.run.state, "done");
  for (const n of [1001, 1060]) assert.match(heard(port), new RegExp(`#${n}\\b`)); assert.doesNotMatch(heard(port), /#1061\b/); assert.ok(w.sent("shopify.admin.orders.list").length > 1);
});

test("what an order holds is there when it is opened", async () => {
  const port = model({ use: "order", with: { id: "gid://shopify/Order/2" } }, { say: "Done." }), w = await on({ blueprint: agent({ first: 5 }), version: "v1", calls }, port, { given: orders(3) });
  await w.say("What is in it?"); assert.match(heard(port), /Rose jam/);
});

test("a shop that cannot be reached is not an empty one", async () => {
  for (const does of ["is down", "limits"] as const) {
    const port = model({ use: "orders", with: {} }, { say: "I could not look." }), w = await on({ blueprint: agent({ first: 5 }), version: "v1", calls }, port, { given: orders(3), weather: [{ platform: "shopify", does }] });
    await w.say("Which orders?"); const [got] = w.results(port.asks.at(-1)!); assert.ok(got!.is_error || /#1001\b/.test(got!.content), `${does}: ${got!.content}`);
  }
});
