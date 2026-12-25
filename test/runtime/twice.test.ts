// The same money a second time waits for a yes. Told by what is sent, on the calls that reached the platform.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { made, model, on, type Answer } from "../help/play.ts";

const DAY = 86400_000, free = { read: "never", money: "never", create: "never", change: "never", send: "never" } as const;
const text = (about: string) => ({ type: "text", about, required: true }) as const;
const payer = (change: (b: Blueprint) => void = () => {}) => made((b) => {
  b.rules!.ask = { ...free };
  b.tools.push({ name: "pay", use: "Records a payment", input: { invoice: text("Its id"), amount: { type: "number", about: "How much", required: true }, date: { type: "text", about: "The day", required: false } }, steps: [{ id: "pay", call: "ledger.payments.create", with: { invoiceId: "{input.invoice}", amount: "=input.amount", date: "=input.date" } }] } as never);
  change(b);
});
const PAID = "ledger.payments.create", pay = (invoice: string, amount: number, date?: string): Answer => ({ use: "pay", with: { invoice, amount, ...(date ? { date } : {}) } }), done: Answer = { say: "Done." };

describe("the same money twice", () => {
  it("goes once, and the second waits and says when the first went", async () => {
    const w = await on(payer(), model(pay("i-1", 60), done, pay("i-1", 60), done));
    assert.equal((await w.say("Pay 60 on it")).waiting.length, 0);
    const r = await w.say("Pay 60 on it");
    assert.equal(w.sent(PAID).length, 1); assert.equal(r.waiting.length, 1);
    assert.match(JSON.stringify(r.waiting[0]), /went out already on 15 June, to the same place and for the same amount/);
    await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true });
    assert.equal(w.sent(PAID).length, 2, "a yes lets it go");
  });
  it("is not got round by another conversation, another day on it, or two in one turn", async () => {
    const w = await on(payer(), model(pay("i-1", 60, "2026-06-15"), done, pay("i-1", 60, "2026-06-16"), /* waits, so nothing is said */ pay("i-2", 40), pay("i-2", 40), done));
    await w.say("Pay it", w.me, "one"); assert.equal((await w.say("Pay it", w.me, "two")).waiting.length, 1); assert.equal(w.sent(PAID).length, 1);
    assert.equal((await w.say("Pay the other", w.me, "three")).waiting.length, 1); assert.equal(w.sent(PAID).length, 2);
  });
  it("lets another amount, another invoice, and the next week's go", async () => {
    const w = await on(payer(), model(pay("i-1", 60), done, pay("i-1", 50), done, pay("i-2", 60), done, pay("i-2", 60), done));
    for (const s of ["One", "Two", "Three"]) assert.equal((await w.say(s)).waiting.length, 0);
    w.clock.move(7 * DAY); assert.equal((await w.say("Four")).waiting.length, 0); assert.equal(w.sent(PAID).length, 4);
  });
  it("tells whoever is asked anyway, once and not as a second question", async () => {
    const w = await on(payer((b) => { b.rules!.ask.money = "always"; }), model(pay("i-1", 60), done, pay("i-1", 60), done));
    const one = await w.say("Pay it"); assert.doesNotMatch(JSON.stringify(one.waiting), /went out already/);
    await w.agent.answer(one.waiting[0]!.id, { person: w.me, yes: true });
    const two = await w.say("Pay it"); assert.equal(two.waiting.length, 1); assert.match(JSON.stringify(two.waiting), /went out already on 15 June/);
    assert.equal(w.sent(PAID).length, 1);
  });
  it("counts one whose answer was lost, for it may have gone", async () => {
    const w = await on(payer(), model(pay("i-1", 60), done, pay("i-1", 60), done), { weather: [{ platform: "ledger", does: "answers twice", for: 1 }] as never });
    await w.say("Pay it"); const r = await w.say("Pay it");
    assert.equal(r.waiting.length, 1); assert.equal(w.practice.log().filter((l) => l.call === PAID && l.touched?.length).length, 1);
  });
  it("is let go where the file says so", async () => {
    const w = await on(payer((b) => { b.guards = { twice: "mark" }; }), model(pay("i-1", 60), done, pay("i-1", 60), done));
    await w.say("Pay it"); assert.equal((await w.say("Pay it")).waiting.length, 0); assert.equal(w.sent(PAID).length, 2);
  });
});
