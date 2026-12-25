// Copying an example: it goes under a new name, brings what it needs, asks where a name is taken, and writes over nothing.
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { EXAMPLES } from "../../src/blueprint/samples.ts";
import { examplesIn } from "../../src/server/examples.ts";
import { REAL, repo } from "../help/repo.ts";

/** A repo that comes with two examples: one with a rule book and its paper, one that passes on to a second agent, which has a third and a knowledge base. */
async function withTwo() {
  const r = await repo(), from = join(REAL, EXAMPLES), lay = (id: string, ...parts: string[]) => { for (const p of [`agents/${id}`, ...parts]) cpSync(join(from, p), join(r.root, "examples", id, p), { recursive: true }); };
  lay("supplier-bills", "rules/paying-suppliers.yaml"); lay("front-desk", "agents/order-desk", "agents/stock-lookup", "knowledge/returns");
  mkdirSync(join(r.root, "examples/supplier-bills/rules/policies")); writeFileSync(join(r.root, "examples/supplier-bills/rules/policies/bills.md"), "Bills are paid on Fridays.\n");
  const read = (p: string) => readFileSync(join(r.root, p), "utf8"), left = () => readdirSync(join(r.root, "agents")).filter((n) => n.startsWith(".copy"));
  return { ...r, read, left };
}

test("with no examples there is an empty list, and the command says so", async () => {
  const r = await repo(); assert.deepEqual(examplesIn(r.root), []); await assert.rejects(r.run("new desk --from front-desk"), /there are no examples yet/); await assert.rejects(r.run("new desk"), /which example to copy/);
});
test("a copy goes under the new name with what it needs, and passes its check", async () => {
  const r = await withTwo(), list = examplesIn(r.root); assert.deepEqual(list.map((x) => x.id), ["front-desk", "supplier-bills"]);
  assert.deepEqual(list[0]!.brings.map((b) => [b.id, b.here]).sort(), [["agents/order-desk", undefined], ["agents/stock-lookup", undefined], ["knowledge/returns", undefined]]);
  const made = await r.run("new lamp-desk --from front-desk"); assert.match(made.text, /Made agents\/lamp-desk, a copy of examples\/front-desk\nWith it: /); assert.match(r.read("agents/lamp-desk/agent.yaml"), /^name: lamp-desk\ntitle: Lamp desk$/m);
  assert(existsSync(join(r.root, "knowledge/returns/files/returns.md"))); assert.equal((await r.run("check lamp-desk")).ok, true); assert.equal((await r.run("check order-desk")).ok, true); assert.deepEqual(r.left(), []);
  await r.run("new bills --from supplier-bills"); assert.equal(r.read("rules/policies/bills.md"), "Bills are paid on Fridays.\n");
  await assert.rejects(r.run("new bills --from supplier-bills"), /there is an agent "bills" already/); await assert.rejects(r.run("new x --from supplier-bill"), /there is no example "supplier-bill"; there is supplier-bills/); await assert.rejects(r.run(["new", "x", "--from", "../front-desk"]), /there is no example/);
});
test("what is here already and the very same is used, with nothing asked", async () => {
  const r = await withTwo(); await r.run("new one --from supplier-bills"); const two = await r.run("new two --from supplier-bills");
  assert.match(two.text, /Uses what is here: rules\/paying-suppliers\.yaml/); assert.deepEqual(readdirSync(join(r.root, "rules")).filter((f) => f.endsWith(".yaml")), ["paying-suppliers.yaml"]);
});
test("a name taken by something else is asked about, and nothing is written until it is said", async () => {
  const r = await withTwo(), mine = `${r.read("examples/supplier-bills/rules/paying-suppliers.yaml")}# ours\n`; writeFileSync(join(r.root, "rules/paying-suppliers.yaml"), mine); mkdirSync(join(r.root, "rules/policies")); writeFileSync(join(r.root, "rules/policies/bills.md"), "Ours.\n");
  await assert.rejects(r.run("new bills --from supplier-bills"), (e: any) => { assert.match(e.message, /^rules\/paying-suppliers is here already, with something else in it\. Nothing was written/); assert.deepEqual(e.next, ["patchbay new bills --from supplier-bills --instead rules/paying-suppliers=here", "patchbay new bills --from supplier-bills --instead rules/paying-suppliers=paying-suppliers-2"]); return true; });
  assert(!existsSync(join(r.root, "agents/bills"))); assert.deepEqual(r.left(), []);
  await assert.rejects(r.run("new bills --from supplier-bills --instead rules/other=here"), /is not something supplier-bills brings/);
  await r.run("new bills --from supplier-bills --instead rules/paying-suppliers=paying-suppliers-2");
  assert.match(r.read("agents/bills/agent.yaml"), /books: \[ ?paying-suppliers-2 ?\]/); assert.match(r.read("rules/paying-suppliers-2.yaml"), /^name: paying-suppliers-2$/m); assert.equal(r.read("rules/policies/bills-2.md"), "Bills are paid on Fridays.\n");
  await r.run("new bills-too --from supplier-bills --instead rules/paying-suppliers=here"); assert.match(r.read("agents/bills-too/agent.yaml"), /books: \[ ?paying-suppliers ?\]/);
  assert.equal(r.read("rules/paying-suppliers.yaml"), mine); assert.equal(r.read("rules/policies/bills.md"), "Ours.\n");
});
test("another agent and a knowledge base under other names are named so wherever they are spoken of", async () => {
  const r = await withTwo(); await r.run("new first --from front-desk"); writeFileSync(join(r.root, "knowledge/returns/files/returns.md"), "Ours."); writeFileSync(join(r.root, "agents/order-desk/agent.yaml"), `${r.read("agents/order-desk/agent.yaml")}# ours\n`);
  await r.run("new second --from front-desk --instead agents/order-desk=order-desk-2,knowledge/returns=returns-2");
  assert.match(r.read("agents/second/agent.yaml"), /agent: order-desk-2/); assert.match(r.read("agents/order-desk-2/agent.yaml"), /base: returns-2/); assert.match(r.read("knowledge/returns-2/base.yaml"), /^name: returns-2$/m); assert.equal((await r.run("check second")).ok, true);
});
test("one that would not work here, and a link in one, bring nothing with them", async () => {
  const r = await withTwo(), at = "examples/supplier-bills/agents/supplier-bills/agent.yaml"; symlinkSync(join(r.root, ".home"), join(r.root, "examples/front-desk/agents/front-desk/out")); await r.run("new linked --from front-desk"); assert(!existsSync(join(r.root, "agents/linked/out")));
  writeFileSync(join(r.root, at), r.read(at).replace(/books: \[.*\]/, "books: [not-there]")); await assert.rejects(r.run("new bills --from supplier-bills"), /The copy would not work, so nothing was written: .*not-there/); assert(!existsSync(join(r.root, "agents/bills"))); assert.deepEqual(r.left(), []); assert(!existsSync(join(r.root, "rules/policies")));
});
