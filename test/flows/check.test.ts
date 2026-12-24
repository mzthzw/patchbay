import assert from "node:assert/strict";
import { test } from "node:test";
import { checkFlow, type FlowFinding, type FlowKnown, type FlowStep } from "../../src/flows/index.ts";
import { call, flow } from "./bed.ts";

const does = (id: string, more: Record<string, unknown> = {}, to = "p.x.get", given = {}): FlowStep => ({ id, title: id, do: [call("got", to, given)], ...more }) as FlowStep;
const asks = (id: string, more: Record<string, unknown> = {}): FlowStep => ({ id, title: id, ask: "Right?", who: { group: "finance" }, within: "2 days", late: { stop: "Late" }, ...more }) as FlowStep;
const of = (steps: unknown, more = {}, known: FlowKnown = {}) => checkFlow(flow({ steps: steps as FlowStep[], ...more }), known);
const text = (f: FlowFinding[]) => f.map((x) => `${x.level} ${x.at.join(".")}: ${x.says}`);
const has = (f: FlowFinding[], re: RegExp) => assert.ok(text(f).some((x) => re.test(x)), `${re} not in\n${text(f).join("\n")}`);

test("a sound flow has nothing against it", () => {
  assert.deepEqual(text(of([does("a"), asks("b", { form: { n: { type: "number", about: "N", required: true } } }), does("c", { when: "steps.b.yes and steps.b.n > 2" })])), []);
});
test("a field nobody has to fill in may be empty when a later step reads it", () => {
  const reads = (when: string) => of([does("a"), asks("b", { form: { n: { type: "number", about: "N" } } }), does("c", { when })]);
  has(reads("steps.b.n > 2"), /note steps.c.when: n may be left empty in "b"/); assert.deepEqual(text(reads("or(steps.b.n, 0) > 2")), []);
});
test("whatever an agent writes, it answers and does not break", () => {
  for (const bad of [null, 1, [], {}, { steps: 1 }, { steps: [null, 3, { id: "a" }, { id: "b", title: "B", do: 1 }, { id: "c", title: "C", together: 4, need: "all" }, { id: "d", title: "D", choose: [{}], else: 2 }, { id: "e", title: "E", each: "x", steps: {}, most: 0 }] }]) {
    const got = checkFlow(bad as never); assert.ok(got.some((x) => x.level === "stop"), JSON.stringify(bad));
  }
});
test("shape: names twice, two things at once, nothing at all, what does not belong", () => {
  const f = of([does("a"), does("a"), { id: "b", title: "B", do: [], ask: "x", who: "person" }, { id: "c", title: "C" }, { id: "end", title: "E", stop: "x" }, does("d", { within: "2 days" })]);
  has(f, /two steps are called "a"/); has(f, /both do and ask/); has(f, /does nothing/); has(f, /can be called "end"/); has(f, /"within" does not belong in a step that has do/);
});
test("goes only to a step beside it", () => {
  has(of([does("a", { then: "zz" }), does("b")]), /stop steps.a.then: there is no step "zz"/);
  has(of([{ id: "t", title: "T", need: "all", together: [[does("x")]] }, does("b", { then: "x" })]), /"x" is not in the same list/);
});
test("a step nobody comes to, and one only a clock comes to", () => {
  has(of([does("a", { then: "c" }), does("b"), does("c")]), /stop steps.b: no way leads to it/);
  const clocks = { k: { about: "K", lasts: "2 days", out: { go: "out" } } };
  assert.deepEqual(text(of([{ id: "s", title: "S", clock: "k", set: "start" }, asks("a", { then: "end" }), does("out")], { clocks })), []);
});
test("a ring with no way out, and one that spins", () => {
  has(of([does("a"), does("b", { then: "a" })]), /stop .*"a", "b" go round for ever/);
  has(of([does("a"), { id: "c", title: "C", choose: [{ when: "steps.a.got.done", go: "z" }], else: "a" }, does("z")]), /note .*up to 100 times at once/);
  assert.deepEqual(text(of([asks("a"), { id: "c", title: "C", choose: [{ when: "steps.a.yes", go: "z" }], else: "a" }, does("z")])), []);
});
test("a value that is never there, or only sometimes", () => {
  has(of([does("a", { when: "steps.b.got.n > 1" }), does("b")]), /stop steps.a.when: "b" is never done by then/);
  const some = [does("a", { when: "input.n > 1" }), { id: "s", title: "S", stop: "It was {steps.a.got.n}" }], input = { n: { type: "number" as const, about: "N", required: true } };
  has(of(some, { input }), /note steps.s.stop: "a" may have been passed over/);
  assert.deepEqual(text(of([some[0], { id: "s", title: "S", stop: "It was {or(steps.a.got.n, 0)}" }], { input })), []);
  // Late leaves an ask with no answer.
  has(of([asks("a", { late: { go: "c" }, then: "c" }), { id: "c", title: "C", choose: [{ when: "steps.a.yes", go: "d" }], else: "d" }, does("d")]), /"a" may have been passed over/);
  // Lines that must all finish are there after; with any, only perhaps.
  const lanes = (need: string) => of([{ id: "t", title: "T", need, together: [[does("x")], [does("y")]] }, { id: "s", title: "S", stop: "{steps.x.got.n}" }]);
  assert.deepEqual(text(lanes("all")), []); has(lanes("any"), /"x" may have been passed over/);
  has(of([{ id: "t", title: "T", need: "all", together: [[does("x")], [does("y", { when: "steps.x.got.n > 1" })]] }]), /in another line/);
});
test("names that are nearly right are given back right", () => {
  const f = of([asks("sign"), does("b", { when: "steps.sing.yes" }), does("c", { when: "input.amuont > 1" })], { input: { amount: { type: "number", about: "A", required: true } } });
  assert.deepEqual(f.find((x) => /"sing"/.test(x.says))?.fixes, ["sign"]); assert.deepEqual(f.find((x) => /amuont/.test(x.says))?.fixes, ["input.amount"]);
  has(of([asks("a"), does("b", { when: "steps.a.agreed" })]), /gives no "agreed"; it gives yes/);
  has(of([does("a", { when: "item.x > 1" })]), /only inside an each/);
});
test("times, zones and reminders", () => {
  has(of([asks("a", { within: "3 fortnights" })]), /stop steps.a.within/); has(of([does("a")], { calendar: { zone: "Mars/One" } }), /stop calendar/);
  has(of([asks("a", { remind: ["3 days"] })]), /never comes: it is late after 2 days/); has(of([asks("a", { within: undefined, late: undefined })].map((x) => JSON.parse(JSON.stringify(x)))), /waits for ever/);
});
test("calls: unknown ones, wrong fields at any depth, and what they cannot go without", () => {
  const known: FlowKnown = { call: (id) => (id === "p.x.make" ? { effect: "create", needs: ["Id"], fields: { Id: {}, Lines: {}, "Lines.Amount": {}, More: { open: true } } } : undefined) };
  const f = of([does("a", {}, "p.x.make", { Lines: [{ Amuont: 1 }], More: { any: 1 } }), does("b", {}, "p.nope")], {}, known);
  has(f, /cannot go without Id/); has(f, /takes no "Lines.Amuont"/); assert.deepEqual(f.find((x) => /Amuont/.test(x.says))?.fixes, ["Lines.Amount"]); has(f, /no call "p.nope"/); has(f, /nothing takes this back/); assert.ok(!text(f).some((x) => /More/.test(x)));
});
test("flows that wait for each other, and one started without what it needs", () => {
  const b = flow({ id: "b", input: { n: { type: "number", about: "N", required: true } }, steps: [{ id: "r", title: "R", run: "a", ends: true }] });
  const a = flow({ id: "a", steps: [{ id: "r", title: "R", run: "b", ends: true }] });
  const f = checkFlow(a, { flows: [a, b] }); has(f, /starts this one again/); has(f, /"b" needs n to start/);
});
test("400 steps are looked at in under a second", () => {
  const steps = Array.from({ length: 400 }, (_, i) => (i % 5 === 4 ? asks(`s${i}`) : does(`s${i}`, i ? { when: `steps.s${i - 1} is not empty` } : {}))), at = performance.now();
  of(steps); assert.ok(performance.now() - at < 1000, `${performance.now() - at} ms`);
});
