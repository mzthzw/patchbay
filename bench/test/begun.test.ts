import assert from "node:assert/strict";
import { test } from "node:test";
import type { PlatformRow } from "../../src/server/api.ts";
import { GROUPS } from "../../src/options/index.ts";
import { GROUP } from "../src/app/words.ts";
import { shelf } from "../../src/server/jobs.ts";
import { after, FIRST_JOBS, FIRST_PLATFORMS, firstPlatforms, fitting, left, moneyOf, named, read, week } from "../src/app/begun.ts";
const all = ["Xero", "HubSpot", "Google Calendar", "Google Drive", "Microsoft Teams", "Stripe", "Slack", "Monday.com"].map((name) => ({ id: name.toLowerCase().replace(/[ .]+/g, "-"), name }) as PlatformRow);

test("a list of platforms is read as people write one", () => {
  const got = named("Xero, hubspot\n- Stripe\n2. Slack and google calendar", all); assert.deepEqual(got.found.map((p) => p.name), ["Xero", "HubSpot", "Stripe", "Slack", "Google Calendar"]); assert.deepEqual([got.which, got.none], [[], []]);
  const more = named("Google; Brindle Ledger; teams", all); assert.deepEqual(more.which.map((w) => [w.says, w.of.map((p) => p.name)]), [["Google", ["Google Drive", "Google Calendar"]]]); assert.deepEqual(more.none, ["Brindle Ledger"]); assert.deepEqual(more.found.map((p) => p.name), ["Microsoft Teams"]);
});
test("the jobs that need the least beyond what is there come first", () => {
  const j = (id: string, ...platforms: string[]) => ({ id, platforms }), all = [j("a", "xero", "gmail"), j("b", "xero"), j("c", "slack"), j("d", "xero", "stripe"), j("b", "xero")];
  assert.deepEqual(fitting(all, ["xero", "stripe"], 3).map((x) => x.id), ["d", "b", "a"]); assert.deepEqual(fitting(all, [], 2).map((x) => x.id), ["a", "b"]);
});
test("a working week is said in words", () => {
  assert.equal(week(["mon", "tue", "wed", "thu", "fri"]), "Monday to Friday"); assert.equal(week(["sun", "mon", "tue", "wed", "thu"]), "Sunday to Thursday"); assert.equal(week(["mon", "wed", "fri"]), "Monday, Wednesday and Friday"); assert.equal(week(["sat"]), "Saturday"); assert.equal(week(["sat", "sun"]), "Saturday and Sunday"); assert.equal(week([]), "No day");
});
test("what was kept is read back, and what is left is counted", () => {
  assert.equal(read("{"), null); assert.equal(read(null), null); assert.deepEqual(read('{"at":"gone","done":["worker","gone"]}'), { at: "worker", done: ["worker"], over: false });
  assert.equal(left({ at: "company", done: ["worker", "models"], over: false, started: true }), 4); assert.equal(left({ at: "signin", done: ["worker", "platforms"], over: false, started: true }), 5); assert.equal(left({ at: "worker", done: [], over: false, started: false }), 0); assert.equal(left({ at: "first", done: [], over: true, started: true }), 0);
  assert.equal(after("worker"), "models"); assert.equal(after("first"), undefined); assert.equal(after("platforms"), "signin"); assert.equal(after("platforms", false), "view"); assert.equal(after("signin", false), "view"); assert.equal(moneyOf("en-GB"), "GBP"); assert.equal(moneyOf("de-AT"), "EUR"); assert.equal(moneyOf("en"), null);
});
test("the groups of settings have the names and the order src/options gives them", () => assert.deepEqual(Object.entries(GROUP), GROUPS.map((g) => [g.id, g.title])));
test("the currency is that of the country the clock is set to, then of the language", () => {
  assert.equal(moneyOf("en-US", "Europe/Dublin"), "EUR"); assert.equal(moneyOf("en-US", "America/Chicago"), "USD"); assert.equal(moneyOf("en-US", "Asia/Tokyo"), "JPY"); assert.equal(moneyOf("en-GB", "UTC"), "GBP"); assert.equal(moneyOf("en", "Nowhere/Known"), null);
});
test("the first jobs and platforms shown are there, and the platforms are the ones most jobs ask for", () => {
  const jobs = shelf(), n = new Map<string, number>(); for (const j of jobs) for (const p of j.platforms) n.set(p, (n.get(p) ?? 0) + 1); const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([p]) => p);
  for (const id of FIRST_JOBS) assert.ok(jobs.some((j) => j.id === id), id); for (const p of FIRST_PLATFORMS) assert.ok(top.includes(p), p);
  const all = [...FIRST_PLATFORMS, "zuora"].map((id) => ({ id })); assert.deepEqual(firstPlatforms(["zuora", "gone", "gmail"], all).map((p) => p.id), ["zuora", "gmail", "google-drive", "google-calendar", "microsoft-graph", "xero", "slack", "docusign"]);
});
