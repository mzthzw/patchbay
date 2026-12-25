import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { agentsIn, folderAt, inspectAgent, makeAgent, openAgent, patchAgent, Stale } from "../../src/blueprint/agents.ts";
import { change, read, write } from "../../src/blueprint/file.ts";
import { CHASER, shelf } from "../help/ledger.ts";

const root = mkdtempSync(join(tmpdir(), "patchbay-file-"));
after(() => rmSync(root, { recursive: true, force: true }));
const main = (patch: unknown) => change(CHASER, patch)["agent.yaml"]!;
/** Lines that differ, as [before, after]. */
const differ = (a: string, b: string) => { const x = a.split("\n"), y = b.split("\n"); return { gone: x.filter((l) => !y.includes(l)), new: y.filter((l) => !x.includes(l)) }; };

test("a change touches its own line and leaves notes, order and layout alone", () => {
  const d = differ(CHASER, main({ tools: { find_overdue: { use: "Lists what is late" } } }));
  assert.deepEqual(d, { gone: ["    use: Finds overdue invoices, with who owes what and since when"], new: ["    use: Lists what is late"] });
  assert.deepEqual(differ(CHASER, main({ tools: { chase: null } })).new, []);
  assert.deepEqual(differ(CHASER, main({ rules: { approver: "person" } })).new, ["  approver: person"]);
});
test("nothing to change changes no file", () => assert.deepEqual(change(CHASER, { title: "Invoice chaser" }), {}));
test("a named list is patched by name: one changed, one dropped, one added", () => {
  const b = read(main({ tools: { chase: null, find_overdue: { ask: "always" }, extra: { name: "extra", use: "x", input: {}, steps: [] } } })).blueprint;
  assert.deepEqual(b.tools.map((t) => [t.name, t.ask]), [["find_overdue", "always"], ["extra", undefined]]);
});
test("a new part goes where the schema has it", () => {
  const keys = Object.keys(read(main({ memory: [{ about: "person", keep: "x", days: 3 }] })).blueprint);
  assert.ok(keys.indexOf("memory") > keys.indexOf("tools") && keys.indexOf("memory") < keys.indexOf("rules"));
});
test("a value over several lines stays readable", () => assert.match(main({ instructions: "One.\nTwo.\n" }), /instructions: \|\n {2}One\.\n {2}Two\./));
test("broken YAML says where, and is not written over", () => {
  const bad = CHASER.replace("title: Invoice chaser", "title: [Invoice chaser");
  assert.ok(read(bad).faults[0]!.line >= 3); assert.throws(() => change(bad, { title: "x" }), /cannot be read/);
});
test("a name such as __proto__ in a patch does nothing", () => { change(CHASER, JSON.parse('{"__proto__":{"bad":1},"title":"x"}')); assert.equal(({} as any).bad, undefined); });
test("what is written from nothing reads back the same", () => { const b = read(CHASER).blueprint; assert.deepEqual(read(write(b)).blueprint, b); });

const SPLIT = { "agent.yaml": CHASER.replace(/instructions: \|\n(?: {2}.*\n)+/, "instructions: { file: instructions.md }\n").replace(/ {2}- name: chase\n(?: {4}.*\n)+/, "  - { file: tools/chase.yaml }\n"), "instructions.md": "Look for overdue invoices.\n", "tools/chase.yaml": "# Tells people\nname: chase\nuse: Tells the channel that an invoice is late\ninput: { invoice: { type: text, about: Its id, required: true } }\nsteps:\n  - { id: get, call: ledger.invoices.get, with: { invoiceId: input.invoce } }\n" };
const folder = { read: (p: string) => (SPLIT as Record<string, string>)[p] };
test("a split agent is read as one, and each place knows its file", () => {
  const s = read(folder);
  assert.deepEqual(s.faults, []); assert.deepEqual(s.blueprint.tools.map((t) => t.name), ["find_overdue", "chase"]); assert.match(s.blueprint.instructions, /^Look/);
  assert.deepEqual(s.where(["tools", "chase", "steps", "get"]), { file: "tools/chase.yaml", line: 6 }); assert.equal(s.where(["tools", "find_overdue"]).file, undefined);
});
test("a change to a split agent goes to the file it came from", () => {
  const out = change(folder, { tools: { chase: { use: "Says so" } }, instructions: "New words.\n" });
  assert.deepEqual(Object.keys(out).sort(), ["instructions.md", "tools/chase.yaml"]); assert.match(out["tools/chase.yaml"]!, /^# Tells people\nname: chase\nuse: Says so/);
  const gone = change(folder, { tools: { chase: null } }); assert.equal(gone["tools/chase.yaml"], null); assert.doesNotMatch(gone["agent.yaml"]!, /chase\.yaml/);
  assert.match(change(folder, { tools: { more: { name: "more", use: "x", input: {}, steps: [] } } })["agent.yaml"]!, /file: tools\/chase\.yaml \}\n {2}- name: more/);
});
test("a file outside the folder is never read", () => {
  for (const f of ["../secret.yaml", "/etc/hosts", "~/x.yaml", ".env", "tools/../../x"]) assert.match(read({ read: (p) => (p === "agent.yaml" ? `tools:\n  - { file: "${f}" }\n` : "name: got_out") }).faults[0]!.says, /own folder/);
});

test("agents on disk: made, checked, changed, and not written over by an older copy", () => {
  makeAgent(root, "invoice-chaser", read(CHASER).blueprint);
  assert.deepEqual(agentsIn(root), ["invoice-chaser"]); assert.deepEqual(inspectAgent(root, "invoice-chaser", shelf()).problems, []);
  const was = openAgent(root, "invoice-chaser").sheet.revision, { agent, changed } = patchAgent(root, "invoice-chaser", { title: "Chaser" }, was);
  assert.deepEqual(changed, ["agent.yaml"]); assert.notEqual(agent.sheet.revision, was);
  assert.throws(() => patchAgent(root, "invoice-chaser", { title: "Late" }, was), Stale); assert.throws(() => patchAgent(root, "invoice-chaser", { title: "Late" }, "latest"), /"latest" is not a revision of invoice-chaser/);
  assert.throws(() => patchAgent(root, "invoice-chaser", { name: "other" }), /named by its folder/);
  assert.throws(() => openAgent(root, "invoice-chasr"), /nearest: invoice-chaser/); assert.throws(() => openAgent(root, "../x"), /cannot be an agent's name/);
});
test("a link that leads out of the folder is refused", () => {
  const out = join(root, "outside"), dir = join(root, "agents", "linked"); mkdirSync(out); mkdirSync(dir, { recursive: true }); writeFileSync(join(out, "a.yaml"), "secret: 1"); symlinkSync(out, join(dir, "tools"));
  const f = folderAt(dir); assert.throws(() => f.read("tools/a.yaml"), /leads outside/); assert.throws(() => f.write({ "tools/b.yaml": "x" }), /leads outside/); assert.equal(readFileSync(join(out, "a.yaml"), "utf8"), "secret: 1");
});

// ---- anchors, and files laid out in another way than ours

const SHARED = `patchbay: 1
name:   shared
title: "Shared"   # as they call it
job: >-
  Reads bills
  and files them.
settings:
  team: { about: Who hears, value: "#bills" }
  box:  { about: Where they land, value: Bills }
tests:
  - name: one
    given: &bill
      xero.Invoice: [ { id: a1,   amount: 40 } ]   # the small one
    say: [
      File it,
    ]
  - name: two
    given: *bill
    say: [File it]
  - name: three
    given: *bill
    say: [File it twice]
`;
const shared = (patch: unknown) => { const said: string[] = [], out = change(SHARED, patch, said)["agent.yaml"]!; return { out, said, d: differ(SHARED, out), now: read(out).blueprint as any }; };

test("a change leaves anchors, and lines laid out in another way than ours, as they were typed", () => {
  const two = shared({ settings: { team: { value: "#paid" }, box: { value: "Paid" } } });
  assert.deepEqual(two.d, { gone: ['  team: { about: Who hears, value: "#bills" }', "  box:  { about: Where they land, value: Bills }"], new: ['  team: { about: Who hears, value: "#paid" }', "  box: { about: Where they land, value: Paid }"] }); assert.deepEqual(two.said, []);
});

test("a set on one line that holds a text of several lines stays on its line", () => {
  const was = 'patchbay: 1\nname: one\ntests:\n  - name: a\n    given: { Deal: [ { id: d1, note: "First\\nsecond line of a longer text than forty letters", owner: u1 } ] }\n';
  assert.deepEqual(differ(was, change(was, { tests: { a: { given: { Deal: [{ id: "d1", note: "First\nsecond line of a longer text than forty letters", owner: "u2" }] } } } })["agent.yaml"]!).new, ['    given: { Deal: [ { id: d1, note: "First\\nsecond line of a longer text than forty letters", owner: u2 } ] }']);
});

test("a value that others share is changed only where it was meant, and that is said", () => {
  const big = { given: { "xero.Invoice": [{ id: "a1", amount: 9000 }] } }, small = [{ id: "a1", amount: 40 }];
  const last = shared({ tests: { three: big } });
  assert.deepEqual(last.now.tests.map((t: any) => t.given["xero.Invoice"][0].amount), [40, 40, 9000]); assert.match(last.said.join(), /\*bill stood for what is written elsewhere too/); assert.ok(last.d.gone.length <= 1, last.d.gone.join("\n"));
  const first = shared({ tests: { one: big } });
  assert.deepEqual(first.now.tests.map((t: any) => t.given["xero.Invoice"][0].amount), [9000, 40, 40]); assert.match(first.said.join(), /&bill was changed only where it was meant/);
  assert.equal(first.out.match(/&bill/g)?.length, 1); assert.equal(first.out.match(/\*bill/g)?.length, 1);
  const none = shared({ tests: { one: null } }); assert.deepEqual(none.now.tests.map((t: any) => t.given["xero.Invoice"]), [small, small]);
});
