// Rule books held against the calls an agent makes as it runs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../../src/rules/check.ts";
import { knownCall } from "../../src/rules/known.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { shelf } from "../help/ledger.ts";
import { made, model, on } from "../help/play.ts";
import { runTest, unproved } from "../../src/runtime/trial.ts";

const back = { use: "chase", with: { invoice: "i-1" } };
const book = (when: string): RuleBook => ({ patchbay: 1, name: "back", title: "Money back", rules: [{ id: "B-1", says: "No more than 100 at once.", on: "chat.messages.send", when, then: { do: "stop", tell: "That is over 100" } }] }) as unknown as RuleBook;
/** A call that has a field of its own called `input`, as every write of Shopify has. */
function own() { const calls = shelf(); calls.get("chat.messages.send")!.body!.fields!.input = { type: "object", fields: { amount: { type: "number" } } }; return calls; }
const gives = (amount: number) => (b: ReturnType<typeof made>["blueprint"]) => { const tell = (b.tools.find((t) => t.name === "chase")!.steps as { id: string; with?: Record<string, unknown> }[]).find((s) => s.id === "tell")!; tell.with!.input = { amount }; };

test("a rule on a call with a field called input reads that field, and not what the tool was given", async () => {
  for (const [amount, stopped] of [[100, false], [101, true]] as const) {
    const w = await on(made(gives(amount), { calls: own(), books: [book("input.amount > 100")] }), model(back, { say: "Done." })), r = await w.say("Chase it");
    assert.equal(r.run.state === "waiting", !stopped, JSON.stringify(r.run.state)); assert.equal(JSON.stringify(r.run).includes("That is over 100"), stopped);
  }
});
test("where a call has no such field, input is what the tool was given", async () => {
  const w = await on(made(() => {}, { books: [book('input.invoice == "i-1"')] }), model(back, { say: "Done." })), r = await w.say("Chase it");
  assert.match(JSON.stringify(r.run), /That is over 100/);
});
test("the check reads it the same way", () => {
  const calls = own(), known = { calls: [knownCall(calls.get("chat.messages.send")!)], today: "2026-06-15" } as never;
  const stops = (b: RuleBook, k: never) => check([b], k).findings.filter((f) => f.level === "stop");
  assert.deepEqual(stops(book("input.amount > 100"), known), []);
  const [f] = stops(book('input.invoice == "i-1"'), known); assert.equal(f!.level, "stop"); assert.match(f!.says, /field of its own called "input".*watch the tool/);
  assert.deepEqual(stops(book('input.invoice == "i-1"'), { calls: [knownCall(shelf().get("chat.messages.send")!)], today: "2026-06-15" } as never), []);
});

const guests = (when: string, then: object = { do: "stop", tell: "This is only for the office." }): RuleBook => ({ patchbay: 1, name: "door", title: "Who may use it", rules: [{ id: "D-1", says: "Only the office may use it.", on: "start", when, then }] }) as unknown as RuleBook;
const list = { use: "find_overdue", with: { over: 5 } }, ORLA = { id: "p-orla", name: "Orla Fenwick", email: "orla.fenwick@northwind.example" }, OUTSIDER = { id: "x-1", name: "Rolf Aske", email: "rolf@elsewhere.example" };
test("a rule on the start holds when a person writes, each time they do, and for nobody it does not name", async () => {
  const w = await on(made(() => {}, { books: [guests('not (person.email ends with "@northwind.example")')] }), model(list, { say: "INV-0042 is late." }));
  for (const text of ["Which are late?", "Please"]) {
    const no = await w.say(text, OUTSIDER); assert.equal(no.run.state, "stopped"); assert.match(no.text, /^This is only for the office\./); assert.equal(no.run.calls, 0);
  }
  assert.equal(w.sent("ledger.invoices.list").length, 0);
  const yes = await w.say("Which are late?", ORLA, "orla"); assert.equal(yes.run.state, "done"); assert.equal(w.sent("ledger.invoices.list").length, 1);
});
test("a rule about what a platform reports does not hold up a person", async () => {
  const w = await on(made(() => {}, { books: [guests("event.amount < 10")] }), model({ say: "Hello." })); assert.equal((await w.say("Hello")).run.state, "done");
});
test("a limit on starting counts each message, and holds the one after it", async () => {
  const w = await on(made(() => {}, { books: [{ ...guests(""), rules: [{ id: "D-2", says: "Two a day.", on: "start", then: { do: "limit", most: 2, of: "calls", per: "day" } }] } as unknown as RuleBook] }), model({ say: "One." }, { say: "Two." }, { say: "Three." }));
  const states = []; for (const t of ["1", "2", "3"]) states.push((await w.say(t)).run.state); assert.deepEqual(states, ["done", "done", "stopped"]);
});
test("a test says which rules nobody read, and which lists came back empty in all of them", async () => {
  const sentence = { patchbay: 1, name: "words", title: "Words", rules: [{ id: "W-1", says: "Never say that something is safe to sell.", on: "answer", then: { do: "stop", tell: "Not for us to say" } }] } as unknown as RuleBook;
  const owes = { patchbay: 1, name: "owes", title: "Owes", facts: { late: { type: "list", about: "What is late", read: { call: "ledger.invoices.list", with: { status: "VOID" }, give: "result.invoices" } } }, rules: [{ id: "O-1", says: "Nothing goes out while something is late.", on: "chat.messages.send", when: "count(late) > 0", then: { do: "stop", tell: "Something is late" } }] } as unknown as RuleBook;
  const one = made((b) => { delete (b as { rules?: unknown }).rules; }, { books: [sentence, owes] }), t = await runTest(one, { name: "says it", given: { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-0042", status: "APPROVED", total: 120, amountDue: 120 }] }, say: ["Chase it"], script: [back, { say: "The jars are safe to sell." }], then: [{ answer: "safe" }] } as never);
  assert.deepEqual(t.rules, { unread: ["W-1"], empty: ["ledger.invoices.list"] }, JSON.stringify(t.met) + t.notes.join());
  const [a, c] = unproved([t]); assert.match(a!, /Not judged by anybody: W-1\. It is a sentence/); assert.match(c!, /Rules read ledger\.invoices\.list, and nothing came back in any test/);
  assert.deepEqual(unproved([{ ...t, rules: { empty: ["a.b"] } }, { ...t, rules: { found: ["a.b"] } }]), []);
});
test("asked again, it says what is different and what was done before that", async () => {
  // The invoice is paid between the asking and the yes, and the yes comes too late for what was read.
  const w = await on(made(), model(back, { say: "Done." })), r = await w.say("Chase it"), [asked] = await w.agent.waiting();
  assert.equal(r.run.state, "waiting"); w.practice.records("ledger.Invoice").find((x) => x.id === "i-1")!.data.number = "INV-0099"; w.clock.move(3 * 3600_000);
  await assert.rejects(w.agent.answer(asked!.id, { person: w.me, yes: true }), (e: Error) => { assert.match(e.message, /has changed since you were asked: in "[^"]+", text was "INV-0042 is late" and is now "INV-0099 is late"\. Nothing was written/); return true; });
  assert.equal(w.sent("chat.messages.send").length, 0); assert.equal((await w.agent.waiting()).length, 1);
});
