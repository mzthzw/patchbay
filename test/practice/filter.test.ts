import assert from "node:assert/strict";
import { test } from "node:test";
import { FilterError, orders, readFilter, readSearch } from "../../src/practice/filter.ts";

const rows = [
  { name: "Ada Quill", status: "open", total: 50, due: "2026-06-01", owner: { email: "ada@northwind.example" } },
  { name: "Ben O'Hare", status: "closed", total: 500, due: "2026-07-01", owner: { email: "ben@northwind.example" } },
  { name: "Cy Marsh", status: "open", total: 900, due: "2026-06-14", owner: { email: "cy@northwind.example" } },
];
const look = (r: (typeof rows)[0], path: string) => path.split(/[./]/).reduce<any>((v, k) => v?.[Object.keys(v ?? {}).find((x) => x.toLowerCase() === k.toLowerCase()) ?? k], r);
const now = { today: "2026-06-15", me: ["ada@northwind.example"] };
const names = (source: string) => { const f = readFilter<(typeof rows)[0]>(source, now); return rows.filter((r) => f.test(r, look)).map((r) => r.name.split(" ")[0]); };

test("each platform's way of asking gives the same records", () => {
  for (const s of ["status eq 'open' and total gt 100", "SELECT name FROM Deal WHERE status = 'open' AND total > 100", 'status = open AND total > 100', 'Status=="open" AND Total>100', "status=open^total>100"]) assert.deepEqual(names(s), ["Cy"], s);
});
test("in, not, or, contains, begins with, and a name with an apostrophe", () => {
  assert.deepEqual(names("status IN ('open', 'held') AND NOT total > 100"), ["Ada"]);
  assert.deepEqual(names("startswith(name,'Ben') or contains(name,'Marsh')"), ["Ben", "Cy"]);
  assert.deepEqual(names("name eq 'Ben O''Hare'"), ["Ben"]); assert.deepEqual(names("name LIKE 'A%'"), ["Ada"]);
});
test("a filter that cannot be read is an error, not every record", () => { for (const s of ["status eq", "(status = 'open'", "= 5"]) assert.throws(() => names(s), FilterError, s); });
test("orders and searches", () => {
  assert.equal(orders("total desc, name").length, 2);
  const s = readSearch("type:ticket status:open late paint"); assert.deepEqual(s.pairs.map((p) => p.value), ["ticket", "open"]); assert.deepEqual(s.words, ["late", "paint"]);
});
