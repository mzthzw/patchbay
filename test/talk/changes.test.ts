import assert from "node:assert/strict";
import { utimesSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { recorder, rowsOf, undoSet, undoable } from "../../src/talk/changes.ts";
import { logAt } from "../../src/talk/log.ts";
import type { EntryOf } from "../../src/talk/types.ts";
import { blueprint, change, clear, repo, withAgent } from "./help.ts";
after(clear);
const setUp = () => { const root = withAgent(repo()), log = logAt(root), r = recorder(root, log, () => "m_1"); return { root, log, r }; };

test("a change is a row with the part, what it was and what it is", () => {
  const { root, r } = setUp();
  change(root, { rules: { ask: { send: "never" } } }, "chat", "They said reminders need no yes"); const [e] = r.look();
  assert.equal(e!.set, "m_1"); assert.equal(e!.by, "agent"); assert.equal(e!.why, "They said reminders need no yes");
  assert.equal(e!.rows.length, 1, JSON.stringify(e!.rows)); assert.equal(e!.rows[0]!.part, "rules.ask.send"); assert.equal(e!.rows[0]!.was, "asks first"); assert.equal(e!.rows[0]!.now, "goes ahead");
  assert.equal(e!.rows[0]!.says, "Sending");
});
test("a tool that is added is one row, and one that changes is a row for each value", () => {
  const { root, r } = setUp();
  change(root, { tools: { list_customers: { name: "list_customers", use: "Lists customers", input: {}, steps: [{ id: "all", call: "ledger.customers.list" }] } } }); let [e] = r.look();
  assert.deepEqual(e!.rows.filter((x) => x.part === "tools.list_customers").length, 1, JSON.stringify(e!.rows)); assert.equal(e!.rows.find((x) => x.part === "tools.list_customers")!.platform, "ledger");
  change(root, { tools: { list_customers: { use: "Lists all customers" } } }); [e] = r.look();
  assert.equal(e!.rows.length, 1); assert.equal(e!.rows[0]!.was, "Lists customers"); assert.equal(e!.rows[0]!.now, "Lists all customers");
});
test("what a person did is not put down as the chat's, and nothing is put down twice", () => {
  const { root, log, r } = setUp();
  change(root, { title: "Late invoices" }, "page"); change(root, { title: "Later invoices" }, "terminal"); assert.equal(r.look().length, 0);
  change(root, { job: "Chases late ones" }); assert.equal(r.look().length, 1); assert.equal(r.look().length, 0);
  assert.equal(recorder(root, log, () => "m_1").look().length, 0);
  assert.equal(log.all().filter((e) => e.type === "changed").length, 1);
});
test("one undo takes back all that one message did, with who had put it there", () => {
  const { root, log, r } = setUp(), was = structuredClone(blueprint(root)); 
  change(root, { rules: { ask: { send: "never" } } }); change(root, { tools: { find_overdue: { use: "x" }, chase: null } }); change(root, { rules: { ask: { send: "money" } }, title: "Other" }); r.look();
  assert.equal(undoable(log.all(), "m_1"), true); undoSet(root, log, "m_1");
  const now = blueprint(root); assert.deepEqual({ ...now, guide: undefined }, { ...was, guide: undefined }); assert.deepEqual(now.guide ?? {}, was.guide ?? {});
  assert.equal(undoable(log.all(), "m_1"), false); assert.throws(() => undoSet(root, log, "m_1"), /taken back already/); assert.equal(r.look().length, 0);
});
test("undo keeps what a person changed elsewhere, and leaves all as it is where they changed the same", () => {
  const { root, log, r } = setUp();
  change(root, { rules: { ask: { send: "never" } }, title: "Other" }); r.look(); change(root, { job: "Mine" }, "page"); undoSet(root, log, "m_1");
  assert.equal(blueprint(root).job, "Mine"); assert.equal(blueprint(root).rules.ask.send, "always"); assert.equal(blueprint(root).title, "Invoice chaser");
  const b = setUp(); change(b.root, { rules: { ask: { send: "never" } }, title: "Other" }); b.r.look(); change(b.root, { title: "Mine" }, "page");
  assert.throws(() => undoSet(b.root, b.log, "m_1"), /changed since/); assert.equal(blueprint(b.root).rules.ask.send, "never"); assert.equal(blueprint(b.root).title, "Mine");
});
test("a change made while nobody looked is found from the list", () => {
  const { root, log, r } = setUp(); change(root, { title: "A" }); r.look(); change(root, { title: "B" }); change(root, { title: "C" });
  const e = recorder(root, log, () => undefined).look() as EntryOf<"changed">[]; assert.deepEqual(e.map((x) => x.rows[0]!.now), ["B", "C"]); assert.ok(e[0]!.set.startsWith("own_"));
});
test("no rows for the marks alone", () => { const { root } = setUp(), b = blueprint(root); assert.deepEqual(rowsOf(b, { ...b, guide: { title: { by: "agent" } } }), []); });

test("a start that changes is said in days and times, without those that stayed", () => {
  const { root } = setUp(), b = blueprint(root), at = (cron: string) => ({ ...b, starts: [{ on: "schedule" as const, cron, zone: "Europe/London", do: "List what is overdue" }, { on: "message" as const }] });
  assert.deepEqual(rowsOf(at("30 8 * * 1-5"), at("30 8 * * 1")), [{ part: "starts", at: "starts", says: "What sets it going", was: "Weekdays at 08:30", now: "Mondays at 08:30" }]);
});
test("agents that stay as they are are not read again, and one that is written is seen, whichever file it was", () => {
  const { root, r } = setUp(); r.look(); const t = performance.now(); for (let i = 0; i < 200; i++) assert.deepEqual(r.look(), []); const each = (performance.now() - t) / 200;
  assert.ok(each < 5, `${each} ms a look`); change(root, { tools: { find_overdue: { use: "Oldest first" } } }, "chat"); assert.equal(r.look().length, 1); utimesSync(join(root, "agents/invoice-chaser/agent.yaml"), 1, 1); assert.deepEqual(r.look(), []);
});
