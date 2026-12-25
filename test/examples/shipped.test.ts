// The examples that come with Patchbay, each copied into an empty repo as a person would copy it: nothing stops it and its tests pass.
import assert from "node:assert/strict";
import { cpSync, existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { examplesIn } from "../../src/server/examples.ts";
import { REAL, repo } from "../help/repo.ts";

const all = examplesIn(REAL);
test("the incident desk is among them, with its rules and what it knows", () => {
  const it = all.find((x) => x.id === "customer-incident-desk"); assert(it, "it could not be read");
  assert.deepEqual(it.brings.map((b) => b.id).sort(), ["knowledge/customer-incident-desk-contracts", "knowledge/customer-incident-desk-handbook", "rules/customer-incident-desk"]);
});
test("a booking counts only where NetSuite says that it was done", async () => {
  const { default: took } = await import(join(REAL, "examples/customer-incident-desk/agents/customer-incident-desk/code/took.ts")), said = (status: unknown, there = false) => took({ steps: { plan: { stop: "", there }, booked: { writeResponse: { status } } } }).booked;
  assert.deepEqual([said({ "@isSuccess": true }), said({ "@isSuccess": false }), said({ "@isSuccess": "false" }), said({}), said(undefined), said(undefined, true)], [true, false, false, false, false, true]);
});
for (const { id, brings } of all) test(`${id}: a copy has nothing that stops it, and its tests pass`, async () => {
  assert(existsSync(join(REAL, "examples", id, "README.md")), "it has no README"); assert.match(readFileSync(join(REAL, "examples", id, "README.md"), "utf8"), new RegExp(`--from ${id}\\b`));
  const r = await repo(); cpSync(join(REAL, "examples", id), join(r.root, "examples", id), { recursive: true }); await r.run(`new a-copy --from ${id}`);
  const papers = (dir: string) => existsSync(join(dir, "rules/policies")) ? readdirSync(join(dir, "rules/policies")).sort() : []; assert.deepEqual(papers(r.root), papers(join(REAL, "examples", id)), "the papers its rules quote come with it");
  for (const b of brings) if (b.kind === "knowledge") await r.run(`kb build ${b.name}`);
  const c = await r.run("check a-copy"); assert.equal(c.ok, true, c.text);
  const t = await r.run("test a-copy"), m = t.text.match(/(\d+) of (\d+) tests? pass/); assert(m && m[1] === m[2] && Number(m[2]) > 0, t.text.slice(-3000));
});
