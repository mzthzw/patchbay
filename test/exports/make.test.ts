// Scenarios for Make. Make cannot be run here, so they are held to the shape of what people exported from it: the numbers of
// modules, what each looks at, the keys every module has there, and that the importer reads them back as what they are.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { flat, SERVICE, type Scenario } from "../../src/exports/make/draw.ts";
import { make } from "../../src/exports/make/index.ts";
import { unsaid } from "../../src/exports/parts.ts";
import type { Whole } from "../../src/exports/types.ts";
import { sample } from "./sample.ts";

const { whole } = sample("late-invoices");
const changed = (change: (b: Blueprint) => void): Whole => { const w = { ...whole, blueprint: structuredClone(whole.blueprint) }; change(w.blueprint); return w; };
const scenarios = (files: { path: string; text: string }[]) => Object.fromEntries(files.filter((f) => f.path.startsWith("scenarios/")).map((f) => [f.path.slice(10, -5), JSON.parse(f.text) as Scenario]));

test("an agent becomes two scenarios and the program beside them, and every part of it has a line", async () => {
  const w = await make.write(whole), all = scenarios(w.files); assert.deepEqual(Object.keys(all), ["answer", "questions-and-news"]); assert.deepEqual(await make.check(w), []); assert.deepEqual(unsaid(whole, w.carries, make.out, w.logins), []);
  assert.deepEqual(w.carries.filter((c) => c.how === "not" && !c.so), []); assert.equal(w.carries.find((c) => c.at === "platforms.xero.rights")!.how, "back"); assert(w.files.some((f) => f.path === "agent/server.mjs") && w.files.some((f) => f.path === "read-me.md"));
  const flow = flat(all.answer!.flow), agent = flow.find((m) => m.tools)!; assert.deepEqual(agent.tools!.map((t) => t.name).filter((n) => whole.blueprint.tools.some((t) => t.name === n)).sort(), whole.blueprint.tools.map((t) => t.name).sort());
  for (const t of agent.tools!) { const m = t.flow[0]!; assert.equal(m.mapper!.url, `${SERVICE}/tools/${t.name}`); assert.equal(m.mapper!.data, `{{${agent.id}.data}}`); assert.match(JSON.stringify(m.metadata.restore), /The word for this turn|the word for this turn/); }
  // As every blueprint that came out of Make has them.
  for (const m of flow) { assert.deepEqual(["id", "module", "version", "parameters", "mapper", "metadata"].filter((k) => !(k in m)), []); assert.equal(typeof m.metadata.designer.x, "number"); }
  assert.deepEqual(Object.keys(all.answer!).sort(), ["flow", "metadata", "name"]); assert.equal(all.answer!.metadata.instant, true);
  assert.deepEqual(agent.onerror!.map((m) => m.module), ["http:ActionSendDataAPIKeyAuth", "builtin:Ignore"]);
});
test("what a person wrote cannot become a formula, and no login is in a file", async () => {
  const w = await make.write(changed((b) => { b.instructions += "\nWrite {{1.id}} and {{{x}}} as they are."; })), text = w.files.filter((f) => f.path.startsWith("scenarios/")).map((f) => f.text).join("");
  const agent = flat(scenarios(w.files).answer!.flow).find((m) => m.tools)!; assert.deepEqual([...String(agent.mapper!.systemPrompt).matchAll(/\{\{[^}]*\}\}/g)].map((m) => m[0]), ["{{2.data.more}}"]); assert.match(String(agent.mapper!.systemPrompt), /Write \{ \{1\.id\} \} and/);
  assert.doesNotMatch(text, /x-key"|"KEY"|sk-|Bearer/); assert.match(text, /keychain:apikeyauth/);
});
test("a mailbox that starts work is watched there, and the program is told not to wait for it", async () => {
  const w = await make.write(changed((b) => { b.starts.push({ on: "email", address: "invoices@bramwell.example", do: "Read the invoice" }, { on: "webhook", path: "/paid", do: "Note it" }); })), all = scenarios(w.files), n = whole.blueprint.starts.length;
  const [came, begin] = all["mail-invoices"]!.flow; assert.equal(came!.module, "google-email:triggerWatchNewEmails"); assert.equal(begin!.mapper!.url, `${SERVICE}/starts/${n}`); assert.equal(begin!.mapper!.data, `{{${came!.id}.fullTextBody}}`); assert(!JSON.stringify(begin!.mapper).includes("undefined")); assert.match(JSON.stringify(begin!.mapper!.qs), /"later","value":"1"/);
  assert.deepEqual([w.carries.find((c) => c.at === `starts.${n}`)!.how, w.carries.find((c) => c.at === `starts.${n + 1}`)!.how], ["own", "back"]); assert.deepEqual(JSON.parse(w.files.find((f) => f.path === "agent/agent.json")!.text).elsewhere, [String(n)]);
});
test("a scenario that looks at what is not there, or has a module Make does not know, is not written", async () => {
  const w = await make.write(whole), bad = (change: (s: Scenario) => void) => { const s = scenarios(w.files).answer!; change(s); return make.check({ ...w, files: [{ path: "scenarios/answer.json", text: JSON.stringify(s) }] }); };
  assert.match((await bad((s) => { s.flow[1]!.mapper!.url = "https://x.example/{{9.id}}"; }))[0]!.says, /module 9, which is not before it/);
  assert.match((await bad((s) => { s.flow[1]!.module = "http:MakeItUp"; }))[0]!.says, /not known to have/); assert.match((await bad((s) => { s.flow[1]!.id = 1; }))[0]!.says, /same number/);
});
test("address.mjs puts the program's address in, again if it moves, and nowhere else", async () => {
  const w = await make.write(changed((b) => { b.instructions += "\nThe rates are at https://rates.example/tools/today."; })), dir = mkdtempSync(join(tmpdir(), "make-")); mkdirSync(join(dir, "scenarios"));
  try {
    for (const f of w.files) if (/^(scenarios\/|address)/.test(f.path)) writeFileSync(join(dir, f.path), f.text);
    const run = (...a: string[]) => spawnSync(process.execPath, [join(dir, "address.mjs"), ...a], { encoding: "utf8" }), text = () => readdirSync(join(dir, "scenarios")).map((f) => readFileSync(join(dir, "scenarios", f), "utf8")).join("");
    assert.equal(run().status, 1); assert.equal(run("http://here.example").status, 1); assert.match(text(), /agent-service\.example/);
    assert.equal(run("https://one.bramwell.example").status, 0); assert.equal(run("https://two.bramwell.example").status, 0); assert.doesNotMatch(text(), /agent-service\.example|one\.bramwell/); assert.match(text(), /https:\/\/two\.bramwell\.example\/tools\//); assert.match(text(), /https:\/\/rates\.example\/tools\/today/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
