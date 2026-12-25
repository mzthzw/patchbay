// An amount a platform counts in pence is shown as people write it, wherever a letter is shown.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { coinsOf, handedOn, shownAs } from "../../src/basic/coins.ts";
import { letter, seen } from "../../src/basic/tries.ts";
import type { Known } from "../../src/basic/types.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { whole } from "../../src/guide/lay.ts";
import type { RunFull } from "../../src/runtime/run.ts";

const shelf = shelfAt(fileURLToPath(new URL("../../", import.meta.url)));
const k: Known = { call: (id) => { const o = shelf.get(id); return o && { id: o.id, title: o.title, record: o.record, effect: o.effect }; }, coins: (id, sent, use) => { const o = shelf.get(id); return o ? coinsOf(o, sent, use) : {}; }, platform: (id) => shelf.platform(id)?.name };
const fact = (l: ReturnType<typeof letter>, name: string) => l.facts.find((f) => f.name === name)?.is;

test("5000 sent to Stripe is fifty pounds, and five thousand yen", () => {
  const is = (sent: Record<string, unknown>) => coinsOf(shelf.get("stripe.payment-intents.create")!, sent).amount;
  assert.equal(is({ amount: 5000, currency: "gbp" }), "£50"); assert.equal(is({ amount: 5050, currency: "gbp" }), "£50.50"); assert.match(is({ amount: 5000, currency: "jpy" }) ?? "", /5,000/);
});
test("a letter shows it so, also where the action has another name for it", () => {
  assert.equal(fact(letter({ amount: 5000, currency: "gbp" }, {}, { amount: "£50" }), "Amount"), "£50"); assert.equal(fact(letter({ amount: 5000 }, {}, { amount: "50 GBP" }), "Amount"), "£50");
  assert.deepEqual(handedOn({ total: 5000, days: 5000 }, { amount: 5000 }, { amount: "£50" }), { total: "£50" });
  assert.equal(shownAs("1,234.50 GBP"), "£1,234.50"); assert.equal(shownAs("not known"), "not known"); assert.equal(fact(letter({ amount: 640, currency: "GBP" }), "Amount"), "£640");
});
test("what was tried is told with the amount as people write it", () => {
  const b = { ...whole({ name: "refunds" }), platforms: [{ id: "stripe", as: "service" }], tools: [{ name: "take_payment", about: "Take a payment", input: {}, steps: [{ id: "it", call: "stripe.payment-intents.create", with: {} }] }] } as unknown as Blueprint;
  const run = { id: "r", steps: [{ id: "s1", at: "", kind: "tool", tool: "take_payment", state: "done", send: { total: 5000 } }, { id: "s2", at: "", in: "s1", kind: "call", call: "stripe.payment-intents.create", platform: "stripe", state: "done", send: { amount: 5000, currency: "gbp" } }] } as unknown as RunFull;
  const [did] = seen(b, k, [run]); assert.ok(did?.kind === "did", JSON.stringify(did)); assert.deepEqual(did.letter.facts.map((f) => f.is), ["£50"]);
});
