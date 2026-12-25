// `patchbay show blueprint`: every field can be looked up, and nothing it prints would be refused by the checker.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parse, stringify } from "yaml";
import { everyPart, findPart, jsonOf, PATTERNS, settingsGroup, shape, type Part } from "../../src/blueprint/describe.ts";
import { COVERED, PAGES, pageText } from "../../src/blueprint/languages.ts";
import { frontPage, GOES, partPage } from "../../src/blueprint/page.ts";
import { EXAMPLES, inUse, optionAt, sampleOf } from "../../src/blueprint/samples.ts";
import type { Schema } from "../../src/blueprint/schema.ts";
import { madeOf, problemsOf } from "../../src/blueprint/used.ts";
import { testLines } from "../../src/cli/tell.ts";
import { buildAt } from "../../src/knowledge/work.ts";
import { runTest } from "../../src/runtime/trial.ts";
import { functions } from "../../src/runtime/values.ts";
import { FUNCTIONS } from "../../src/rules/language.ts";
import { REAL, repo } from "../help/repo.ts";

const AGENTS = ["first-days", "front-desk", "order-desk", "stock-lookup", "supplier-bills"], ours = join(REAL, EXAMPLES);
const all = everyPart(), { shop, run, root } = await repo();
const stops = (at: string, name: string) => { const r = problemsOf(at, name, shop.shelf); return [...r.agent.sheet.faults.map((f) => JSON.stringify(f)), ...r.problems.filter((p) => p.level === "stop").map((p) => `${p.at}: ${p.says}`)]; };
test("the agents the examples are cut from pass the checker", () => { for (const a of AGENTS) assert.deepEqual(stops(ours, a), [], a); });

test("their own tests pass", async () => {
  // In a copy, since a base is read into the folder it stands in.
  cpSync(ours, root, { recursive: true });
  for (const base of ["returns", "yard-safety"]) await buildAt(root, base, {});
  for (const a of AGENTS) { const made = madeOf(root, a, shop.shelf); for (const t of made.blueprint.tests) { const r = await runTest(made, t); assert.ok(r.ok, `${a}, ${testLines(r)}`); } }
});

test("every part has an example, and what is printed is what stands in the file", () => {
  const files = new Map<string, unknown>();
  for (const p of all) {
    const s = sampleOf(p);
    if (!s) { assert.ok(!inUse(p), `${p.path} has no example`); continue; }
    assert.doesNotThrow(() => parse(s.yaml), p.path);
    if (!s.from) continue;
    const whole = files.get(s.from.file) ?? parse(readFileSync(join(REAL, s.from.file), "utf8")); files.set(s.from.file, whole);
    const there = s.from.at.reduce<any>((v, k) => v?.[k], whole); assert.deepEqual(s.value, there, p.path);
    // Every value that is printed stands in the file.
    const text = JSON.stringify(there), leaves = (v: unknown): unknown[] => (v && typeof v === "object" ? Object.values(v).flatMap(leaves) : [v]), around = JSON.stringify(whole);
    for (const l of leaves(parse(s.yaml))) assert.ok(text.includes(JSON.stringify(l)) || around.includes(JSON.stringify(l)), `${p.path}: ${JSON.stringify(l)}`);
  }
});

test("the example of every setting is taken by the checker", () => {
  cpSync(ours, root, { recursive: true });
  const at = join(root, "agents/order-desk/agent.yaml"), whole = parse(readFileSync(at, "utf8")), fronts = new Map<string, Record<string, unknown>>(), hosts = new Map<string, Record<string, unknown>>();
  for (const p of all) {
    if (!settingsGroup(p) || !inUse(p) || !optionAt(p) || optionAt(p.up) === optionAt(p)) continue;
    const names = p.path.split("."), value = sampleOf(p)!.value;
    if (names[1] !== "options") (whole[names[0]!] ??= {})[p.name] = value;
    else { const of = names[0] === "fronts" ? fronts : hosts; of.set(names[2]!, { ...of.get(names[2]!), [p.name]: value }); }
  }
  whole.fronts = [{ id: "slack" }, ...[...fronts].map(([id, options]) => ({ id, options }))].filter((f, i, l) => l.findIndex((x) => x.id === f.id && "options" in x === "options" in f) === i);
  for (const host of hosts.size ? [...hosts].map(([id, options]) => ({ id, options })) : [whole.host]) { writeFileSync(at, stringify({ ...whole, host })); assert.deepEqual(stops(root, "order-desk"), []); }
});

test("every page is short enough to be read over MCP, and says no pattern raw", () => {
  for (const p of all) { const t = partPage(p); assert.ok(t.length < 12_000, `${p.path}: ${t.length}`); assert.doesNotMatch(t, /text that fits/, p.path); }
  for (const k of Object.keys(PAGES)) assert.ok(pageText(PAGES[k]!()).length < 12_000, k);
  const seen = new Set<Schema>(), walk = (s: Schema): void => { if (seen.has(s)) return; seen.add(s); if (s.pattern) assert.ok(PATTERNS[s.pattern], `no words for ${s.pattern}`); [...Object.values(s.properties ?? {}), ...(s.oneOf ?? []), ...(s.items ? [s.items] : []), ...(typeof s.additionalProperties === "object" ? [s.additionalProperties] : [])].forEach(walk); };
  walk(shape().root.schema);
  for (const p of shape().root.parts) assert.ok(new RegExp(`\\n  ${p.name} |leave them out: .*\\b${p.name}\\b`).test(frontPage()), p.name);
});

test("what a part goes with is there", () => { for (const [k, v] of Object.entries(GOES)) for (const n of [k, ...v.map(([to]) => to)]) assert.ok(shape().all.has(n) || PAGES[n], n); });

test("every function of both languages has an example that is worked out", () => {
  assert.deepEqual(COVERED.values.sort(), Object.keys(functions).sort()); assert.deepEqual(COVERED.conditions.sort(), Object.keys(FUNCTIONS).sort());
  for (const k of Object.keys(PAGES)) for (const g of PAGES[k]!().groups) for (const l of g.lines) assert.ok(l.gives && l.gives !== "nothing", `${k}: ${l.write}`);
});

test("a part is found however it is written, and a slip gives the nearest", () => {
  const at = (s: string) => { const f = findPart(s); return "part" in f ? f.part.path : f.near; };
  assert.equal(at("tools[0].steps[1].call"), "tools.steps.call"); assert.equal(at("flows steps ask"), "flows.steps.ask"); assert.equal(at("starts.cron"), "starts.schedule.cron"); assert.equal(at(""), "");
  assert.equal(at("tols")[0], "tools"); assert.equal(at("approval")[0], "approvals"); assert.equal(at("tools.step")[0], "tools.steps"); assert.ok(at("schedule").includes("starts.schedule")); assert.deepEqual(at("zzzz"), []);
});

test("--json gives a schema that stands by itself", () => {
  for (const p of all) {
    const s = jsonOf(p), text = JSON.stringify(s), defs = (s.$defs ?? {}) as Record<string, unknown>;
    for (const m of text.matchAll(/"\$ref":"#\/\$defs\/([^"]+)"/g)) assert.ok(m[1]! in defs, `${p.path}: ${m[1]}`);
    assert.doesNotMatch(text, /"tell":\[/, p.path);
  }
});

test("the command shows every part by its name", async () => {
  for (const p of all) { const r = await run(["show", "blueprint", p.path]); assert.ok(r.text.startsWith(p.path), p.path); assert.doesNotThrow(() => JSON.stringify(r.data), p.path); }
});

test("the command: the front page, a part, a language, a wrong name", async () => {
  assert.match((await run("show blueprint")).text, /\n  job +needed/); assert.match((await run("show blueprint tools.steps")).text, /^tools\.steps\n/); assert.match((await run("show blueprint tools steps")).text, /^tools\.steps\n/);
  assert.match((await run("show blueprint values")).text, /count\(/); assert.match((await run("show blueprint conditions")).text, /working_days/);
  assert.deepEqual(((await run("show blueprint starts.schedule")).data as { required: string[] }).required, ["on", "cron", "zone", "do"]);
  // Several at once, a whole agent, and the word people try for a kind of step.
  for (const s of ["show blueprint tools.steps,values", "show blueprint tools.steps values"]) assert.match((await run(s)).text, /^tools\.steps\n[^]*\n----\n[^]*count\(/);
  assert.match((await run("show blueprint example")).text, /^src\/blueprint\/examples\/agents\/front-desk\/agent\.yaml\n/); assert.match((await run("show blueprint example order-desk")).text, /name: order-desk/);
  await assert.rejects(run("show blueprint flows.steps.end"), (e: Error & { next: string[] }) => e.next[0] === "patchbay show blueprint flows.steps.stop");
  // Each kind in full where there is room; what is worked out is in quotes in a set on one line.
  const steps = (await run("show blueprint tools.steps")).text; assert.match(steps, /\ncall\n  call  +needed/); assert.match(steps, /user-id: "= input\.email" }/);
  await assert.rejects(run("show blueprint tols"), (e: Error & { next: string[] }) => /there is no "tols"/.test(e.message) && e.next[0] === "patchbay show blueprint tools");
});

// ---- words for every field

const bare = (p: Part) => !settingsGroup(p) && !p.kind && !(p.schema.description ?? p.core.description) && !(p.schema.enum?.length === 1);
test("every field has a description", () => { assert.deepEqual(all.filter(bare).map((p) => p.path), []); });
