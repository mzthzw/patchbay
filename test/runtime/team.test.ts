// Agents that work together: what each is told, what comes back, and who has the conversation.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { Team } from "../../src/flows/types.ts";
import type { Made } from "../../src/runtime/trial.ts";
import { made, model, on } from "../help/play.ts";

const lead = (team: Team, change: (b: Blueprint) => void = () => {}): Made => {
  const all: Record<string, Made> = {}, top = made((b) => { b.team = team; change(b); }, { team: async (n) => all[n] });
  for (const m of team.members) all[m.agent] = made((b) => { b.name = m.agent; b.title = m.agent; }, { team: async (n) => (n === top.blueprint.name ? top : all[n]) });
  return top;
};
const BOOKS = { agent: "books", when: "a figure is wanted", gives: { total: { type: "number" as const, about: "What is owed", required: true } }, most: { calls: 1 } };
const POST = { agent: "post", when: "somebody has to be told" };
const text = (x: { messages: { content: unknown }[] }) => JSON.stringify(x.messages);

test("lead: a member is told its part and what is shared, gives back fields, and is held to its calls", async () => {
  const p = model({ use: "ask_books", with: { say: "What does i-1 owe?", customer: "Northwind" } }, { use: "find_overdue", with: { over: 1 } }, { use: "find_overdue", with: { over: 2 } }, { say: "It owes 120" }, { give: { total: 120 } }, { use: "ask_post", with: { say: "Tell them" } }, { say: "Told" }, { say: "120, and they know" });
  const x = await on(lead({ how: "lead", members: [BOOKS, POST], shares: ["customer", "total"] }), p), r = await x.say("What is owed?");
  assert.equal(r.text, "120, and they know");
  assert.match(text(p.asks[1]!), /What does i-1 owe\?.*customer: Northwind.*total: What is owed/); assert.doesNotMatch(text(p.asks[1]!), /What is owed\?/);
  assert.match(x.results(p.asks[3]!)[0]!.content, /has made its 1 calls/);
  assert.match(x.results(p.asks[5]!)[0]!.content, /"total":\s*120/); assert.match(text(p.asks[6]!), /total: 120/);
});
test("pass: the other has the conversation from then on, and it does not go back for nothing", async () => {
  const p = model({ use: "pass_on", with: { to: "post", why: "They want a message sent", customer: "Tarn" } }, { use: "pass_on", with: { to: "invoice-chaser", why: "Not mine" } }, { say: "I am stuck with it" }, { say: "Sent" });
  const x = await on(lead({ how: "pass", members: [BOOKS, POST], shares: ["customer"] }), p), r = await x.say("Send them word");
  assert.equal(r.text, "I am stuck with it"); assert.match(text(p.asks[1]!), /They want a message sent.*customer: Tarn/);
  assert.match(x.results(p.asks[2]!)[0]!.content, /nothing new was found/);
  assert.equal((await x.say("And now?")).text, "Sent");
  assert.equal((await x.agent.flows().keeper.runs()).length, 0);
});
test("pass: what comes next in the conversation goes to whoever has it", async () => {
  const p = model({ use: "pass_on", with: { to: "post", why: "A message" } }, { say: "This is post" }, { say: "Still post" }), x = await on(lead({ how: "pass", members: [BOOKS, POST] }), p);
  const r = await x.say("Hello"); assert.equal(r.run.agent, "post"); assert.equal(r.text, "This is post");
  const s = await x.say("Are you there?"); assert.equal(s.run.agent, "post"); assert.match(text(p.asks[2]!), /This is post.*Are you there\?/);
});
test("side: all do it at once, one that waits for a yes holds it up, and what failed is named", async () => {
  const p = model({ use: "ask_all", with: { say: "Chase i-1" } }, { say: "It owes 120" }, { give: { total: 120 } }, { use: "chase", with: { invoice: "i-1" } }, { say: "I chased it" }, { say: "All done" });
  Object.assign(p, { name: "script" }); // Its answers come in one order.
  const x = await on(lead({ how: "side", members: [BOOKS, POST] }), p), r = await x.say("Chase it");
  assert.equal(r.run.state, "waiting"); const [w] = await x.agent.waiting(); assert.equal(w!.agent, "post");
  const s = await x.agent.answer(w!.id, { person: x.me, yes: true });
  assert.equal(s.text, "All done"); assert.match(x.results(p.asks[5]!)[0]!.content, /"books".*120.*"post".*I chased it/s);
});
test("a member stands under the lead's rule books as well", async () => {
  const book = { patchbay: 1, name: "house", title: "House", about: "House rules", rules: [{ id: "quiet", says: "No messages", on: "chat.messages.send", then: { do: "stop", tell: "No messages leave this house." } }] };
  const m = lead({ how: "lead", members: [BOOKS, POST] }); m.books = [book as never];
  const p = model({ use: "ask_post", with: { say: "Chase i-1" } }, { use: "chase", with: { invoice: "i-1" } }, { say: "I may not" }, { say: "No" }), x = await on(m, p); await x.say("Chase it");
  assert.match(x.results(p.asks[2]!)[0]!.content, /No messages leave this house/); assert.equal(x.sent("chat.messages.send").length, 0);
});
