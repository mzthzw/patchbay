import assert from "node:assert/strict";
import test from "node:test";
import { path } from "../../src/path/index.ts";
import { CASES } from "../../test/path/agents.ts";
import { add, find, listOf, move } from "../src/app/flow/shape.ts";
import { besides, gapOf, movesBy, spotOf } from "../src/path/edit.ts";

const all = CASES.filter((c) => c.b.flows?.length).map((c) => { const known = { ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }; return { b: c.b, known, p: path(c.b, known) }; }), step = (id: string) => ({ id, title: "Put in here", wait: { for: "1 day" } }) as never;

test("there are flows to change, and a station in one is found in it", () => { assert.ok(all.length > 3); for (const { b, p } of all) for (const s of p.stations) { const q = spotOf(b, s); if (s.at.startsWith("flows.") && s.at.includes(".steps.") && !s.agent) { assert.ok(q, `${b.name}: ${s.at}`); assert.ok(find(b.flows!.find((f) => f.id === q.flow)!.steps, q.step)); } else assert.equal(q, null, `${b.name}: ${s.at}`); } });
test("what is put in on a line stands on that very line", () => {
  let n = 0; for (const { b, known, p } of all) for (const l of p.lines) {
    const g = gapOf(b, p, l); if (!g) continue; n++; const f = b.flows!.find((x) => x.id === g.flow)!; assert.ok(listOf(f.steps, g.list), `${b.name}: no list "${g.list}"`); const next = path({ ...b, flows: b.flows!.map((x) => x === f ? { ...f, steps: add(f.steps, g.list, g.after, step("put_in_here")) } : x) }, known), it = next.stations.find((s) => s.at.endsWith(".put_in_here")); assert.ok(it, `${b.name}: ${l.id}`);
    const from = next.lines.filter((x) => x.to === it.id).map((x) => x.from), to = next.lines.filter((x) => x.from === it.id).map((x) => x.to), stood = new Set(next.stations.map((s) => s.id)); if (stood.has(l.from)) assert.ok(from.includes(l.from), `${b.name}: ${l.id}: comes from ${from}`); if (stood.has(l.to)) assert.ok(to.includes(l.to), `${b.name}: ${l.id}: goes to ${to}`);
  } assert.ok(n > 10, `only ${n}`);
});
test("a step let go in a gap lands there", () => {
  assert.deepEqual([[2, 0], [2, 1], [2, 4], [0, 2]].map(([i, n]) => movesBy(i!, n!)), [-2, -1, 1, 1]); let n = 0;
  for (const { b, p } of all) for (const s of p.stations) { const o = besides(b, p, s.id); if (!o) continue; n++; const f = b.flows!.find((x) => x.id === o.flow)!, row = find(f.steps, o.step)!, ids = listOf(f.steps, row.list)!.map((x) => x.id); assert.equal(o.at.length, ids.length); assert.ok(o.at.every((id) => p.stations.some((x) => x.id === id)));
    for (let g = 0; g <= ids.length; g++) { if (g === o.i || g === o.i + 1) continue; const want = [...ids]; want.splice(g, 0, "*"); want.splice(want.indexOf(o.step), 1); want[want.indexOf("*")] = o.step; assert.deepEqual(listOf(move(f.steps, o.step, movesBy(o.i, g)), row.list)!.map((x) => x.id), want); } } assert.ok(n > 5);
});
