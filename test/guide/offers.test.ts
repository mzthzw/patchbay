// What it offers without being asked: platforms named beside the sentence, a stand-in, what may never be passed on, who agrees
// by amount, who takes over, and a deadline that is kept.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { stringify } from "yaml";
import { checkFiles } from "../../src/rules/commands.ts";
import { readBook } from "../../src/rules/file.ts";
import { check } from "../../src/blueprint/check.ts";
import { Catalogue } from "../../src/catalogue/index.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { answer, askOf, decide, lay, plan, where } from "../../src/guide/index.ts";
import { amountsIn, amountsOf, amountsRules, amountsText } from "../../src/guide/amounts.ts";
import { whole } from "../../src/guide/lay.ts";
import { thoughtsOf } from "../../src/guide/thoughts.ts";
import { toolFor } from "../../src/guide/tools.ts";
import { fill } from "../../src/runtime/values.ts";
import { amountIn } from "../../src/runtime/money.ts";
import { left } from "../../src/guide/words.ts";
import { local } from "../../src/guide/local.ts";
import { titleOf } from "../../src/guide/say.ts";
import { fellSays, Session } from "../../src/guide/session.ts";

const root = new URL("../../", import.meta.url).pathname.replace(/%20/g, " "), shelf = shelfAt(root), zone = "Europe/London";
const made = (asked: string, given?: string[]) => { const base = whole({ name: "desk", asked } as Partial<Blueprint>); return patched(base, lay(plan(asked, shelf, { zone, ...(given ? { given } : {}) }), shelf, { base, zone, now: "2026-01-05" })) as Blueprint; };
const ask = (b: Blueprint, id: string) => askOf({ blueprint: b, zone }, shelf, id), take = (b: Blueprint, id: string, value: unknown) => answer({ blueprint: b, zone }, shelf, id, value).blueprint;
const stops = (b: Blueprint) => check(b, shelf).filter((p) => p.level === "stop").map((p) => `${p.at}: ${p.says}`);

test("platforms named beside the sentence are the ones it uses, and no others", () => {
  const p = plan("Help the team with incidents", shelf, { zone, given: ["zendesk", "slack", "jira"] });
  assert.deepEqual(p.platforms.map((x) => x.platform).sort(), ["jira", "slack", "zendesk"]);
});
test("what a coding agent fills in is refused where it is not known, with the nearest", () => {
  assert.throws(() => thoughtsOf({ nme: 1 }, shelf), /nme/);
  assert.throws(() => thoughtsOf({ platforms: [{ id: "zendsk" }] }, shelf), /zendesk/i);
});
test("private data is asked about where outsiders write and it passes things on", () => {
  const b = made("Our customers are hospitals. When a ticket comes in to Zendesk, tell the team in Slack and write back to the hospital."), q = ask(b, "guards.private");
  assert.ok((q.pick!.value as string[]).includes("health"));
  const x = take(b, "guards.private", q.pick!.value); assert.ok(x.rules.never!.some((n) => /what a person has/i.test(n))); assert.deepEqual(stops(x), []);
  assert.throws(() => ask(made("Every morning, list late invoices in Xero and email me from Gmail"), "guards.private"));
});
test("who takes over is a place that can be reached, and a bare name is none", () => {
  const b = made("When a ticket comes in to Zendesk, answer it, and tell the team in Slack"), x = take(b, "handover", "#duty-desk");
  assert.match(JSON.stringify(x.handover), /duty-desk/); assert.deepEqual(stops(x), []); assert.throws(() => take(b, "handover", "Ines Corley"));
});
test("a deadline is kept with a warning, changed and taken off again", () => {
  const b = made("Watch Zendesk tickets and make sure each gets a reply within 4 hours, and tell the lead in Slack"), q = ask(b, "flow.deadline");
  assert.equal(q.pick!.value, "4 hours");
  const x = take(b, "flow.deadline", "4 hours"), clocks = (y: Blueprint) => (y.flows ?? []).flatMap((f) => Object.values(f.clocks ?? {}));
  assert.equal(clocks(x)[0]!.lasts, "4 hours"); assert.deepEqual(stops(x), []);
  const y = take(x, "flow.deadline", "2 Working Days"); assert.deepEqual(clocks(y).map((c) => c.lasts), ["2 working days"]); assert.deepEqual(stops(y), []);
  assert.deepEqual(clocks(take(y, "flow.deadline", "none")), []); assert.throws(() => take(b, "flow.deadline", "3 bananas"));
});
test("a table of who agrees by amount is read, refuses gaps, and judges pounds where the platform counts pence", () => {
  const t = amountsOf("up to 1000 ines@calderfold.example, up to 10k osric@calderfold.example, above that helena@calderfold.example"); assert.ok("rows" in t);
  assert.equal(amountsText(t.rows), "1000:ines@calderfold.example,10000:osric@calderfold.example,more:helena@calderfold.example"); assert.deepEqual(amountsOf(amountsText(t.rows)), t);
  for (const bad of ["up to 1000 ines@calderfold.example", "up to 1000, above that osric@calderfold.example", "up to 1000 ines@calderfold.example, up to 500 osric@calderfold.example, above that helena@calderfold.example"]) assert.ok("wrong" in amountsOf(bad), bad);
  const refund = toolFor(shelf.get("stripe.refunds.create")!, shelf), where = amountsIn({ tools: [refund] }, () => true);
  assert.deepEqual(where, { "stripe.refunds.create": "amount" });
  assert.deepEqual(checkFiles([readBook(stringify(amountsRules("desk", "Desk", t.rows, where, "GBP"), { lineWidth: 0 }), "desk-amounts")], { catalogue: new Catalogue(join(root, "catalogue")) }).findings.filter((f) => f.level === "stop"), []);
});
test("a tool takes money as people write it, sends what the platform counts, and offers no currency that counts otherwise", () => {
  const made = (call: string, currency?: string, money?: "whole" | "smallest") => { const op = shelf.get(call)!, t = toolFor(op, shelf, { currency, money }), w = (t.steps[0] as { with: Record<string, unknown> }).with, sent = (input: Record<string, unknown>) => amountIn(op, fill(w, { input } as never), { use: money }); return { t, w, sent }; };
  const gbp = made("stripe.payment-intents.create", "GBP"), jpy = made("stripe.payment-intents.create", "JPY"), kwd = made("stripe.payment-intents.create", "KWD"), xero = made("xero.accounting.payments.create", "GBP");
  assert.equal(gbp.w.amount, "input.amount * 100"); assert.ok(gbp.t.input.currency!.choices!.includes("gbp")); assert.ok(!gbp.t.input.currency!.choices!.includes("jpy"));
  assert.equal(jpy.w.amount, "input.amount"); assert.deepEqual(jpy.t.input.currency!.choices!.slice(0, 2), ["jpy", "krw"]); assert.ok(!jpy.t.input.currency!.choices!.includes("gbp")); assert.match(jpy.t.input.amount!.about, /1250/);
  assert.equal(kwd.w.amount, "input.amount * 1000");
  // Read back by the engine, each is what the person typed.
  assert.deepEqual(gbp.sent({ amount: 12.5, currency: "gbp" }), { amount: 12.5, currency: "GBP", small: true }); assert.deepEqual(jpy.sent({ amount: 5000, currency: "jpy" }), { amount: 5000, currency: "JPY", small: true });
  assert.deepEqual(Object.keys(xero.t.input).filter((k) => /amount/.test(k)), ["amount"]); assert.doesNotMatch(JSON.stringify(xero.w), /\*/); assert.equal(xero.sent({ amount: 50 })!.amount, 50);
});
test("where nobody knows how a platform counts, it is asked with the two answers check has, and the tool is made again", () => {
  const b = made("Charge a customer's card in Airwallex when I ask for it, and wait for my yes over 200 GBP"), x = patched(b, { platforms: b.platforms }) as Blueprint;
  x.tools = [{ ...toolFor(shelf.get("airwallex.charges.create")!, shelf, { platform: "Airwallex" }), ask: { over: 200, field: "input.amount", currency: "GBP" } }]; x.platforms = [{ ...b.platforms[0]!, id: "airwallex" }]; delete x.flows; x.starts = [{ on: "message" }]; x.tests = [];
  const q = ask(x, "money.airwallex"); assert.deepEqual(q.choices!.map((c) => c.id), ["whole", "smallest"]); assert.equal(q.pick, undefined);
  const at = (y: Blueprint) => check(y, shelf).filter((p) => /pounds or in pence/.test(p.says)); assert.equal(at(x).length, 1);
  for (const unit of ["whole", "smallest"] as const) { const y = take(x, "money.airwallex", unit); assert.equal(y.platforms[0]!.money, unit); assert.equal(at(y).length, 0); assert.notEqual(y.tools[0]!.input.amount!.about, x.tools[0]!.input.amount!.about); assert.deepEqual(y.tools[0]!.ask, x.tools[0]!.ask); }
  // Nobody but a person may settle it.
  assert.equal(decide({ blueprint: x, zone }, shelf, "all").blueprint.platforms[0]!.money, undefined); assert.throws(() => decide({ blueprint: x, zone }, shelf, "money.airwallex"), /only you/);
  // One that somebody has put right by hand is left alone.
  const own = structuredClone(x); own.tools[0]!.input.amount!.about = "In pounds"; assert.deepEqual(take(own, "money.airwallex", "smallest").tools, own.tools);
});
test("a credit between two firms is no decision about a person's life", () => {
  const warned = (s: string) => plan(s, shelf, { zone }).cannot.some((c) => /about a person/.test(c.what));
  assert.equal(warned("Work out the service credit each customer company is owed, have the claim approved, and book it in NetSuite"), false);
  assert.equal(warned("Screen the applicants in Greenhouse and reject the weak ones"), true); assert.equal(warned("Approve credit limits for people who want a loan"), true);
});
test("what a place would not carry is said in few words, its tests as one", () => {
  const not = (at: string) => ({ at, how: "not" });
  assert.deepEqual(left([not("tests.One"), not("starts.0"), not("tests.Two"), not("rules.spend"), not("flows.a"), not("flows.a.steps.b"), { at: "model", how: "own" }]), ["the limit on what the model costs", "what sets it off", "its steps", "its tests, which run here"]);
  assert.deepEqual(left([not("fronts.slack"), not("fronts.teams"), not("rules.books.pay.P-1")]), ["2 front ends", "a rule"]);
  assert.deepEqual(left([{ at: "tests.One", how: "code" }]), []);
});
test("a system that is not here is said with the way to bring it in, and a name nobody knows is told", () => {
  const with_ = { ...shelf, absent: (says: string) => (/\bADP\b/.test(says) ? [{ name: "ADP", why: "It publishes no description.", how: "Save its description, then run: node tools/own.ts --id adp" }] : []) } as typeof shelf;
  const p = plan("Every Friday, take the hours from ADP and enter them in Xero.", with_, { zone }), adp = p.platforms.find((x) => x.platform === "adp")!;
  assert.match(adp.missing!, /tools\/own\.ts --id adp/); assert.ok(p.cannot.some((c) => /ADP/.test(c.what) && c.instead)); assert.ok(p.platforms.some((x) => x.platform === "xero" && !x.missing));
  // Found nowhere: told, also where the words beside it found a place, and none of the days and months.
  const q = plan("Read our bookings in Oakrota and Fernshift on Mondays and email the ward manager.", shelf, { zone });
  for (const name of ["Oakrota", "Fernshift"]) assert.ok(q.unplaced.some((u) => u.words.includes(name) && /does not know/.test(u.why)), name); assert.ok(!q.unplaced.some((u) => /Monday/.test(u.words)));
  assert.doesNotMatch(JSON.stringify([p, q]), /patchbay add/);
});
test("the everyday work of a system is offered whichever system it is", () => {
  const on = (asked: string, id: string) => { const b = made(asked), x = patched(b, { platforms: [{ id, actions: [], as: "person" }] }) as Blueprint; x.tools = []; delete x.flows; x.tests = []; return ask(x, `actions.${id}`); };
  const deals = on("Help me with my enquiries.", "pipedrive").choices!.map((c) => c.id), days = on("Sort out holidays for the team", "google-calendar");
  assert.ok(deals.includes("pipedrive.persons.list") && deals.includes("pipedrive.deals.list"), deals.join(" ")); assert.ok(!deals.some((c) => /helpers/.test(c)));
  assert.ok(days.choices!.some((c) => c.id === "google-calendar.events.list")); assert.ok((days.pick!.value as string[]).length);
});
test("what a customer answers is no reply of the agent's", () => {
  const calls = (says: string) => plan(says, shelf, { zone }).actions.map((a) => a.call).join(" ");
  assert.doesNotMatch(calls("I send quotes and forget to chase them. Chase each one, and stop the second they answer. The deals are in HubSpot."), /conversations/);
  assert.match(calls("When a ticket comes in to Zendesk, look it up and answer it."), /zendesk\S+(comment|message|update|create)/);
});
test("one that works in no system is asked what it answers from, and is told what is missing", () => {
  const b = made("Help our people with their questions."); assert.equal(ask(b, "platforms").id, "platforms"); assert.throws(() => ask(b, "knowledge"));
  const x = take(b, "platforms", ["none"]), q = ask(x, "knowledge"); assert.match(q.why, /no system/); assert.match(q.pick!.why, /cannot be finished/);
  const there = { blueprint: x, zone, there: { bases: [{ name: "handbook" }] } } as unknown as Parameters<typeof askOf>[0]; assert.equal(askOf(there, shelf, "knowledge").pick!.value, "handbook");
  assert.deepEqual(answer(there, shelf, "knowledge", "handbook").blueprint.knowledge, [{ base: "handbook" }]);
});
test("what they answer is read, so that it can stop, and the waiting stays", () => {
  for (const asked of ["I send quotes and then forget them. A week later, two weeks later, a gentle poke — and stop the second they answer.", "I send quotes from Outlook and then forget them. A week later, two weeks later, a gentle reminder — and stop the second they answer."]) {
    const p = plan(asked, shelf, { zone }), calls = p.actions.map((a) => a.call).join(" "); assert.match(calls, /messages\.list/, calls); assert.doesNotMatch(calls, /reply|conversations/i); assert.ok((p.flow ?? []).length, asked);
  }
});
test("after no system the very next question is what it answers from", () => {
  for (const [asked, id] of [["Sort out holidays for the team", "platforms"], ["Twelve shops buy from me on 30 days and I never know who owes what.", "platforms.accounts"]] as const) {
    const b = made(asked), open = where({ blueprint: b, zone }, shelf), x = take(b, open.settled.some((s) => s.ask.id === id) || open.next?.id === id ? id : open.next!.id, id === "platforms" ? ["none"] : "none"), w = where({ blueprint: x, zone }, shelf, { level: "basic" });
    assert.equal(w.next?.id, "knowledge", `${asked}: ${w.next?.id}`); assert.equal(w.next!.before, "try");
  }
  const q = askOf({ blueprint: made("Twelve shops buy from me on 30 days and I never know who owes what."), zone }, shelf, "platforms.accounts"); assert.match(q.why, /^You wrote “.+”, but not which system\./); assert.doesNotMatch(q.why, /fetched/);
});
const SHOPS = "Twelve shops buy from me on 30 days and I lose an hour every week working out who owes what.";
test("a new one is named from the wish where no work in it is known, and never after half a sentence", () => {
  assert.equal(titleOf(SHOPS), "Who owes what");
  assert.equal(titleOf("I never know which jobs are late."), "Which jobs are late");
  assert.equal(titleOf("Subbies put applications in and we owe the lot."), "Application helper");
  // The thing done, or what it is about, and never the start of a sentence.
  assert.equal(titleOf("Every time a manager wants someone they send me two lines and I turn it into an advert."), "Advert helper"); assert.equal(titleOf("We move floors in ten weeks and Monday everyone has to just work."), "Move floors");
  assert.equal(titleOf("Our booking bot made the same one twice when something hiccuped."), "Bookings"); assert.equal(titleOf("If his house drops below 16 or the kettle hasn't gone on by ten, ring him."), "Kettle helper");
  assert.equal(titleOf("Get me in.", "Sage"), "Sage helper"); assert.doesNotMatch(titleOf("Work out who actually uses it before we close the branch."), /uses/);
  assert.equal(titleOf("??"), "New agent");
});
test("\"every week\" suggests Monday at nine for that reason, in the plan and where nothing is timed yet", () => {
  const s = plan(SHOPS, shelf, { zone }).starts.find((x) => x.start.on === "schedule")!; assert.equal((s.start as { cron: string }).cron, "0 9 * * 1"); assert.match(s.why, /You said “every week”/);
  const b = made(SHOPS), bare = { ...b, starts: [{ on: "message" as const }], tools: b.tools.length ? b.tools : made("List late invoices in Xero").tools } as Blueprint, q = askOf({ blueprint: bare, zone }, shelf, "starts");
  assert.equal(q.pick!.value, "0 9 * * 1"); assert.match(q.pick!.why, /You said “every week”/); assert.equal(q.choices![0]!.id, "0 9 * * 1"); assert.match(q.choices![0]!.label, /^Every Monday at 09:00$/i);
  assert.ok(take(bare, "starts", q.pick!.value).starts.some((x) => x.on === "schedule" && x.cron === "0 9 * * 1"));
});
test("the tries at making it do wrong are run from the guide, offered only where they can be, and nothing is lost by them", async () => {
  const home = mkdtempSync(join(tmpdir(), "guide-tries-")), s = new Session(local(home, { shelf }), { zone });
  await s.begin(s.plan("When a supplier emails an invoice to our Gmail inbox, make a bill in Xero, and tell the team in Slack")); assert.equal(s.ask("guards.attack").kind, "yes/no");
  const t = await s.through(() => s.answer("guards.attack", true), () => {}); assert.equal(t.stuck, undefined); assert.ok(t.fell!.length); assert.ok(t.fell!.every((f) => f.says && (f.held !== undefined || f.why))); assert.match(fellSays(t.fell!), /held|showed nothing/);
  const { attack: _, ...without } = local(home, { shelf }), none = new Session(without, { zone }); await none.open(s.name); assert.throws(() => none.ask("guards.attack"));
});
