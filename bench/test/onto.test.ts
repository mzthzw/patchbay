import assert from "node:assert/strict";
import { test } from "node:test";
import { between, onto } from "../src/lib/onto.ts";
import { merge } from "../src/lib/patch.ts";

const s = (id: string, title = id) => ({ id, title }), list = (...ids: string[]) => ids.map((x) => s(x)), ids = (v: unknown) => (v as { id: string }[]).map((x) => x.id).join("");
/** What stands after `is` is taken back to `was` on top of `now`. */
const back = (now: unknown, is: unknown, was: unknown) => { const { value, meets } = onto(now, is, was); return { value, kept: meets.length > 0 }; };
test("with nothing since, taking back gives what was there", () => {
  const was = { steps: list("a", "b", "c"), x: 1 }; for (const is of [{ steps: list("a", "c"), x: 1 }, { steps: list("b", "a", "c"), x: 1 }, { steps: list("a", "n", "b", "c"), x: 1 }, { steps: [s("a", "New"), s("b"), s("c")], x: 1 }, { steps: list("a", "b", "c") }]) { const r = back(is, is, was); assert.deepEqual(r, { value: was, kept: false }); assert.deepEqual(merge(is, between(is, r.value)), was); }
});
test("what came since stays: a new step, another name, another order", () => {
  const was = list("a", "b", "c"); assert.equal(ids(back(list("a", "c", "t"), list("a", "c"), was).value), "abct"); assert.equal(ids(back(list("a", "n", "t", "b", "c"), list("a", "n", "b", "c"), was).value), "atbc");
  assert.deepEqual(back([s("a"), s("c", "Theirs")], list("a", "c"), was), { value: [s("a"), s("b"), s("c", "Theirs")], kept: false }); assert.equal(ids(back(list("b", "a", "t", "c"), list("b", "a", "c"), was).value), "atbc");
});
test("what was changed again is not taken back, and that is said", () => {
  assert.deepEqual(back({ t: "Theirs", x: 2 }, { t: "Mine", x: 2 }, { t: "Old", x: 1 }), { value: { t: "Theirs", x: 1 }, kept: true }); assert.deepEqual(back([s("n", "Theirs")], [s("n")], []), { value: [s("n", "Theirs")], kept: true }); assert.deepEqual(back([], [s("a", "Mine")], [s("a")]), { value: [], kept: true });
});
test("a list is told by its names where nothing came or went, and whole where it did", () => {
  assert.deepEqual(between({ steps: list("a", "b") }, { steps: [s("a"), s("b", "New")] }), { steps: { b: { title: "New" } } }); assert.deepEqual(between({ steps: list("a", "b") }, { steps: list("b", "a") }), { steps: list("b", "a") }); assert.deepEqual(between({ a: 1, b: 2 }, { a: 1 }), { b: null });
});
test("where two changes meet, the place is told, and either may go in", () => {
  const was = { steps: list("a", "b", "c") }, mine = { steps: [s("a"), s("b", "Mine"), s("c")] }, now = { steps: list("a", "c") }, r = onto(now, was, mine); assert.deepEqual(r, { value: now, meets: [{ place: "steps.b", mine: s("b", "Mine"), now: undefined }] }); assert.deepEqual(onto(now, was, mine, () => true).value, mine);
  assert.deepEqual(onto({ steps: [s("a"), s("b", "Theirs"), s("c")] }, was, now).meets.map((m) => m.place), ["steps.b"]); assert.deepEqual(onto({ steps: [s("a"), s("b", "Theirs"), s("c")] }, was, now, () => true).value, now);
  assert.deepEqual(onto({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 2, y: 2 }, (p) => p === "x").value, { x: 2, y: 1 }); assert.deepEqual(onto([s("n", "Theirs")], [], [s("n", "Mine")]).meets.map((m) => m.place), ["n"]);
});
