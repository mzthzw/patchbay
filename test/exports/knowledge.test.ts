// An agent with a knowledge base, written out to stand by itself: what it looks up is in the folder, and its own tests pass
// there with nothing of this repo beside it.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { standing } from "../../src/exports/standing/write.ts";
import { wholeOf } from "../../src/exports/whole.ts";
import { BASE, FILES } from "../knowledge/fernhollow.ts";
import { repo } from "../help/repo.ts";

const AGENT = `patchbay: 1
name: staff-help
title: Staff help
job: Answers questions about work at Fernhollow Interiors.
instructions: Look it up before you answer.
model: { id: claude-opus-5-6, through: anthropic }
starts: [{ on: message }]
platforms: [{ id: xero, as: person, auth: oauth-code }]
tools:
  - name: find_invoice
    use: Finds an invoice by its number.
    input: { number: { type: text, about: Its number, required: true } }
    steps: [{ id: get, call: xero.accounting.invoices.list, with: { InvoiceNumbers: "=[input.number]" } }]
rules: { ask: { send: always } }
knowledge: [{ base: staff, when: anything about work here }]
fronts: [{ id: web }]
host: { id: docker }
tests:
  - name: says what the handbook says
    say: [How many days can I carry over?]
    script: [{ use: look_up, with: { ask: days of leave carried over } }, { say: "Up to 5 days, says the Staff handbook 2026." }]
    then: [{ answer: "5 days" }]
`;
const dir = mkdtempSync(join(tmpdir(), "knows-"));
after(() => rmSync(dir, { recursive: true, force: true }));

test("a base goes along as it was last read, and is looked in there", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/base.yaml": BASE, "agents/staff-help/agent.yaml": AGENT }), built = await r.run("kb build staff"); assert.notEqual(built.ok, false);
  const whole = wholeOf(r.root, "staff-help", r.shop.shelf), files = standing(whole, { folder: "" }).files;
  assert.ok(whole.built!("staff")!.length > 1000); assert.equal(whole.built!("../agents"), undefined);
  assert.ok(files.some((f) => f.path === "knowledge/staff.txt")); assert.ok(files.some((f) => f.path === "engine/knowledge/index.mjs"));
  for (const f of files) { const to = join(dir, f.path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, f.text); }
  const said = execFileSync("node", [join(dir, "tests.mjs")], { encoding: "utf8", env: { PATH: process.env.PATH, DATA: join(dir, "data") } }); assert.match(said, /All 1 passed/);
  const { madeOf } = await import(join(dir, "agent.mjs")), keeper = madeOf(undefined, { DATA: join(dir, "data") }).knows({ store: {}, calls: { get: () => undefined }, blueprint: whole.blueprint });
  const got = await keeper.look({ ask: "days of leave carried over" }, { id: "p1", name: "Ada Moss" }); assert.match(got.text, /Up to 5 days/); assert.equal(got.found, "yes");
  // What this person may not read is as if it were not there, as it is here.
  assert.doesNotMatch(JSON.stringify(await keeper.look({ ask: "zinnia allowance" }, { id: "p1", name: "Ada Moss" })), /1,250/);
  assert.ok(existsSync(join(dir, "data/knowledge/staff/index.kb"))); assert.equal(readFileSync(join(dir, "data/knowledge/staff/came-with.txt"), "utf8").length, 64);
});
