import assert from "node:assert/strict";
import test from "node:test";
import { graph, layout, mend, path, sound, unfolded, type Known } from "../../src/path/index.ts";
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
