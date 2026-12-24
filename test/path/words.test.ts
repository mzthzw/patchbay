import assert from "node:assert/strict";
import { test } from "node:test";
import { condition, eventIn, eventSays, groupSays, times, waitsFor } from "../../src/path/words.ts";
test("conditions as somebody would say them", () => {
  const all: [string, string][] = [["steps.sign.yes", "the answer is yes"], ["not steps.sign.yes", "the answer is no"], ["steps.sign.yes and amount > 500 GBP", "the answer is yes and amount over 500 GBP"], ["steps.balances.missing.length > 0", "any missing"], ["steps.read.files.length == 0", "no files"], ["due < today - 14 days", "due more than 14 days ago"], ["steps.get.age > 28", "age over 28"]];
  for (const [source, says] of all) assert.equal(condition(source), says);
  for (const s of ["((", "", "a ==", "steps."]) assert.equal(typeof condition(s), "string");
});
test("a timetable in words", () => { assert.equal(times("30 8 * * 1-5"), "Weekdays at 08:30"); assert.equal(times("0 6 1 * *"), "On the 1st at 06:00"); });
test("events and teams are said as people would", () => {
  for (const [id, says] of [["orders/fulfilled", "An order is fulfilled"], ["offer.accepted", "An offer is accepted"], ["newChatMessage", "A new chat message arrives"], ["companies.updated", "A company is updated"], ["payment.failed", "A payment fails"], ["trial_will_end", "Trial will end"], ["", ""]] as const) assert.equal(eventSays(id), says, id);
  const k = { platforms: { shop: "Shopify" }, events: { shop: { "orders/cancelled": "A customer cancels an order" } } }; assert.equal(eventIn("shop", "orders/cancelled", k), "A customer cancels an order in Shopify"); assert.equal(eventIn("shop", "orders/fulfilled", k), "An order is fulfilled in Shopify");
  assert.equal(waitsFor("shop.orders/fulfilled", k, true), "Waits until an order is fulfilled in Shopify"); assert.equal(waitsFor("shop.orders/cancelled", k, true), "Waits until a customer cancels an order in Shopify"); assert.equal(waitsFor("parcel.delivered", k), "Waits until a parcel is delivered"); assert.equal(waitsFor("signal", k), "Waits for signal");
  for (const [id, says] of [["shop", "the shop team"], ["hr", "the HR team"], ["finance-director", "the finance director"], ["school-nurses", "the school nurses"], ["people team", "the people team"], ["ops@tarnbrook.example", "ops@tarnbrook.example"]] as const) assert.equal(groupSays(id), says, id);
});
