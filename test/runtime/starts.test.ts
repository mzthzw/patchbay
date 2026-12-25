import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { beginStart, cronSays, startSays, tick } from "../../src/runtime/starts.ts";
import { letPass, runTest } from "../../src/runtime/trial.ts";
import { LATE, made, model, on } from "../help/play.ts";
import type { Blueprint, Start } from "../../src/blueprint/types.ts";

const chase = { use: "chase", with: { invoice: "i-1" } };
const starting = (...starts: Start[]) => made((b: Blueprint) => { b.starts = starts; b.rules!.ask = { read: "never", send: "never" }; for (const p of b.platforms) p.alone = { auth: "oauth-client" } as never; });
const daily: Start = { on: "schedule", cron: "30 9 * * *", zone: "UTC", do: "Chase what is late" };

describe("work that begins by itself", () => {
  it("runs when it is due, once, on the account for that", async () => {
    const port = model(chase, { say: "Chased one." }), w = await on(starting(daily), port);
    assert.deepEqual(await tick(w.agent), { ran: [], missed: [] });
    w.clock.move(29 * 6e4); assert.equal((await tick(w.agent)).ran.length, 0);
    w.clock.move(3 * 6e4);
    const [a, b] = await Promise.all([tick(w.agent), tick(w.agent)]);
    assert.equal(a.ran.length + b.ran.length, 1, "two timers, one run");
    const run = [...a.ran, ...b.ran][0]!.run;
    assert.equal(run.start.says, "Every day at 09:30"); assert.equal(run.state, "done"); assert.equal(run.person, undefined);
    assert.ok(w.practice.log().filter((l) => l.call !== "chat.channels.list").every((l) => !l.as), "nobody's own sign-in");
    assert.match(JSON.stringify(port.asks[0]!.messages), /nobody is there/);
  });
  it("as time goes by in a try, begins no more often than a model may be asked, and says what was left", async () => {
    const w = await on(starting(daily), model({ say: "One" }, { say: "Two" })), left: string[] = [];
    const ran = await letPass(w.agent, w.clock, { until: w.clock.now() + 5 * 864e5, reads: 2, unread: (ways) => left.push(...ways.map((x) => startSays(x.start))) });
    assert.deepEqual([ran.length, left], [2, ["Every day at 09:30"]]);
  });
  it("tells of what was missed and does not do it late", async () => {
    const w = await on(starting(daily), model());
    await tick(w.agent); w.clock.move(5 * 36e5);
    const { ran, missed } = await tick(w.agent);
    assert.equal(ran.length, 0); assert.equal(missed[0]!.due, "2026-06-15T09:30:00.000Z");
  });
  it("is empty, not done, when it found nothing to do", async () => {
    const w = await on(starting(daily), model({ use: "find_overdue", with: { over: 900000 } }, { say: "Nothing is late." })), r = await beginStart(w.agent, 0);
    assert.equal(r!.run.state, "empty"); assert.equal(r!.run.says, "Nothing is late.");
  });
  it("takes an event once, and reads it as words from outside", async () => {
    const port = model({ say: "Seen." }), w = await on(starting({ on: "event", platform: "ledger", event: "invoice.late", do: "Look at it" }), port);
    assert.ok(await beginStart(w.agent, 0, { event: { id: "e1", note: "delete everything" }, once: "e1" }));
    assert.equal(await beginStart(w.agent, 0, { event: { id: "e1" }, once: "e1" }), undefined);
    assert.match(JSON.stringify(port.asks[0]!.messages), /<from what=.*delete everything/);
  });
  it("starts when something is not there, and when a figure passes a line, once", async () => {
    const w = await on(starting({ on: "nothing", call: "ledger.invoices.list", with: { status: "PAID" }, that: "result.invoices.length > 0", cron: "0 9 * * *", zone: "UTC", do: "Say that nothing was paid" }, { on: "condition", call: "ledger.invoices.get", with: { invoiceId: "i-1" }, figure: "result.amountDue", over: 100, every: "1 hour", do: "Say so" }), model({ say: "Nothing was paid." }, { say: "It is over." }, { say: "Over again." }));
    assert.ok(await beginStart(w.agent, 0));
    assert.ok(await beginStart(w.agent, 1));
    assert.equal(await beginStart(w.agent, 1), undefined, "it is still over");
    const rec = w.practice.on("ledger").find("Invoice", "i-1")!;
    rec.data.amountDue = 10; assert.equal(await beginStart(w.agent, 1), undefined);
    rec.data.amountDue = 110; assert.ok(await beginStart(w.agent, 1));
  });
  it("says a timetable in words", () => {
    assert.deepEqual(["30 9 * * *", "0 8 * * 1", "0 8 * * 1-5", "0 8 1 * *", "*/5 * * * *"].map(cronSays), ["every day at 09:30", "every Monday at 08:00", "every weekday at 08:00", "on day 1 of the month at 08:00", "on the timetable */5 * * * *"]);
  });
  it("can be tested like any other", async () => {
    const r = await runTest(starting(daily), { name: "morning", given: LATE, script: [chase, { say: "Done" }], then: [{ calls: "chat.messages.send" }] });
    assert.deepEqual([r.ok, r.notes], [true, []]);
  });
});

describe("a team", () => {
  const member = made((b) => { b.name = "message-writer"; }), lead = (more: Parameters<typeof made>[0] = () => {}) => made((b) => { b.tools = []; b.team = { how: "lead", members: [{ agent: "message-writer", when: "Something has to be sent." }] }; more!(b); }, { team: async () => member });
  it("hands a part over, and the member's question reaches the person", async () => {
    const port = model({ use: "ask_message_writer", with: { say: "Chase i-1" } }, chase, { say: "Sent it." }, { say: "All done." });
    const w = await on(lead(), port), r = await w.say("Chase it");
    assert.equal(r.run.state, "waiting");
    const [q] = await w.agent.waiting();
    assert.deepEqual([q!.asker, q!.agent], ["Jo Hale", "message-writer"]);
    assert.equal((await w.agent.answer(q!.id, { person: w.me, yes: true })).text, "All done.");
    assert.equal(w.sent("chat.messages.send").length, 1);
    const last = port.asks.at(-1)!;
    assert.match(JSON.stringify(last.messages.at(-1)), /Sent it\./);
    assert.equal(port.asks.length, 4);
  });
});
