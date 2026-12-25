// The same number is another amount on another platform: with the catalogue's own calls, on the question in Try and on the Front end preview.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { coinsOf } from "../../src/basic/coins.ts";
import type { Known } from "../../src/basic/types.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { Operation } from "../../src/catalogue/types.ts";
import type { RunStep, Waiting } from "../../src/runtime/run.ts";
import { chaser } from "../dev/session.ts";
import { coinsBy } from "../src/lib/amounts.ts";
import { exchange } from "../src/lib/exchange.ts";
import { thread } from "../src/lib/thread.ts";

const shelf = shelfAt(fileURLToPath(new URL("../../", import.meta.url))), mute = "tallybrook.payments.create";
// One whose description says nothing of how it counts.
const silent = { ...shelf.get("stripe.payment-intents.create")!, id: mute, body: { type: "object", fields: { amount: { type: "integer", note: "Amount to take" }, currency: { type: "string" } } } } as unknown as Operation; delete (silent as { money?: unknown }).money;
const get = (id: string) => id === mute ? silent : shelf.get(id), k: Known = { call: (id) => { const o = get(id); return o && { id: o.id, title: o.title, record: o.record, effect: o.effect }; }, coins: (id, sent, use) => { const o = get(id); return o ? coinsOf(o, sent, use) : {}; }, platform: () => undefined };
const agent = (call: string, sends: Record<string, unknown>, given: Record<string, unknown>, money?: "whole" | "smallest"): Blueprint => ({ ...structuredClone(chaser), platforms: [{ id: call.split(".")[0]!, ...(money ? { money } : {}) }], tools: [{ name: "take_payment", about: "Take a payment", use: "Take a payment.", input: {}, ask: "always", steps: [{ id: "it", call, with: sends }] }], tests: [{ name: "pays", say: ["Pay it"], script: [{ use: "take_payment", with: given }, { say: "Paid." }], then: [] }] }) as unknown as Blueprint;
/** The amount as the preview, a question that waits and a question already answered show it. */
function shown(call: string, sends: Record<string, unknown>, sent: Record<string, unknown>, given: Record<string, unknown>, money?: "whole" | "smallest"): string[] {
  const b = agent(call, sends, given, money), at = "2026-12-24T09:00:00.000Z", platform = call.split(".")[0]!, coins = coinsBy(b, k);
  const steps = (answer: "waiting" | "yes"): RunStep[] => [{ id: "s1", at, kind: "tool", tool: "take_payment", state: answer === "yes" ? "done" : "asking", send: given, asked: { who: "Maren Holt", answer } }, ...(answer === "yes" ? [{ id: "s2", at, kind: "call", in: "s1", call, platform, effect: "money", state: "done", send: sent } as RunStep] : [])];
  const waits: Waiting = { kind: "yes", id: "w1", agent: "a", title: "A", run: "r1", since: at, asker: "Maren Holt", who: "Maren Holt", says: "Take payment", writes: [{ call, title: "Take payment", platform, effect: "money", send: sent }], because: [], on: "practice" };
  const cards = [thread([{ id: "r1", on: "practice", steps: steps("waiting") }], [waits], { coins }), thread([{ id: "r1", on: "practice", steps: steps("yes") }], [], { coins })].map((all) => { const a = all.find((x) => x.kind === "ask"); assert.ok(a?.kind === "ask"); return a.writes[0]!.letter.facts; });
  return [exchange(b, k).ask!.facts, ...cards].map((facts) => { const all = facts.filter((f) => f.name !== "Currency" && f.name !== "Invoice"); assert.equal(all.length, 1, JSON.stringify(facts)); return all[0]!.is; });
}
const both = { amount: "input.amount", currency: "input.currency" }, thrice = (s: string) => [s, s, s];

test("one that counts in the smallest coin: 5000 sent to Stripe is fifty pounds, whatever the action calls it", () => {
  const sent = { amount: 5000, currency: "gbp" }; assert.deepEqual(shown("stripe.payment-intents.create", both, sent, sent), thrice("£50"));
  assert.deepEqual(shown("stripe.payment-intents.create", { amount: "input.pence", currency: "gbp" }, sent, { pence: 5000 }), thrice("£50"));
});
test("one that counts in whole: 640 sent to Xero is 640", () => {
  const with_ = { Amount: "input.amount" }; assert.deepEqual(shown("xero.accounting.payments.create", with_, { Amount: 640 }, { amount: 640, currency: "GBP" }), thrice("£640")); assert.deepEqual(shown("xero.accounting.payments.create", with_, { Amount: 5000 }, { amount: 5000 }), thrice("5,000"));
});
test("a currency with no smaller coin: 5000 yen is five thousand, also on Stripe", () => {
  const sent = { amount: 5000, currency: "jpy" }, all = shown("stripe.payment-intents.create", both, sent, sent); for (const x of all) { assert.match(x, /5,000/); assert.doesNotMatch(x, /£|nobody/); }
});
test("one that does not say: that is said, and settled by the agent's own word on the platform", () => {
  const sent = { amount: 5000, currency: "gbp" }; for (const x of shown(mute, both, sent, sent)) assert.match(x, /5,000.*nobody says whether that is whole pounds or pence/);
  assert.deepEqual(shown(mute, both, sent, sent, "smallest"), thrice("£50")); for (const x of shown(mute, both, sent, sent, "whole")) { assert.match(x, /5,000/); assert.doesNotMatch(x, /nobody/); }
});
test("what the engine read of the currency goes before what the page can tell", () => {
  const b = agent("stripe.refunds.create", {}, {}), all = thread([], [{ kind: "yes", id: "w", agent: "a", title: "A", run: "r", since: "", asker: "", who: "", says: "Refund", because: [], on: "practice", writes: [{ call: "stripe.refunds.create", title: "Refund", platform: "stripe", effect: "money", send: { amount: 5000 }, coins: { amount: "50 GBP" } }] }], { coins: coinsBy(b, k) });
  assert.ok(all[0]!.kind === "ask"); assert.deepEqual(all[0]!.writes[0]!.letter.facts, [{ name: "Amount", is: "£50" }]);
});
