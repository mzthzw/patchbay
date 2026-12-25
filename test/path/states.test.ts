import assert from "node:assert/strict";
import test from "node:test";
import { arrange, change, graph, layout, mend, path, sound, unfolded, type Known } from "../../src/path/index.ts";
import { shortly } from "../../src/path/words.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { CASES } from "./agents.ts";

// What there is to draw before an agent is finished, or while something in it is wrong.
const known = (c: typeof CASES[number]): Known => ({ ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }), sizes = [{ rows: 1, air: 0 }, { rows: 1, air: 0, down: 354 }];

test("an agent with nothing in it yet is a whole path that says nothing sets it going", () => {
  for (const b of [{ name: "new-one", title: "New one" }, { name: "new-one", title: "New one", platforms: [], tools: [], flows: [], starts: [], rules: {}, knowledge: [], fronts: [], tests: [] }] as unknown as Blueprint[]) { const p = path(b); assert.deepEqual(sound(p), []); assert.equal(p.stations[0]!.kind, "start"); assert.equal(p.stations[0]!.title, "Nothing sets it going yet"); for (const f of sizes) assert.ok(layout(p, unfolded(p), f).placed.length >= 3); }
});
test("a step the checker stops at says how much there is to mend, and what it is folded in says so too", () => {
  let inside = 0; for (const c of CASES) {
    const clean = path(c.b, known(c)), at = clean.stations.filter((s) => s.at && !s.agent && clean.stations.filter((x) => x.at === s.at).length === 1).toSorted((x, y) => Number(!!y.in) - Number(!!x.in)).map((s) => s.at).slice(0, 6), p = path(c.b, { ...known(c), problems: at.flatMap((x) => [{ at: `${x}.call`, step: "flow", level: "stop", says: "there is no such call" }, { at: x, step: "flow", level: "note", says: "only a note" }]) } as Known), hurt = p.stations.filter((s) => s.wrong);
    assert.ok(hurt.length > 0, c.b.name); assert.ok(hurt.every((s) => s.wrong!.every((w) => w !== "only a note")));
    for (const f of sizes) for (const open of [new Set<string>(), new Set(p.stations.filter((s) => graph(p).kids.has(s.id)).map((s) => s.id))]) { const l = layout(p, open, f); for (const q of l.placed) { const own = q.station.wrong?.length ?? 0; if (own) assert.ok(q.faults! >= own); if (q.faults) assert.deepEqual(q.says!.lines, [mend(q.faults)]); if (q.faults && !own) inside++; } }
  } assert.ok(inside > 0, "none was folded in something");
});
test("a file that is half written is still drawn, with the step that leads nowhere", () => {
  const c = CASES.find((x) => (x.b.flows?.[0]?.steps.length ?? 0) > 2)!, b = structuredClone(c.b); (b.flows![0]!.steps as unknown[]).push({ id: "half" }); const p = path(b, known(c)); for (const f of sizes) assert.ok(layout(p, unfolded(p), f).placed.length > 3);
});
test("what stops it and has no step to stand at is told in words", () => {
  const b = { name: "half", title: "Half", flows: [{ id: "round", title: "Morning round", starts: [{ on: "schedule", cron: "0 8 * * 1-5" }], steps: [{ id: "first" }, { id: "second_look", title: "Looks it up" }] }] } as unknown as Blueprint;
  const p = path(b, { problems: [{ at: "agent.yaml", level: "stop", says: "cannot be read: a bracket is open" }, { at: "flows.round.steps.second_look", level: "stop", says: "needs one of these" }, { at: "platforms.mail.as", level: "stop", says: "is needed" }, { at: "flows.round.steps.first", level: "note", says: "only a note" }] } as Known);
  assert.deepEqual(p.astray, ["Its file cannot be read: a bracket is open", "Morning round, second look: needs one of these"]); assert.equal(path(b).astray, undefined);
});
test("many things to choose from stand on rows, and what many need of one thing is said once in a row", () => {
  const b = { name: "many", title: "Many", starts: [{ on: "message" }], platforms: [{ id: "shop", as: "service" }], tools: [{ name: "find_order", use: "Finds it", input: {}, give: { order: "= steps.a" }, steps: [{ id: "a", call: "shop.orders.get" }] }, ...Array.from({ length: 23 }, (_, i) => ({ name: `do_${String.fromCharCode(97 + i)}`, use: "Does a thing", input: { order: { type: "text", about: "Which", required: true } }, steps: [{ id: "a", call: "shop.orders.update" }] }))] } as unknown as Blueprint;
  const p = path(b, { calls: { "shop.orders.get": { title: "Get an order", effect: "read" }, "shop.orders.update": { title: "Change an order", effect: "change" } } } as unknown as Known), open = unfolded(p), one = layout(p, open), fit = arrange(p, open, 1400, 560), l = layout(p, open, fit);
  assert.ok(fit.rows > 1 && l.w < one.w / 2, `${fit.rows} rows, ${Math.round(l.w)} of ${Math.round(one.w)}`); assert.ok(one.needs.length > 20); assert.equal(one.needs.filter((n) => n.label.lines.length).length, 1); assert.ok(l.needs.filter((n) => n.label.lines.length).length <= fit.rows); assert.equal(l.needs.length, one.needs.length);
});
test("what a tool needs comes from the tool that says it gives it, not from one that only reads such records", () => {
  const does = (name: string, input: string[], calls: string[], give: string[]) => ({ name, about: name, input: Object.fromEntries(input.map((k) => [k, { type: "text", about: k, required: true }])), steps: calls.map((call, i) => ({ id: `s${i}`, call })), give: Object.fromEntries(give.map((k) => [k, "steps.s0"])) });
  const check = does("check_alarms", ["service"], ["pagerduty.incidents.list"], ["alarms"]), record = does("open_record", ["what"], ["jira.issue.create"], ["incident"]), read = does("read_incident", ["incident"], ["jira.issue.get"], ["incident"]), page = does("page_engineer", ["incident", "alarms"], ["pagerduty.incidents.create"], ["paged"]);
  const needs = (tools: unknown[]) => { const p = path({ ...CASES[0]!.b, name: "desk", flows: [], tools } as unknown as Blueprint), name = (id: string) => p.stations.find((s) => s.id === id)!.title; return Object.fromEntries(p.stations.filter((s) => s.after).map((s) => [s.title, s.after!.map((a) => `${a.says}: ${name(a.station)}`)])); };
  assert.deepEqual(needs([check, record, read, page]), { "Page engineer": ["needs the incident: Open record", "needs the alarms: Check alarms"] });
  assert.deepEqual(needs([check, { ...record, give: {} }, page]), { "Page engineer": ["needs the incident: Check alarms"] }, "with nobody saying so, one that reads such records is the best there is");
});
test("a rule written for several platforms is said once above its step, with how many it covers", () => {
  const p = path({ ...CASES[0]!.b, rules: { never: ["zendesk.*.delete*", "jira.*.delete*", "confluence.*.delete*", "netsuite.invoice.*"] } } as unknown as Blueprint), s = p.stations.find((x) => x.holds.filter((h) => h.id.startsWith("never.")).length === 4)!; assert.ok(s, "all four still hold at the step");
  for (const f of sizes) { const q = layout(p, unfolded(p), f).by.get(s.id)!, says = q.gates.map((g) => g.words.lines.join(" ")); assert.equal(says.filter((x) => x.startsWith("never delete")).length, 1, says.join("; ")); assert.ok(says.includes("never delete, in 3 platforms"), says.join("; ")); assert.equal(new Set(says).size, says.length); }
});
test("a rule's mark is a whole phrase or is seen to be cut, and never the condition a machine reads", () => {
  for (const [s, is] of [["Never say that a recalled product is safe to eat, sell or keep.", "Never say that a recalled product is safe…"], ["One customer's incident is never told to another.", "One customer's incident is never told to another"], ["Never give medical advice. Send them to a doctor.", "Never give medical advice"]] as const) assert.equal(shortly(s), is);
  const all = `A${" word of the".repeat(9)}`; for (let n = 12; n < 60; n++) assert.match(shortly(all, n), /(?:word|A)…$/, String(n));
  const rule = (id: string, when: string, says: string, then: object = { do: "stop", tell: "No." }) => ({ id, says, on: "start", when, then }), book = { patchbay: 1, name: "house", title: "House", about: "", rules: [rule("H-1", 'person.id is not empty and not any(["quality"], item in person.groups)', "Only the recall team works on a recall."), rule("H-2", "amount > 500", "Not above a set sum.")] };
  const p = path({ ...CASES[0]!.b, rules: { books: ["house"] } } as unknown as Blueprint, { books: [book] } as unknown as Known), s = p.stations.find((x) => x.kind === "start")!; assert.deepEqual(s.holds.map((h) => h.short), ["Only the recall team works on a recall", "amount over 500"]);
  for (const f of sizes) { const q = layout(p, unfolded(p), f).by.get(s.id)!, under = q.outs.filter((o) => o.line.kind === "refused").map((o) => o.words.lines.join(" ")); assert.deepEqual(under, ["a rule stops it"], "what stands above is not said again below"); }
  const other = structuredClone(book); other.rules[0]!.when = "person.id is not empty"; assert.match(JSON.stringify(change(p, path({ ...CASES[0]!.b, rules: { books: ["house"] } } as unknown as Blueprint, { books: [other] } as unknown as Known))), /was different before/, "a condition that changed is told though its words did not");
});
test("while something is folded at most two rules stand over a step, and how many more there are", () => {
  let full = 0; for (const c of CASES) { const p = path({ ...c.b, rules: { ...c.b.rules, never: ["zendesk.*.delete*", "netsuite.invoice.*", "stripe.refunds.*", "xero.payments.*", "slack.*.archive*"] } } as unknown as Blueprint, known(c)), kids = graph(p).kids; if (![...kids.values()].some((l) => l.length)) continue;
    for (const f of sizes) { for (const q of layout(p, new Set(), f).placed) { assert.ok(q.gates.length <= 2, `${c.b.name}: ${q.gates.length} over ${q.id}`); if (q.more) { full++; assert.equal(q.gates.length, 2); } } for (const q of layout(p, new Set(kids.keys()), f).placed) assert.ok(q.gates.length <= 4); }
  } assert.ok(full > 0);
});
