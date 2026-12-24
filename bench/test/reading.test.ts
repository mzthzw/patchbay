import { Catalogue, named } from "../../src/catalogue/index.ts";
import { heard } from "../dev/reading/heard.ts";
import { library, like } from "../dev/reading/library.ts";
import { fitted, spread, trace } from "../src/reading/spread.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { hang, N } from "../src/board/rope.ts";
import { bundles, moved } from "../src/reading/bring.ts";
import type { Heard } from "../src/reading/shapes.ts";
import { along, shift } from "../src/reading/wires.ts";

const xero = (at: [number, number][]): Heard[] => [{ id: "platforms.xero", kind: "platform", says: "Xero", at, sure: "said" }];
test("what was heard moves with the words it was heard in", () => {
  const of = "find it in Xero today"; assert.deepEqual(moved(xero([[11, 15]]), of, "please find it in Xero today")[0]!.at, [[18, 22]]);
  assert.deepEqual(moved(xero([[11, 15]]), of, "find it in Xero today, then")[0]!.at, [[11, 15]]); assert.equal(moved(xero([[11, 15]]), of, "find it in Xebro today").length, 0); assert.equal(moved(xero([[11, 15]]), of, "").length, 0);
});
test("files of one folder are one thing", () => { const f = (path: string) => ({ path, file: {} as File }); assert.deepEqual(bundles([f("policy.pdf"), f("calls/1.txt"), f("calls/2.txt"), f("alone/x.txt")]).map((b) => [b.name, b.files.length, b.folder]), [["calls", 2, true], ["policy.pdf", 1, false], ["alone/x.txt", 1, false]]); });
test("a cable goes with its ends when the page is scrolled", () => {
  const a = { x: 0, y: 0, dx: 1, dy: 0 }, b = { x: 200, y: 80, dx: -1, dy: 0 }, r = hang(a, b, 12), mid = r.y[N >> 1]!; shift(r, { ...a, y: -400 }, { ...b, y: -320 }, [a, b]); assert.ok(Math.abs(r.y[N >> 1]! - (mid - 400)) < .01); assert.ok(Math.abs(r.y[4]! - r.py[4]!) < 60);
  const [x0] = along(r, 0), [x1] = along(r, 1); assert.equal(x0, 0); assert.equal(x1, 200);
});

const names = { products: new Catalogue().products(), meant: (say: string) => named(say), logo: () => undefined };
test("a sentence is heard in its own words, whole and without overlap", () => {
  const say = "Every morning at 8, find customers in Xero with late invoices and send each one a reminder in Outlook", got = heard(say, names);
  assert.deepEqual(got.map((h) => h.says), ["Every morning at 8", "Find customers with late invoices", "Xero", "Send each one a reminder", "Outlook"]);
  assert.deepEqual(got.map((h) => h.id), ["starts.1", "actions.find", "platforms.xero", "actions.send", "platforms.microsoft-graph"]);
  assert.deepEqual(heard("Put the Excel sheet in SharePoint, then read Excel again", names).filter((h) => h.kind === "platform").map((h) => [h.id, h.at.length]), [["platforms.microsoft-graph", 2], ["platforms.microsoft-graph.sharepoint", 1]]);
  assert.deepEqual(heard("Every Friday find customers with late invoices in Xero and email them", names).map((h) => [h.says, h.platform]), [["Every Friday", undefined], ["Find customers with late invoices", "xero"], ["Xero", "xero"], ["Email them", undefined]]);
  assert.ok(!heard("don't make them say it five times", names).some((h) => h.platform));
  for (const j of library("", "", 700).jobs) { const at = heard(j.ask, names).flatMap((h) => h.at).sort((a, b) => a[0] - b[0]); for (let i = 0; i < at.length; i++) { assert.ok(at[i]![1] > at[i]![0] && at[i]![1] <= j.ask.length, j.id); if (i) assert.ok(at[i]![0] >= at[i - 1]![1], j.id); } }
});
test("jobs like a sentence are near it, or there are none", () => {
  assert.equal(like("Every morning at 8, find customers in Xero with late invoices and send each one a reminder in Outlook", ["xero", "microsoft-graph"])[0]?.id, "very-small-firms/freelance-invoices");
  assert.deepEqual(like("qwer zxcv asdf", []), []); assert.equal(library("", "", 24).jobs[0]?.id, "very-small-firms/freelance-invoices"); assert.ok(library("", "", 24).jobs.every((j) => !/died|funeral|scam/i.test(j.ask)));
});
test("things stand under their words, in order and inside the room", () => {
  assert.deepEqual(spread([10, 300, 500], [100, 100, 100], 20, 700), [10, 300, 500]); const at = spread([0, 10, 20, 690], [100, 100, 100, 100], 20, 700); for (let i = 1; i < 4; i++) assert.ok(at[i]! >= at[i - 1]! + 120); assert.ok(at[0]! >= 0 && at[3]! <= 600);
  assert.ok(fitted([200, 90, 300], 20, 500, [60, 60, 60]).reduce((a, b) => a + b, 0) <= 460); assert.deepEqual(fitted([90, 80], 20, 500, [60, 60]), [90, 80]); const tight = fitted([200, 90, 300], 20, 400, [60, 88, 170]); assert.ok(tight[1]! >= 88 && tight[2] === 170 && tight.reduce((a, b) => a + b, 0) <= 360, "never narrower than its longest word");
});
test("a line goes down between words, never through one, and no two by the same gap", () => {
  const rows = [{ top: 0, bottom: 30, end: 500, gaps: [100, 200] }, { top: 40, bottom: 70, end: 400, gaps: [90, 190, 300] }], taken = new Set<string>();
  assert.equal(trace(110, 30, 0, rows, 100, taken).x, 90); assert.equal(trace(95, 30, 0, rows, 100, taken).x, 190); assert.equal(trace(450, 30, 0, rows, 100, taken).x, 450); assert.equal(trace(120, 70, 1, rows, 100, taken).path, "M120 70 V100");
});
