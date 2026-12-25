// Statements in SQL on a customer's own tables, answered in the shape each warehouse's own pages give.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { signed } from "../../src/runtime/signed.ts";
import { answer, blanksOf, build } from "../../src/runtime/wire.ts";
import { PracticePlatform, TOKEN } from "../../src/practice/platform.ts";

const shelf = shelfAt(join(import.meta.dirname, "../..")), CALL = { snowflake: "snowflake.sqlapi.statements.submit", "google-cloud": "google-cloud.bigquery.jobs.query" } as const;
function on(id: keyof typeof CALL, given: Record<string, unknown[]>) {
  const platform = shelf.platform(id)!, op = shelf.get(CALL[id])!, p = new PracticePlatform({ platform, operations: [op], facts: shelf.facts(id), today: "2026-06-15", seed: "house", me: { name: "Ada Quill", email: "ada@quillhouse.example" } });
  for (const [k, l] of Object.entries(given)) p.give(k, l);
  return async (body: Record<string, unknown>) => { const where = Object.fromEntries(blanksOf(op, platform).map((n) => [n, "quillhouse"])); return answer(op, await p.send(signed(build(op, platform, id === "google-cloud" ? { projectId: "quillhouse", ...body } : body, { where, always: (shelf.facts(id)?.always ?? []).filter((x) => x.in !== "path").map((x) => ({ in: x.in, name: x.name, value: "1" })) }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN }), op)) as { ok: boolean; value: any; says?: string }; };
}
const USE = [{ CUSTOMER: "C1", BRANCH: "ALD", VISITS: 40, LAST_SEEN: "2026-06-01", NOTE: null }, { CUSTOMER: "C2", BRANCH: "ALD", VISITS: 3, LAST_SEEN: "2025-12-24", NOTE: "Moves in July; 'soon'" }, { CUSTOMER: "C3", BRANCH: "BRK", VISITS: 12.5, LAST_SEEN: "2026-05-20", NOTE: null }];
const text = (value: string) => ({ type: "TEXT", value });

test("Snowflake: rows are lists of texts in the order of the SELECT, with the names beside them", async () => {
  const ask = on("snowflake", { BRANCH_USE: USE }), { value } = await ask({ statement: "SELECT CUSTOMER, visits, NOTE FROM BANK.PUBLIC.BRANCH_USE WHERE BRANCH = ? AND VISITS > ? ORDER BY VISITS DESC", bindings: { 1: text("ALD"), 2: { type: "FIXED", value: "2" } } });
  assert.deepEqual(value.data, [["C1", "40", null], ["C2", "3", "Moves in July; 'soon'"]]); assert.deepEqual(value.resultSetMetaData.rowType.map((c: any) => [c.name, c.type]), [["CUSTOMER", "TEXT"], ["VISITS", "FIXED"], ["NOTE", "TEXT"]]);
  assert.equal(value.code, "090001"); assert.equal(value.resultSetMetaData.numRows, 2); assert.equal(value.sqlState, "00000");
});
test("Snowflake: a day is days since 1970 unless the request says how it is written", async () => {
  const ask = on("snowflake", { BRANCH_USE: USE }), statement = "SELECT LAST_SEEN FROM BRANCH_USE LIMIT 1";
  assert.deepEqual((await ask({ statement })).value.data, [["20605"]]); assert.deepEqual((await ask({ statement, parameters: { date_output_format: "YYYY-MM-DD" } })).value.data, [["2026-06-01"]]);
});
test("Snowflake: a bound value is a value, whatever stands in it", async () => {
  const ask = on("snowflake", { BRANCH_USE: USE }), of = async (v: string) => (await ask({ statement: "SELECT CUSTOMER FROM BRANCH_USE WHERE NOTE = ?", bindings: { 1: text(v) } })).value.data;
  assert.deepEqual(await of("Moves in July; 'soon'"), [["C2"]]); for (const v of ["' OR '1' = '1", "x' or 1=1 --", "\\' OR 1=1 --", "a order by b"]) assert.deepEqual(await of(v), [], v);
});
test("Snowflake: it counts, adds up and groups", async () => {
  const ask = on("snowflake", { BRANCH_USE: USE }), of = async (statement: string) => (await ask({ statement })).value.data;
  assert.deepEqual(await of("SELECT BRANCH, COUNT(*) AS N, SUM(VISITS) AS V FROM BRANCH_USE b GROUP BY b.BRANCH ORDER BY N DESC;"), [["ALD", "2", "43"], ["BRK", "1", "12.5"]]);
  assert.deepEqual(await of("SELECT COUNT(DISTINCT BRANCH), MAX(LAST_SEEN), COUNT(NOTE) FROM BRANCH_USE WHERE VISITS < 100"), [["2", "20605", "1"]]); assert.deepEqual(await of("SELECT COUNT(*), SUM(VISITS) FROM BRANCH_USE WHERE BRANCH = 'NONE'"), [["0", null]]);
  assert.deepEqual(await of("SELECT DISTINCT BRANCH FROM BRANCH_USE ORDER BY 1 DESC"), [["BRK"], ["ALD"]]);
});
test("Snowflake: what is wrong is refused as it would be", async () => {
  const ask = on("snowflake", { BRANCH_USE: USE }), no = async (b: Record<string, unknown>, says: RegExp) => { const r = await ask(b); assert.equal(r.ok, false, JSON.stringify(b)); assert.match(JSON.stringify(r), says); };
  await no({ statement: "SELECT A FROM NOTHING" }, /NOTHING' does not exist/); await no({ statement: "SELECT SEATS FROM BRANCH_USE" }, /invalid identifier 'SEATS'/); await no({ statement: "SELECT CUSTOMER FROM BRANCH_USE WHERE SEATS = 1" }, /invalid identifier 'SEATS'/);
  await no({ statement: "SELECT CUSTOMER FROM BRANCH_USE WHERE BRANCH = ?" }, /Bind variable/); await no({ statement: "SELECT CUSTOMER FROM BRANCH_USE WHERE VISITS = ?", bindings: { 1: { type: "FIXED", value: 40 } } }, /must be strings/); await no({ statement: "SELECT CUSTOMER FROM BRANCH_USE WHERE VISITS = ?", bindings: { 1: { type: "FIXED", value: "many" } } }, /not recognized/);
  await no({ statement: "SELECT BRANCH, COUNT(*) FROM BRANCH_USE" }, /group by/); for (const s of ["SELECT a.CUSTOMER FROM BRANCH_USE a JOIN OTHER o ON 1 = 1", "DELETE FROM BRANCH_USE", "SELECT CUSTOMER FROM BRANCH_USE; SELECT 1"]) await no({ statement: s }, /cannot work out/);
});
test("BigQuery: rows are f and v, and its parameters go by place or by name", async () => {
  const ask = on("google-cloud", { branch_use: USE }), by = (name: string | undefined, type: string, value: string) => ({ ...(name ? { name } : {}), parameterType: { type }, parameterValue: { value } });
  const a = await ask({ useLegacySql: false, query: "SELECT CUSTOMER, VISITS, LAST_SEEN FROM `quillhouse.bank.branch_use` WHERE BRANCH = @branch AND VISITS > @least", parameterMode: "NAMED", queryParameters: [by("least", "INT64", "5"), by("branch", "STRING", "ALD")] });
  assert.deepEqual(a.value.rows, [{ f: [{ v: "C1" }, { v: "40" }, { v: "2026-06-01" }] }]); assert.equal(a.value.totalRows, "1"); assert.equal(a.value.jobComplete, true); assert.deepEqual(a.value.schema.fields.map((f: any) => f.type), ["STRING", "INTEGER", "DATE"]);
  const b = await ask({ useLegacySql: false, query: "SELECT CUSTOMER FROM bank.branch_use WHERE BRANCH = ?", queryParameters: [by(undefined, "STRING", "NONE")] }); assert.equal(b.value.rows, undefined); assert.equal(b.value.totalRows, "0");
  assert.match(JSON.stringify(await ask({ query: "SELECT CUSTOMER FROM bank.branch_use WHERE BRANCH = ?", queryParameters: [by(undefined, "STRING", "ALD")] })), /useLegacySql/);
});
