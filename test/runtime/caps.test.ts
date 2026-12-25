// The limits of an agent: the largest amount, changes and messages in a run, one record in a day, one person in a week.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint, Tool } from "../../src/blueprint/types.ts";
import { recordOf, sentTo } from "../../src/runtime/caps.ts";
import { shelf } from "../help/ledger.ts";
import { LATE, made, model, on } from "../help/play.ts";

const field = (type: string, about: string) => ({ type, about, required: true }) as never;
const TOOLS = [
  { name: "pay", use: "Records a payment", input: { amount: field("number", "How much") }, steps: [{ id: "pay", call: "ledger.payments.create", with: { invoiceId: "i-1", amount: "input.amount" } }] },
  { name: "write", use: "Writes to somebody", input: { to: field("text", "Whom") }, steps: [{ id: "say", call: "chat.messages.send", with: { channel: "input.to", text: "Hello" } }] },
  { name: "note", use: "Notes it on an invoice", input: { invoice: field("text", "Which") }, steps: [{ id: "it", call: "ledger.invoices.update", with: { invoiceId: "input.invoice", reference: "R-1" } }] },
] as unknown as Tool[];
const agent = (limits: object, change: (b: Blueprint) => void = () => {}) => made((b) => {
  b.tools = TOOLS; b.platforms.find((p) => p.id === "ledger")!.money = "whole"; (b as { limits?: object }).limits = limits;
  for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never;
  b.rules.ask = { read: "never", send: "never", money: "never", create: "never", change: "never" }; change(b);
});
const use = (...list: [string, unknown][]) => [...list.map(([use, w]) => ({ use, with: w as Record<string, unknown> })), { say: "Done." }];
// A place with a comma in its name stands for a message to two.
const GIVEN = { given: { ...LATE, "chat.Channel": [{ channelId: "ch-1", name: "One" }, { channelId: "ch-1, ch-2", name: "Both" }] } };
const DAY = 864e5;

describe("reading what is counted", () => {
  it("finds everybody a message goes to, each once", () => {
    assert.deepEqual(sentTo({ message: { subject: "x", toRecipients: [{ emailAddress: { address: "ines@brightwater.example", name: "Ines" } }], ccRecipients: [{ emailAddress: { address: "INES@brightwater.example" } }, { emailAddress: { address: "osric@brightwater.example" } }] } }), ["ines@brightwater.example", "osric@brightwater.example"]);
    assert.deepEqual(sentTo({ to: "Ines Holm <ines@brightwater.example>, osric@brightwater.example" }), ["ines@brightwater.example", "osric@brightwater.example"]);
    assert.deepEqual(sentTo({ raw: Buffer.from("To: ines@brightwater.example,\r\n osric@brightwater.example\r\nBcc: orla@brightwater.example\r\nSubject: x\r\n\r\nTo: nobody@brightwater.example").toString("base64url") }), ["ines@brightwater.example", "osric@brightwater.example", "orla@brightwater.example"]);
    assert.deepEqual(sentTo({ text: "to all" }), []);
  });
  it("knows a record by its address, and otherwise by the ids beside it", () => {
    assert.equal(recordOf(shelf().get("ledger.invoices.update")!, { invoiceId: "i-1", reference: "x" }), "i-1");
    assert.equal(recordOf({ ...shelf().get("ledger.payments.create")! }, { invoiceId: "i-1", amount: 3 }), "invoiceId=i-1");
    assert.equal(recordOf(shelf().get("ledger.payments.create")!, { amount: 3 }), undefined);
  });
});
describe("the largest amount", () => {
  const paid = async (amount: number, limits: object, change?: (b: Blueprint) => void) => { const port = model(...use(["pay", { amount }])), w = await on(agent(limits, change), port), r = await w.say("Pay"); return { n: w.sent("ledger.payments.create").length, r, heard: JSON.stringify(port.asks.at(-1)!.messages) }; };
  it("goes up to it and not a penny over, and nobody is asked", async () => {
    assert.equal((await paid(100, { amount: { most: 100, currency: "GBP" } })).n, 1);
    const over = await paid(100.01, { amount: { most: 100, currency: "GBP" } }, (b) => { b.rules.ask!.money = "always" as never; }); assert.equal(over.n, 0); assert.equal(over.r.waiting.length, 0); assert.match(over.heard, /never moves more than 100(\.00)? GBP, whoever says yes/);
  });
  it("a debit written with a minus is as large", async () => assert.equal((await paid(-500, { amount: { most: 100, currency: "GBP" } })).n, 0));
});
describe("in one run", () => {
  it("makes so many changes and no more, and begins anew with the next", async () => {
    const w = await on(agent({ writes: 2 }), model(...use(["note", { invoice: "i-1" }], ["note", { invoice: "i-2" }], ["note", { invoice: "i-1" }]), ...use(["note", { invoice: "i-1" }]))); await w.say("Go"); assert.equal(w.sent("ledger.invoices.update").length, 2); await w.say("Again"); assert.equal(w.sent("ledger.invoices.update").length, 3);
  });
  it("counts messages by whom they reach", async () => {
    const w = await on(agent({ sends: 3 }), model(...use(["write", { to: "ch-1, ch-2" }], ["write", { to: "ch-1, ch-2" }], ["write", { to: "ch-1" }])), GIVEN); await w.say("Go"); assert.equal(w.sent("chat.messages.send").length, 2);
  });
  it("gives back what the platform refused", async () => {
    const w = await on(agent({ writes: 1 }), model(...use(["note", { invoice: "i-none" }], ["note", { invoice: "i-1" }]))); await w.say("Go"); assert.deepEqual(w.sent("ledger.invoices.update").map((l) => l.status), [404, 200]);
  });
});
describe("over days", () => {
  it("changes one record so often in a day, whichever conversation it is, and again tomorrow", async () => {
    const one = () => use(["note", { invoice: "i-1" }]), w = await on(agent({ recordDay: 2 }), model(...one(), ...one(), ...one(), ...use(["note", { invoice: "i-2" }]), ...one())), n = () => w.sent("ledger.invoices.update").length;
    await w.say("1", w.me, "a"); await w.say("2", w.me, "b"); await w.say("3", w.me, "c"); assert.equal(n(), 2); await w.say("4", w.me, "d"); assert.equal(n(), 3);
    await w.clock.wait(DAY); await w.say("5", w.me, "e"); assert.equal(n(), 4);
  });
  it("writes to one person so often in a week by itself, and always answers whoever writes to it", async () => {
    const one = () => use(["write", { to: "ch-1" }]), w = await on(agent({ samePerson: 2 }), model(...Array.from({ length: 6 }, one).flat()), GIVEN), n = () => w.sent("chat.messages.send").length, go = () => w.agent.begin({ start: { on: "schedule", says: "Each morning" }, do: "Go" } as never);
    await go(); await w.clock.wait(3 * DAY); await go(); await go(); assert.equal(n(), 2); await w.say("Write to them"); assert.equal(n(), 3);
    await w.clock.wait(4 * DAY + 1000); await go(); assert.equal(n(), 4); await go(); assert.equal(n(), 4);
  });
});
describe("how much is asked of it", () => {
  const hello = Array.from({ length: 6 }, () => ({ say: "Hello." }));
  it("takes so many messages of one person in a day, whichever conversation, and of others still", async () => {
    const w = await on(agent({ personDay: 2 }), model(...hello)), other = { ...w.me, id: "ines.holm", name: "Ines Holm" }; await w.say("1", w.me, "a"); await w.say("2", w.me, "b");
    const no = await w.say("3", w.me, "c"); assert.equal(no.run.state, "stopped"); assert.match(no.text, /You have written 2 messages today/); assert.equal((await w.say("4", other, "d")).run.state, "done");
    await w.clock.wait(DAY); assert.equal((await w.say("5", w.me, "c")).run.state, "done");
  });
  it("takes so many messages in one conversation, and begins anew in the next", async () => {
    const w = await on(agent({ talk: 2 }), model(...hello)); await w.say("1"); await w.say("2"); const no = await w.say("3"); assert.equal(no.run.state, "stopped"); assert.match(no.text, /begin a new one/); assert.equal((await w.say("1", w.me, "next")).run.state, "done");
  });
  it("makes so many calls to one platform in a day, and none to another is counted with them", async () => {
    const w = await on(agent({}, (b) => { b.platforms.find((p) => p.id === "ledger")!.perDay = 2; }), model(...use(["note", { invoice: "i-1" }], ["note", { invoice: "i-1" }], ["note", { invoice: "i-1" }], ["write", { to: "ch-1" }]), ...use(["note", { invoice: "i-1" }])), GIVEN); await w.say("Go");
    assert.equal(w.practice.log().filter((l) => l.platform === "ledger").length, 2); assert.equal(w.sent("chat.messages.send").length, 1); await w.clock.wait(DAY); await w.say("Go"); assert.equal(w.practice.log().filter((l) => l.platform === "ledger").length, 3);
  });
});
