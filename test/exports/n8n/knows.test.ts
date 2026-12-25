// What an agent can look up goes with it into n8n: the same extracts for the same question as here, to the same people.
import assert from "node:assert/strict";
import { cpSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { make } from "../../../src/exports/make/index.ts";
import { n8n } from "../../../src/exports/n8n/index.ts";
import type { Whole, Written } from "../../../src/exports/types.ts";
import { wholeOf } from "../../../src/exports/whole.ts";
import { keeperFor } from "../../../src/knowledge/index.ts";
import type { Person } from "../../../src/runtime/ports.ts";
import { BASE, FILES } from "../../knowledge/fernhollow.ts";
import { REAL, repo } from "../../help/repo.ts";

type Node = { name: string; type: string; parameters: any };
const nodes = (w: Written, file: string) => (JSON.parse(w.files.find((f) => f.path === `workflows/${file}.json`)!.text) as { nodes: Node[]; connections: any });
/** As n8n runs a code step: in a place of its own, with little of Node in it. */
async function look(w: Written, given: Record<string, unknown>): Promise<string> {
  const { jsCode } = nodes(w, "look-up").nodes.find((n) => n.name === "Look it up")!.parameters;
  assert.doesNotMatch(jsCode, /\brequire\(|\bimport\(/);
  const [out] = await runInNewContext(`(async () => { ${jsCode} })()`, { Buffer, TextDecoder, $input: { first: () => ({ json: given }) } });
  return out.json.result;
}
/** The mark round an extract is new each time. */
const bare = (s: string) => s.replace(/<<<[0-9a-f]{12}|[0-9a-f]{12}>>>/g, "|");

const agent = (books = "") => `patchbay: 1
name: staff-help
title: Staff help
job: Answers questions about work at Fernhollow Interiors.
instructions: Look it up before you answer.
model: { id: claude-opus-5-6, through: anthropic }
starts: [{ on: message }]
platforms: []
tools: []
rules: { ask: { send: always }${books} }
knowledge: [{ base: staff, when: anything about work here }]
fronts: [{ id: slack }]
host: { id: docker }
tests: []
`;
const BOOK = `patchbay: 1
name: staff-rules
title: Who is who
about: Who is in which group
groups: { managers: { about: Who looks after others, people: [ines@fernhollow.example] } }
rules: []
`;
const ADA: Person = { id: "U1", name: "Ada Moss", email: "ada@fernhollow.example" }, INES: Person = { id: "U2", name: "Ines Tarn", email: "ines@fernhollow.example" };
const about = (person?: Person) => ({ person, today: "2026-12-25" });
const line = (w: Written, at: string) => w.carries.find((c) => c.at === at)!;

test("each person is given there what they are given here, and nothing else", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/base.yaml": BASE, "agents/staff-help/agent.yaml": agent(", books: [staff-rules]"), "rules/staff-rules.yaml": BOOK });
  assert.notEqual((await r.run("kb build staff")).ok, false);
  const whole = wholeOf(r.root, "staff-help", r.shop.shelf), w = await n8n.write(whole), here = keeperFor(whole.blueprint.knowledge!, { folder: join(r.root, "knowledge"), store: {} as never, read: async () => assert.fail("nothing is read") });
  let none = 0;
  for (const ask of ["days of leave carried over", "What is a lead fitter's day rate in Portugal?", "zinnia allowance", "How do I book a holiday on the moon?", "parking permits", ""]) for (const p of [ADA, INES, undefined]) {
    const own = await here.look({ ask }, p ? { ...p, groups: p === INES ? ["managers"] : [] } : { id: "", name: "nobody" }), there = await look(w, { ask, base: "", bases: null, about: about(p) });
    assert.equal(bare(there), bare(own.text), `${ask} (${p?.name})`); if (/^Not found in these words/.test(there)) { none++; assert.match(there, /look_up again, once or twice/); }
    assert.equal(/1,250/.test(there), ask === "zinnia allowance" && p === INES, `${ask} (${p?.name})`);
  }
  assert.ok(none >= 3);
  const { nodes: all, connections } = nodes(w, "agent"), tool = all.find((n) => n.name === "look_up")!, system = all.find((n) => n.name === "Agent")!.parameters.options.systemMessage as string;
  assert.ok(system.includes(here.prompt)); assert.equal(connections.look_up.ai_tool[0][0].node, "Agent"); assert.match(tool.parameters.workflowInputs.value.about, /Before the agent/);
  const c = line(w, "knowledge.staff"); assert.equal(c.how, "code"); assert.match(c.so!, /does not read them again/); assert.match(c.so!, /only to the people they are for/); assert.doesNotMatch(c.so!, /is not known there/);
});

test("where a group is known to nobody in n8n, that is said and its part is given to nobody", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/base.yaml": BASE, "agents/staff-help/agent.yaml": agent() }); await r.run("kb build staff");
  const w = await n8n.write(wholeOf(r.root, "staff-help", r.shop.shelf)); assert.match(line(w, "knowledge.staff").so!, /Who is in managers is not known there/);
  assert.doesNotMatch(await look(w, { ask: "zinnia allowance", about: about(INES) }), /1,250/);
});

test("a base that was never read is said to be left out, with what to do", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/base.yaml": BASE, "agents/staff-help/agent.yaml": agent() }); await r.run("kb build staff");
  const { built: _, ...whole } = wholeOf(r.root, "staff-help", r.shop.shelf), w = await n8n.write(whole), c = line(w, "knowledge.staff");
  assert.equal(c.how, "not"); assert.match(c.so!, /patchbay kb build staff/); assert.ok(!w.files.some((f) => /look-up/.test(f.path)));
});

test("what only its platform can say who may see does not go there, nor what another page says of it", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/base.yaml": BASE, "agents/staff-help/agent.yaml": agent() }); await r.run("kb build staff");
  const { Packed, pack } = await import("../../../src/knowledge/store/file.ts"), whole = wholeOf(r.root, "staff-help", r.shop.shelf), was = new Packed(whole.built!("staff")!);
  const old = was.docs.find((d) => /handbook-2024/.test(d.id))!; assert.ok(was.all().some((p) => p.doc !== old.id && p.against?.length), "the two handbooks do not disagree");
  const file = pack(was.head, was.docs.map((d) => (d === old ? { ...d, readers: [["?"]] } : d)), was.all()), w = await n8n.write({ ...whole, built: () => file });
  const js = nodes(w, "look-up").nodes.find((n) => n.name === "Look it up")!.parameters.jsCode as string, kept = new Packed(new Uint8Array(Buffer.from(/"staff": "([^"]+)"/.exec(js.slice(js.lastIndexOf("function pages()")))![1]!, "base64")));
  assert.ok(!kept.docs.some((d) => d.id === old.id)); assert.doesNotMatch(JSON.stringify(kept.all()), /Up to 3 days/); assert.match(line(w, "knowledge.staff").so!, /is left out, since n8n cannot ask it/);
  assert.match(await look(w, { ask: "days of leave carried over", about: about(ADA) }), /Up to 5 days/);
});

for (const id of ["product-recall", "customer-incident-desk"]) test(`${id}: its own questions find there what they find here, and no line sends anybody where there is nothing`, async () => {
  const r = await repo(); for (const d of ["agents", "rules", "knowledge"]) cpSync(join(REAL, "examples", id, d), join(r.root, d), { recursive: true });
  const names = readdirSync(join(r.root, "knowledge")); for (const k of names) await r.run(`kb build ${k}`);
  const whole: Whole = wholeOf(r.root, id, r.shop.shelf), b: Blueprint = whole.blueprint, w = await n8n.write(whole), here = keeperFor(b.knowledge!, { folder: join(r.root, "knowledge"), store: {} as never, read: async () => assert.fail("nothing is read") });
  for (const base of whole.bases) for (const t of base.tests) {
    const there = await look(w, { ask: t.ask, base: base.name, about: about(ADA) }); assert.equal(bare(there), bare((await here.look({ ask: t.ask, base: base.name }, ADA)).text));
    for (const f of t.finds) assert.ok(there.includes(f), `${t.ask} does not find ${f}`); if (!t.finds.length) assert.match(there, /^Not found in these words/);
  }
  // A thinking step is given only the bases that it names.
  for (const f of b.flows ?? []) for (const n of nodes(w, `flow-${f.id}`).nodes.filter((x) => x.name.startsWith("look_up"))) { const only = JSON.parse(n.parameters.workflowInputs.value.bases) as string[], other = names.find((k) => !only.includes(k))!; assert.match(await look(w, { ask: "credit", base: other, bases: JSON.stringify(only), about: about() }), /^You can look only in/); }
  assert.equal(nodes(w, "agent").nodes.filter((n) => n.name === "look_up").length, 1);
  const every = w.files.filter((f) => /^workflows\/.*\.json$/.test(f.path)).flatMap((f) => (JSON.parse(f.text) as { nodes: any[] }).nodes);
  // Whoever sets it up is told of every login that a part wants, and a group that a table names is asked by its own name.
  const wants = new Set(every.flatMap((n) => Object.values(n.credentials ?? {}).map((c: any) => c.name as string))), told = new Set(w.logins.map((l) => l.name)); assert.deepEqual([...wants].filter((n) => !told.has(n)), []);
  assert.doesNotMatch(w.files.map((f) => f.text).join("\n"), /\[object [A-Z]?object\]/i);
  // A text that is not JSON goes to the sign-in service in a field that takes it.
  for (const n of every) if (/\.content\.update/.test(n.parameters.jsonHeaders ?? "")) { assert.equal(n.parameters.contentType, "raw"); assert.match(n.parameters.body, /JSON\.stringify/); }
  const flows = (b.flows ?? []).filter((f) => JSON.stringify(f).includes('"bases"')); for (const f of flows) { const { nodes: all, connections } = nodes(w, `flow-${f.id}`), to = connections.look_up.ai_tool[0][0].node; assert.match(all.find((n) => n.name === to)!.parameters.options.systemMessage, /# What you can look up/); }
  assert.equal(flows.length, id === "customer-incident-desk" ? 3 : 0);
  for (const c of [...w.carries, ...make.plan(whole)]) { assert.doesNotMatch(c.so ?? "", /as a project|In a project/); if (c.at.startsWith("knowledge.")) assert.notEqual(c.how, "not"); }
});
