import assert from "node:assert/strict";
import { test } from "node:test";
import { told } from "../src/app/told.ts";
const NAMES: Record<string, string> = { teams: "Microsoft Teams", email: "Email", xero: "Xero", "azure-functions": "Azure Functions", docker: "Docker" }, say = (...s: string[]) => told(s, (id) => NAMES[id]);

test("What changed is said as a person would", () => {
  assert.deepEqual(say('tool "close_payment_link" added'), ["Close payment link added"]);
  assert.deepEqual(say('front "teams" taken out', 'front "email" taken out', 'test "Will not void an invoice" taken out'), ["Microsoft Teams and Email taken out", "Test “Will not void an invoice” taken out"]);
  assert.deepEqual(say('tool "move_due_date" added', 'test "Lists what is overdue, oldest first" added', 'test "Asks: always" added'), ["Move due date added", "2 tests added"]);
  assert.deepEqual(say("rules, ask, send taken out", "rules, ask, money: always, was never", "rules, ask, change: never, was always", "rules, ask, read taken out"), ["Asks before sending, as usual", "Asks before paying", "No longer asks before changing", "Does not ask before reading, as usual"]);
  assert.deepEqual(say("title: Late payers, was Invoice chaser", "instructions changed", "host, id: azure-functions, was docker"), ["Renamed from Invoice chaser to Late payers", "How it should work changed", "Where it runs: Azure Functions, was Docker"]);
  assert.deepEqual(say('tool "chase", step "found", with, status: AUTHORISED', 'tool "chase", use changed', 'platform "xero", access added'), ["Chase changed", "Xero changed"]);
  assert.deepEqual(say("rules, books: payables, travel, was payables", 'guide, tools.chase added'), ["Rule books: payables, travel, was payables"]);
  assert.deepEqual(say('guide, tools.chase added'), ["Nothing that changes what it does"]); assert.deepEqual(say("Started"), ["Started"]);
});
