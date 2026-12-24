import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { makeAgent, openAgent, patchAgent, Stale } from "../../src/blueprint/agents.ts";
import { patched, read } from "../../src/blueprint/file.ts";
import { between, clashOf, inWords, overlap, placesOf, shelfOfCopies } from "../../src/blueprint/versions.ts";
import { CHASER } from "../help/ledger.ts";

const root = mkdtempSync(join(tmpdir(), "patchbay-versions-")), b = read(CHASER).blueprint;
after(() => rmSync(root, { recursive: true, force: true }));
/** What a save made from an older copy is refused with. */
const refused = (f: () => unknown) => { try { f(); } catch (e) { assert.ok(e instanceof Stale, String(e)); return e; } assert.fail("it was saved over a newer change"); };

test("a patch between two copies turns one into the other, whatever changed", () => {
  const changes: unknown[] = [
    { title: "Late payers" }, { rules: { ask: { money: "always" } } }, { rules: { hide: null } }, { tools: { chase: null } }, { tools: { chase: { use: "Writes to them", steps: { tell: { with: { text: "Hello" } } } } } },
    { tools: { more: { name: "more", use: "x", input: {}, steps: [] } } }, { tools: [...b.tools].reverse() }, { starts: [{ on: "schedule", cron: "0 9 * * 1", zone: "Europe/London", do: "Look" }] }, { platforms: { chat: { scopes: ["a", "b"] } }, tests: [] },
  ];
  for (const c of changes) { const now = patched(b, c); assert.deepEqual(patched(b, between(b, now)), now, JSON.stringify(c)); }
  assert.deepEqual(between(b, patched(b, { tools: { chase: { use: "New" } } })), { tools: { chase: { use: "New" } } });
  assert.deepEqual(between(b, b), {});
});
test("two changes touch only where both changed the same place to something else", () => {
  assert.deepEqual(overlap({ title: "A" }, { job: "B" }), []);
  assert.deepEqual(overlap({ title: "A" }, { title: "B" }), ["title"]);
  assert.deepEqual(overlap({ title: "A" }, { title: "A" }), []);
  assert.deepEqual(overlap({ tools: { chase: { use: "x" } } }, { tools: { chase: null } }), ["tools.chase"]);
  assert.deepEqual(overlap({ tools: { chase: { use: "x" } } }, { tools: { find_overdue: { use: "y" } } }), []);
  assert.deepEqual(overlap({ tools: { chase: { use: "x" } } }, { tools: [] }), ["tools"]);
  assert.deepEqual(placesOf({ a: { b: 1, c: null }, d: [1] }), ["a.b", "a.c", "d"]);
});
test("a change is said in words", () => {
  assert.deepEqual(inWords(b, patched(b, { title: "Late payers", rules: { ask: { send: "never", money: "always" } }, tools: { chase: null } })), ["title: Late payers, was Invoice chaser", 'tool "chase" taken out', "rules, ask, send: never, was always", "rules, ask, money: always"]);
});

test("a save over a newer change is refused, and carries both", () => {
  const first = makeAgent(root, "invoice-chaser", b).sheet.revision;
  const now = patchAgent(root, "invoice-chaser", { rules: { ask: { send: "never" } } }, first, { by: "page" }).agent.sheet.revision;
  const text = readFileSync(join(root, "agents/invoice-chaser/agent.yaml"), "utf8");

  const apart = refused(() => patchAgent(root, "invoice-chaser", { title: "Late payers" }, first)).clash;
  assert.deepEqual([apart.sent, apart.now, apart.both], [first, now, []]);
  assert.deepEqual(apart.yours.says, ["title: Late payers, was Invoice chaser"]);
  assert.ok(apart.theirs!.says.includes("rules, ask, send: never, was always")); assert.equal(apart.theirs!.by, "page");
  assert.equal(readFileSync(join(root, "agents/invoice-chaser/agent.yaml"), "utf8"), text, "nothing was written");
  // Neither touches the other, so the same again with the new revision keeps both.
  const both = patchAgent(root, "invoice-chaser", { title: "Late payers" }, apart.now).agent.sheet.blueprint;
  assert.deepEqual([both.title, both.rules.ask.send], ["Late payers", "never"]);

  const same = refused(() => patchAgent(root, "invoice-chaser", { title: "Chaser" }, first));
  assert.deepEqual(same.clash.both, ["title"]); assert.match(same.message, /in the same place: title/);
});
test("a change made by hand in the file is told from the copy the page has", () => {
  const was = openAgent(root, "invoice-chaser"), file = join(root, "agents/invoice-chaser/agent.yaml");
  patchAgent(root, "invoice-chaser", {}, was.sheet.revision);
  writeFileSync(file, readFileSync(file, "utf8").replace("title: Late payers", "title: By hand"));
  const clash = refused(() => patchAgent(root, "invoice-chaser", { title: "By page" }, was.sheet.revision)).clash;
  assert.deepEqual([clash.theirs!.by, clash.theirs!.says], ["file", ["title: By hand, was Late payers"]]);
});
test("a copy that is not kept here is refused too, with what is known", () => {
  const { clash } = refused(() => patchAgent(root, "invoice-chaser", { title: "x" }, "0000000000"));
  assert.equal(clash.theirs, undefined); assert.deepEqual(clash.both, ["title"]);
  assert.deepEqual(clashOf({ sent: "a", now: "b", base: { set: { x: 1 } }, stands: { set: { x: 2 } }, patch: { set: { y: 3 } } }).both, []);
});
test("who put a part in goes in with it: a person, or a coding agent and its reason", () => {
  const { guide } = patchAgent(root, "invoice-chaser", { rules: { ask: { create: "always" } } }, undefined, { by: "coding agent", why: "It may make invoices" }).agent.sheet.blueprint;
  assert.equal(guide!["rules.ask.create"]!.by, "agent"); assert.equal(guide!["rules.ask.create"]!.why, "It may make invoices");
  assert.equal(patchAgent(root, "invoice-chaser", { rules: { ask: { create: "never" } } }, undefined, { by: "page" }).agent.sheet.blueprint.guide!["rules.ask.create"]!.by, "person");
});
test("copies are kept once each, and git passes over them", () => {
  const all = shelfOfCopies(root, "agents", "invoice-chaser").all<{ title: string }>();
  assert.ok(all.length >= 5); assert.ok(all.every((k, i) => i === 0 || k.revision !== all[i - 1]!.revision));
  assert.equal(readFileSync(join(root, "agents/.versions/.gitignore"), "utf8"), "*\n");
  assert.throws(() => shelfOfCopies(root, "agents", "../x"), /cannot be a name/);
});
