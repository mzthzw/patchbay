// The Flow page without a page: where steps stand, and what a change to one does to the others.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Flow, FlowStep } from "../../src/flows/types.ts";
import { checkFlow } from "../../src/flows/check.ts";
import { merge, reverse } from "../src/lib/patch.ts";
import { add, find, fresh, idFor, KINDS, listOf, move, onward, patchFor, rowsOf, swap, take } from "../src/app/flow/shape.ts";
import { faultsOf } from "../src/app/flow/faults.ts";
import { does, valuesFor, waysOn } from "../src/app/flow/tells.ts";

const say = (id: string, more: object = {}): FlowStep => ({ id, title: id, do: [{ id: "x", call: "till.sales.list" }], ...more }) as FlowStep;
const flow = (steps: FlowStep[]): Flow => ({ id: "f", title: "F", about: "", starts: [{ on: "message" }], input: { order: { type: "text", about: "Which", required: true } }, stuck: "person", steps });
const deep = () => flow([say("a", { then: "c" }), { id: "both", title: "Both", together: [[say("l1"), say("l2")], [say("r1", { then: "r3" }), say("r2"), say("r3")]], need: "all" }, { id: "loop", title: "Loop", each: "input.lines", most: 5, steps: [say("in1")] }, say("c")]);
const ids = (s: FlowStep[]) => rowsOf(s).map((r) => r.s.id), blueprint = (f: Flow) => ({ tools: [], platforms: [], flows: [f] }) as never;

test("steps in reading order, with their lists and depth", () => { const f = deep(); assert.deepEqual(ids(f.steps), ["a", "both", "l1", "l2", "r1", "r2", "r3", "loop", "in1", "c"]); assert.equal(find(f.steps, "r2")!.list, "both/1"); assert.equal(find(f.steps, "in1")!.list, "loop/"); assert.equal(find(f.steps, "in1")!.depth, 1); assert.equal(listOf(f.steps, "both/0")!.length, 2); });
test("a change inside leaves the steps around it as they were", () => { const f = deep(), next = swap(f.steps, "r2", say("r2", { when: "input.order" })); assert.equal(next[0], f.steps[0]); assert.equal(next[2], f.steps[2]); assert.equal(find(next, "r2")!.s.when, "input.order"); assert.equal(swap(f.steps, "none", say("x")), f.steps); });
test("moved within its list and never out of it", () => { const f = deep(); assert.deepEqual(ids(move(f.steps, "r1", 1)).slice(4, 7), ["r2", "r1", "r3"]); assert.equal(move(f.steps, "l1", -1), f.steps); assert.equal(move(f.steps, "c", 1), f.steps); });
test("put in after a step, or first in an empty line", () => { const f = deep(); assert.equal(ids(add(f.steps, "", "a", say("n")))[1], "n"); const e = flow([{ id: "t", title: "T", together: [[], []], need: "all" }]); assert.equal(find(add(e.steps, "t/1", undefined, say("n")), "n")!.list, "t/1"); });
test("whatever led to a step taken out leads on", () => {
  const f = deep(); assert.equal(find(take(f.steps, "c"), "a")!.s.then, "end"); assert.equal(find(take(f.steps, "r3"), "r1")!.s.then, "end");
  const g = flow([{ id: "q", title: "Q", choose: [{ when: "input.order == 1", go: "x" }], else: "y" }, say("x"), say("y")] as FlowStep[]), next = take(g.steps, "x"); assert.deepEqual((next[0] as { choose: unknown }).choose, [{ when: "input.order == 1", go: "y" }]);
  assert.equal(checkFlow({ ...g, steps: next }, { flows: [g] } as never).filter((x) => /no step/.test(x.says)).length, 0);
});
test("the change that is sent makes the same steps, and can be taken back", () => {
  const f = deep(), b = { flows: [f] }; for (const next of [swap(f.steps, "r2", say("r2", { title: "New" })), take(f.steps, "both"), move(f.steps, "a", 1), swap(f.steps, "a", say("a")), add(f.steps, "loop/", "in1", say("n"))]) { const p = patchFor(f, next), after = merge(b, p); assert.deepEqual(after.flows[0]!.steps, next); assert.deepEqual(merge(after, reverse(b, p)), b); }
});
test("ids nobody has yet", () => { const f = deep(); assert.equal(idFor(f, "Ask the buyer, once more please"), "ask_the_buyer_once"); assert.equal(idFor(f, "A"), "a_2"); assert.equal(idFor(f, "End"), "end_2"); assert.equal(idFor(f, "…"), "step"); });
test("every kind can be put in, told in words and checked", () => {
  for (const k of KINDS) { const f = deep(), s = fresh(k.id, f, k.says, "c"), g = { ...f, steps: add(f.steps, "", "a", s) }; assert.equal(typeof does(blueprint(g), g, s), "string"); const l = faultsOf(blueprint(g), g, () => undefined); if (k.id !== "wait" && k.id !== "clock") assert.ok(l.of.get(s.id)?.some((x) => x.level === "stop"), k.id); waysOn(s, "c"); onward(s, "c"); }
});
test("what a step may name is what came before it", () => { const f = deep(), v = valuesFor(f, "l2", () => [{ path: "total", type: "number" }]).map((x) => x.id); assert.ok(v.includes("input.order")); assert.ok(v.includes("steps.l1.x.total")); assert.ok(!v.some((x) => x.startsWith("steps.r1") || x.startsWith("steps.c"))); });
