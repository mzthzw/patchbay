// The flows in flows/, run whole on a stand-in clock and stand-in platforms.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Catalogue } from "../../src/catalogue/index.ts";
import { checkFlows } from "../../src/flows/commands.ts";
import { flowsIn } from "../../src/flows/file.ts";
import type { Flow } from "../../src/flows/index.ts";
import type { Person } from "../../src/runtime/ports.ts";
import { ada, Bed, ben } from "./bed.ts";

const catalogue = new Catalogue(), all = flowsIn(process.cwd()), named = (id: string): Flow => all.find((f) => f.name === id)!.flow, trial = (id: string) => JSON.parse(readFileSync(`flows/tries/${id}.json`, "utf8"));
const someone = (id: string, ...groups: string[]): Person => ({ id, name: id, email: `${id}@northwick.example`, groups });
const wes = someone("wes", "warehouse"), bea = someone("bea", "buyers"), mia = someone("mia", "managers"), des = someone("des", "front desk"), pip = someone("pip", "people");
function set(id: string, change: (r: Record<string, any>) => void = () => {}): Bed {
  const t = trial(id), bed = new Bed(named(id), t.from); change(t.records);
  for (const [k, v] of Object.entries(t.records)) bed.replies[k] = () => structuredClone(v);
  bed.more = { effect: (s) => ("call" in s ? catalogue.get(s.call)?.effect ?? "send" : "read") }; bed.keeper = bed.open(); return bed;
}
const writes = (b: Bed) => b.sent.filter((s) => (catalogue.get(s.call)?.effect ?? "send") !== "read").map((s) => `${s.at.slice(0, 16)} ${s.call.split(".").slice(-2).join(".")}`);

test("the examples have nothing against them, and every call in them is in the catalogue with those fields", () => {
  assert.deepEqual(checkFlows(all, all, { catalogue }).filter((f) => f.level === "stop"), []);
});

const bill = trial("supplier-bill").input;
test("supplier bill: matched, two approve, paid the working day before it is due", async () => {
  const b = set("supplier-bill"), run = await b.keeper.start("supplier-bill", bill, { start: "event" }), yes = (step: string, person: Person) => b.keeper.answer(run.id, step, { person, yes: true });
  assert.equal((await b.keeper.start("supplier-bill", bill, { start: "message" })).id, run.id, "the same bill joins the run it has");
  await yes("goods", wes); await yes("two", ada);
  await assert.rejects(yes("two", ada), "one person is not two"); await yes("two", ben);
  assert.deepEqual(writes(b), ["2026-03-26T10:00 invoices.update"]);
  await b.to("2026-04-23T07:59:00Z"); assert.equal(writes(b).length, 1);
  await b.to("2026-04-23T12:00:00Z"); assert.match(writes(b)[1]!, /^2026-04-2\d.* payments.create-put$/); assert.equal(writes(b)[1]!.slice(0, 10), "2026-04-23");
  assert.equal((await yes("left", ada)).state, "done");
});
test("supplier bill: a small one takes one approval, and Easter does not count", async () => {
  const b = set("supplier-bill", (r) => { r["xero.accounting.invoices.get"].Invoices[0].Total = 900; r["xero.accounting.purchase-orders.get-by-purchase-order-number"].PurchaseOrders[0].Total = 900; });
  const run = await b.keeper.start("supplier-bill", bill, { start: "event" }); await b.keeper.answer(run.id, "goods", { person: wes, yes: true });
  assert.deepEqual((await b.keeper.get(run.id))!.at, ["one"]);
  // Asked on Thursday 26 March: five working days on is Thursday 2 April.
  await b.to("2026-04-01T09:00:00Z"); assert.ok(!b.asked.some((a) => JSON.stringify(a.who).includes("directors")));
  await b.to("2026-04-07T09:00:00Z"); assert.ok(b.asked.some((a) => JSON.stringify(a.who).includes("directors")), "a director is asked as well");
  assert.notEqual((await b.keeper.answer(run.id, "one", { person: ben, yes: true })).state, "stuck");
});
test("supplier bill: the goods are chased three times, then finance decides", async () => {
  const b = set("supplier-bill"), run = await b.keeper.start("supplier-bill", bill, { start: "event" });
  await b.to("2026-04-13T12:00:00Z");
  assert.equal(b.asked.filter((a) => a.step.startsWith("goods")).length, 4, "asked once and reminded three times");
  assert.deepEqual((await b.keeper.get(run.id))!.at, ["missing"]);
  const over = await b.keeper.answer(run.id, "missing", { person: ada, yes: false }); assert.equal(over.state, "stopped"); assert.match(over.says!, /HG-2207 did not come/); assert.deepEqual(writes(b), []);
});
test("supplier bill: one that differs, or names no order, goes to the buyer first", async () => {
  for (const change of [(r: any) => { r["xero.accounting.invoices.get"].Invoices[0].Total = 8000; }, (r: any) => { delete r["xero.accounting.invoices.get"].Invoices[0].Reference; }]) {
    const b = set("supplier-bill", change), run = await b.keeper.start("supplier-bill", bill, { start: "event" });
    assert.deepEqual(run.at, ["explain"], run.says); assert.match(b.asked[0]!.say, /the order says (7420|nothing)/);
    await assert.rejects(b.keeper.answer(run.id, "explain", { person: bea, yes: true }), "it wants the reason");
    assert.deepEqual((await b.keeper.answer(run.id, "explain", { person: bea, yes: true, form: { why: "Carriage was added" } })).at, ["goods"]);
  }
});
test("supplier bill: a payment that bounced is taken back once, and finance hears", async () => {
  const b = set("supplier-bill"), run = await b.keeper.start("supplier-bill", bill, { start: "event" });
  await b.keeper.answer(run.id, "goods", { person: wes, yes: true }); await b.keeper.answer(run.id, "two", { person: ada, yes: true }); await b.keeper.answer(run.id, "two", { person: ben, yes: true });
  await b.to("2026-04-23T12:00:00Z");
  const over = await b.keeper.answer(run.id, "left", { person: ada, yes: false }); assert.equal(over.state, "stuck");
  assert.deepEqual(b.sent.filter((s) => /payments/.test(s.call)).map((s) => s.call.split(".").at(-1)), ["create-put", "delete"]);
  assert.deepEqual(b.sent.at(-1)!.with, { PaymentID: "7d0e5a11-0000-4000-8000-000000000007", Status: "DELETED" }); assert.ok(b.heard.some((h) => /stuck/.test(h.say)));
});

const starter = trial("new-starter").input;
test("new starter: four platforms over a month, across the clock change, in a moment", async () => {
  const b = set("new-starter"), run = await b.keeper.start("new-starter", starter, { start: "event" });
  await b.keeper.answer(run.id, "access", { person: mia, yes: true, form: { channel: "C0RIDING", licence: "E3" } });
  await b.to("2026-03-24T12:00:00Z"); await b.keeper.answer(run.id, "handed", { person: des, yes: true, form: { serial: "NW-55120" } });
  await b.to("2026-04-08T12:00:00Z"); const over = await b.keeper.answer(run.id, "how", { person: mia, yes: true, form: {} });
  assert.equal(over.state, "done", over.says);
  // Eight in the morning in London is 07:00Z the day after the clocks went forward.
  assert.deepEqual(writes(b), ["2026-03-09T10:00 issue.create", "2026-03-23T09:00 users.create", "2026-03-23T09:00 users.assign-license", "2026-03-30T07:00 users.update", "2026-03-30T07:00 chat.post-message", "2026-04-08T12:00 issue.update"]);
  assert.equal(b.sent.find((s) => /users.update/.test(s.call))!.with["user-id"], "5f0c1e22-0000-4000-8000-000000000001");
  assert.equal(new Set(b.sent.map((s) => s.key)).size, b.sent.length);
  assert.equal((await b.keeper.held(`laptop for ${starter.worker}`)).links.length, 1);
});
test("new starter: when the first day moves, what was arranged is moved and the rest waits for the new day", async () => {
  const b = set("new-starter"), run = await b.keeper.start("new-starter", starter, { start: "event" });
  await b.keeper.answer(run.id, "access", { person: mia, yes: true, form: { channel: "C0RIDING", licence: "E3" } });
  await b.to("2026-03-24T12:00:00Z"); await b.keeper.answer(run.id, "handed", { person: des, yes: true, form: { serial: "NW-55120" } });
  await b.keeper.date(run.id, "start", "2026-04-13", pip);
  assert.deepEqual(b.sent.slice(-2).map((s) => [s.call.split(".").slice(-2).join("."), s.with]), [["issue.update", { issueIdOrKey: "IT-42", fields: { duedate: "2026-04-13" } }], ["users.update", { "user-id": "5f0c1e22-0000-4000-8000-000000000001", employeeHireDate: "2026-04-13T00:00:00Z" }]]);
  await b.to("2026-04-12T12:00:00Z"); assert.ok(!b.calls().includes("slack.chat.post-message"));
  await b.to("2026-04-13T07:00:00Z"); assert.ok(b.calls().includes("slack.chat.post-message"));
});
test("new starter: ten days are counted, IT is warned and people hear when they run out", async () => {
  const b = set("new-starter"), run = await b.keeper.start("new-starter", starter, { start: "event" });
  await b.keeper.answer(run.id, "access", { person: mia, yes: true, form: { channel: "C0RIDING", licence: "E3" } });
  await b.to("2026-03-30T12:00:00Z");
  assert.ok(b.heard.some((h) => JSON.stringify(h.who).includes('"it"'))); assert.ok(b.heard.some((h) => JSON.stringify(h.who).includes('"people"')));
  assert.equal((await b.keeper.get(run.id))!.state, "waiting", "it goes on all the same");
});
