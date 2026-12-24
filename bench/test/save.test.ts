// Saving over a change made elsewhere: both kept where they do not meet, and a pick where they do.
import assert from "node:assert/strict";
import { test } from "node:test";
import { clashOf } from "../../src/blueprint/versions.ts";
import type { AgentFull } from "../../src/server/api.ts";
import { placed } from "../src/app/told.ts";
import { apart, at, clashing, Left, saving, shown } from "../src/data/save.ts";
import { merge } from "../src/lib/patch.ts";

const was = { name: "late", title: "Late", job: "Chases.", rules: { ask: { send: "always" } }, tools: [{ name: "chase", use: "Emails." }, { name: "find", use: "Finds." }] };
/** An agent as the server keeps it, and as somebody else has changed it since it was read. */
function kept(theirs?: Record<string, unknown>) {
  let n = 1, now: unknown = was; const all = new Map<string, unknown>([["r1", was]]), sent: { from: string; patch: unknown }[] = [], full = () => ({ blueprint: now, revision: `r${n}` }) as unknown as AgentFull, put = (p: unknown) => { now = merge(now, p); all.set(`r${++n}`, now); };
  shown(full()); if (theirs) put(theirs);
  return { sent, now: () => now as typeof was, put, read: async () => full(), send: async (from: string, patch: unknown) => { sent.push({ from, patch }); if (from !== `r${n}`) throw Object.assign(new Error("Changed since"), { status: 409, clash: clashOf({ sent: from, now: `r${n}`, base: all.get(from), stands: now, patch, by: "terminal" }) }); put(patch); return full(); } };
}
/** Answers what is asked, once it is. */
const pick = (theirs: string[] | null) => { const off = clashing.on(() => { const c = clashing.get().at; if (c) { off(); c.done(theirs); } }); };

test("each save is made from the copy the one before gave", async () => { const k = kept(); await saving({ name: "late", read: k.read, send: k.send, patch: { title: "A" } }); await saving({ name: "late", read: k.read, send: k.send, patch: { title: "B" } }); assert.deepEqual(k.sent.map((s) => s.from), ["r1", "r2"]); assert.equal(k.now().title, "B"); });
test("a change somewhere else in the agent is kept, and nobody is asked", async () => { const k = kept({ job: "Theirs." }); await saving({ name: "late", read: k.read, send: k.send, patch: { title: "Mine" } }); assert.equal(clashing.get().at, null); assert.equal(k.now().title, "Mine"); assert.equal(k.now().job, "Theirs."); });
test("one place changed twice is asked about, and only what was picked is sent", async () => {
  const k = kept({ title: "Theirs", rules: { ask: { send: "never" } } }); let seen: unknown; const off = clashing.on(() => { const c = clashing.get().at; if (c) { off(); seen = { by: c.by, places: c.places, whole: c.whole }; c.done(["title"]); } });
  await saving({ name: "late", read: k.read, send: k.send, patch: { title: "Mine", rules: { ask: { send: "rules", money: "always" } } } });
  assert.deepEqual(seen, { by: "terminal", whole: false, places: [{ place: "title", mine: ["Mine"], theirs: ["Theirs"] }, { place: "rules.ask.send", mine: ["rules"], theirs: ["never"] }] });
  assert.deepEqual(k.sent.at(-1)!.patch, { rules: { ask: { send: "rules", money: "always" } } }); assert.equal(k.now().title, "Theirs"); assert.deepEqual(k.now().rules.ask, { send: "rules", money: "always" });
});
test("leaving it as it stands sends nothing more", async () => { for (const answer of [null, ["title"]]) { const k = kept({ title: "Theirs" }); pick(answer); await assert.rejects(saving({ name: "late", read: k.read, send: k.send, patch: { title: "Mine" } }), Left); assert.equal(k.sent.length, 1); assert.equal(k.now().title, "Theirs"); } });
test("two changes to one thing with the same outcome are not asked about", async () => { const k = kept({ title: "Same" }); await saving({ name: "late", read: k.read, send: k.send, patch: { title: "Same" } }); assert.equal(k.now().title, "Same"); });
test("what is wrong for another reason is thrown on", async () => { const k = kept(); await assert.rejects(saving({ name: "late", read: k.read, send: async () => { throw Object.assign(new Error("No"), { status: 400 }); }, patch: {} }), /No/); });
test("a place, and where two values part", () => {
  assert.equal(at(was, "tools.chase.use"), "Emails."); assert.equal(at(was, "tools.gone.use"), undefined);
  assert.deepEqual(apart({ a: 1, b: { c: "x" } }, { a: 1, b: { c: "y" } }), [["b, c: x"], ["b, c: y"]]); assert.deepEqual(apart(undefined, { use: "x" }), [["Taken out"], ["use: x"]]); assert.deepEqual(apart(true, false), [["yes"], ["no"]]);
});
test("a list is told by what is there and what is not, and by the names in it", () => {
  const a = { id: "a", title: "Makes the label", do: [{ id: "m", call: "x" }] }, b = { id: "b", title: "Waits" };
  assert.deepEqual(apart([b], [a, b]), [["Makes the label: not there"], ["Makes the label: there"]]); assert.deepEqual(apart([{ ...a, title: "Prints" }], [a]), [["Prints, title: Prints"], ["Prints, title: Makes the label"]]); assert.deepEqual(apart([a, b], [b, a]), [["In this order: Makes the label, Waits"], ["In this order: Waits, Makes the label"]]);
});
test("a step somebody took out while it was changed here is asked about, and goes back whole and in its place", async () => {
  const step = (id: string) => ({ id, title: id.toUpperCase(), do: [] }), flows = (ids: string[]) => ({ flows: [{ id: "f", title: "F", steps: ids.map(step) }] });
  const base = { ...was, ...flows(["a", "b", "c"]) }, now = { ...was, ...flows(["a", "c"]) }, sent: any[] = []; let rev = "one"; const full = (b: any, revision: string) => ({ blueprint: { ...b, name: "gone" }, revision }) as any;
  shown(full(base, "one")); pick([]); rev = "two";
  await saving({ name: "gone", read: async () => full(now, rev), send: async (from, p) => { if (from !== rev) throw Object.assign(new Error("Changed"), { status: 409, clash: { sent: from, now: rev, yours: { says: [], patch: p }, both: ["flows.f.steps.b"] } }); sent.push(p); return full(merge(now, p), "three"); }, patch: { flows: { f: { steps: { b: { title: "Mine" } } } } } });
  assert.deepEqual(sent, [{ flows: { f: { steps: [step("a"), { ...step("b"), title: "Mine" }, step("c")] } } }]);
});
test("two changes to one list are laid together, and nobody is asked", async () => {
  const step = (id: string, title = id) => ({ id, title }), ids = (k: ReturnType<typeof kept>) => (k.now() as any).flows[0].steps.map((x: any) => x.title).join(" ");
  const go = async (theirs: unknown[], mine: unknown) => { const base = { flows: [{ id: "f", title: "F", steps: [step("a"), step("b"), step("c")] }] }, k = kept(base); shown(await k.read()); k.put({ flows: { f: { steps: theirs } } }); await saving({ name: "late", read: k.read, send: k.send, patch: { flows: { f: { steps: mine } } } }); assert.equal(clashing.get().at, null); return ids(k); };
  assert.equal(await go([step("a"), step("t"), step("b"), step("c")], [step("a"), step("b"), step("m"), step("c")]), "a t b m c"); assert.equal(await go([step("a", "Theirs"), step("b"), step("c")], [step("a"), step("c")]), "Theirs c"); assert.equal(await go([step("a"), step("c")], { a: { title: "Mine" } }), "Mine c");
});
test("a place has the name it has on the page", () => {
  const b = { ...was, tests: [{ name: "polite" }], platforms: [{ id: "xero" }] }, says = (p: string) => placed(p, b, (id) => id === "xero" ? "Xero" : undefined);
  assert.equal(says("rules.ask.send"), "Asks before sending"); assert.equal(says("title"), "Name"); assert.equal(says("tools.chase.use"), "Chase: use"); assert.equal(says("platforms.xero"), "Xero"); assert.equal(says("tests.polite"), "Test “Polite”"); assert.equal(says("job"), "What it is for"); assert.equal(says("rules.limits.day"), "Limits: day");
  const f = { flows: [{ id: "f", title: "One return", steps: [{ id: "a", title: "Makes the label" }] }] }, step = (p: string) => placed(p, f, () => undefined);
  assert.equal(step("flows.f.steps.a.title"), "“Makes the label”: name"); assert.equal(step("flows.f.steps.a"), "“Makes the label”"); assert.equal(step("flows.f.steps"), "“One return”: its steps"); assert.equal(step("flows.f.steps.gone_away.title"), "“Gone away”: name"); assert.equal(step("flows.f"), "Flow “F”");
});
