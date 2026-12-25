import assert from "node:assert/strict";
import { test } from "node:test";
import type { Brought } from "../../src/server/examples.ts";
import { bringsSays, insteadOf, NOREADS, notRead, notReadSays, readsOn, takenHere, takenSays } from "../src/app/words.ts";

const b = (kind: Brought["kind"], name: string, here?: Brought["here"]): Brought => ({ id: `${kind}/${name}`, kind, name, title: name, ...(here ? { here } : {}), free: `${name}-2` });
test("what comes with an example is counted by kind", () => {
  assert.equal(bringsSays([b("knowledge", "a"), b("rules", "b"), b("rules", "c")]), "2 rule books and 1 knowledge base"); assert.equal(bringsSays([b("agents", "a")]), "1 other agent"); assert.equal(bringsSays([]), "");
});
test("only a name that something else has is asked about, and each answer is sent by its place", () => {
  const taken = takenHere([b("rules", "new"), b("rules", "same", "same"), b("rules", "pay", "other"), b("agents", "desk", "other")]); assert.deepEqual(taken.map((x) => x.id), ["rules/pay", "agents/desk"]);
  assert.deepEqual(taken.map(takenSays), ["There is a rule book called pay here already", "There is an agent called desk here already"]); assert.deepEqual(insteadOf(taken, { "rules/pay": "here", "agents/desk": "bring" }), { "rules/pay": "here", "agents/desk": "desk-2" });
});
test("the bar goes over all the bases that come along, never back, and minds no other base", () => {
  const all = ["lamps", "returns"], x = (base: string, state: string, done = 0, of = 1) => ({ base, state, done, of }); let r = readsOn(NOREADS, x("other", "running", 1, 2), all); assert.equal(r, NOREADS);
  r = readsOn(r, x("lamps", "running", 1, 2), all); assert.equal(r.part, .25); assert.equal(r.base, "lamps"); r = readsOn(r, x("lamps", "running", 1, 4), all); assert.equal(r.part, .25); r = readsOn(r, x("lamps", "done"), all); assert.equal(r.part, .5); r = readsOn(r, x("returns", "failed"), all); assert.equal(r.part, 1);
});
test("only what was not read is told of, with why", () => {
  const b = (base: string, more: object = {}) => ({ base, title: base, documents: 1, pieces: 1, left: [], ...more }), left = [{ what: "a.md", why: "it is empty" }, { what: "b.md", why: "it is empty" }];
  assert.deepEqual(notRead([b("fine")]), []); const some = notRead([b("part", { left }), b("none", { why: "gone: it is not there" })]); assert.deepEqual(some.map((x) => x.says), ["a.md: it is empty, and 1 more", "gone: it is not there"]);
  assert.equal(notReadSays(some), "One knowledge base has not been read. The agent cannot look in it until it has."); assert.equal(notReadSays(some.slice(0, 1)), "Some of what it looks things up in was not read.");
});
