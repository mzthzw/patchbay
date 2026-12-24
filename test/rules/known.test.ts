// What the checker finds with the calls of a platform in front of it, and what it says when it has none.
import { test } from "node:test";
import assert from "node:assert/strict";
import { check, type Finding } from "../../src/rules/check.ts";
import { knownCall } from "../../src/rules/known.ts";
import { readBook } from "../../src/rules/file.ts";
import type { Operation } from "../../src/catalogue/types.ts";

const op = (id: string, record: string, effect: string, body?: unknown, result?: unknown) => knownCall({ id, record, effect, params: [], ...(body ? { body } : {}), ...(result ? { result } : {}) } as unknown as Operation);
const text = { type: "string" }, lines = { type: "array", items: { type: "object", fields: { sku: text, price: { type: "number" } } } };
const calls = [
  op("shop.orders.create", "Order", "create", { type: "object", fields: { total: { type: "number" }, lines } }), op("shop.orders.upsert", "Order", "create", { type: "object", fields: { total: { type: "number" }, lines } }),
  op("shop.orders.get", "Order", "read", { type: "object", fields: { id: text } }, { type: "object", fields: { status: text, lines } }),
];
const says = (yaml: string, more = {}): Finding[] => { const f = readBook(`patchbay: 1\nname: b\ntitle: B\nabout: x\ncurrency: GBP\n${yaml}`, "b"); assert.deepEqual(f.faults, []); return check([f.book!], { today: "2026-06-15", calls, whole: true, ...more }).findings; };
const rule = (on: string, when: string) => `rules:\n  - { id: B-1, says: Not that., on: ${on}, when: '${when}', then: { do: stop, tell: No. } }\n`;

test("a name inside a list is held to the list's own fields", () => {
  assert.deepEqual(says(rule("[shop.orders.create, shop.orders.upsert]", "any(lines, price > 5)")), []);
  const [f] = says(rule("[shop.orders.create, shop.orders.upsert]", "any(lines, prise > 5)")); assert.equal(f!.level, "stop"); assert.match(f!.says, /prise.*price/);
});
test("another call that does the same, and that no rule watches, is pointed out", () => {
  const got = says(rule("shop.orders.create", "total > 5")); assert.deepEqual(got.map((f) => [f.kind, f.level]), [["way round", "note"]]); assert.match(got[0]!.says, /shop\.orders\.upsert/);
});
test("a fact that leans on another fact is found, since it could never be worked out", () => {
  const got = says(`facts:\n  size: { type: number, about: x, at: total }\n  big: { type: yes/no, about: x, at: size > 5 }\n${rule("[shop.orders.create, shop.orders.upsert]", "big")}`);
  assert.equal(got.length, 1); assert.deepEqual([got[0]!.level, got[0]!.at], ["stop", ["facts", "big", "at"]]);
  const read = says(`facts:\n  stands: { type: text, about: x, read: { call: shop.orders.get, with: { id: "= id" }, give: state } }\n${rule("[shop.orders.create, shop.orders.upsert]", "stands == \"open\"")}`);
  assert.ok(read.some((f) => f.level === "stop" && /state.*status/.test(f.says)), JSON.stringify(read));
});
test("a platform whose calls are not listed is taken on trust, and it says so; a wrong platform is not", () => {
  const got = says(rule("post.letters.send", "true"), { blank: ["post"] }); assert.ok(got.some((f) => f.kind === "cannot tell" && /calls of post are not listed/.test(f.says))); assert.ok(!got.some((f) => f.kind === "unknown"));
  assert.ok(says(rule("pots.letters.send", "true"), { blank: ["post"] }).some((f) => f.level === "stop" && /pots/.test(f.says)));
});
