// The tools of the sample as they are written out, against the same tools in the engine: the same calls with the same values
// in the same order, the same questions, and the same words back to the model.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Test } from "../../src/blueprint/types.ts";
import { servePractice } from "../../src/practice/serve.ts";
import { practiceWorld, runTest, testClock } from "../../src/runtime/trial.ts";
import { scripted } from "../../src/runtime/model.ts";
import { drive, type Driven } from "./drive.ts";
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

const first = tests[0]!, change = (more: Partial<Test>, edit: (t: any) => void = () => {}): Test => { const t = { ...structuredClone(first), ...more }; edit(t); return t; };
const cases: [string, Test][] = [
  ["a reminder over 5,000 pounds is asked of a credit manager", change({}, (t) => { t.given["xero.Invoice"][0].AmountDue = 9000; t.people = { tom: { id: "U0TOM", name: "Tom Reed", email: "tom@bramwell.example" } }; })],
  ["Xero is down for the read", change({ weather: [{ platform: "xero", does: "is down" }] })],
  ["Xero is down once the email is sent", change({ weather: [{ platform: "xero", does: "is down", call: "xero.accounting.invoices.history.create" }] })],
  ["Slack says no", change({}, (t) => { delete t.given["slack.Channel"]; })],
  ["Xero limits calls and then takes them", change({ weather: [{ platform: "xero", does: "limits", times: 2 }] })],
  ["the person has no right to email invoices", change({}, (t) => { t.person.rights = { xero: { calls: { "xero.accounting.invoices.email": "no" } } }; })],
  ["it is paid already", change({}, (t) => { t.given["xero.Invoice"][0].AmountDue = 0; })],
];
for (const [name, t] of cases) test(`as in the engine: ${name}`, async () => {
  const { theirs, ours, mine, tool, asked } = await both(t);
  assert.deepEqual(ours.filter((c, i) => JSON.stringify(c) !== JSON.stringify(ours[i - 1])), theirs);
  assert.deepEqual(mine.asked.map((a) => a.key), asked);
  if (tool.got !== undefined) assert.deepEqual(mine.out.result, tool.got); else assert.equal(words(mine.out["not done"]), words(tool.says));
});
