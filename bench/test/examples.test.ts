import assert from "node:assert/strict";
import { test } from "node:test";
import type { Brought } from "../../src/server/examples.ts";
import { bringsSays, insteadOf, takenHere, takenSays } from "../src/app/words.ts";

const b = (kind: Brought["kind"], name: string, here?: Brought["here"]): Brought => ({ id: `${kind}/${name}`, kind, name, title: name, ...(here ? { here } : {}), free: `${name}-2` });
test("what comes with an example is counted by kind", () => {
  assert.equal(bringsSays([b("knowledge", "a"), b("rules", "b"), b("rules", "c")]), "2 rule books and 1 knowledge base"); assert.equal(bringsSays([b("agents", "a")]), "1 other agent"); assert.equal(bringsSays([]), "");
});
test("only a name that something else has is asked about, and each answer is sent by its place", () => {
  const taken = takenHere([b("rules", "new"), b("rules", "same", "same"), b("rules", "pay", "other"), b("agents", "desk", "other")]); assert.deepEqual(taken.map((x) => x.id), ["rules/pay", "agents/desk"]);
  assert.deepEqual(taken.map(takenSays), ["There is a rule book called pay here already", "There is an agent called desk here already"]); assert.deepEqual(insteadOf(taken, { "rules/pay": "here", "agents/desk": "bring" }), { "rules/pay": "here", "agents/desk": "desk-2" });
});
