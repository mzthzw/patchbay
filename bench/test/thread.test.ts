import assert from "node:assert/strict";
import { test } from "node:test";
import type { RunStep, Waiting } from "../../src/runtime/run.ts";
import { blocks, thread, withStep, type Going } from "../src/lib/thread.ts";

const at = "2026-12-24T09:00:00.000Z", mail = { to: "marta.quennell@pellwick.example", subject: "Invoice INV-2041", body: "Hello Marta,\n\nINV-2041 is late." };
const wire = { Message: { subject: mail.subject, body: { content: mail.body } } };
const steps = (answer: "waiting" | "yes" | "no"): RunStep[] => [
  { id: "s1", at, kind: "person", says: "Remind Pellwick Studios", as: "Maren Holt" }, { id: "s2", at, kind: "think", state: "done", says: "a model" },
  { id: "s3", at, kind: "tool", tool: "find_overdue", state: "done", send: {} }, { id: "s4", at, kind: "call", in: "s3", call: "xero.accounting.invoices.list", platform: "xero", effect: "read", state: "done", send: {}, got: { Invoices: [] }, status: 200, ms: 0 },
  { id: "s5", at, kind: "tool", tool: "send_reminder", state: answer === "waiting" ? "asking" : answer === "yes" ? "done" : "refused", send: mail, asked: { who: "Maren Holt", answer, ...(answer === "waiting" ? {} : { by: "Maren Holt" }) } },
  ...(answer === "waiting" ? [] : [{ id: "s6", at, kind: "yes", says: `Maren Holt said ${answer}` } as RunStep]),
  ...(answer === "yes" ? [{ id: "s7", at, kind: "call", in: "s5", call: "microsoft-graph.me.send-mail", platform: "microsoft-graph", effect: "send", state: "done", send: wire, status: 202 } as RunStep, { id: "s8", at, kind: "agent", says: "Sent." } as RunStep] : []),
];
const run = (s: RunStep[], id = "r1"): Going => ({ id, on: "practice", steps: s });
const waits: Waiting = { kind: "yes", id: "w1", agent: "a", title: "A", run: "r1", since: at, asker: "Maren Holt", who: "Maren Holt", says: "Send reminder: Me user action", writes: [{ call: "microsoft-graph.me.send-mail", title: "Send reminder", platform: "microsoft-graph", effect: "send", send: wire }], because: [], on: "practice" };

test("a question shows what the action was given, not what goes over the wire, and can be answered", () => {
  const all = thread([run(steps("waiting"))], [waits]); assert.deepEqual(all.map((x) => x.kind), ["said", "call", "ask"]);
  const a = all[2]!; assert.ok(a.kind === "ask"); assert.equal(a.title, "Send reminder"); assert.equal(a.platform, "microsoft-graph"); assert.equal(a.waits?.id, "w1"); assert.equal(a.answer, undefined);
  assert.deepEqual(a.writes[0]!.letter, { facts: [{ name: "To", is: mail.to }, { name: "Subject", is: mail.subject }], words: mail.body });
});
test("once answered yes the question stays, and the call stands under it", () => {
  const all = thread([run(steps("yes"))]); assert.deepEqual(all.map((x) => x.kind), ["said", "call", "ask", "call", "said"]);
  assert.ok(all[2]!.kind === "ask" && all[2]!.answer === "yes" && all[2]!.by === "Maren Holt" && !all[2]!.waits);
});
test("a no leaves the question and no call", () => { const all = thread([run(steps("no"))]); assert.deepEqual(all.map((x) => x.kind), ["said", "call", "ask"]); assert.ok(all[2]!.kind === "ask" && all[2]!.answer === "no"); });
test("a step of a flow that asks stands at the end with its own words", () => {
  const all = thread([run([])], [{ ...waits, says: "Pay the three bills", flow: { id: "f", run: "x", step: "pay" }, writes: [waits.writes[0]!, waits.writes[0]!] }]); assert.equal(all.length, 1); assert.ok(all[0]!.kind === "ask" && all[0]!.title === "Pay the three bills." && all[0]!.writes.length === 2);
});
test("two runs that number their steps alike do not share an id, and calls in a row stand together", () => {
  const all = thread([run(steps("yes")), run(steps("yes"), "r2")]); assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  const twice = blocks(thread([run([steps("yes")[3]!, { ...steps("yes")[3]!, id: "s9" }])])); assert.equal(twice.length, 1); assert.ok("calls" in twice[0]! && twice[0].calls.length === 2);
});
test("what is being written stands last, and goes when it is said", () => {
  assert.ok(thread([run(steps("no"))], [], { saying: "Not se" }).at(-1)!.id === "saying"); assert.ok(thread([run(steps("yes"))], [], { saying: "Sent." }).at(-1)!.id !== "saying");
});
test("something not allowed is said, and a changed step takes its own place", () => {
  const all = thread([run([{ id: "s1", at, kind: "tool", tool: "void_invoice", state: "refused", says: "the rules say no" }])]); assert.deepEqual(all, [{ kind: "note", id: "r1.s1", bad: true, text: "The rules say no." }]);
  const s = steps("waiting"); assert.deepEqual(withStep(s, s[1]!), s); assert.equal(withStep(s, { ...s[0]!, id: "new" }).length, s.length + 1);
});
test("an amount counted in pence is shown as people write it", () => {
  const steps_: RunStep[] = [{ id: "s1", at, kind: "tool", tool: "make_payment_link", state: "asking", send: { invoice: "INV-2041", pence: 418000 }, asked: { who: "Maren Holt", answer: "waiting" } }];
  const all = thread([run(steps_)], [{ ...waits, writes: [{ call: "stripe.payment-links.create", title: "Make a link", platform: "stripe", effect: "money", send: { line_items: [{ price_data: { unit_amount: 418000 } }] }, coins: { "line_items.0.price_data.unit_amount": "4,180.00 GBP" } }] }]);
  assert.ok(all[0]!.kind === "ask"); assert.deepEqual(all[0]!.writes[0]!.letter.facts, [{ name: "Invoice", is: "INV-2041" }, { name: "Amount", is: "£4,180" }]);
});
