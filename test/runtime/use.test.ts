// The agent where the model is somebody else's: one tool at a time, with the rules, the asking and the record of a turn of
// its own, and what was settled in between told once.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { made, model, on } from "../help/play.ts";

const free = (b: Blueprint) => { b.rules!.ask = { read: "never", send: "never", money: "never", create: "never" }; };
const book = (rule: object): RuleBook => ({ patchbay: 1, name: "desk", title: "Desk", rules: [{ id: "D-1", ...rule }] }) as unknown as RuleBook;
const chase = (id: string, more: object = {}) => ({ talk: "t", id, name: "chase", input: { invoice: "i-1" }, ...more });

test("one tool is used as in a turn, and the same use twice is one", async () => {
  const w = await on(made(free), model()), a = await w.agent.use(chase("u1", { person: w.me, said: ["Chase INV-0042"] }));
  assert.equal(a.error, undefined); assert.equal(w.sent("chat.messages.send").length, 1);
  assert.deepEqual(await w.agent.use(chase("u1", { person: w.me })), a); assert.equal(w.sent("chat.messages.send").length, 1);
  assert.equal((await w.agent.use({ talk: "t", id: "u2", name: "nothing_like_it", input: {}, person: w.me })).error, true);
});

test("what needs a yes waits, holds up nothing, and what came of it is told once", async () => {
  const w = await on(made(), model()), a = await w.agent.use(chase("u1", { person: w.me }));
  assert.match(a.text, /waits for/); assert.ok(a.waiting?.id); assert.equal(w.sent("chat.messages.send").length, 0);
  const b = await w.agent.use({ talk: "t", id: "u2", name: "find_overdue", input: { over: 5 }, person: w.me }); assert.match(b.text, /INV-0042/);
  const t = await w.agent.answer(a.waiting!.id, { person: w.me, yes: true }); assert.equal(w.sent("chat.messages.send").length, 1); assert.ok(t.text);
  const [told, ...rest] = await w.agent.news("t", w.me); assert.match(told!, /settled.*chase/s); assert.deepEqual(rest, []); assert.deepEqual(await w.agent.news("t", w.me), []);
  assert.doesNotMatch((await w.agent.use(chase("u1", { person: w.me }))).text, /waits for/); assert.equal(w.sent("chat.messages.send").length, 1);
});

test("news goes to the person whose it is, and in front of the next answer", async () => {
  const w = await on(made(), model()), a = await w.agent.use(chase("u1", { person: w.me }));
  await w.agent.answer(a.waiting!.id, { person: w.me, yes: false });
  assert.deepEqual(await w.agent.news("t", { ...w.me, id: "somebody-else" }), []);
  assert.match((await w.agent.use({ talk: "t", id: "u2", name: "find_overdue", input: { over: 5 }, person: w.me })).text, /^\[Something that waited is settled/); assert.equal(w.sent("chat.messages.send").length, 0);
});

test("two uses at once go one after the other", async () => {
  const w = await on(made(free), model()), got = await Promise.all(["u1", "u2"].map((id) => w.agent.use({ talk: "t", id, name: "find_overdue", input: { over: 5 }, person: w.me })));
  for (const g of got) assert.match(g.text, /INV-0042/);
});

test("a rule on starting stops the first use and sends nothing", async () => {
  const w = await on(made(free, { books: [book({ says: "Nobody today.", on: "start", then: { do: "stop", tell: "We are closed." } })] }), model()), a = await w.agent.use(chase("u1", { person: w.me, said: ["Chase it"] }));
  assert.equal(a.error, true); assert.match(a.text, /We are closed/); assert.equal(w.sent("chat.messages.send").length, 0);
  assert.match((await w.agent.begun({ talk: "n", start: { on: "schedule", says: "every day" }, do: "Look for late ones" }) as { stop: string }).stop, /We are closed/);
});

test("somebody who asks for a person is handed over, and what follows is only a draft", async () => {
  const w = await on(made((b) => { free(b); b.handover = { to: [{ who: "Support", where: { front: "web", channel: "#support" } }] }; }), model());
  const a = await w.agent.use(chase("u1", { person: w.me, said: ["I want to speak to a human"] }));
  assert.match(a.text, /handed this over to a person/); assert.equal((await w.agent.handovers()).length, 1);
});

test("an answer goes out as it may, or has to be written again", async () => {
  const w = await on(made(free, { books: [book({ says: "Never call anything safe.", on: "answer", when: "text contains \"safe to sell\"", then: { do: "stop", tell: "That is not for us to say." } })] }), model());
  assert.deepEqual(await w.agent.may({ talk: "t", text: "Three are late.", person: w.me }), { text: "Three are late." });
  const no = await w.agent.may({ talk: "t", text: "The jars are safe to sell.", person: w.me }); assert.ok("again" in no || !/safe to sell/.test(no.text), JSON.stringify(no));
});

test("what begins by itself comes as its first message, and what the model is shown has no passing on", async () => {
  const w = await on(made(free), model()), a = await w.agent.begun({ talk: "n", start: { on: "schedule", says: "every day at 9" }, do: "Look for late ones" }) as { text: string };
  assert.match(a.text, /began by itself \(every day at 9\)/); assert.match(a.text, /Look for late ones/);
  const s = w.agent.shown(w.me); assert.ok(s.tools.some((t) => t.name === "chase")); assert.match(s.system, /Never chase one that is in dispute/); assert.ok(!s.tools.some((t) => t.name === "pass_on"));
});

test("what a run may write is counted over the turn, begins anew with the next message, and a message counts once", async () => {
  const w = await on(made((b) => { free(b); (b as { limits?: object }).limits = { sends: 1, personDay: 2 }; }), model()), to = (id: string, invoice: string, more: object = {}) => w.agent.use({ talk: "t", id, name: "chase", input: { invoice }, person: w.me, ...more });
  await to("u1", "i-1", { said: ["Chase them"] }); assert.match((await to("u2", "i-2")).text, /sent 1 messages in this run/); assert.equal(w.sent("chat.messages.send").length, 1);
  await to("u3", "i-2", { said: ["And the other"] }); assert.equal(w.sent("chat.messages.send").length, 2);
  assert.match((await to("u4", "i-2", { said: ["Once more"] })).text, /written 2 messages today/);
});

test("what began by itself is judged once, and its tools count together", async () => {
  const w = await on(made((b) => { free(b); (b as { limits?: object }).limits = { sends: 1 }; for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never; }, { books: [book({ says: "Once a day.", on: "start", then: { do: "limit", most: 1, of: "calls", per: "day" } })] }), model());
  await w.agent.begun({ talk: "t", start: { on: "schedule", says: "every day" }, do: "Look for late ones" });
  const one = await w.agent.use(chase("u1")); assert.equal(one.error, undefined, one.text); assert.match((await w.agent.use({ talk: "t", id: "u2", name: "chase", input: { invoice: "i-2" } })).text, /in this run/); assert.equal(w.sent("chat.messages.send").length, 1);
});
