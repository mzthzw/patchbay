// Every store does the same: the runner rests on it.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileStore, memoryStore, sqlStore } from "../../src/flows/index.ts";
import type { Store } from "../../src/runtime/ports.ts";

/** SQLite standing in for Postgres: the same statements, with the few words changed that it says differently. */
async function inSqlite(): Promise<Store> {
  const db = new DatabaseSync(":memory:"), says = (t: string) => t.replace(' collate "C"', "").replace("jsonb", "text").replace("timestamptz", "text").replace("bigint", "integer").replaceAll("now()", "strftime('%Y-%m-%dT%H:%M:%fZ','now')").replace(/\$\d/g, "?");
  const store = sqlStore(async (t, v) => { const inOrder = [...t.matchAll(/\$(\d)/g)].map((m) => v[Number(m[1]) - 1] as string); return db.prepare(says(t)).all(...inOrder) as Record<string, unknown>[]; }); await store.make(); return store;
}
const folder = mkdtempSync(join(tmpdir(), "kept-")); test.after(() => rmSync(folder, { recursive: true, force: true }));
for (const [name, make] of [["memory", async () => memoryStore()], ["files", async () => fileStore(folder)], ["sql", inSqlite]] as [string, () => Promise<Store>][]) test(`${name}: keeps, changes only what it saw, lists in order, forgets in time`, async () => {
  const s = await make();
  assert.equal(await s.get("a"), undefined);
  const one = await s.set("a/1", { n: 1, "é/%": ["x"] }, { if: null }); assert.ok(one); assert.deepEqual((await s.get("a/1"))!.value, { n: 1, "é/%": ["x"] });
  assert.equal(await s.set("a/1", 2, { if: null }), undefined, "it is there already");
  const two = await s.set("a/1", { n: 2 }, { if: one! }); assert.ok(two && two !== one); assert.equal(await s.set("a/1", 3, { if: one! }), undefined, "somebody changed it since"); assert.equal((await s.get("a/1"))!.version, two);
  const won = (await Promise.all(Array.from({ length: 20 }, (_, i) => s.set("a/1", i, { if: two! })))).filter(Boolean); assert.equal(won.length, 1, "one of twenty at once");
  for (const k of ["a/3", "a/2", "ab", "a/2/deep", "b", "a/Z w/%41"]) await s.set(k, k);
  assert.deepEqual(await s.list("a/"), ["a/1", "a/2", "a/2/deep", "a/3", "a/Z w/%41"]); assert.deepEqual(await s.list("a/2"), ["a/2", "a/2/deep"]); assert.deepEqual(await s.list("zz"), []);
  await s.delete("a/2"); await s.delete("not there"); assert.equal(await s.get("a/2"), undefined); assert.equal(await s.get("a/2/deep").then((x) => x?.value), "a/2/deep");
  await s.set("gone", 1, { keep: 0.02 }); await new Promise((r) => setTimeout(r, 60)); assert.equal(await s.get("gone"), undefined); assert.deepEqual(await s.list("gone"), []); assert.ok(await s.set("gone", 2, { if: null }), "its place is free again");
});
