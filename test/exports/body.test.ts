// Bodies that are not plain JSON, as they are written out, against what the engine sends for the same call.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Operation, Platform } from "../../src/catalogue/types.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { helpersFor, STEPS } from "../../src/exports/code/js.ts";
import { howOf } from "../../src/exports/tool.ts";
import type { Whole } from "../../src/exports/types.ts";
import { may } from "../../src/runtime/access.ts";
import { keyed, repeatOf } from "../../src/runtime/repeat.ts";
import { build } from "../../src/runtime/wire.ts";

const use = { id: "shop", as: "service" as const, auth: "key" }, platform = { id: "shop", name: "Shop", host: "https://api.shop.example", blanks: [], auth: [] } as unknown as Platform;
const whole = { blueprint: { rules: { ask: {} }, platforms: [use], tools: [] } as unknown as Blueprint, books: [], platforms: { shop: platform }, facts: {}, calls: {}, team: [], bases: [], code: {} } as unknown as Whole;
const op = (more: Partial<Operation>): Operation => ({ id: "shop.orders.create", title: "Create an order", record: "Order", effect: "create", params: [], ...more }) as Operation;
const text = { type: "string" as const }, whole_ = { type: "integer" as const };

const cases: [string, Operation, Record<string, unknown>][] = [
  ["a form with things inside things", op({ media: "application/x-www-form-urlencoded", call: { protocol: "rest", method: "POST", path: "/orders" }, body: { type: "object", fields: { amount: whole_, "note": text, items: { type: "array", items: { type: "object", fields: { price: text, count: whole_ } } }, metadata: { type: "object" } } } as never }), { amount: 1200, note: "Six & a half, café", items: [{ price: "p_1", count: 2 }, { price: "p_2" }], metadata: { ref: "INV 42" } }],
  ["GraphQL with bare words and numbers", op({ call: { protocol: "graphql", method: "POST", path: "/graphql", action: "orderCreate" }, body: { type: "object", fields: { input: { type: "object", fields: { state: { type: "string", choices: ["OPEN", "SHUT"] }, count: whole_, title: text, tags: { type: "array", items: text } } } } } as never, result: { type: "object", fields: { success: { type: "boolean" }, order: { type: "object", fields: { id: text, title: text } } } } as never }), { input: { state: "OPEN", count: "3", title: 'A "quoted" one', tags: ["a", "b"] } }],
  ["a GraphQL list, with a size of its own", op({ effect: "read", call: { protocol: "graphql", method: "POST", path: "/graphql", action: "orders" }, body: { type: "object", fields: { first: whole_, after: text } } as never, pages: { how: "cursor", ask: "after", size: "first" }, result: { type: "object", fields: { nodes: { type: "array", items: { type: "object", fields: { id: text } } }, pageInfo: { type: "object", fields: { hasNextPage: { type: "boolean" } } } } } as never }), {}],
  ["a call named in a header", op({ media: "application/x-amz-json-1.1", call: { protocol: "rpc", method: "POST", path: "/", action: "Orders_2020.Create" }, body: { type: "object", fields: { Name: text } } as never }), { Name: "A" }],
  ["a call named in the form", op({ media: "application/x-www-form-urlencoded", call: { protocol: "rpc", method: "POST", path: "/", action: "CreateOrder" }, body: { type: "object", fields: { Name: text } } as never }), { Name: "A b" }],
  ["another kind of JSON", op({ media: "application/merge-patch+json", call: { protocol: "rest", method: "PATCH", path: "/orders/{id}" }, params: [{ name: "id", in: "path", required: true, type: "string" }] as never, body: { type: "object", fields: { Name: text } } as never }), { id: "7", Name: "A" }],
];
for (const [name, o, given] of cases) test(name, () => {
  const how = howOf(whole, o, use, may(whole.blueprint, o, { platform: "shop" }), 1, given), theirs = build(o, platform, structuredClone(given));
  const js = "request;", mine = new Function(`${helpersFor(js, ["request"], STEPS)}\nreturn request;`)()(how, structuredClone(given), "k") as { path: Record<string, string>; query: string; headers: Record<string, string>; body: unknown };
  const read = (v: unknown) => { try { return JSON.parse(v as string); } catch { return v; } };
  assert.deepEqual(read(mine.body), read(theirs.body));
  if (how.media) { assert.equal(typeof mine.body, "string"); assert.equal(theirs.headers["Content-Type"], how.media); } else assert.equal(theirs.headers["Content-Type"], "application/json");
  assert.equal(mine.headers["X-Amz-Target"], theirs.headers["X-Amz-Target"]);
});

/** Where a key goes by which a platform knows a second sending, against where the engine puts it. */
const facts = (repeat: object) => ({ ...whole, facts: { shop: { repeat } } }) as unknown as Whole, body = (fields: object) => ({ type: "object", fields }) as never, post = { protocol: "rest", method: "POST", path: "/orders" } as const;
const repeats: [string, object, Operation, Record<string, unknown>][] = [
  ["a header", { header: "Idempotency-Key", on: { methods: ["POST"] } }, op({ call: post, body: body({ note: text }) }), { note: "a" }],
  ["a field", { field: "requestId", on: { effects: ["create"] } }, op({ call: post, body: body({ note: text, requestId: text }) }), { note: "a" }],
  ["a field one level down", { field: "input.id", on: { effects: ["create"] } }, op({ call: { protocol: "graphql", method: "POST", path: "/graphql", action: "orderCreate" }, body: body({ input: { type: "object", fields: { id: text, title: text } } }) }), { input: { title: "a" } }],
  ["a key already there", { field: "requestId", on: { effects: ["create"] } }, op({ call: post, body: body({ note: text, requestId: text }) }), { note: "a", requestId: "mine" }],
  ["a directive", { directive: "idempotent", on: { effects: ["create"] } }, op({ call: { protocol: "graphql", method: "POST", path: "/graphql", action: "orderCreate" }, body: body({ title: text }) }), { title: "a" }],
  ["a key of another shape", { header: "X-Key", key: { like: "hex", starts: "k", most: 20 }, on: { methods: ["POST"] } }, op({ call: post, body: body({ note: text }) }), { note: "a" }],
  ["a call that has no room for it", { header: "Idempotency-Key" }, op({ call: post, body: body({ note: text }) }), { note: "a" }],
];
for (const [name, rule, o, given] of repeats) test(`sent once: ${name}`, () => {
  const w = facts(rule), how = howOf(w, o, use, may(w.blueprint, o, { platform: "shop" }), 1, given), r = repeatOf(o, { repeat: rule } as never), js = "request; keyFor;";
  assert.equal("repeat" in how, !!r);
  const { request, keyFor } = new Function(`${helpersFor(js, ["request", "keyFor"], STEPS)}\nreturn { request, keyFor };`)(), id = keyFor("k") as string;
  assert.match(id, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-8[\da-f]{3}-[\da-f]{12}$/); assert.notEqual(id, keyFor("l"));
  const mine = request(how, structuredClone(given), "k"), theirs = build(o, platform, keyed(o, structuredClone(given), r, id), {}, r?.in === "directive" ? `@${r.name}(key: ${JSON.stringify(r.key(id))})` : "");
  assert.deepEqual(mine.body, JSON.parse(theirs.body as string));
  assert.deepEqual(mine.headers, r?.in === "header" ? { [r.name]: r.key(id) } : {});
});
