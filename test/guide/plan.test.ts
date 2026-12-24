import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../../src/blueprint/check.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { clausesOf, happenings, stepsIn } from "../../src/guide/clauses.ts";
import { lay, whole, without } from "../../src/guide/lay.ts";
import { plan } from "../../src/guide/plan.ts";

const shelf = shelfAt(new URL("../../", import.meta.url).pathname.replace(/%20/g, " ")), zone = "Europe/London";
const DESK = "When a P1 ticket comes in to Zendesk or PagerDuty fires an alert, open an incident channel in Slack, link the Jira bugs that may explain it, and keep the status page up to date every 30 minutes until it is fixed. Customers on enterprise contracts must hear from us within an hour, and their account manager approves the wording first. When it is over, wait two days, write the review, and work out which customers are owed credits under their contract. Credits over £500 need finance to approve. Never promise a time for the fix.";
const p = plan(DESK, shelf, { zone }), made = patched(whole({ name: "incident-desk" } as Partial<Blueprint>), lay(p, shelf, { zone, by: "person", now: "2026-01-05" })) as Blueprint;

test("every platform named in a long wish is taken as said", () => {
  const said = p.platforms.filter((x) => x.sure === "said").map((x) => x.platform).sort();
  assert.deepEqual(said, ["jira", "pagerduty", "slack", "zendesk"]); assert.ok(p.platforms.some((x) => x.platform === "statuspage"));
});
test("what sets it off is an event of the platform it happens in, and a rhythm inside the work is no start", () => {
  const on = p.starts.filter((s) => s.start.on === "event").map((s) => (s.start as { platform: string }).platform);
  assert.deepEqual(on, ["zendesk", "pagerduty"]); assert.ok(!p.starts.some((s) => s.start.on === "schedule"));
});
test("approvals, waits, papers and bans come from the words", () => {
  assert.ok(p.rules.some((r) => /account manager says yes/i.test(r.says))); assert.ok(p.rules.some((r) => r.over?.amount === 500 && /finance/i.test(r.over.who ?? "")));
  assert.ok(p.rules.some((r) => /never promise a time/i.test(r.says))); assert.ok(p.knowledge.some((k) => /contract/.test(k.says)));
  assert.ok(p.flow!.some((f) => f.step?.is === "wait" && f.step.long === "2 days")); assert.ok(p.flow!.some((f) => f.step?.is === "again" && f.step.long === "30 minutes"));
});
test("the told steps are laid as work that passes the checker", () => {
  const work = made.flows!.find((f) => f.id === "the_work")!; assert.ok(work.steps.some((s) => "ask" in s) && work.steps.some((s) => "wait" in s)); assert.ok(!JSON.stringify(work).includes("{{"));
  assert.deepEqual(check(made, shelf).filter((x) => x.level === "stop").map((x) => x.says), []);
});
test("a platform that is taken out takes what it told with it", () => {
  const { blueprint, also } = without(made, ["platforms.pagerduty"], shelf);
  assert.ok(!blueprint.starts.some((s) => s.on === "event" && s.platform === "pagerduty")); assert.ok(blueprint.starts.some((s) => s.on === "event" && s.platform === "zendesk")); assert.ok(also.length);
});
test("what came to nothing is named, and nothing invented is", () => {
  const q = plan("Read the invoices in Xero every morning and tell me on Slack what is late. The gnomes juggle. Pond.", shelf, { zone });
  assert.ok(q.unplaced.some((u) => /gnomes/.test(u.words))); for (const u of [...q.unplaced, ...p.unplaced]) assert.ok((q.asked ?? "").includes(u.words) || DESK.includes(u.words) || /gnomes|Pond/.test(u.words));
  assert.ok(!q.unplaced.some((u) => /invoices|Slack/.test(u.words)));
});
test("a cause with two halves is two causes", () => {
  const text = "When a P1 ticket comes in to Zendesk or PagerDuty fires an alert, open a channel", c = clausesOf(text);
  const causes = happenings(text, c); assert.equal(causes.length, 2); assert.deepEqual(stepsIn(text, c, { causes, approvals: [] }).map((s) => s.is), ["do"]);
});
