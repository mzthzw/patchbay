import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Catalogue } from "../../src/catalogue/index.ts";
import type { Here, Result } from "../../src/cli/types.ts";
import { commands } from "../../src/flows/commands.ts";

const root = mkdtempSync(join(tmpdir(), "flows-")); test.after(() => rmSync(root, { recursive: true, force: true }));
cpSync("flows", join(root, "flows"), { recursive: true });
const made: { id: string; on: unknown }[] = [];
const here: Here = { root, catalogue: new Catalogue(), call: async (id, _g, o) => { made.push({ id, on: o?.on }); return {}; }, note() {}, tell() {}, signal: new AbortController().signal, caller: "person" };
const go = (name: string, given: Record<string, unknown> = {}): Promise<Result> => commands.find((c) => c.name === name)!.run(given, here);

test("list, show and check speak of the flows and the team there are", async () => {
  const l = (await go("flow list")).data as any; assert.deepEqual(l.flows.map((f: any) => f.name), ["new-starter", "supplier-bill"]); assert.equal(l.teams[0].name, "people-desk");
  const s = await go("flow show", { flow: "supplier-bill" }); assert.match(s.text, /undone by xero.accounting.payments.delete/); assert.ok((s.data as any).layout.spots.length > 10);
  assert.equal((await go("flow check")).ok, true); await assert.rejects(go("flow show", { flow: "nope" }), /There are: new-starter, supplier-bill/);
});
test("a mistake is given with its line and a way to put it right", async () => {
  writeFileSync(join(root, "flows/odd.yaml"), "id: odd\ntitle: Odd\nabout: x\nstarts: []\ninput: {}\nstuck: person\nsteps:\n  - id: a\n    title: A\n    do: [{ id: x, call: jira.issue.gett, with: {} }]\n  - id: b\n    title: B\n    when: steps.aa.x.id == 1\n    stop: Over\n");
  const r = await go("flow check", { flow: "odd" }); assert.equal(r.ok, false); assert.match(r.text, /flows\/odd\.yaml:13 .*no step "aa"/); assert.match(r.text, /try: a/); assert.match(r.text, /no call "jira.issue.gett"/);
  await assert.rejects(go("flow run", { flow: "odd" }), /cannot be run yet/); rmSync(join(root, "flows/odd.yaml"));
});
test("a try runs weeks in a moment, on given records and nothing else", async () => {
  const r = await go("flow run", { flow: "new-starter", with: "flows/tries/new-starter.json" }), d = r.data as any; assert.equal(d.run.state, "done"); assert.match(r.text, /2026-03-30 07:00 {2}call {4}slack/); assert.deepEqual(made, []);
});
test("a try stops at a question, goes on with its answer, and is found again", async () => {
  const a = (await go("flow run", { flow: "supplier-bill", with: "flows/tries/supplier-bill.json", answers: "{}" })), id = (a.data as any).try; assert.equal((a.data as any).run.state, "waiting"); assert.match(a.next![0]!, /flow answer .*goods/);
  const b = await go("flow answer", { try: id, answers: '{"goods": true, "two": false}' }); assert.equal((b.data as any).run.state, "stopped"); assert.match(b.text, /was not approved/);
  assert.match((await go("flow runs", { flow: "supplier-bill" })).text, new RegExp(`${id} {2}stopped`));
});
test("time can pass with nobody answering", async () => {
  const r = await go("flow run", { flow: "supplier-bill", with: "flows/tries/supplier-bill.json", answers: "{}", until: "2026-04-14T12:00:00Z" }); assert.equal((r.data as any).log.filter((l: any) => l.what === "remind").length >= 3, true); assert.deepEqual((r.data as any).run.at, ["missing"]);
});
test("calls with no record given go to practice, and nowhere else", async () => {
  await go("flow run", { flow: "supplier-bill", input: '{"bill":"x"}' }); assert.ok(made.length && made.every((m) => m.on === "practice"));
});
test("it reads nothing outside the folder, and says plainly what is missing", async () => {
  const out = mkdtempSync(join(tmpdir(), "out-")); writeFileSync(join(out, "x.json"), "{}"); mkdirSync(join(root, "in")); symlinkSync(join(out, "x.json"), join(root, "in/x.json"));
  await assert.rejects(go("flow run", { flow: "supplier-bill", with: "in/x.json" }), /outside this folder/); await assert.rejects(go("flow run", { flow: "supplier-bill" }), /started with bill/); await assert.rejects(go("flow run", { flow: "supplier-bill", input: "{" }), /not JSON/); await assert.rejects(go("flow answer", { try: "../x" }), /no try/);
  rmSync(out, { recursive: true, force: true });
});
