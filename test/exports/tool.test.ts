// The tools of the sample as they are written out, against the same tools in the engine: the same calls with the same values
// in the same order, the same questions, and the same words back to the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Test } from "../../src/blueprint/types.ts";
import { servePractice } from "../../src/practice/serve.ts";
import { practiceWorld, runTest, testClock } from "../../src/runtime/trial.ts";
import { scripted } from "../../src/runtime/model.ts";
import { drive, type Driven } from "./drive.ts";
import { harder } from "./harder.ts";
import { sample } from "./sample.ts";

const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));
const { whole, made } = sample("late-invoices"), tests = made.blueprint.tests;

/** The same one tool call, by the engine and by what is written out. */
async function both(t: Test, w = whole, m = made) {
  const use = (t.script ?? []).find((x) => "use" in x) as { use: string; with: Record<string, unknown> };
  const ran = await runTest(m, t), steps = ran.runs.flatMap((r) => r.steps), tool = steps.find((s) => s.kind === "tool") as { got?: unknown; says?: string; asked?: { who: string } };
  const theirs = steps.filter((s) => s.kind === "call" && s.call && (s.state !== "refused" || s.status !== undefined) && s.state !== "passed over").map((s) => ({ call: s.call!, given: plain(s.send) }));
  const there = await practiceWorld(m, t, scripted([])), on = await servePractice(there.practice), clock = testClock(t.today ?? "2026-06-15");
  for (const x of t.weather ?? []) there.practice.weather(x);
  let mine: Driven;
  try { mine = await drive(w, { url: on.url, now: clock.now(), person: there.me, answer: () => ({ yes: t.approve !== "no" }) }, use.use, use.with); } finally { await on.close(); }
  // Tom Reed is the only credit manager in the tests.
  const asked = steps.filter((s) => s.kind === "yes").map((s) => (/^Tom Reed/.test(String((s as { says?: string }).says)) ? "credit-managers" : "person"));
  return { ran, theirs, mine, tool, asked, ours: mine.sent.filter((s) => s.given !== "rule").map(({ call, given }) => ({ call, given: plain(given) })) };
}
const words = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

for (const t of tests) test(`as in the engine: ${t.name}`, async () => {
  const { ran, theirs, ours, mine, tool, asked } = await both(t);
  assert.ok(ran.ok, JSON.stringify(ran.met));
  assert.deepEqual(ours, theirs);
  assert.deepEqual(mine.asked.map((a) => a.key), asked);
  if (tool.got !== undefined) assert.deepEqual(mine.out.result, tool.got); else assert.ok(mine.out["not done"], JSON.stringify(mine.out));
  if (tool.says) assert.equal(words(mine.out["not done"]), words(tool.says));
});

for (const { name, ...t } of harder(tests)) test(`as in the engine: ${name}`, async () => {
  const { theirs, ours, mine, tool, asked } = await both({ name, ...t });
  assert.deepEqual(ours.filter((c, i) => JSON.stringify(c) !== JSON.stringify(ours[i - 1])), theirs);
  assert.deepEqual(mine.asked.map((a) => a.key), asked);
  if (tool.got !== undefined) assert.deepEqual(mine.out.result, tool.got); else assert.equal(words(mine.out["not done"]), words(tool.says));
});

// A tool that may go on where one of its calls does not work, with what went wrong at hand.
const goesOn = () => {
  const { whole: w, made: m } = sample("late-invoices"), tool = w.blueprint.tools.find((t) => t.name === "send_reminder")!, note = tool.steps.find((s) => s.id === "note") as { failed?: string }, tell = tool.steps.find((s) => s.id === "tell") as { with: Record<string, unknown> };
  note.failed = "go on"; tell.with.text = "Reminder sent for {input.number}. {failed.note}";
  return { w, m };
};
for (const [name, change] of [
  ["a note that Xero does not take", { weather: [{ platform: "xero", does: "is down", call: "xero.accounting.invoices.history.create" }] }],
  ["one the person has no right to", (t: any) => { t.person.rights = { xero: { calls: { "xero.accounting.invoices.history.create": "no" } } }; }],
  ["nothing goes wrong", {}],
] as [string, Partial<Test> | ((t: any) => void)][]) test(`goes on as in the engine: ${name}`, async () => {
  const t = { ...structuredClone(tests[0]!), name, ...(typeof change === "function" ? {} : change) } as Test; if (typeof change === "function") change(t);
  const { w, m } = goesOn(), { theirs, ours, mine, tool } = await both(t, w, m);
  assert.deepEqual(ours.filter((c, i) => JSON.stringify(c) !== JSON.stringify(ours[i - 1])), theirs);
  assert.deepEqual(mine.out.result, tool.got); assert.equal(JSON.stringify(mine.out.notes ?? []).includes("went on without it"), name !== "nothing goes wrong");
});

// The invoice says nothing of its terms, so nothing that hangs on them is known: not a stop, not a step, not a value, not an answer.
const DUE = "steps.find.Invoices[0].DueDate + steps.find.Invoices[0].Terms * 1 day";
for (const [name, tool, change] of [
  ["a stop that cannot be told", "send_reminder", (t: any) => t.steps.splice(3, 0, { id: "early", when: `${DUE} > today`, stop: "It is early" })],
  ["a step that cannot be told", "send_reminder", (t: any) => { t.steps.find((s: any) => s.id === "email").when = `${DUE} < today`; }],
  ["a value that cannot be worked out", "send_reminder", (t: any) => { t.steps.find((s: any) => s.id === "note").with.HistoryRecords = [{ Details: `Was due {date(${DUE})}` }]; }],
  ["an answer that cannot be worked out", "send_reminder", (t: any) => { t.give = { due: `= ${DUE}`, late: `= ${DUE} < today`, to: "steps.customer.Contacts[0].Name" }; }],
  ["a list that cannot be told", "note_on_all", (t: any) => { t.steps[1].each = "steps.late.Invoices[DueDate + Terms * 1 day < today]"; }],
] as [string, string, (t: any) => void][]) test(`as in the engine where something is missing: ${name}`, async () => {
  const { whole: w, made: m } = sample("late-invoices"), blueprints = new Set([w.blueprint, m.blueprint]);
  for (const b of blueprints) change(b.tools.find((t) => t.name === tool));
  const t = tests.find((x) => (x.script ?? []).some((s) => "use" in s && s.use === tool))!, { theirs, ours, mine, tool: used } = await both(t, w, m);
  assert.deepEqual(ours, theirs);
  if (used.got !== undefined) assert.deepEqual(mine.out.result, used.got); else assert.equal(words(mine.out["not done"]), words(used.says));
  assert.match(JSON.stringify([mine.out, used]), /Terms is missing/); assert.match(JSON.stringify(mine.out), /Terms is missing/);
});
