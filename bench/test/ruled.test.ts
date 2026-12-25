import assert from "node:assert/strict";
import { test } from "node:test";
import type { Act } from "../../src/rules/types.ts";
import { begin, DOES, given, saysWeek, shown, typed, wants, weekOf } from "../src/lib/ruled.ts";

test("a new act says what it still wants, and wants nothing once that is given", () => {
  assert.deepEqual(DOES.filter((d) => !wants(begin(d.id, {}))).map((d) => d.id), ["ask", "allow", "limit"]);
  const full: Act[] = [{ do: "stop", tell: "No." }, { do: "need", call: "a.b.c", tell: "First that." }, { do: "set", field: "x", to: 0 }, { do: "hide", fields: ["x"] }, { do: "only", list: "x", where: "a = 1" }, { do: "look", table: "t" }, { do: "say", text: "x" }]; for (const a of full) assert.equal(wants(a), "", a.do);
  assert.equal(wants({ do: "ask", who: { group: "" } }), "who says yes"); assert.equal(wants({ do: "ask", who: [] }), "who says yes");
});
test("a fact is read as its kind and written back as it was typed", () => {
  const money = { type: "money", currency: "EUR" } as const; assert.deepEqual(given(money, "1,250.50"), { amount: 1250.5, currency: "EUR" }); assert.equal(typed(given(money, "1,250.50")), "1250.5"); assert.equal(shown(given(money, "1250"), money), "€1,250"); assert.equal(shown(12650, { type: "money" }), "£12,650");
  assert.equal(given({ type: "yes/no" }, "no"), false); assert.equal(typed(false), "no"); assert.equal(given({ type: "whole" }, " "), undefined); assert.deepEqual(given({ type: "list" }, "a, b,"), ["a", "b"]); assert.equal(shown("2026-12-14"), "14 December 2026");
});
test("the working week", () => {
  assert.deepEqual(weekOf("mon-fri"), ["mon", "tue", "wed", "thu", "fri"]); assert.deepEqual(weekOf("sun-thu"), ["mon", "tue", "wed", "thu", "sun"]); assert.deepEqual(weekOf("mon,wed,fri"), ["mon", "wed", "fri"]); assert.deepEqual(weekOf("nonsense"), []);
  assert.equal(saysWeek(["fri", "mon", "tue", "wed", "thu"]), "mon-fri"); assert.equal(saysWeek(["mon", "wed"]), "mon,wed"); assert.deepEqual(weekOf(saysWeek(["mon", "tue", "wed", "thu", "sun"])), ["mon", "tue", "wed", "thu", "sun"]);
});
