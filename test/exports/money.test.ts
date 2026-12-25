// Money in what is written out, as each platform counts it: the same agent and the same calls through the engine and through the
// compiled tools and rules. Stripe takes 5000 for £50.00 and 5000 for ¥5,000; Xero takes 50 for £50; Airwallex does not say.
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { Operation, Shape, Unit } from "../../src/catalogue/types.ts";
import { helpersFor } from "../../src/exports/code/js.ts";
import { countedAt, countedIn, written } from "../../src/exports/coins.ts";
import { make } from "../../src/exports/make/index.ts";
import { n8n } from "../../src/exports/n8n/index.ts";
import { partsOf, unsaid } from "../../src/exports/parts.ts";
import type { Whole } from "../../src/exports/types.ts";
import { servePractice } from "../../src/practice/serve.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { amountAt, amountIn, currencySeen, isAmount } from "../../src/runtime/money.ts";
import { scripted } from "../../src/runtime/model.ts";
import { practiceWorld } from "../../src/runtime/trial.ts";
import { model, on } from "../help/play.ts";
import { drive } from "./drive.ts";

const calls = shelfAt(join(import.meta.dirname, "../..")), op = (id: string) => calls.get(id)!;
const amount = { type: "number", about: "How much", required: true } as const, text = (about: string) => ({ type: "text", about, required: true }) as const;
const pay = (amount: string) => [{ id: "pay", call: "stripe.payment-intents.create", with: { amount, currency: "input.currency" } }];
const agent = (change: (b: Blueprint) => void = () => {}): Blueprint => {
  const b = {
    patchbay: 1, name: "till", title: "Till", job: "Takes payments and gives them back", instructions: "Do as asked.", model: { id: "claude-opus-5-6", effort: "low", through: "anthropic" }, starts: [{ on: "message" }], fronts: [{ id: "web" }],
    platforms: [{ id: "stripe", as: "service", auth: "key" }, { id: "xero", as: "service", auth: "oauth-client" }, { id: "airwallex", as: "service", auth: calls.platform("airwallex")!.auth[0]!.kind }],
    tools: [
      { name: "take", use: "Takes a payment", input: { amount, currency: text("Its code") }, steps: pay("input.amount * 100") },
      { name: "coins", use: "Takes a payment in the smallest coin", input: { amount, currency: text("Its code") }, steps: pay("input.amount") },
      { name: "back", use: "Gives money back", input: { payment: text("Its id"), amount }, steps: [{ id: "was", call: "stripe.payment-intents.get", with: { intent: "input.payment" } }, { id: "refund", call: "stripe.refunds.create", with: { payment_intent: "steps.was.id", amount: "input.amount" } }] },
      { name: "book", use: "Records a payment", input: { amount }, steps: [{ id: "pay", call: "xero.accounting.payments.create", with: { "xero-tenant-id": "t-1", Invoice: { InvoiceID: "i-1" }, Account: { Code: "090" }, Date: "2026-06-15", Amount: "input.amount" } }] },
      { name: "charge", use: "Charges", input: { amount }, steps: [{ id: "c", call: "airwallex.charges.create", with: { amount: "input.amount", currency: "GBP", reason: "goods_purchased", reference: "INV-0042", request_id: "r-1", source: "direct_debit" } }] },
    ],
    rules: { ask: { read: "never", money: "never", create: "never" } }, tests: [],
  } as unknown as Blueprint;
  change(b);
  return b;
};
const HELD = { "stripe.PaymentIntent": [{ id: "pi_gbp1", amount: 90000, currency: "gbp", status: "succeeded" }, { id: "pi_jpy1", amount: 90000, currency: "jpy", status: "succeeded" }], "xero.Invoice": [{ InvoiceID: "i-1", Status: "AUTHORISED", AmountDue: 9000 }] };
const whole = (blueprint: Blueprint, books: RuleBook[] = []): Whole => {
  const ids = blueprint.platforms.map((p) => p.id), used = [...written({ blueprint } as Whole).map((x) => x.call), ...JSON.stringify(books).match(/(?:stripe|xero|airwallex)\.[\w.-]+/g) ?? []];
  return { blueprint, books, bases: [], team: [], calls: Object.fromEntries(used.flatMap((id) => (op(id) ? [[id, op(id)]] : []))), platforms: Object.fromEntries(ids.map((id) => [id, calls.platform(id)!])), facts: Object.fromEntries(ids.flatMap((id) => (calls.facts(id) ? [[id, calls.facts(id)!]] : []))), code: {} };
};
type Use = [tool: string, input: Record<string, unknown>];

/** The writes each side made, how often it asked, and what was said about what was not done. Both must have made the same. */
async function both(change: (b: Blueprint) => void, uses: Use[], books: RuleBook[] = []) {
  const blueprint = agent(change), w = await on({ blueprint, version: "v1", calls, books }, model(...uses.map(([use, input]) => ({ use, with: input })), { say: "Done." }), { given: HELD });
  await w.say("Go on");
  const waited = await w.agent.waiting(), engine = w.practice.log().filter((l) => op(l.call)?.effect !== "read").map((l) => l.call);
  const there = await practiceWorld({ blueprint, version: "v1", calls, books }, { given: HELD }, scripted([])), at = await servePractice(there.practice), counts = new Map<string, number>(), sent: string[] = [], said: string[] = [], asked: string[] = [];
  try {
    for (const [tool, input] of uses) {
      const r = await drive(whole(blueprint, books), { url: at.url, now: Date.parse("2026-06-15T09:00:00Z"), person: there.me, counts, answer: () => ({ yes: false }) }, tool, input);
      sent.push(...r.sent.filter((s) => op(s.call).effect !== "read").map((s) => { assert.ok(s.status < 300, JSON.stringify([s, r.out])); return s.call; })); asked.push(...r.asked.map((a) => a.text)); said.push(String(r.out["not done"] ?? ""));
      // One that waits ends the turn in the engine, and there is only one of those in a test.
    }
  } finally { await at.close(); }
  assert.deepEqual(sent.sort(), engine.sort(), `ours: ${JSON.stringify(said)}; the engine: ${JSON.stringify(w.out.flatMap((o) => ("step" in o && o.step ? [(o.step as { says: string }).says] : [])))}`); assert.equal(asked.length, waited.length);
  return { went: sent.length, said: said.join("\n"), asked };
}
const spend = (perDay: number, currency = "GBP") => (b: Blueprint) => { b.rules!.spend = { perDay, currency }; };
const says = (unit: Unit, more: (b: Blueprint) => void) => (b: Blueprint) => { b.platforms.at(-1)!.money = unit; more(b); };

describe("a limit a day, written out", () => {
  it("of 1,000 GBP lets 1,000.00 through on Stripe and not a penny more", async () => {
    const r = await both(spend(1000), [["take", { amount: 600, currency: "gbp" }], ["take", { amount: 400, currency: "gbp" }], ["take", { amount: 0.01, currency: "gbp" }]]);
    assert.equal(r.went, 2); assert.match(r.said, /0\.01 on top of the 1000 moved today would pass the limit of 1000 GBP a day/);
  });
  it("of 100,000 JPY counts yen as yen", async () => { assert.equal((await both(spend(100000, "JPY"), [["coins", { amount: 90000, currency: "jpy" }], ["coins", { amount: 20000, currency: "jpy" }]])).went, 1); });
  it("in GBP does not let yen through", async () => { const r = await both(spend(1000), [["coins", { amount: 500, currency: "jpy" }]]); assert.equal(r.went, 0); assert.match(r.said, /it is in JPY/); });
  it("counts whole units on Xero, and is one limit over both", async () => {
    assert.equal((await both(spend(1000), [["book", { amount: 900 }], ["book", { amount: 101 }]])).went, 1);
    assert.equal((await both(spend(1000), [["book", { amount: 900 }], ["take", { amount: 100, currency: "gbp" }], ["take", { amount: 1, currency: "gbp" }]])).went, 2);
  });
  it("reads a refund in the currency of the payment it is of", async () => {
    assert.equal((await both(spend(1000), [["back", { payment: "pi_gbp1", amount: 90000 }]])).went, 1);
    const yen = await both(spend(1000), [["back", { payment: "pi_jpy1", amount: 900 }]]); assert.equal(yen.went, 0); assert.match(yen.said, /it is in JPY/);
  });
  it("stops where nobody says what is counted, and goes by what the person said", async () => {
    const r = await both(spend(1000), [["charge", { amount: 5 }]]); assert.equal(r.went, 0); assert.match(r.said, /not known whether Airwallex counts "amount" in pounds or in pence/);
    assert.equal((await both(says("whole", spend(1000)), [["charge", { amount: 1001 }]])).went, 0); assert.equal((await both(says("smallest", spend(1000)), [["charge", { amount: 100000 }]])).went, 1);
  });
});

describe("what is for a person and what is asked about, written out", () => {
  const over = (b: Blueprint) => { b.handover = { to: [{ who: "Support", where: { front: "web", channel: "#support" } }], over: { amount: 500, currency: "GBP" } } as never; };
  it("over 500 GBP is not done", async () => { assert.equal((await both(over, [["take", { amount: 500, currency: "gbp" }]])).went, 1); const r = await both(over, [["take", { amount: 501, currency: "gbp" }]]); assert.equal(r.went, 0); assert.match(r.said, /it moves 501 GBP, and more than 500 GBP is for a person to do/); });
  const asks = async (i: number, use: string, input: Record<string, unknown>) => (await both((b) => { b.tools[i]!.ask = { over: 100, field: "input.amount", currency: "GBP" } as never; }, [[use, input]])).asked.length;
  it("counts what goes straight into Stripe in pence", async () => { assert.equal(await asks(1, "coins", { amount: 10000, currency: "gbp" }), 0); assert.equal(await asks(1, "coins", { amount: 10001, currency: "gbp" }), 1); });
  it("and what the tool turns into pence itself in pounds", async () => { assert.equal(await asks(0, "take", { amount: 100, currency: "gbp" }), 0); assert.equal(await asks(0, "take", { amount: 101, currency: "gbp" }), 1); });
  it("asks where 100 times too much would go, since the yen has no pence", async () => { assert.equal(await asks(0, "take", { amount: 90, currency: "jpy" }), 1); });
  it("counts whole units on Xero", async () => { assert.equal(await asks(3, "book", { amount: 100 }), 0); assert.equal(await asks(3, "book", { amount: 101 }), 1); });
  it("shows a person pounds and not pence, and yen as yen", async () => {
    const always = (b: Blueprint) => { b.rules!.ask = { read: "never", money: "always" }; }, shown = async (...u: Use) => (await both(always, [u])).asked[0]!;
    assert.match(await shown("take", { amount: 50, currency: "gbp" }), /amount: 50 GBP/); assert.match(await shown("coins", { amount: 5000, currency: "jpy" }), /amount: 5,000 JPY/); assert.match(await shown("book", { amount: 50 }), /Amount: 50$/m);
    assert.match(await shown("back", { payment: "pi_jpy1", amount: 900 }), /amount: 900 JPY/);
  });
});

describe("a rule about money, written out", () => {
  let why = "";
  const book = (more: object): RuleBook => ({ patchbay: 1, name: "till", title: "Till", about: "", currency: "GBP", ...more }) as unknown as RuleBook;
  const stop = { do: "stop", tell: "That is too much" }, went = async (b: RuleBook, ...use: Use) => { const r = await both(() => {}, [use], [b]); why = r.said; return r.went; };
  const sum = (at: unknown) => ({ sum: { type: "money", about: "How much", at } }), writes = ["stripe.payment-intents.create", "xero.accounting.payments.create"];
  const fact = book({ facts: sum({ "stripe.*": "amount", "xero.*": "Amount" }), rules: [{ id: "T-1", says: "No more than 100 at once", on: writes, when: "sum > 100 GBP", then: stop }] });
  it("reads a fact in the platform's own unit", async () => {
    assert.equal(await went(fact, "take", { amount: 100, currency: "gbp" }), 1); assert.equal(await went(fact, "take", { amount: 101, currency: "gbp" }), 0);
    assert.equal(await went(fact, "book", { amount: 100 }), 1); assert.equal(await went(fact, "book", { amount: 101 }), 0);
  });
  it("and one written with / 100 by hand the same", async () => {
    const hand = structuredClone(fact); hand.facts!.sum!.at = { "stripe.*": "amount / 100", "xero.*": "Amount" };
    assert.equal(await went(hand, "take", { amount: 100, currency: "gbp" }), 1); assert.equal(await went(hand, "take", { amount: 101, currency: "gbp" }), 0);
  });
  it("adds up to a limit once, by the fact's name as by the field's", async () => {
    // Not laid beside the engine: at 435a9a3 that one divides a fact's amount a second time, which is being mended there.
    for (const counts_ of ["sum", "amount"]) {
      const day = book({ facts: sum("amount"), rules: [{ id: "T-1", says: "No more than 100 a day", on: "stripe.payment-intents.create", then: { do: "limit", most: 100, of: counts_, per: "day", currency: "GBP" } }] });
      const b = agent(), there = await practiceWorld({ blueprint: b, version: "v1", calls, books: [day] }, { given: HELD }, scripted([])), at = await servePractice(there.practice), counts = new Map<string, number>(), out: unknown[] = [];
      try { for (const amount of [90, 9, 2]) out.push((await drive(whole(b, [day]), { url: at.url, now: Date.parse("2026-06-15T09:00:00Z"), person: there.me, counts, answer: () => ({ yes: true }) }, "take", { amount, currency: "gbp" })).out["not done"]); } finally { await at.close(); }
      assert.deepEqual(out.map(Boolean), [false, false, true], counts_); assert.match(String(out[2]), /101 GBP, over the 100 GBP allowed/);
    }
  });
  it("yen are yen, and one divided by hand is not guessed at", async () => {
    const yen = (at: string) => book({ currency: "JPY", facts: sum(at), rules: [{ id: "T-1", says: "No more than 10,000 at once", on: writes, when: "sum > 10000 JPY", then: stop }] });
    assert.equal(await went(yen("amount"), "coins", { amount: 10000, currency: "jpy" }), 1, why); assert.equal(await went(yen("amount"), "coins", { amount: 10001, currency: "jpy" }), 0, why);
    // Divided by hand the sum is wrong for the yen. Neither side takes it for an amount, so nothing goes.
    assert.equal(await went(yen("amount / 100"), "coins", { amount: 10000, currency: "jpy" }), 0); assert.match(why, /sum is 100 with no currency/);
  });
  it("a column of a table and an amount that is read first", async () => {
    const table = book({ tables: [{ id: "bands", about: "Who may", in: [{ name: "amount", type: "money", currency: "GBP" }], out: [{ name: "stop", type: "text" }], pick: "first", rows: [{ if: { amount: "<= 100" }, then: { stop: "" } }, { if: {}, then: { stop: "Too much" } }] }], rules: [{ id: "T-1", says: "By the table", on: writes[0], then: { do: "look", table: "bands" } }] });
    assert.equal(await went(table, "take", { amount: 100, currency: "gbp" }), 1, why); assert.equal(await went(table, "take", { amount: 101, currency: "gbp" }), 0, why);
    const read = book({ facts: { paid: { type: "money", about: "What was paid", read: { call: "stripe.payment-intents.get", with: { intent: "= payment_intent" }, give: "amount" } } }, rules: [{ id: "T-1", says: "None of a payment over 900", on: "stripe.refunds.create", when: "paid > 900 GBP", then: stop }] });
    assert.equal(await went(read, "back", { payment: "pi_gbp1", amount: 1 }), 1, why);
    read.rules[0]!.when = "paid > 899 GBP"; assert.equal(await went(read, "back", { payment: "pi_gbp1", amount: 1 }), 0, why);
  });
});

describe("the reading itself", () => {
  const ours = new Function(`${helpersFor("", ["amountIn", "coinAt", "currencySeen"])}\nreturn { amountIn, coinAt, currencySeen };`)() as { amountIn(c: unknown, sent: unknown, usual?: string): unknown; coinAt(c: unknown, path: string[], all: unknown, n: number, usual?: string): unknown; currencySeen(before: unknown[], sent: unknown): unknown };
  let n = 0;
  /** Something to send: every amount of a call, some with a point in them, with a currency beside them in some and not in others. */
  const fill = (s: Shape | undefined, up: string, deep: number): unknown => {
    if (s?.type === "array") return [fill(s.items, up, deep), fill(s.items, up, deep)];
    if (!s?.fields || deep > 4) return undefined;
    const all = Object.entries(s.fields), out: Record<string, unknown> = {};
    for (const [k, f] of all) {
      if (/^currency(_?code)?$/i.test(k)) { if (n++ % 3) out[k] = n % 2 ? "jpy" : "GBP"; } else if (isAmount(k, up, all.map(([x]) => x)) && !f.fields) out[k] = f.type === "string" ? "12345" : n++ % 5 ? 12345 : 12.5; else if (/^quantity$/i.test(k)) out[k] = 3; else if (f.fields || f.type === "array") { const v = fill(f, k, deep + 1); if (v !== undefined && JSON.stringify(v) !== "[null,null]") out[k] = v; }
    }
    return Object.keys(out).length ? out : undefined;
  };
  it("is the engine's own, for the writes of many platforms", () => {
    let compared = 0, unsure = 0, small = 0;
    for (const id of ["stripe", "xero", "airwallex", "square", "adyen", "paypal", "shopify", "quickbooks-online", "gocardless", "mollie", "brex", "ramp", "chargebee", "wise", "plaid", "netsuite"]) for (const l of calls.platform(id) ? calls.calls(id) : []) {
      if (l.effect === "read") continue;
      const o = op(l.id);
      const params = Object.fromEntries(o.params.filter((p) => isAmount(p.name, "", [])).map((p) => [p.name, 500])), body = fill(o.body, "", 0), sent = { ...params, ...(body && !Array.isArray(body) ? body : {}) };
      if (!Object.keys(sent).length) continue;
      for (const use of [undefined, "whole", "smallest"] as (Unit | undefined)[]) {
        const c = countedIn(o as Operation, { id, ...(use ? { money: use } : {}) } as never, undefined) ?? {}, theirs = amountIn(o, sent, { use, currency: "GBP" });
        assert.deepEqual(ours.amountIn(c, sent, "GBP"), theirs, `${o.id} ${JSON.stringify(sent).slice(0, 400)}`);
        compared++; if (theirs?.unsure) unsure++; if (theirs?.small) small++;
      }
    }
    assert.ok(compared > 300 && unsure > 5 && small > 50, JSON.stringify({ compared, unsure, small }));
  });
  it("of an answer, and of what was read before", () => {
    const get = op("stripe.payment-intents.get"), got = { id: "pi_9", amount: 5000, currency: "isk" }, c = countedAt(get, { id: "stripe" } as never, ["amount"]);
    assert.deepEqual(ours.coinAt(c, ["amount"], got, 5000), amountAt(get, "result", ["amount"], got, 5000)); assert.equal((ours.coinAt(c, ["amount"], got, 5000) as { amount: number }).amount, 50);
    for (const sent of [{ payment_intent: "pi_9" }, { payment_intent: "pi_8" }, {}]) assert.equal(ours.currencySeen([{ got }], sent), currencySeen([got], sent));
  });
});

it("nothing about money is written for an agent that has none, and an n8n workflow says how its limit is held", async () => {
  const none = agent((b) => { b.tools = [{ name: "look", use: "Looks", input: {}, steps: [{ id: "was", call: "xero.accounting.invoices.list", with: { "xero-tenant-id": "t-1" } }] }] as never; });
  const files = (w: Whole) => n8n.write(w, {} as never), plain = await files(whole(none)), held = await files(whole(agent(spend(1000))));
  assert.doesNotMatch(JSON.stringify(plain.files), /coinIn\(|coins: \{/); assert.match(JSON.stringify(held.files), /spend: \{ perDay: 1000, currency: \\+"GBP/);
  assert.equal(held.carries.find((c) => c.at === "rules.spend")!.how, "code");
});

describe("settings about a yes and about amounts, written out", () => {
  const OSRIC = "osric.bell@brightwater.example", INES = "ines.holm@brightwater.example", ASK = { read: "never", money: "always", create: "always" }, set = (approvals: object, more: object = {}, ask: object = ASK) => (b: Blueprint) => { Object.assign(b, { approvals, ...more }); b.rules!.ask = ask as never; };
  const two = { over: 100, currency: "GBP", who: OSRIC }, pounds = (n: number): Use => ["take", { amount: n, currency: "gbp" }], money = (who: unknown): RuleBook[] => [{ patchbay: 1, name: "money", title: "Money", about: "", rules: [{ id: "M-1", says: "Finance agrees to payments.", on: "stripe.payment-intents.create", then: { do: "ask", who } }] } as unknown as RuleBook];
  /** What was asked of whom, one after the other, and whether it was paid. */
  const go = async (change: (b: Blueprint) => void, use: Use, answer: (label: string) => { yes?: boolean; late?: boolean } = () => ({ yes: true }), books: RuleBook[] = []) => {
    const blueprint = agent(change), there = await practiceWorld({ blueprint, version: "v1", calls, books }, { given: HELD }, scripted([])), at = await servePractice(there.practice);
    try { const r = await drive(whole(blueprint, books), { url: at.url, now: Date.parse("2026-06-15T09:00:00Z"), person: there.me, answer: (a) => answer(a.label) }, ...use); return { asked: r.asked.map((a) => a.label), until: r.asked.map((a) => a.until), text: r.asked.map((a) => a.text).join("\n"), paid: r.sent.filter((s) => op(s.call).effect === "money").length, said: String(r.out["not done"] ?? ""), me: there.me }; } finally { await at.close(); }
  };
  it("the most it ever moves is the engine's, on platforms that count in pence, in pounds, and in nobody knows what", async () => {
    const most = set({}, { limits: { amount: { most: 1000, currency: "GBP" } } }, { read: "never", money: "never", create: "never" });
    const r = await both(most, [pounds(1000), pounds(1000.01), ["coins", { amount: 500, currency: "jpy" }], ["charge", { amount: 5 }]]);
    assert.equal(r.went, 1); assert.match(r.said, /it moves 1,?000\.01 GBP, and this agent never moves more than 1,?000 GBP, whoever says yes/); assert.match(r.said, /it is in JPY/); assert.match(r.said, /never moves more than .*, and it is not known whether/);
  });
  it("two are asked over the amount, one after the other, and a no from either is a no", async () => {
    assert.deepEqual((await go(set({ two }), pounds(100))).asked.length, 1);
    const r = await go(set({ two }), pounds(100.01)); assert.deepEqual(r.asked, [r.me.name, OSRIC]); assert.equal(r.paid, 1); assert.match(r.text, /asks for your yes/);
    const no = await go(set({ two }), pounds(500), (l) => ({ yes: l !== OSRIC })); assert.equal(no.asked.length, 2); assert.equal(no.paid, 0);
    assert.equal((await go(set({ two }), ["charge", { amount: 5 }])).asked.length, 2, "what cannot be told counts as more"); assert.equal((await go(set({ two }, {}, { read: "never", money: "never", create: "never" }), pounds(500))).asked.length, 2, "though it asks nobody by itself");
    await both(set({ two }), [pounds(500)]);
  });
  it("the second is somebody else, or nothing is done", async () => {
    const me = (await go(set({}), pounds(1))).me.email!;
    for (const [a, books] of [[{ two: { ...two, who: me } }, []], [{ two }, money({ group: OSRIC })], [{ two: { ...two, who: "finance" } }, money({ group: "finance" })]] as const) { const r = await go(set(a), pounds(500), undefined, [...books]); assert.equal(r.paid, 0); assert.equal(r.asked.length, 0); assert.match(r.said, /would be asked for both/); }
    const none = await go(set({ two: { over: 100, currency: "GBP" } }), pounds(500)); assert.equal(none.paid, 0); assert.match(none.said, /Nobody is named as the second/);
    assert.deepEqual((await go(set({ two: { over: 100, currency: "GBP" }, standIn: INES }), pounds(500))).asked[1], INES);
    const pair = await go(set({ two }), pounds(500), undefined, money([{ group: OSRIC }, { group: INES }])); assert.deepEqual(pair.asked, [OSRIC, INES]); assert.equal(pair.paid, 1);
    const late = await go(set({ two, standIn: OSRIC, expires: "1 day", nobody: "stand-in" }), pounds(500), (l) => (l === OSRIC ? { yes: true } : { late: true })); assert.equal(late.paid, 0, "the stand-in for the first is the second"); assert.match(late.said, /would be asked for both/);
  });
  it("nobody says yes to a payment they asked for: it goes to whoever stands in, or is not done", async () => {
    const r = await go(set({ notOwn: "no", standIn: INES }), pounds(5)); assert.deepEqual(r.asked, [INES]); assert.equal(r.paid, 1);
    for (const standIn of [undefined, r.me.email]) { const none = await go(set({ notOwn: "no", ...(standIn ? { standIn } : {}) }), pounds(5)); assert.equal(none.asked.length, 0); assert.equal(none.paid, 0); assert.match(none.said, /may not say yes to it as well/); }
    assert.deepEqual((await go(set({ notOwn: "no", two, standIn: INES }), pounds(500))).asked, [INES, OSRIC]);
    await both(set({ notOwn: "no", standIn: INES }), [pounds(5)]); await both(set({ notOwn: "no" }), [pounds(5)]);
  });
  it("a question ends when it should, and goes to the stand-in once", async () => {
    const r = await go(set({ expires: "2 hours", nobody: "stand-in", standIn: INES }), pounds(5), (l) => (l === INES ? { yes: true } : { late: true })); assert.deepEqual(r.asked, [r.me.name, INES]); assert.equal(r.until[0], "2026-06-15T11:00:00.000Z"); assert.equal(r.paid, 1);
    const never = await go(set({ expires: "2 hours", nobody: "stand-in", standIn: INES }), pounds(5), () => ({ late: true })); assert.equal(never.asked.length, 2); assert.equal(never.paid, 0);
  });
  it("the same money within six days waits for a yes, once more and in the engine alike", async () => {
    const never = { read: "never", money: "never", create: "never" } as never, books = (b: Blueprint) => { b.rules!.ask = never; };
    const again = await both(books, [pounds(5), pounds(6), pounds(5)]); assert.equal(again.went, 2); assert.match(again.asked[0]!, /The same went out already on 15 June, to the same place and for the same amount/);
    assert.equal((await both((b) => { books(b); b.guards = { twice: "mark" }; }, [pounds(5), pounds(5)])).went, 2);
  });
  it("n8n says first that amounts are held one payment at a time, that a list is one write, and that nobody is named, each only where it is so", async () => {
    const OWN = "limits.each payment on its own", LIST = "limits.a list counts as one", OPEN = "approvals.nobody named", has = (b: Blueprint, out = n8n) => out.plan(whole(b)).filter((c) => [OWN, LIST, OPEN].includes(c.at)).map((c) => { assert.equal(c.how, "not"); return c.at; }), never = { read: "never", money: "never", create: "never" };
    const plain = set({}, { guards: { twice: "mark" } }, never), limit = set({}, { guards: { twice: "mark" }, limits: { amount: { most: 500, currency: "GBP" } } }, never), daily = [{ on: "schedule", cron: "0 9 * * *", zone: "Europe/London", do: { say: "Look" } }];
    assert.deepEqual(has(agent(plain)), []); assert.deepEqual(has(agent(limit)), [OWN]); assert.deepEqual(has(agent(set({ two }, { guards: { twice: "mark" } }, never))), [OWN]);
    assert.deepEqual(has(agent(set({}, { guards: { twice: "mark", limits: [{ per: "day", writes: 10 }] } }, never))), [LIST]);
    assert.deepEqual(has(agent(set({}, { starts: daily }))), [OPEN]); assert.deepEqual(has(agent(set({}, { starts: daily })), make), [OPEN]);
    const who = "xero.accounting.contacts.get", named = whole(agent(set({}, { starts: daily }))); named.blueprint.rules.approver = { platform: "xero", call: who, field: "result.Contacts.EmailAddress" }; named.calls[who] = op(who)!; for (const out of [n8n, make]) assert.ok(!out.plan(named).some((c) => c.at === OPEN)); assert.deepEqual(has(agent(set({ two })), make), []);
    const paper = (await n8n.write(whole(agent(limit)), {} as never)).files.find((f) => f.path === "read-me.md")!.text; assert.match(paper.split("## What is different here")[1]!.split("\n## ")[0]!, /each payment on its own.*Two payments of 400 to the same place both pass a limit of 500/);
  });
  it("each setting has its line, those about money as code, and one left out is noticed", () => {
    const w = whole(agent(set({ two, notOwn: "no", standIn: INES, remind: "4 hours", expires: "7 days", nobody: "owner" }, { limits: { amount: { most: 1000, currency: "GBP" }, writes: 5, sends: 5, samePerson: 2, recordDay: 3, personDay: 50, talk: 100 }, work: { quiet: [{ from: "20:00", to: "07:00" }] } }))); w.blueprint.platforms[0]!.perDay = 100;
    const names = ["guards.twice", "limits.amount", "approvals.two", "approvals.notOwn", "approvals.standIn", "approvals.expires", "approvals.nobody", "approvals.remind", ...["writes", "sends", "samePerson", "recordDay", "personDay", "talk"].map((x) => `limits.${x}`), "platforms.stripe.perDay", "work.quiet"];
    const parts = partsOf(w).map((p) => p.at); for (const n of names) assert(parts.includes(n), n);
    const lines = n8n.plan(w); assert.deepEqual(unsaid(w, lines, n8n.out), []); assert.deepEqual(names.slice(0, 4).map((n) => lines.find((c) => c.at === n)!.how), ["code", "code", "code", "code"]);
    for (const c of make.plan(w).filter((x) => names.includes(x.at))) assert.equal(c.how, "back", c.at);
    assert.equal(unsaid(w, lines.filter((c) => !names.includes(c.at)), n8n.out).length, names.length);
    assert.equal(partsOf(whole(agent())).filter((p) => /^(approvals|limits|work)\./.test(p.at)).length, 0);
  });
});
