// The lengths of time in a wish: what it waits, one after the other, what it had to assume, and what it could not use.
import assert from "node:assert/strict";
import { test } from "node:test";
import { check } from "../../src/blueprint/check.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { answer, askOf, lay, plan } from "../../src/guide/index.ts";
import { pausesOf, whole } from "../../src/guide/lay.ts";
import { typedWaits, waitsFor, waitsIn } from "../../src/guide/waits.ts";

const root = new URL("../../", import.meta.url).pathname.replace(/%20/g, " "), shelf = shelfAt(root), zone = "Europe/London";
const made = (asked: string) => { const base = whole({ name: "desk", asked } as Partial<Blueprint>), p = plan(asked, shelf, { zone }); return { p, b: patched(base, lay(p, shelf, { base, zone, now: "2026-01-05" })) as Blueprint }; };
const flow = (b: Blueprint) => b.flows!.find((f) => f.id === "follow_up")!, lengths = (s: string) => waitsIn(s).lengths.map((l) => l.for), stops = (b: Blueprint) => check(b, shelf).filter((x) => x.level === "stop" && x.at.startsWith("flows")).map((x) => `${x.at}: ${x.says}`);
const QUOTES = "I send quotes from Outlook and then forget them. A week later, then two weeks later, write a gentle reminder, and stop the second they answer.";

test("a week later, then two weeks later: each wait has its own length, and nothing is written before the first", () => {
  const { p, b } = made(QUOTES), f = flow(b); assert.deepEqual(pausesOf(f), { for: ["7 days", "14 days", "14 days"], sent: true }); assert.deepEqual(stops(b), []);
  assert.deepEqual(f.steps.filter((s) => "wait" in s || /^Write/.test(s.title ?? "")).map((s) => s.title), ["Wait 7 days", "Write the first time", "Wait 14 days", "Write the second time", "Wait 14 days"]);
  const w = p.flow!.find((x) => x.id === "flow.wait")!; assert.match(w.why, /You said “A week later” and “two weeks later”\. 2 lengths were said for 3 waits, so the last is taken to be 14 days as well/);
  assert.deepEqual(p.unplaced.filter((u) => /week/.test(u.words)), []);
  const q = askOf({ blueprint: b, zone }, shelf, "flow.wait"); assert.equal(q.pick!.value, "7 days, then 14 days, then 14 days"); assert.match(q.pick!.why, /A week later/);
  const x = answer({ blueprint: b, zone }, shelf, "flow.wait", "3 days, then 10 days").blueprint; assert.deepEqual(pausesOf(flow(x)), { for: ["3 days", "10 days", "10 days"], sent: true });
});
test("working days, a fortnight, and lengths counted from the start", () => {
  assert.deepEqual(lengths("Chase them after 3 working days."), ["3 working days"]); assert.deepEqual(lengths("Remind them a fortnight later."), ["14 days"]); assert.deepEqual(lengths("Chase after a couple of weeks."), ["14 days"]);
  const w = waitsIn("Remind them after 3, 7 and 14 days."); assert.deepEqual(w.lengths.map((l) => l.for), ["3 days", "4 days", "7 days"]); assert.match(waitsFor(w).assumed!, /counted from the start/);
});
test("one length said for every time needs nothing assumed; one length said once does, and that is told", () => {
  for (const s of ["Chase late invoices in Xero by email every 5 days until they pay.", "Email late payers in Xero a reminder, and wait 5 days each time."]) assert.deepEqual(waitsFor(waitsIn(s)), { for: ["5 days", "5 days"], sent: false }, s);
  const { p, b } = made("Email customers with late invoices in Xero, and chase them again after 3 working days."); assert.deepEqual(pausesOf(flow(b)), { for: ["3 working days", "3 working days"], sent: false }); assert.deepEqual(stops(b), []);
  assert.match(p.flow!.find((x) => x.id === "flow.wait")!.why, /One length was said for 2 waits, so the last is taken to be 3 working days as well/);
});
test("more waits than lengths: the last one said goes on, and that is told", () => {
  const w = waitsFor(waitsIn("Remind them three times, after 2 days and then after a week.")); assert.deepEqual(w.for, ["2 days", "7 days", "7 days"]); assert.match(w.assumed!, /2 lengths were said for 3 waits/);
});
test("a time that is no wait is not taken for one", () => {
  for (const s of ["Chase invoices older than 30 days in Xero by email.", "Remind customers whose invoices are 14 days overdue.", "Shops buy from me on 30 days. Chase them.", "Answer within 2 days.", "Every week, chase late invoices.", "No later than 3 days before, remind them."]) assert.deepEqual(lengths(s), [], s);
  assert.deepEqual(pausesOf(flow(made("Chase customers with invoices older than 30 days in Xero by email.").b)).for, ["5 days", "5 days"]);
});
test("a length that cannot be used is told under what is not placed, never passed over", () => {
  const lost = (s: string) => plan(s, shelf, { zone }).unplaced;
  assert.ok(lost("Email customers with late invoices in Xero, and chase them again after a few days.").some((u) => /after a few days/.test(u.words) && /no number/.test(u.why)));
  assert.ok(lost("Email customers in Xero whose invoices are unpaid after 30 days, and chase them.").some((u) => /after 30 days/.test(u.words) && /which ones are meant/.test(u.why)));
  assert.ok(lost("Look up an order in Shopify when a customer asks about it, sometimes six months later.").some((u) => u.words === "six months later"));
  // Told as steps, the length is where it was told.
  assert.ok(plan("List new invoices in Xero, and look at them again after 3 days.", shelf, { zone }).flow!.some((f) => f.step?.is === "wait" && f.step.long === "3 days"));
});
test("long waits do not run into the end of the flow, and what is typed is read or refused", () => {
  const f = flow(made("Email customers with late invoices in Xero, and chase them after 2 months.").b); assert.ok(f.most!.days! > 124);
  assert.deepEqual(typedWaits("a week, then two weeks"), ["7 days", "14 days"]); assert.deepEqual(typedWaits("4 days"), ["4 days"]); assert.equal(typedWaits("soon"), undefined); assert.equal(typedWaits("0 days"), undefined);
});
