// `patchbay write` and `patchbay bring`, as a person and a coding agent use them.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { LATE, repo } from "../help/repo.ts";

const at = "agents/late-invoices/agent.yaml";
const FLOW = { name: "Chase late payers", nodes: [
  { name: "Every Monday", type: "n8n-nodes-base.scheduleTrigger", parameters: { rule: { interval: [{ field: "weeks", triggerAtDay: [1], triggerAtHour: 9 }] } } }, { name: "Tell credit control", type: "n8n-nodes-base.slack", parameters: { text: "Time to chase", token: "Rf7Wq2Kp9Zx4Lm" } }, { name: "Sums", type: "n8n-nodes-base.code", parameters: { jsCode: "return items" } },
], connections: { "Every Monday": { main: [[{ node: "Sums", type: "main", index: 0 }]] }, Sums: { main: [[{ node: "Tell credit control", type: "main", index: 0 }]] } } };

test("write: where it can go, written with a setting, and what cannot be is said", async () => {
  const r = await repo({ [at]: LATE }), can = await r.run("write late-invoices"); assert.match(can.text, /^n8n {2}n8n\. .*\n {4}--with logins=/); assert.deepEqual(can.next, ["patchbay write late-invoices --to n8n", "patchbay write late-invoices --to make"]); assert(!existsSync(join(r.root, "out")));
  const w = await r.run(["write", "late-invoices", "--to", "n8n"]); assert.match(w.text, /^Written to out\/late-invoices\/n8n: \d+ files\. The way it is written was run in n8n /); assert.match(w.text, /\nThen:\n {2}1\. /); assert(existsSync(join(r.root, "out/late-invoices/n8n/workflows/agent.json"))); assert(!JSON.stringify(w.data).includes('"text"'));
  assert.match((await r.run(["write", "late-invoices", "--to", "n8n", "--with", "logins=one"])).text, /platforms\.xero\.rights: .*Whoever talks to the agent/s);
  await assert.rejects(r.run(["write", "late-invoices", "--to", "n8n", "--with", "logins=all"]), { name: "Mistake" }); await assert.rejects(r.run(["write", "late-invoices", "--to", "nowhere"]), /There is: n8n/); await assert.rejects(r.run(["write", "nobody", "--to", "n8n"]), { name: "Mistake" });
});
test("bring: looked at first, then made, and a second of the same name beside it", async () => {
  const r = await repo({ "Chase.json": JSON.stringify(FLOW), "Broken.json": '{"nodes": [', "Other.json": "{}" });
  const look = await r.run(["bring", "Chase.json", "--look"]); assert.match(look.text, /^“Chase late payers”\. 3 steps from n8n: 1 tools, in slack\n\nLeft behind:\n/); assert.match(look.text, /“Sums” is code/); assert(!existsSync(join(r.root, "agents/chase-late-payers")));
  const made = await r.run("bring Chase.json"), text = readFileSync(join(r.root, "agents/chase-late-payers/agent.yaml"), "utf8"); assert.match(made.text, /^agents\/chase-late-payers\/agent\.yaml\. /); assert.match(text, /title: Chase late payers/); assert.match(text, /cron: 0 9 \* \* 1/); assert(!(text + made.text + JSON.stringify(made.data)).includes("Rf7Wq2Kp9Zx4Lm"));
  assert.equal(((await r.run("bring Chase.json")).data as { name: string }).name, "chase-late-payers-2"); await assert.rejects(r.run(["bring", "Broken.json"]), /cannot be read: it breaks off/); await assert.rejects(r.run(["bring", "Other.json"]), /not one that n8n or Make writes/); await assert.rejects(r.run(["bring", "None.json"]), /There is no file/);
});
test("a person may name a file anywhere; a coding agent one in this folder", async () => {
  const r = await repo(), dir = mkdtempSync(join(tmpdir(), "patchbay-file-")); after(() => rmSync(dir, { recursive: true, force: true })); const file = join(dir, "Chase.json"); writeFileSync(file, JSON.stringify(FLOW));
  await assert.rejects(r.run(["bring", file, "--look"], "coding agent"), /outside this folder/); assert.equal((await r.run(["bring", file, "--look"])).ok ?? true, true);
});
