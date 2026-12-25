import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../../src/blueprint/check.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { approvalsIn, clausesOf, happenings, stepsIn } from "../../src/guide/clauses.ts";
import { lay, whole, without } from "../../src/guide/lay.ts";
import { plan } from "../../src/guide/plan.ts";
import { answer, askOf } from "../../src/guide/index.ts";

const shelf = shelfAt(new URL("../../", import.meta.url).pathname.replace(/%20/g, " ")), zone = "Europe/London";
const DESK = "When a P1 ticket comes in to Zendesk or PagerDuty fires an alert, open an incident channel in Slack, link the Jira bugs that may explain it, and keep the status page up to date every 30 minutes until it is fixed. Customers on enterprise contracts must hear from us within an hour, and their account manager approves the wording first. When it is over, wait two days, write the review, and work out which customers are owed credits under their contract. Credits over £500 need finance to approve. Never promise a time for the fix.";
const p = plan(DESK, shelf, { zone }), made = patched(whole({ name: "incident-desk" } as Partial<Blueprint>), lay(p, shelf, { zone, by: "person", now: "2026-01-05" })) as Blueprint;

test("every platform named in a long wish is taken as said", () => {
  const said = p.platforms.filter((x) => x.sure === "said").map((x) => x.platform).sort();
  assert.deepEqual(said, ["jira", "pagerduty", "slack", "zendesk"]); 
  // A status page is only touched on, so it is asked about and nothing is laid on it.
  assert.ok(p.which.some((x) => x.likely.some((y) => y.platform === "statuspage"))); assert.ok(!p.platforms.some((x) => x.platform === "statuspage"));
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

test("a yes stands before what it is a yes to, and after the draft it is asked about", () => {
  const order = (text: string) => { const c = clausesOf(text); return stepsIn(text, c, { causes: happenings(text, c), approvals: approvalsIn(text) }).map((s) => (s.is === "ask" ? "yes" : /\bdraft/i.test(s.words) ? "draft" : /\b(write|send|refund|pay)/i.test(s.words) ? "out" : "in")); };
  assert.deepEqual(order("Read what is late in Xero, and write to each of them from Outlook. If it is more than £2,000, ask me first.").slice(-2), ["yes", "out"]);
  assert.deepEqual(order("Look up the order, then refund the customer. The finance lead approves it.").slice(-2), ["yes", "out"]);
  assert.deepEqual(order("Draft a reply to the customer, let me approve it, then send it."), ["draft", "yes", "out"]);
  assert.deepEqual(order("Look the invoice up in Xero and pay it once the manager approves.").slice(-2), ["yes", "out"]);
});
test("a named chat is how people are told, and an invoice in the accounts is no paper in a folder", () => {
  const of = (asked: string) => plan(asked, shelf, { zone }).platforms.map((x) => x.platform).sort();
  assert.deepEqual(of("Read the invoices in Xero every morning and tell me on Slack what is late."), ["slack", "xero"]);
  assert.deepEqual(of("Answer returns from Shopify and tell the desk in Slack what came back."), ["shopify", "slack"]);
  assert.deepEqual(of("When a ticket comes in to Zendesk, refund them in Stripe once I say yes, then tell the team in Slack"), ["slack", "stripe", "zendesk"]);
  assert.ok(of("Read the inbox, find the invoice in Xero and tell the desk in Slack.").includes("microsoft-graph"), "an inbox that is spoken of is one");
});
test("what is asked of a platform by name is said, not guessed, and a write that is missing is asked about", () => {
  const asked = "Every weekday at 8, read the overdue invoices in Xero, email each customer a reminder from Outlook, and tell me in Slack what was sent.", q = plan(asked, shelf, { zone }), sure = Object.fromEntries(q.actions.map((x) => [x.call, x.sure]));
  assert.equal(sure["microsoft-graph.me.send-mail"], "said"); assert.equal(sure["slack.chat.post-message"], "said");
  assert.match(q.actions.find((x) => x.call === "microsoft-graph.me.send-mail")!.why, /email each customer/);
  assert.ok(!q.actions.some((x) => x.platform !== "xero" && x.effect === "read"), "reading the invoices is asked of Xero alone");
  const less = (said: string, id = "actions.microsoft-graph.me.send-mail") => { const base = whole({ name: "reminders", asked: said } as Partial<Blueprint>); return patched(base, lay(plan(said, shelf, { zone }), shelf, { base, zone, by: "person", now: "2026-01-05", without: [id] })) as Blueprint; };
  const sends = (b: Blueprint) => b.tools.some((t) => t.steps.some((s) => "call" in s && s.call === "microsoft-graph.me.send-mail"));
  const b = less(asked), one = askOf({ blueprint: b, zone }, shelf, "actions.microsoft-graph"); assert.ok(!sends(b)); assert.match(one.why, /email each customer/);
  const c = answer({ blueprint: b, zone }, shelf, one.id, one.pick!.value).blueprint; assert.ok(sends(c)); assert.ok(c.flows?.length, "and with it the steps that follow up");
  // Where it does something else there, what is missing is a question of its own, and gone once it is answered.
  const d = less("Read the inbox in Outlook every morning, find the invoice in Xero, and email each customer from Outlook."), id = "actions.asked.microsoft-graph"; assert.match(askOf({ blueprint: d, zone }, shelf, id).ask, /email each customer/);
  const e = answer({ blueprint: d, zone }, shelf, id, true).blueprint; assert.ok(sends(e)); assert.throws(() => askOf({ blueprint: e, zone }, shelf, id));
});

test("an event goes by the name its vendor sends, and where the vendor sends none the agent looks for itself", () => {
  const events: Record<string, { id: string; says: string; record?: string }[]> = { shopify: [{ id: "ORDERS_DELETE", says: "An order is deleted", record: "order" }, { id: "ORDERS_CANCELLED", says: "An order is cancelled", record: "order" }], hubspot: [{ id: "deal.creation", says: "A deal is created", record: "deal" }, { id: "deal.propertyChange", says: "A deal property changed", record: "deal property" }], stripe: [{ id: "payout.paid", says: "A payout is paid", record: "payout" }] };
  const own = Object.assign(Object.create(shelf) as typeof shelf, { events: (p: string) => events[p] ?? [] }), startOf = (say: string) => plan(say, own, { zone: "Europe/London" }).starts[0]!;
  const order = startOf("When an order is cancelled in Shopify, refund it in Stripe after I say yes"); assert.equal((order.start as { event: string }).event, "ORDERS_CANCELLED");
  const deal = startOf("When a deal is won in HubSpot, raise an invoice in Xero"); assert.equal((deal.start as { event: string }).event, "deal.propertyChange"); assert.match(deal.why, /every change/);
  const none = startOf("When a dispute is opened in Stripe, tell me in Slack"); assert.equal(none.start.on, "schedule"); assert.match(none.why, /does not send word/);
});
test("who asks in a chat is answered there, with no post and no mail beside it", () => {
  const p = plan("When a customer asks in Slack about an invoice, look it up in Xero and tell them what is still owed.", shelf, { zone: "Europe/London" });
  assert.deepEqual(p.starts.map((s) => s.start.on), ["message"]); assert.ok(p.fronts.some((f) => /Slack/.test(f.says))); assert.deepEqual([...new Set(p.actions.map((a) => a.platform))], ["xero"]); assert.ok(!p.platforms.some((x) => x.platform === "microsoft-graph")); assert.deepEqual(p.unplaced, []);
  const q = plan("When a customer asks in Slack about an invoice, look it up in Xero, then post a note in Slack for the finance team.", shelf, { zone: "Europe/London" }); assert.ok(q.actions.some((a) => a.platform === "slack" && a.effect === "send"));
});
test("who has to agree is found in a long text as in a short one, at its own place, and in little time", () => {
  const filler = "We look it up in the sheet and then we tell the customer what we found. ", long = filler.repeat(400) + "Anything over £500 needs approval from the manager. A refund needs the finance director's sign-off. " + filler.repeat(400);
  const got = approvalsIn(long); assert.ok(got.some((a) => /finance director/i.test(a.who)), JSON.stringify(got)); for (const a of got) assert.equal(long.slice(a.at[0], a.at[1]).trim().startsWith(a.words.slice(0, 40)), true, a.words);
  const t = process.cpuUsage().user; approvalsIn("when an order is late we look it up and tell the customer and then ".repeat(3000)); assert.ok((process.cpuUsage().user - t) / 1000 < 4000);
});
