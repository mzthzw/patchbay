// What it offers without being asked: platforms named beside the sentence, a stand-in, what may never be passed on, who agrees
// by amount, who takes over, and a deadline that is kept.
import assert from "node:assert/strict";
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
import { answer, askOf, lay, plan } from "../../src/guide/index.ts";
import { amountsIn, amountsOf, amountsRules, amountsText } from "../../src/guide/amounts.ts";
import { whole } from "../../src/guide/lay.ts";
import { thoughtsOf } from "../../src/guide/thoughts.ts";
import { toolFor } from "../../src/guide/tools.ts";
import { left } from "../../src/guide/words.ts";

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
  assert.deepEqual(where, { "stripe.refunds.create": "amount / 100" });
  assert.deepEqual(checkFiles([readBook(stringify(amountsRules("desk", "Desk", t.rows, where, "GBP"), { lineWidth: 0 }), "desk-amounts")], { catalogue: new Catalogue(join(root, "catalogue")) }).findings.filter((f) => f.level === "stop"), []);
});
test("a tool that counts in pence takes pounds, and no currency that is counted otherwise", () => {
  const t = toolFor(shelf.get("stripe.refunds.create")!, shelf), s = t.steps[0] as { with: Record<string, unknown> };
  assert.equal(s.with.amount, "input.amount * 100"); assert.ok(t.input.currency!.choices!.includes("gbp")); assert.ok(!t.input.currency!.choices!.includes("jpy"));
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
