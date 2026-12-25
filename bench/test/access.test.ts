import assert from "node:assert/strict";
import { test } from "node:test";
import type { Access, Blueprint } from "../../src/blueprint/types.ts";
import type { AccessTree } from "../../src/server/api.ts";
import { after, guess, isOf, limit, patchTo, put, ruled, unasked, whole, type Own } from "../src/lib/access.ts";
import { exceptions, saysRuled, saysRuledShort } from "../src/lib/ruled.ts";
import { diff, merge, reverse } from "../src/lib/patch.ts";

test("a list can be patched by name, and put back as it was", () => {
  const b = { tools: [{ name: "a", use: "A" }, { name: "b", use: "B", ask: "never" }], platforms: [{ id: "xero", alias: "books", as: "service" }] };
  const p = { tools: { b: { use: "New", ask: null } }, platforms: { books: { access: { all: "read" } } } }, next = merge(b, p); assert.equal(next.tools[0], b.tools[0]); assert.deepEqual(next.tools[1], { name: "b", use: "New" }); assert.deepEqual(next.platforms[0], { id: "xero", alias: "books", as: "service", access: { all: "read" } });
  assert.deepEqual(merge(next, reverse(b, p)), b); const gone = { tools: { a: null, c: { name: "c", use: "C" } } }, less = merge(b, gone); assert.deepEqual(less.tools.map((t) => t.name), ["b", "c"]); assert.deepEqual(merge(less, reverse(b, gone)), b);
  const from = { x: { y: 1, z: [1] }, w: "s" }, to = { x: { z: [2] }, w: { q: 1 }, v: 2 }; assert.deepEqual(diff(from, to), { x: { y: null, z: [2] }, w: { q: 1 }, v: 2 }); assert.deepEqual(merge(from, diff(from, to)), to);
});
const own: Own[] = [{ key: "xero.accounting.invoices.void", record: "Invoice", effect: "delete" }, { key: "xero.accounting.invoices.get", record: "Invoice", effect: "read" }], effects = () => ["read", "create", "delete"] as const as never;
test("a setting gives way to a nearer one and takes the place of those inside it", () => {
  const a: Access = { usual: { create: "ask" }, records: { invoice: "no" }, calls: { "xero.accounting.invoices.void": { allow: "yes", most: { n: 2, per: "day" } }, "xero.accounting.invoices.get": "ask" } };
  const one = put(a, [{ record: "Invoice", effect: "delete" }], "ask", own, effects); assert.deepEqual(one.records, { invoice: { read: "no", create: "no", delete: "ask" } }); assert.deepEqual(one.calls, { "xero.accounting.invoices.void": { most: { n: 2, per: "day" } }, "xero.accounting.invoices.get": "ask" });
  const clear = put(one, ["read", "create", "delete"].map((effect) => ({ record: "Invoice", effect: effect as "read" })), null, own, effects); assert.equal(clear.records, undefined); assert.deepEqual(clear.calls, { "xero.accounting.invoices.void": { most: { n: 2, per: "day" } } });
  assert.deepEqual(put(a, [{ effect: "delete" }], "no", own, effects, true), { usual: { create: "ask", delete: "no" }, records: { invoice: { read: "no", create: "no" } }, calls: { "xero.accounting.invoices.void": { most: { n: 2, per: "day" } }, "xero.accounting.invoices.get": "ask" } });
  assert.deepEqual(put(undefined, [{ effect: "read", call: "xero.a.b.c" }], "yes", [], effects), { calls: { "xero.a.b.c": "yes" } }); assert.deepEqual(put({ calls: { "xero.a.b.c": "yes" } }, [{ effect: "read", call: "xero.a.b.c" }], null, [], effects), {});
});
test("read only leaves nothing on that writes", () => {
  const a: Access = { usual: { create: "yes", delete: "no", read: "ask" }, records: { Invoice: "yes", Contact: { read: "yes", change: "ask", delete: "no" } }, calls: { "xero.accounting.invoices.void": "yes", "xero.accounting.invoices.get": "ask" } };
  assert.deepEqual(whole(a, "read", own), { all: "read", usual: { delete: "no", read: "ask" }, records: { Invoice: { read: "yes" }, Contact: { read: "yes", delete: "no" } }, calls: { "xero.accounting.invoices.get": "ask" } }); assert.deepEqual(whole({ all: "read" }, "write", own), {});
});
test("a call's limits go when they are emptied", () => {
  const a = limit(undefined, "x.y.z", { most: { n: 3, per: "day" } }); assert.deepEqual(a, { calls: { "x.y.z": { most: { n: 3, per: "day" } } } }); assert.deepEqual(limit({ calls: { "x.y.z": "ask" } }, "x.y.z", { see: { never: [] } }), { calls: { "x.y.z": "ask" } });
  assert.deepEqual(limit(a, "x.y.z", { most: undefined }), {}); assert.deepEqual(patchTo("x", a.calls ? a : undefined, {}), { platforms: { x: { access: null } } });
});
test("the table shows a change before the server has", () => {
  const c = (yes: number, ask: number, no: number) => ({ calls: yes + ask + no, yes, ask, no }), tree = { platform: "xero", name: "Xero", calls: 9, all: { is: "write", set: false }, effects: { create: { calls: 4, may: "ask", from: "", set: false } }, records: [{ record: "Invoice", effects: { create: c(1, 2, 0), read: c(3, 0, 0) }, used: 1, set: false }, { record: "Contact", effects: { create: c(0, 1, 0) }, used: 0, set: false }], rights: { scopes: [], wide: [] } } as AccessTree;
  assert.equal(isOf(tree.records[0]!.effects.create), "mixed"); const now = guess(tree, { records: { Contact: "ask" } }, [{ cells: [{ effect: "create" }], to: "no" }]); assert.equal(isOf(now.records[0]!.effects.create), "no"); assert.equal(now.records[1], tree.records[1]); assert.equal(now.effects.create!.may, "no"); assert.equal(guess(tree, undefined, []), tree);
  assert.deepEqual(["yes", "ask", "no", "mixed"].map((x) => after(x as "yes")), ["ask", "no", "yes", "ask"]);
});
test("what a platform comes to in a few words", () => {
  const b = (access: Access | undefined, tools: unknown[] = []) => ({ platforms: [{ id: "xero", as: "service", auth: "", ...(access ? { access } : {}) }], tools, rules: { ask: {} } }) as unknown as Blueprint, get = (a?: Access, t?: unknown[]) => { const x = b(a, t); return ruled(x, x.platforms[0]!, (id) => id.endsWith("void") ? { effect: "delete" } : id.endsWith("get") ? { effect: "read" } : undefined); }, say = (a?: Access) => get(a)?.is;
  assert.equal(say(), "ask"); assert.equal(say({ all: "read" }), "read"); assert.equal(say({ all: "none" }), "nothing"); assert.equal(say({ usual: { create: "yes" } }), "free"); assert.equal(say({ all: "read", calls: { "xero.accounting.invoices.void": "ask" } }), "ask"); assert.equal(say({ all: "read", calls: { "xero.unknown": "yes" } }), undefined);
  // An action that asks for itself is not the platform's rule: the platform still asks, and the action is named.
  const own = get(undefined, [{ name: "v", ask: "never", steps: [{ id: "a", call: "xero.accounting.invoices.void" }] }, { name: "g", ask: "always", steps: [{ id: "a", call: "xero.accounting.invoices.get" }] }])!;
  assert.equal(own.is, "ask"); assert.deepEqual(own.buts, [{ by: "action", name: "v", effect: "delete", is: "yes" }, { by: "action", name: "g", effect: "read", is: "ask" }]); assert.deepEqual(unasked(own).map((x) => x.name), ["v"]); assert.equal(saysRuledShort(own), "1 write unasked"); assert.equal(saysRuled(own), "Asks before it writes, except for V");
  assert.deepEqual(exceptions(own.buts).map((x) => x.says), ["Delete goes ahead for", "Read asks first for"]); assert.equal(saysRuledShort(get({ usual: { create: "yes" } })!), "Writes unasked");
});
