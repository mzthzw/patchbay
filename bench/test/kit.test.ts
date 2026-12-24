import assert from "node:assert/strict";
import { test } from "node:test";
import { add, addMonths, day, readDay, readTime, sayDay, weekday, weeks } from "../src/lib/dates.ts";
import { fits, hit, sift } from "../src/lib/find.ts";
import { onStep, places, readNumber, sayAmount, sayNumber } from "../src/lib/numbers.ts";
import { range, rowAt, tops } from "../src/lib/window.ts";
import { put } from "../src/lib/place.ts";

test("numbers as people type them", () => {
  for (const [t, n] of [["1,250.50", 1250.5], ["£1 250", 1250], ["1.5k", 1500], ["2m", 2e6], ["12%", 12], ["1.250,50", 1250.5], ["0,5", .5], ["1,250", 1250], ["1,2", 1.2], ["\u22124", -4], ["1.250.000", 1250000], ["EUR40", 40]] as const) assert.equal(readNumber(t), n, t);
  for (const t of ["", "-", ".", "ten", "4 apples", "1-2"]) assert.equal(readNumber(t), null, t); assert.equal(places(.25), 2); assert.equal(onStep(.1 + .2, .1), .3); assert.equal(onStep(7, 5, 2), 7); assert.equal(sayNumber(-1250.5, 2), "\u22121,250.50");
});
test("money has two places, or none when it is whole", () => { assert.deepEqual([sayAmount(2.5, "£"), sayAmount(3, "£"), sayAmount(-1250.5, "£"), sayAmount(2.5, undefined, "days"), sayAmount(1, undefined, "days"), sayAmount(35, undefined, "%")], ["£2.50", "£3", "\u2212£1,250.50", "2.5 days", "1 day", "35%"]); });
test("days as people type them", () => {
  const now = "2026-12-24"; // a Thursday
  for (const [t, d] of [["24/12", "2026-12-24"], ["3/1", "2027-01-03"], ["3 jan", "2027-01-03"], ["Jan 3rd 2028", "2028-01-03"], ["2026-02-28", "2026-02-28"], ["1.2.27", "2027-02-01"], ["tomorrow", "2026-12-25"], ["friday", "2026-12-25"], ["thu", "2026-12-31"], ["next friday", "2027-01-01"], ["monday", "2026-12-28"], ["in 2 weeks", "2027-01-07"], ["in 2 months", "2027-02-24"], ["Thu 24 Dec 2026", "2026-12-24"], ["1st of march", "2027-03-01"], ["1 nov", "2026-11-01"]] as const) assert.equal(readDay(t, now), d, t);
  for (const t of ["31/2/2026", "soon", "13/13", "", "99"]) assert.equal(readDay(t, now), null, t); assert.equal(sayDay(now), "Thu 24 Dec 2026"); assert.equal(weekday(now), 3); assert.equal(addMonths("2026-01-31", 1), "2026-02-28"); assert.equal(addMonths("2026-03-31", -1), "2026-02-28"); assert.equal(add("2026-03-28", 2), "2026-03-30"); assert.equal(day(2027, 2, 29), null);
  const w = weeks("2026-12-24"); assert.equal(w[0]![0], "2026-11-30"); assert.equal(w[5]![6], "2027-01-10"); assert.equal(readDay(sayDay("2027-02-03"), now), "2027-02-03");
});
test("times as people type them", () => { for (const [t, v] of [["8", "08:00"], ["830", "08:30"], ["8.30pm", "20:30"], ["17:05", "17:05"], ["12am", "00:00"], ["12pm", "12:00"], ["noon", "12:00"], ["7p", "19:00"]] as const) assert.equal(readTime(t), v, t); for (const t of ["25", "8:75", "13pm", "0am", "later"]) assert.equal(readTime(t), null, t); });
test("a search puts the best first and keeps groups whole", () => {
  assert.ok(fits("zer", "Xero") === 0 && fits("xe", "Xero") > fits("er", "Xero")); assert.equal(fits("soc", "Société Pont"), 4);
  const all = [{ says: "Sage Pay", group: "Payments" }, { says: "GoCardless", group: "Payments" }, { says: "Payhawk", group: "Finance" }, { says: "Xero", group: "Finance", words: "payroll" }]; assert.deepEqual(sift(all, "pay").map((x) => x.says), ["Payhawk", "Xero", "Sage Pay", "GoCardless"]); assert.deepEqual(hit("Société", "cie"), ["So", "cié", "té"]); assert.equal(sift(all, " ").length, 4);
});
test("only the rows in view are made", () => {
  const t = tops(10000, (i) => i % 10 ? 34 : 50); assert.equal(rowAt(t, 0), 0); assert.equal(rowAt(t, 49), 0); assert.equal(rowAt(t, 50), 1); assert.equal(rowAt(t, t[10000]! + 99), 9999);
  const [a, b] = range(t, 60000, 700); assert.ok(b - a < 44, `${b - a}`); assert.ok(t[a]! <= 60000 && t[b]! >= 60700); assert.deepEqual(range(tops(0, 10), 0, 500), [0, 0]); assert.deepEqual(range(tops(3, 10), 0, 500), [0, 3]);
});
test("a list opens where there is room", () => {
  const room = { w: 1440, h: 900 }, at = (top: number, left = 100) => ({ left, top, right: left + 200, bottom: top + 38 });
  assert.deepEqual(put(at(100), 200, 340, room), { left: 100, top: 142, over: false, most: 750 }); const low = put(at(800), 200, 340, room); assert.ok(low.over && low.bottom === 104 && low.most === 788); assert.equal(put(at(800), 200, 40, room).over, false, "a short one still goes under"); assert.equal(put(at(100, 1300), 260, 100, room).left, 1172, "kept inside the window"); assert.equal(put(at(100), 300, 100, room, "end").left, 8); assert.equal(put({ left: 0, top: 380, right: 9, bottom: 520 }, 200, 600, room).most, 368, "no room either way: the roomier side");
});
