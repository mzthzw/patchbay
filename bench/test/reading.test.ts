import { library, like } from "../dev/reading/library.ts";
import { fitted, spread, traces } from "../src/reading/spread.ts";
import { bar, brief, groupOf, linksOf, lots, orderOf, pieces, tally } from "../src/reading/links.ts";
import { saysAct, saysWhen } from "../src/reading/plain.ts";
import type { Found, Line } from "../src/reading/shapes.ts";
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
  const [x0] = along(r, 0), [x1] = along(r, 1); assert.equal(x0, 0); assert.ok(Math.abs(x1 - 200) < .001);
});

test("jobs like a sentence are near it, or there are none", () => {
  assert.equal(like("Every morning at 8, find customers in Xero with late invoices and send each one a reminder in Outlook", ["xero", "microsoft-graph"])[0]?.id, "very-small-firms/freelance-invoices");
  assert.deepEqual(like("qwer zxcv asdf", []), []); assert.equal(library("", "", 24).jobs[0]?.id, "very-small-firms/freelance-invoices"); assert.ok(library("", "", 24).jobs.every((j) => !/died|funeral|scam/i.test(j.ask)));
});
test("things stand under their words, in order and inside the room", () => {
  assert.deepEqual(spread([10, 300, 500], [100, 100, 100], 20, 700), [10, 300, 500]); const at = spread([0, 10, 20, 690], [100, 100, 100, 100], 20, 700); for (let i = 1; i < 4; i++) assert.ok(at[i]! >= at[i - 1]! + 120); assert.ok(at[0]! >= 0 && at[3]! <= 600);
  assert.ok(fitted([200, 90, 300], 20, 500, [60, 60, 60]).reduce((a, b) => a + b, 0) <= 460); assert.deepEqual(fitted([90, 80], 20, 500, [60, 60]), [90, 80]); const tight = fitted([200, 90, 300], 20, 400, [60, 88, 170]); assert.ok(tight[1]! >= 88 && tight[2] === 170 && tight.reduce((a, b) => a + b, 0) <= 360, "never narrower than its longest word");
});
test("lines go down between words, each by a gap of its own, and none crosses another", () => {
  const rows = [{ top: 0, bottom: 30, end: 500, gaps: [100, 200, 260, 400] }, { top: 40, bottom: 70, end: 400, gaps: [90, 190, 300] }, { top: 80, bottom: 110, end: 180, gaps: [60, 120] }];
  const got = traces([{ id: "a", x: 110, y: 30, line: 0 }, { id: "b", x: 95, y: 30, line: 0 }, { id: "c", x: 470, y: 30, line: 0 }, { id: "d", x: 230, y: 70, line: 1 }, { id: "e", x: 20, y: 110, line: 2 }], rows, 130), x = (id: string) => got.get(id)!.x;
  assert.ok(x("e") < x("b") && x("b") < x("a") && x("a") < x("d") && x("d") < x("c")); assert.equal(x("c"), 470); assert.equal(got.get("e")!.path, "M20 110 V130");
  // Every way as straight pieces: no piece of one meets a piece of another.
  const legs = (p: string) => { const out: number[][] = []; let at = [0, 0]; for (const [, c, v] of p.matchAll(/([MVHQ])([^MVHQ]*)/g)) { const n = v!.trim().split(/[ ,]+/).map(Number), to = c === "M" ? n : c === "V" ? [at[0]!, n[0]!] : c === "H" ? [n[0]!, at[1]!] : n.slice(2); if (c !== "M") out.push([...at, ...to]); at = to; } return out; };
  const side = (a: number[], x: number, y: number) => Math.sign((a[2]! - a[0]!) * (y - a[1]!) - (a[3]! - a[1]!) * (x - a[0]!)), meet = (a: number[], b: number[]) => side(a, b[0]!, b[1]!) * side(a, b[2]!, b[3]!) < 0 && side(b, a[0]!, a[1]!) * side(b, a[2]!, a[3]!) < 0;
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let t = 0; t < 400; t++) {
    const some = [0, 1, 2].map((i) => { const gaps: number[] = []; for (let g = 30 + rnd() * 60; g < 640; g += 30 + rnd() * 90) gaps.push(Math.round(g)); return { top: i * 41, bottom: i * 41 + 32, end: 660 - Math.round(rnd() * 300) * +(i === 2), gaps }; }); for (const r of some) r.gaps = r.gaps.filter((g) => g < r.end);
    const words = some.flatMap((r, line) => r.gaps.filter(() => rnd() < .35).map((g, k) => ({ id: `${line}.${k}`, x: g + 14, y: r.bottom, line }))).slice(0, 6), all = [...traces(words, some, 130).values()].map((o) => legs(o.path)); for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) assert.ok(!all[i]!.some((a) => all[j]!.some((b) => meet(a, b))), `${t}: ${i} ${j}`);
  }
});

const found = (id: string, more: Partial<Found> = {}): Found => ({ id, kind: "rule", says: id, written: [], done: [], otherwise: [], stands: "agreed", gives: {}, ...more });
test("a line and what was found in it are joined both ways, and its words are cut where quotes begin and end", () => {
  const f = found("a", { written: [{ source: "p", at: "3.4", words: "within 14 days" }], otherwise: [{ source: "c", at: "01:21", words: "no" }] }), g = found("b", { written: [{ source: "p", at: "3.4", words: "14 days of delivery" }] }), at = linksOf([f, g]).get("p")!.get("3.4")!;
  assert.deepEqual(at.map((l) => l.finding), ["a", "b"]); const cut = pieces("Ask within 14 days of delivery.", at); assert.equal(cut.map((p) => p.text).join(""), "Ask within 14 days of delivery."); assert.deepEqual(cut.map((p) => p.from.length), [0, 1, 2, 1, 0]); assert.deepEqual(pieces("Something else", at), [{ text: "Something else", from: [] }]);
});
test("findings stand in groups, and one that comes later goes under those that are there", () => {
  const all = [found("a"), found("n", { stands: "unwritten" }), found("d", { stands: "not followed" })]; assert.deepEqual(orderOf(all).map((x) => x.id), ["d", "n", "a"]); assert.deepEqual(orderOf([...all, found("b")]).map((x) => x.id), ["d", "n", "a", "b"]);
  const f = found("x", { stands: "not followed" }); assert.equal(groupOf({ ...f, decided: { by: "person", is: "kept" } }), groupOf(f), "deciding moves nothing"); assert.equal(tally(found("t", { count: { kept: 9, of: 11 }, tested: { kept: 4, of: 4 } }), "call"), "9 of 11 calls; 4 of 4 kept back");
});
test("a long file comes in lots and pages, a call as its turns", () => {
  const lines = Array.from({ length: 150 }, (_, i): Line => ({ at: String(i), kind: "text", words: "w", page: i < 70 ? 1 : 2 })), some = lots(lines); assert.deepEqual(some.map((x) => [x.page, x.lines.length, x.ends]), [[1, 60, false], [1, 10, true], [2, 60, false], [2, 20, true]]);
  assert.deepEqual(bar([["staff", "0", 5], ["customer", "1", 15]], 40).map((t) => [t.a, t.b]), [[0, .125], [.125, .5]]);
});
test("a call is named by its day and time", () => { assert.equal(brief("2 March, 09:14"), "2 Mar 09:14"); assert.equal(brief("28 September, 12:03"), "28 Sep 12:03"); assert.equal(brief("Marching orders"), "Marching orders"); });
test("a rule is told in plain words", () => {
  assert.equal(saysWhen("days(delivered_on, today) > 30"), "it is more than 30 days since it was delivered"); assert.equal(saysWhen("reason == \"lost\" and not cover and amount > 50 GBP"), "the reason is lost, and there is no cover, and the amount is over £50"); assert.equal(saysWhen("not caller.sender"), "the caller is not sender"); assert.equal(saysWhen(""), "always"); assert.equal(saysWhen("a >"), "a >"); assert.equal(saysAct({ do: "stop", tell: "x" }), "it is stopped");
});
