// Work that begins with nobody there: a question goes to somebody named, or it is not done. A yes counts from nobody else.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { check } from "../../src/blueprint/check.ts";
import { read } from "../../src/blueprint/file.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { NotTheirs } from "../../src/runtime/agent.ts";
import { counts } from "../../src/runtime/who.ts";
import { CHASER, shelf } from "../help/ledger.ts";
import { made, model, on } from "../help/play.ts";

const OSRIC = { id: "osric.bell", name: "Osric Bell", email: "osric.bell@brightwater.example" }, CY = { id: "cy.lund", name: "Cy Lund", email: "cy.lund@brightwater.example" };
const chase = { use: "chase", with: { invoice: "i-1" } }, begin = { start: { on: "event", says: "An invoice is late" }, do: "Chase it" } as never;
const FLOW = { id: "tell", title: "Tell", about: "Tells", starts: [{ on: "event", platform: "ledger", event: "invoice.paid" }], input: {}, stuck: "person", steps: [{ id: "may", title: "Ask", ask: "Shall we?", who: "person" }] };
const agent = (change: (b: Blueprint) => void = () => {}) => made((b) => { for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never; b.rules.ask = { read: "never", send: "always" }; change(b); });
const play = async (change?: (b: Blueprint) => void) => { const w = await on(agent(change), model(chase, { say: "Told them." })); delete w.agent.w.stand; return { ...w, n: () => w.sent("chat.messages.send").length }; };
const named = (b: Blueprint) => { b.approvals = { standIn: OSRIC.email } as never; };

describe("a yes with nobody there", () => {
  it("is not asked of anybody where nobody is named, and nothing is done", async () => {
    const w = await play(), r = await w.agent.begin(begin); assert.equal(r.waiting.length, 0); assert.equal(w.n(), 0); assert.match(JSON.stringify(r.run.steps), /it began with nobody there, and nobody is named who may/);
  });
  it("on practice whoever tries it answers for the one who is not named yet, and only there", async () => {
    const w = await on(agent(), model(chase, { say: "Told them." })), r = await w.agent.begin(begin); assert.equal(r.waiting[0]!.who, w.me.name); await assert.rejects(w.agent.answer(r.waiting[0]!.id, { person: CY, yes: true }), NotTheirs); await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true }); assert.equal(w.sent("chat.messages.send").length, 1);
    const l = await on(agent(), model(chase, { say: "Told them." })); (l.agent.w as { on: string }).on = "live"; const got = await l.agent.begin(begin); assert.equal(got.waiting.length, 0); assert.match(JSON.stringify(got.run.steps), /nobody is named who may/);
  });
  it("is asked of whoever stands in, and of nobody else", async () => {
    const w = await play(named), r = await w.agent.begin(begin), id = r.waiting[0]!.id; assert.equal(r.waiting[0]!.who, OSRIC.email);
    for (const p of [CY, w.me]) await assert.rejects(w.agent.answer(id, { person: p, yes: true }), NotTheirs);
    assert.equal(w.n(), 0); await w.agent.answer(id, { person: OSRIC, yes: true }); assert.equal(w.n(), 1);
  });
  it("where somebody asked, it is still theirs to say", async () => {
    const w = await play(named), r = await w.say("Chase it"); await assert.rejects(w.agent.answer(r.waiting[0]!.id, { person: OSRIC, yes: true }), NotTheirs); await w.agent.answer(r.waiting[0]!.id, { person: w.me, yes: true }); assert.equal(w.n(), 1);
  });
  it("a question with nobody on it takes a yes from nobody", () => assert.equal(counts({}, { rules: [], label: "somebody", who: "person" }, CY), "Nobody is named who may say yes to this."));
  it("in a flow it is the same", async () => {
    const start = { start: { on: "event", says: "It came" } } as never, none = await play((b) => { b.flows = [FLOW as never]; }); await none.agent.startFlow("tell", {}, start);
    const [run] = await none.agent.flows().keeper.runs(); assert.notEqual(run!.state, "done"); assert.notEqual(run!.state, "waiting"); assert.match(run!.says ?? "", /nobody is named who may/);
    const w = await play((b) => { b.flows = [FLOW as never]; named(b); }); await w.agent.startFlow("tell", {}, start); const k = w.agent.flows().keeper, [r] = await k.runs();
    await assert.rejects(k.answer(r!.id, "may", { person: CY, yes: true }), /not one of those/); assert.equal((await k.answer(r!.id, "may", { person: OSRIC, yes: true })).state, "done");
  });
});

describe("check", () => {
  const says = (change: (b: Blueprint) => void, options = {}) => { const b = read(CHASER).blueprint as Blueprint; for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never; change(b); return check(b, shelf(), options).filter((p) => p.at === "approvals.standIn").map((p) => `${p.level} ${p.says}`); };
  const timed = (b: Blueprint) => { b.starts = [{ on: "message" }, { on: "schedule", cron: "0 9 * * *", zone: "Europe/London", do: "Look" }] as never; };
  it("warns where it starts by itself, a yes can be needed and nobody is named, and says how to name one", () => {
    const all = says(timed); assert.equal(all.length, 1); assert.match(all[0]!, /^note it also starts on a timetable, with nobody there, and "chase" asks for a yes\. .*standIn: name@company\.example\. When you try it, you answer for them$/);
  });
  it("says nothing with somebody named, with nobody asked, or where somebody is always there", () => {
    assert.deepEqual(says((b) => { timed(b); named(b); }), []); assert.deepEqual(says((b) => { timed(b); b.rules.approver = { platform: "ledger", call: "ledger.customers.list", field: "customers.0.email" }; }), []);
    assert.deepEqual(says((b) => { timed(b); b.rules.ask = { read: "never", send: "never" }; }), []); assert.deepEqual(says(() => {}), []);
  });
  it("a flow that starts by itself and asks whoever started it is told of, one that asks a group is not", () => {
    const calm = (b: Blueprint) => { b.rules.ask = { read: "never", send: "never" }; };
    assert.match(says((b) => { calm(b); b.flows = [FLOW as never]; }).join(), /^note it also starts on an event, .*"tell" asks/);
    assert.deepEqual(says((b) => { calm(b); b.flows = [{ ...FLOW, steps: [{ ...FLOW.steps[0], who: { group: "credit" } }] } as never]; }), []);
  });
  it("says where a setting does nothing yet, and where a channel cannot be written to", () => {
    const b = read(CHASER).blueprint as Blueprint; b.approvals = { standIn: OSRIC.email, remind: "4 hours" } as never; const list = check(b, shelf()), at = (p: string) => list.filter((x) => x.at === p).map((x) => `${x.level} ${x.says}`);
    assert.deepEqual(at("approvals.remind"), ["note nothing is done with this yet: it is kept in the file and changes nothing"]); assert.deepEqual(at("approvals.standIn"), []);
    const c = read(CHASER).blueprint as Blueprint; c.fronts = [{ id: "slack" }] as never; c.watch = { tell: { who: "The desk", where: { front: "slack", channel: "desk" } } } as never;
    assert.match(check(c, shelf()).filter((x) => x.at === "watch.tell.where").map((x) => `${x.level} ${x.says}`).join(), /^note written out as a project of its own, it cannot write to a channel by itself yet/);
  });
  it("where a rule may let the call go it is a note", () => {
    const book = { id: "chasing", title: "Chasing", owner: "o", rules: [{ id: "C-1", says: "Small ones go.", on: "chat.messages.send", then: { do: "allow" } }] };
    assert.match(says((b) => { timed(b); b.rules.books = ["chasing"]; }, { books: ["chasing"], book: () => ({ book }) }).join(), /^note .* where no rule says otherwise/);
  });
});
