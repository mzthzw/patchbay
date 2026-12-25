// Quiet hours: what goes out by itself waits for their end, is looked at again, and goes out then.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { check } from "../../src/blueprint/check.ts";
import { read } from "../../src/blueprint/file.ts";
import { quietEnd, type Quiet } from "../../src/runtime/quiet.ts";
import { COLLEAGUE, letPass } from "../../src/runtime/trial.ts";
import { CHASER, shelf } from "../help/ledger.ts";
import { made, model, on } from "../help/play.ts";

const at = (s: string) => Date.parse(`${s}Z`), ends = (rows: Quiet[], now: string, zone = "UTC") => { const e = quietEnd(rows, zone, at(now)); return typeof e === "number" ? new Date(e).toISOString().slice(0, 16) : e; };
const NIGHT: Quiet[] = [{ from: "20:00", to: "08:00", days: ["all"] }];
describe("when they end", () => {
  it("over midnight, by day, and in the agent's own time", () => {
    assert.equal(ends(NIGHT, "2026-06-15T19:59"), undefined); assert.equal(ends(NIGHT, "2026-06-15T20:00"), "2026-06-16T08:00"); assert.equal(ends(NIGHT, "2026-06-16T03:07"), "2026-06-16T08:00"); assert.equal(ends(NIGHT, "2026-06-16T08:00"), undefined);
    assert.equal(ends(NIGHT, "2026-06-16T07:30", "Europe/London"), undefined); assert.equal(ends(NIGHT, "2026-06-15T19:30", "Europe/London"), "2026-06-16T07:00");
  });
  it("a night belongs to the day it begins on", () => {
    const week: Quiet[] = [{ from: "20:00", to: "08:00", days: ["weekdays"] }];
    assert.equal(ends(week, "2026-06-20T03:00"), "2026-06-20T08:00"); // Friday's night, on Saturday
    assert.equal(ends(week, "2026-06-20T21:00"), undefined); assert.equal(ends(week, "2026-06-22T03:00"), undefined); // Sunday's night, on Monday
  });
  it("joins those that touch, and knows when there is no end", () => {
    assert.equal(ends([...NIGHT, { from: "00:00", to: "00:00", days: ["weekend"] }], "2026-06-19T21:00"), "2026-06-22T08:00");
    assert.equal(ends([{ from: "08:00", to: "20:00" }, ...NIGHT], "2026-06-15T12:00"), "never");
  });
  it("over the night the clocks change", () => assert.equal(ends(NIGHT, "2026-10-24T22:00", "Europe/London"), "2026-10-25T08:00"));
});

const agent = (quiet: Quiet[], change: (b: Blueprint) => void = () => {}) => made((b) => {
  (b as { work?: object }).work = { quiet }; for (const p of b.platforms) p.alone = { auth: p.id === "chat" ? "oauth-client" : "key" } as never;
  b.starts = [...b.starts.filter((s) => s.on === "message")]; b.rules.ask = { read: "never", send: "never", money: "never", create: "never", change: "never" }; change(b);
});
const chase = { use: "chase", with: { invoice: "i-1" } }, begin = { start: { on: "event", says: "An invoice is late" }, do: "Chase it" } as never;
const play = async (time: string, quiet: Quiet[], script: Parameters<typeof model>, change?: (b: Blueprint) => void) => { const w = await on(agent(quiet, change), model(...script), { today: "2026-06-15" }), to = at(time) - w.clock.now(); if (to > 0) await w.clock.wait(to); return { ...w, n: () => w.sent("chat.messages.send").length }; };

describe("what it sends", () => {
  it("by itself in the night waits, and goes out once in the morning", async () => {
    const w = await play("2026-06-15T22:00", NIGHT, [chase, { say: "Told them." }]), r = await w.agent.begin(begin);
    assert.equal(w.n(), 0); assert.equal(r.run.state, "waiting"); assert.match(r.run.says, /Waits until Tuesday.* 08:00, when the quiet hours end/); assert.equal((await w.agent.waiting()).length, 0, "nobody is asked");
    assert.deepEqual(await w.agent.late(), []); assert.equal(w.n(), 0); assert.equal(new Date(await w.agent.nextLook()).toISOString(), "2026-06-16T08:00:00.000Z");
    const [t] = await letPass(w.agent, w.clock, { until: at("2026-06-16T12:00") }); assert.equal(w.n(), 1); assert.equal(t!.text, "Told them."); assert.equal(t!.run.id, r.run.id, "the same run goes on"); await w.agent.late(); assert.equal(w.n(), 1);
  });
  it("by day goes at once, and so does what somebody asks for in the night", async () => {
    const day = await play("2026-06-15T12:00", NIGHT, [chase, { say: "Told them." }]); await day.agent.begin(begin); assert.equal(day.n(), 1);
    const night = await play("2026-06-15T22:00", NIGHT, [chase, { say: "Told them." }]); await night.say("Chase it"); assert.equal(night.n(), 1);
  });
  it("is looked at again in the morning: what has changed by then goes out as it is then", async () => {
    const w = await play("2026-06-15T22:00", NIGHT, [chase, { say: "Told them." }]); await w.agent.begin(begin);
    w.practice.records("ledger.Invoice").find((x) => x.id === "i-1")!.data.number = "INV-0099";
    await letPass(w.agent, w.clock, { until: at("2026-06-16T09:00") }); assert.match(JSON.stringify(w.practice.records("chat.Message")), /INV-0099 is late/);
  });
  it("waits for its yes first, and a yes given at night holds until the morning", async () => {
    const w = await play("2026-06-15T22:00", NIGHT, [chase, { say: "Told them." }], (b) => { b.rules.ask!.send = "always" as never; (b as { approvals?: object }).approvals = { standIn: COLLEAGUE.email }; }), r = await w.agent.begin(begin); assert.equal(r.waiting.length, 1);
    const y = await w.agent.answer(r.waiting[0]!.id, { person: COLLEAGUE, yes: true }); assert.equal(w.n(), 0); assert.equal(y.waiting.length, 0); assert.equal(y.run.state, "waiting");
    await letPass(w.agent, w.clock, { until: at("2026-06-16T09:00") }); assert.equal(w.n(), 1); assert.equal((await w.agent.waiting()).length, 0);
  });
  it("in a flow waits as well, and the flow goes on in the morning", async () => {
    const flow = { id: "tell", title: "Tell", about: "Tells", starts: [{ on: "event", event: "ledger.x" }], input: { invoice: { type: "text", about: "Which", required: true } }, stuck: "person", steps: [{ id: "a", title: "Tell them", do: [{ id: "it", call: "chat.messages.send", with: { channel: "setting.channel", text: "Late" } }] }] };
    const w = await play("2026-06-15T22:00", NIGHT, [], (b) => { b.flows = [flow as never]; }); await w.agent.startFlow("tell", { invoice: "i-1" }, { start: { on: "event", says: "It came" } } as never);
    assert.equal(w.n(), 0); await letPass(w.agent, w.clock, { until: at("2026-06-16T09:00") }); assert.equal(w.n(), 1); assert.deepEqual((await w.agent.flows().keeper.runs()).map((r) => r.state), ["done"]);
  });
  it("reads and changes are not held", async () => {
    const w = await play("2026-06-15T22:00", NIGHT, [{ use: "note", with: {} }, { say: "Noted." }], (b) => { b.tools.push({ name: "note", use: "Notes", input: {}, steps: [{ id: "it", call: "ledger.invoices.update", with: { invoiceId: "i-1", reference: "R" } }] } as never); }); await w.agent.begin(begin); assert.equal(w.sent("ledger.invoices.update").length, 1);
  });
});
describe("check", () => {
  const says = (quiet: Quiet[], change: (b: Blueprint) => void = () => {}) => { const b = read(CHASER).blueprint as Blueprint; (b as { work?: object }).work = { quiet }; change(b); return check(b, shelf()).filter((p) => p.at.startsWith("work")).map((p) => `${p.level} ${p.says}`); };
  const zone = (z?: string) => (b: Blueprint) => { b.starts = [{ on: "message" }, { on: "schedule", cron: "0 9 * * *", ...(z ? { zone: z } : {}), do: "Look" }] as never; };
  it("says when they never end, change nothing, or are on another clock", () => {
    assert.deepEqual(says(NIGHT, zone("Europe/London")), []); assert.match(says([{ from: "08:00", to: "20:00", days: ["all"] }, ...NIGHT], zone("Europe/London"))[0]!, /^stop .*never end/);
    assert.match(says(NIGHT, (b) => { b.starts = [{ on: "message" }]; })[0]!, /^note .*change nothing/); assert.match(says(NIGHT, zone())[0]!, /^note .*on UTC/);
    assert.deepEqual(says([{ ...NIGHT[0]!, zone: "Europe/London" }], zone()), []); assert.match(says([{ ...NIGHT[0]!, zone: "London" }], zone())[0]!, /^stop .*not a time zone/);
  });
});
