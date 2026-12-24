import { test } from "node:test";
import assert from "node:assert/strict";
import { lookUp, readCell, ready, survey } from "../../src/rules/tables.ts";
import type { Table } from "../../src/rules/types.ts";

const table = (pick: Table["pick"], inn: Table["in"], rows: Record<string, string | number | boolean>[]): Table => ({ id: "t", about: "", in: inn, out: [{ name: "n", type: "number" }], pick, rows: rows.map((r, i) => ({ if: r, then: { n: i + 1 } })) });
const money = { name: "amount", type: "money" as const, currency: "GBP" };
const found = (t: Table) => { const r = ready(t); assert.deepEqual(r.faults, []); return survey(r.ready); };

test("a gap of one penny is found, and no gap where there is none", () => {
  const gap = found(table("first", [money], [{ amount: "up to 1000" }, { amount: "from 1001" }]));
  assert.equal(gap.found.length, 1); assert.equal(gap.found[0]!.kind, "gap");
  const at = (gap.found[0]!.example!.amount as { amount: number }).amount;
  assert.ok(at > 1000 && at < 1001);
  assert.deepEqual(found(table("first", [money], [{ amount: "up to 1000" }, { amount: "over 1000" }])).found, []);
});
test("two rows that both fit, at the very edge", () => {
  const f = found(table("only", [money], [{ amount: "up to 1000" }, { amount: "from 1000" }])).found;
  assert.deepEqual(f.map((x) => [x.kind, x.rows, x.example]), [["overlap", [0, 1], { amount: { amount: 1000, currency: "GBP" } }]]);
});
test("a row covered by two others together is never reached", () => {
  const f = found(table("first", [money, { name: "country", type: "choice", choices: ["GB", "IE"] }], [{ country: "GB" }, { country: "IE", amount: "up to 50" }, { amount: "up to 20" }, {}])).found;
  assert.deepEqual(f.map((x) => [x.kind, x.rows]), [["never", [2, 0, 1]]]);
});
test("every gap example falls through, and every other row is reached by its own", () => {
  // A table drawn at random, held against trying every value there is.
  let seed = 7; const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 300; round++) {
    const inn: Table["in"] = [{ name: "a", type: "whole", range: [0, 9] }, { name: "b", type: "choice", choices: ["x", "y", "z"] }, { name: "c", type: "yes/no" }];
    const rows = Array.from({ length: 1 + rnd(6) }, () => { const lo = rnd(10), hi = lo + rnd(10 - lo); return { ...(rnd(4) ? { a: `${lo} to ${hi}` } : {}), ...(rnd(3) ? { b: rnd(2) ? "x or y" : "not x" } : {}), ...(rnd(2) ? { c: rnd(2) ? "yes" : "no" } : {}) }; });
    const t = table("first", inn, rows), r = ready(t).ready, got = survey(r); let gaps = 0; const hit = new Set<number>();
    for (let a = 0; a <= 9; a++) for (const b of ["x", "y", "z"]) for (const c of ["yes", "no"]) { const l = lookUp(r, [a, b, c]); if (l.rows.length) hit.add(l.rows[0]!); else gaps++; }
    assert.ok(got.sure);
    assert.equal(got.found.some((f) => f.kind === "gap"), gaps > 0, JSON.stringify(rows));
    for (const f of got.found.filter((x) => x.kind === "gap")) assert.deepEqual(lookUp(r, [f.example!.a as number, f.example!.b as string, f.example!.c ? "yes" : "no"]).rows, [], JSON.stringify([rows, f]));
    assert.deepEqual(got.found.filter((f) => f.kind === "never").map((f) => f.rows[0]).sort(), rows.map((_, i) => i).filter((i) => !hit.has(i)), JSON.stringify(rows));
  }
});
test("a cell that cannot be read says where", () => {
  assert.throws(() => readCell("over lots", money), /lots/);
  assert.equal(ready(table("first", [{ name: "c", type: "choice", choices: ["GB"] }], [{ c: "UK" }])).faults[0]!.column, "c");
});
