// The first questions: each can be left, nothing is asked twice, and nothing odd is kept.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { begin, facts, first, moneyOf } from "../../src/guide/begin.ts";
import { companyOf } from "../../src/options/company.ts";
import { houseOf } from "../../src/options/house.ts";

const shelf = shelfAt(new URL("../../", import.meta.url).pathname.replace(/%20/g, " "));
async function run(root: string, answers: string[], ready = true) {
  const said: string[] = [], left = [...answers];
  const got = await begin({ say: (t = "") => void said.push(t), next: async () => left.shift() }, { root, shelf, workers: async () => [{ id: "claude", name: "Claude Code", version: "9.9" }], models: async () => [{ through: "anthropic", state: ready ? "ready" : "not signed in" }, { through: "bedrock", state: "not signed in" }], zone: "Europe/London", locale: "en-GB" });
  return { got, said: said.join("\n"), left };
}
const inFolder = (f: (root: string) => Promise<void>) => async () => { const root = mkdtempSync(join(tmpdir(), "patchbay-begin-")); try { await f(root); } finally { rmSync(root, { recursive: true }); } };

test("answered in full, kept in the company's file, and not asked again", inFolder(async (root) => {
  assert.equal(first(root, 0), true);
  const { got, said, left } = await run(root, ["Calderfold Mill", "Monday to Saturday, 8-6", "Ines Corley ines@calderfold.example", "", "Xero, Slack, Gnomeware", "later", "advanced"]);
  assert.deepEqual(left, []); assert.equal(got.level, "advanced"); assert.deepEqual(got.platforms, ["xero", "slack"]); assert.match(said, /Not in the catalogue under that name: Gnomeware/);
  assert.deepEqual(companyOf(houseOf(root)), { currency: "GBP", zone: "Europe/London", week: ["mon", "tue", "wed", "thu", "fri", "sat"], hours: { from: "08:00", to: "18:00" }, signs: { name: "Ines Corley", email: "ines@calderfold.example" }, platforms: ["xero", "slack"] });
  assert.match(readFileSync(join(root, "options/calderfold-mill.yaml"), "utf8"), /Calderfold Mill/); assert.equal(first(root, 0), false);
  const again = await run(root, [""]); assert.doesNotMatch(again.said, /called|clock|money\?|models|work with/); assert.equal(again.got.level, "basic");
}));
test("everything left for later keeps nothing, and stopping keeps what was said", inFolder(async (root) => {
  const none = await run(root, Array(9).fill("later")); assert.equal(houseOf(root), undefined); assert.equal(none.got.left, false);
  const some = await run(root, ["Calderfold Mill", "", "q"]); assert.equal(some.got.left, true); assert.equal(companyOf(houseOf(root)).currency, "GBP"); assert.equal(companyOf(houseOf(root)).signs, undefined);
}));
test("no key is asked for, and a model that is not signed in says where its key goes", inFolder(async (root) => {
  const { said } = await run(root, ["later", "later", "later", "1", "later", ""], false); assert.match(said, /unseen, by: patchbay connect anthropic/); assert.doesNotMatch(said, /type (the|your|its) key/i);
}));
test("money, clock, days and hours as people write them", () => {
  assert.deepEqual(facts("gbp, Europe/Dublin, tue, thu, 9 to 5"), { set: { "company.currency": "GBP", "company.zone": "Europe/Dublin", "company.week": ["tue", "thu"], "company.hours": "09:00-17:00" }, odd: [] });
  assert.deepEqual(facts("8:30am - 6pm").set, { "company.hours": "08:30-18:00" }); assert.deepEqual(facts("Friday to Sunday").set, { "company.week": ["fri", "sat", "sun"] });
  for (const bad of ["bananas", "Mars/Olympus", "zzz"]) assert.equal(facts(bad).odd.length, 1, bad);
});
test("money follows the clock's country before the language, and is asked where neither says", inFolder(async (root) => {
  assert.deepEqual([["Europe/Dublin", "en-US"], ["America/Chicago", "en-GB"], ["Asia/Kolkata", "en-GB"], ["UTC", "en-GB"], ["Africa/Nairobi", "en-US"], ["UTC", "en"]].map(([z, l]) => moneyOf(z!, l!)), ["EUR", "USD", "INR", "GBP", undefined, undefined]);
  const said: string[] = [], left = ["Calderfold Mill", "KES", "q"];
  await begin({ say: (t = "") => void said.push(t), next: async () => left.shift() }, { root, shelf, workers: async () => [], models: async () => [], zone: "Africa/Nairobi", locale: "en-US" });
  assert.match(said.join("\n"), /money is not known/); assert.equal(companyOf(houseOf(root)).currency, "KES"); assert.equal(companyOf(houseOf(root)).zone, "Africa/Nairobi");
}));
