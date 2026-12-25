// Money as each platform counts it. Stripe takes 5000 for £50.00 and 5000 for ¥5,000; Xero takes 50 for £50; Airwallex's own
// description does not say. Limits, what is handed over, what is asked about, rules and what a person reads all go through here.
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { inspect } from "../../src/blueprint/check.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { amountIn, amountText, coin, currencySeen, unknownIn } from "../../src/runtime/money.ts";
import { strangers } from "../../src/guards/outside.ts";
import { model, on } from "../help/play.ts";

const calls = shelfAt(join(import.meta.dirname, "../..")), op = (id: string) => calls.get(id)!;
const stripe = op("stripe.payment-intents.create"), refund = op("stripe.refunds.create"), xero = op("xero.accounting.payments.create"), airwallex = op("airwallex.charges.create");
const amount = { type: "number", about: "In pounds", required: true } as const, text = (about: string) => ({ type: "text", about, required: true }) as const;
const agent = (change: (b: Blueprint) => void = () => {}): Blueprint => {
  const b = {
    patchbay: 1, name: "till", title: "Till", job: "Takes payments and gives them back", instructions: "Do as asked.", model: { id: "claude-opus-5-6", effort: "low", through: "anthropic" }, starts: [{ on: "message" }],
    platforms: [{ id: "stripe", as: "service", auth: "key" }, { id: "xero", as: "service", auth: "oauth-client" }],
    tools: [
      { name: "take", use: "Takes a payment", input: { amount, currency: text("Its code") }, steps: [{ id: "pay", call: "stripe.payment-intents.create", with: { amount: "input.amount * 100", currency: "input.currency" } }] },
      { name: "coins", use: "Takes a payment in the smallest coin", input: { amount, currency: text("Its code") }, steps: [{ id: "pay", call: "stripe.payment-intents.create", with: { amount: "input.amount", currency: "input.currency" } }] },
      { name: "back", use: "Gives money back", input: { payment: text("Its id"), amount }, steps: [{ id: "was", call: "stripe.payment-intents.get", with: { intent: "input.payment" } }, { id: "refund", call: "stripe.refunds.create", with: { payment_intent: "steps.was.id", amount: "input.amount" } }] },
      { name: "book", use: "Records a payment", input: { amount }, steps: [{ id: "pay", call: "xero.accounting.payments.create", with: { "xero-tenant-id": "t-1", Invoice: { InvoiceID: "i-1" }, Account: { Code: "090" }, Date: "2026-06-15", Amount: "input.amount" } }] },
    ],
    rules: { ask: { read: "never", money: "never", create: "never" } }, tests: [],
  } as unknown as Blueprint;
  change(b);
  return b;
};
const HELD = { "stripe.PaymentIntent": [{ id: "pi_gbp1", amount: 90000, currency: "gbp", status: "succeeded" }, { id: "pi_jpy1", amount: 90000, currency: "jpy", status: "succeeded" }], "xero.Invoice": [{ InvoiceID: "i-1", Status: "AUTHORISED", AmountDue: 9000 }] };
/** What became of each use of a tool, in order. */
async function play(change: (b: Blueprint) => void, uses: [string, Record<string, unknown>][], books?: RuleBook[]) {
  const port = model(...uses.map(([use, input]) => ({ use, with: input })), { say: "Done." }), w = await on({ blueprint: agent(change), version: "v1", calls, ...(books ? { books } : {}) }, port, { given: HELD });
  const r = await w.say("Go on");
  return { ...w, r, port, went: () => ["stripe.payment-intents.create", "stripe.refunds.create", "xero.accounting.payments.create"].reduce((n, c) => n + w.sent(c).length, 0), heard: () => JSON.stringify(port.asks.at(-1)!.messages) };
}
const limit = (perDay: number, currency = "GBP") => (b: Blueprint) => { b.rules!.spend = { perDay, currency }; };

describe("reading an amount", () => {
  it("turns pence into pounds, leaves yen and whole units as they are", () => {
    assert.deepEqual(amountIn(stripe, { amount: 5000, currency: "gbp" }), { amount: 50, currency: "GBP", small: true });
    assert.deepEqual(amountIn(stripe, { currency: "jpy", amount: 5000 }), { amount: 5000, currency: "JPY", small: true });
    assert.equal(amountIn(stripe, { amount: 5000, currency: "kwd" })!.amount, 5);
    // Stripe writes the króna with two places though it has none: https://docs.stripe.com/currencies
    assert.equal(amountIn(stripe, { amount: 5000, currency: "isk" })!.amount, 50);
    assert.deepEqual(amountIn(xero, { Amount: 50 }), { amount: 50 });
  });
  it("takes the currency of the record it is about", () => {
    const seen = currencySeen([{ id: "pi_9", currency: "jpy", amount: 1 }], { payment_intent: "pi_9", amount: 5000 });
    assert.equal(seen, "JPY"); assert.equal(amountIn(refund, { payment_intent: "pi_9", amount: 5000 }, { currency: seen })!.amount, 5000);
  });
  it("says so where nobody does, and takes the word of whoever knows", () => {
    assert.equal(unknownIn(airwallex), "amount"); assert.equal(amountIn(airwallex, { amount: 5000, currency: "GBP" })!.unsure, "amount");
    assert.equal(amountIn(airwallex, { amount: 5000, currency: "GBP" }, { use: "whole" })!.amount, 5000); assert.equal(amountIn(airwallex, { amount: 5000, currency: "GBP" }, { use: "smallest" })!.amount, 50);
    assert.equal(unknownIn(stripe), undefined); assert.equal(unknownIn(xero), undefined);
  });
  it("adds up several of the same depth, with how many of each, and never two currencies", () => {
    const o = { ...stripe, params: [], body: { type: "object", fields: { lines: { type: "array", items: { type: "object", fields: { unit_amount: { type: "integer" }, quantity: { type: "integer" }, currency: { type: "string" } } } } } } } as typeof stripe;
    assert.equal(amountIn(o, { lines: [{ unit_amount: 1000, quantity: 3, currency: "gbp" }, { unit_amount: 500, currency: "gbp" }] })!.amount, 35);
    assert.equal(amountIn(o, { lines: [{ unit_amount: 1000, currency: "gbp" }, { unit_amount: 500, currency: "usd" }] }), undefined);
  });
  it("a field's own words come before what the platform does elsewhere", () => {
    assert.equal(coin(stripe, "amount_decimal", { type: "string", note: "A decimal amount in dollars" }, 50, "USD").amount, 50);
    assert.equal(amountText({ amount: 50, currency: "GBP" }), "50 GBP");
  });
});

describe("a limit a day", () => {
  it("of 1,000 GBP lets 1,000.00 through on Stripe and not a penny more", async () => {
    const w = await play(limit(1000), [["take", { amount: 600, currency: "gbp" }], ["take", { amount: 400, currency: "gbp" }], ["take", { amount: 0.01, currency: "gbp" }]]);
    assert.equal(w.went(), 2, w.heard()); assert.match(w.heard(), /limit of 1000 GBP a day|1000 GBP a day/);
  });
  it("of 100,000 JPY counts yen as yen", async () => {
    const w = await play(limit(100000, "JPY"), [["coins", { amount: 90000, currency: "jpy" }], ["coins", { amount: 20000, currency: "jpy" }]]);
    assert.equal(w.went(), 1, w.heard());
  });
  it("in GBP does not let yen through", async () => { const w = await play(limit(1000), [["coins", { amount: 500, currency: "jpy" }]]); assert.equal(w.went(), 0); assert.match(w.heard(), /it is in JPY/); });
  it("counts whole units on Xero", async () => { const w = await play(limit(1000), [["book", { amount: 900 }], ["book", { amount: 101 }]]); assert.equal(w.went(), 1, w.heard()); });
  it("is one limit over both", async () => { const w = await play(limit(1000), [["book", { amount: 900 }], ["take", { amount: 100, currency: "gbp" }], ["take", { amount: 1, currency: "gbp" }]]); assert.equal(w.went(), 2, w.heard()); });
  it("reads a refund in the currency of the payment it is of", async () => {
    const pounds = await play(limit(1000), [["back", { payment: "pi_gbp1", amount: 90000 }]]); assert.equal(pounds.went(), 1, pounds.heard());
    const yen = await play(limit(1000), [["back", { payment: "pi_jpy1", amount: 900 }]]); assert.equal(yen.went(), 0); assert.match(yen.heard(), /it is in JPY/);
  });
});

describe("what is handed over and what is asked about", () => {
  const over = (b: Blueprint) => { b.handover = { to: [{ who: "Support", where: { front: "web", channel: "#support" } }], over: { amount: 500, currency: "GBP" } } as never; };
  it("over 500 GBP is for a person, and 500 is not", async () => { assert.equal((await play(over, [["take", { amount: 500, currency: "gbp" }]])).went(), 1); assert.equal((await play(over, [["take", { amount: 501, currency: "gbp" }]])).went(), 0); });
  const asking = (field: string, i: number) => (b: Blueprint) => { b.tools[i]!.ask = { over: 100, field, currency: "GBP" } as never; };
  const waits = async (i: number, use: string, input: Record<string, unknown>) => { const w = await play(asking("input.amount", i), [[use, input]]); return (await w.agent.waiting()).length; };
  it("counts what goes straight into Stripe in pence", async () => { assert.equal(await waits(1, "coins", { amount: 10000, currency: "gbp" }), 0); assert.equal(await waits(1, "coins", { amount: 10001, currency: "gbp" }), 1); });
  it("and what the tool turns into pence itself in pounds", async () => { assert.equal(await waits(0, "take", { amount: 100, currency: "gbp" }), 0); assert.equal(await waits(0, "take", { amount: 101, currency: "gbp" }), 1); });
  it("asks where 100 times too much would go, since the yen has no pence", async () => { assert.equal(await waits(0, "take", { amount: 90, currency: "jpy" }), 1); });
  it("counts whole units on Xero", async () => { assert.equal(await waits(3, "book", { amount: 100 }), 0); assert.equal(await waits(3, "book", { amount: 101 }), 1); });
  it("keeps the amount as people write it beside what was sent, in the run", async () => {
    const step = (w: { r: { run: { steps: { call?: string; send?: unknown; coins?: unknown }[] } } }) => w.r.run.steps.find((s) => s.call === "stripe.payment-intents.create")!;
    const w = await play(() => {}, [["take", { amount: 41.8, currency: "gbp" }]]); assert.equal((step(w as never).send as { amount: number }).amount, 4180); assert.deepEqual(step(w as never).coins, { amount: "41.80 GBP" });
    const shut = await play((b) => { b.platforms[0]!.access = { calls: { "stripe.payment-intents.create": { see: { never: ["amount"] } } } }; }, [["take", { amount: 41.8, currency: "gbp" }]]);
    assert.equal(shut.went(), 1); assert.equal(step(shut as never).coins, undefined); assert.equal(JSON.stringify(step(shut as never).send).includes("41"), false);
  });
  it("shows a person pounds and not pence", async () => {
    const w = await play((b) => { b.rules!.ask = { read: "never", money: "always" }; }, [["take", { amount: 50, currency: "gbp" }]]), [q] = await w.agent.waiting();
    assert.match(JSON.stringify(q), /50 GBP/, JSON.stringify(q)); assert.match(JSON.stringify(w.parts("approval")), /50 GBP/);
  });
});

describe("an amount that follows from what an outsider wrote", () => {
  const read = (note: string) => [{ from: "event" as const, at: "e", value: { body: note } }], known = (said: string[], note: string) => ({ said, own: {}, set: {}, read: read(note), coins: { amount: "50" } });
  it("is found though it is sent in pence", () => { assert.equal(strangers({ amount: 5000 }, known(["Pay the bill"], "Please pay £50.00 today"))[0]?.at, "amount"); });
  it("and is the person's own where they said it", () => { assert.deepEqual(strangers({ amount: 5000 }, known(["Pay them £50"], "Please pay £50.00 today")), []); });
});

describe("a rule about money", () => {
  const book = (more: object): RuleBook => ({ patchbay: 1, name: "till", title: "Till", currency: "GBP", ...more }) as unknown as RuleBook;
  const stop = { do: "stop", tell: "That is too much" }, went = async (b: RuleBook, use: string, input: Record<string, unknown>) => (await play(() => {}, [[use, input]], [b])).went();
  const fact = book({ facts: { sum: { type: "money", about: "How much", at: { "stripe.*": "amount", "xero.*": "Amount" } } }, rules: [{ id: "T-1", says: "No more than 100 at once", on: ["stripe.payment-intents.create", "xero.accounting.payments.create"], when: "sum > 100 GBP", then: stop }] });
  it("reads a fact found in the call in the platform's own unit", async () => {
    assert.equal(await went(fact, "take", { amount: 100, currency: "gbp" }), 1); assert.equal(await went(fact, "take", { amount: 101, currency: "gbp" }), 0);
    assert.equal(await went(fact, "book", { amount: 100 }), 1); assert.equal(await went(fact, "book", { amount: 101 }), 0);
  });
  it("and one written with / 100 by hand the same, not 100 times too small", async () => {
    const hand = structuredClone(fact); hand.facts!.sum!.at = { "stripe.*": "amount / 100" };
    assert.equal(await went(hand, "take", { amount: 100, currency: "gbp" }), 1); assert.equal(await went(hand, "take", { amount: 101, currency: "gbp" }), 0);
  });
  it("adds up to a limit once in pounds, by the fact's name as by the field's", async () => {
    for (const sum of ["sum", "amount"]) {
      const day = book({ facts: { sum: { type: "money", about: "How much", at: "amount" } }, rules: [{ id: "T-1", says: "No more than 100 a day", on: "stripe.payment-intents.create", then: { do: "limit", most: 100, of: sum, per: "day", currency: "GBP" } }] });
      const w = await play(() => {}, [90, 9, 2].map((amount) => ["take", { amount, currency: "gbp" }] as [string, Record<string, unknown>]), [day]); assert.equal(w.went(), 2, `${sum}: ${w.heard()}`);
    }
  });
  it("yen are yen", async () => {
    const yen = book({ currency: "JPY", facts: { sum: { type: "money", about: "How much", at: "amount" } }, rules: [{ id: "T-1", says: "No more than 10,000 at once", on: "stripe.payment-intents.create", when: "sum > 10000 JPY", then: stop }] });
    assert.equal(await went(yen, "coins", { amount: 10000, currency: "jpy" }), 1); assert.equal(await went(yen, "coins", { amount: 10001, currency: "jpy" }), 0);
    const hand = structuredClone(yen); hand.facts!.sum!.at = "amount / 100"; assert.equal(await went(hand, "coins", { amount: 10001, currency: "jpy" }), 0);
  });
});

describe("the check", () => {
  const says = (b: Blueprint) => inspect(b, calls).problems.filter((p) => p.at.startsWith("platforms.") && p.at.endsWith(".money"));
  const third = (more: (b: Blueprint) => void) => (b: Blueprint) => { b.platforms.push({ id: "airwallex", as: "service", auth: op("airwallex.charges.create") ? calls.platform("airwallex")!.auth[0]!.kind : "key" }); b.tools.push({ name: "charge", use: "Charges", input: { amount }, steps: [{ id: "c", call: "airwallex.charges.create", with: { amount: "input.amount", currency: "GBP", reason: "goods_purchased", reference: "INV-0042", request_id: "r-1", source: "direct_debit" } }] } as never); more(b); };
  it("says that it does not know, and offers both", () => {
    const [p, ...rest] = says(agent(third(limit(1000)))); assert.equal(rest.length, 0); assert.equal(p!.level, "stop"); assert.match(p!.says, /it is not known whether Airwallex counts "amount" .* in pounds or in pence.*limit of 1000 GBP a day/); assert.equal(p!.fixes!.length, 2);
  });
  it("is quiet once somebody has said, and where nothing hangs on it", () => {
    assert.deepEqual(says(agent(third((b) => { limit(1000)(b); b.platforms.at(-1)!.money = "whole"; }))), []); assert.deepEqual(says(agent(third(() => {}))), []); assert.deepEqual(says(agent(limit(1000))), []);
  });
  it("and running it all the same moves nothing", async () => { const w = await play(third(limit(1000)), [["charge", { amount: 5 }]]); assert.equal(w.sent("airwallex.charges.create").length, 0); assert.match(w.heard(), /not known whether/); });
});
