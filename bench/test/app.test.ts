import assert from "node:assert/strict";
import { test } from "node:test";
import { at, guideAt, moved, parse, place, STEPS } from "../src/lib/route.ts";
import { fits } from "../src/app/finder.ts";

test("addresses", () => {
  assert.equal(parse("/").view, "home"); assert.equal(parse("/new").view, "new");
  const s = parse("/a/late-invoices/platforms"); assert.deepEqual([s.view, s.agent, s.step], ["step", "late-invoices", "platforms"]);
  const g = parse("/a/late%20invoices/guide"); assert.deepEqual([g.view, g.agent], ["guide", "late invoices"]);
  assert.equal(parse("/a/x/nothing").view, "lost"); assert.equal(parse("/%E0%A4%A").view, "lost");
  assert.equal(at("a b", "job", { q: "x y", none: undefined }), "/a/a%20b/job?q=x+y"); assert.equal(guideAt("x", "job"), "/a/x/guide?step=job");
});
test("old addresses go to the new ones", () => {
  assert.equal(moved("/late-invoices/job"), "/a/late-invoices/job"); assert.equal(moved("/late-invoices/guide"), "/a/late-invoices/guide");
  assert.equal(moved("/a/late-invoices/job"), undefined); assert.equal(moved("/new"), undefined); assert.equal(moved("/one/two/three"), undefined);
});
test("steps stand in order", () => { const at = STEPS.map((s) => place(parse(s.path.replace(":agent", "x")))); assert.deepEqual(at, at.toSorted((a, b) => a - b)); });
test("search puts the start of a name first", () => { assert.ok(fits("sta", "Stripe Tax") === 0); assert.ok(fits("str", "Stripe") > fits("str", "Azure Stream")); assert.ok(fits("tax str", "Stripe Tax") > 0); assert.equal(fits("invoice", "Slack"), 0); });
test("the two ways to look at an agent", async () => {
  const { homeOf, wayOf } = await import("../src/app/way.ts"); assert.equal(homeOf("a b", "basic"), "/a/a%20b/basic/job"); assert.equal(homeOf("x", "advanced"), "/a/x/guide");
  assert.equal(parse(homeOf("a b", "basic")).agent, "a b"); assert.equal(wayOf(parse("/a/x/basic/try")), "basic"); assert.equal(wayOf(parse("/a/x/basic")), "basic"); assert.equal(wayOf(parse("/a/x/actions")), "advanced");
});
