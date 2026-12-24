import assert from "node:assert/strict";
import { test } from "node:test";
import { crossings, order, plan, slots, type Wire } from "../src/app/bay/order.ts";

const rand = (() => { let s = 7; return () => (s = Math.imul(s, 48271) % 2147483647, (s >>> 0) / 4294967296); })();
test("crossings are counted as they are", () => {
  assert.equal(crossings([[0, 0], [1, 1]]), 0); assert.equal(crossings([[0, 1], [1, 0]]), 1); assert.equal(crossings([[0, 0], [0, 1], [1, 0], [1, 1]]), 1);
  for (let k = 0; k < 40; k++) { const p = Array.from({ length: 30 }, () => [Math.floor(rand() * 9), Math.floor(rand() * 9)] as [number, number]); let n = 0; for (let i = 0; i < 30; i++) for (let j = i + 1; j < 30; j++) if ((p[i]![0] - p[j]![0]) * (p[i]![1] - p[j]![1]) < 0) n++; assert.equal(crossings(p), n); }
});
test("forty platforms and twenty five agents are untangled, quickly", () => {
  const left = Array.from({ length: 40 }, (_, i) => `p${i}`), agents = Array.from({ length: 25 }, (_, i) => `a${i}`), right = Array.from({ length: 7 }, (_, i) => `front:${i}`), wires: Wire[] = agents.flatMap((agent, i) => [...new Set(Array.from({ length: 5 }, () => rand() < .7 ? (i * 17 + Math.floor(rand() * 6)) % 40 : Math.floor(rand() * 40)))].map((n) => ({ agent, end: `p${n}` })).concat({ agent, end: `front:${(i * 3) % 7}` }));
  const cost = (s: ReturnType<typeof order>) => crossings(wires.flatMap((w) => s.left.includes(w.end) ? [[s.left.indexOf(w.end), s.agents.indexOf(w.agent)] as [number, number]] : [])) + crossings(wires.flatMap((w) => s.right.includes(w.end) ? [[s.agents.indexOf(w.agent), s.right.indexOf(w.end)] as [number, number]] : []));
  const before = cost({ left, agents, right }), t = performance.now(), s = order(left, agents, right, wires), ms = performance.now() - t; assert.ok(cost(s) < before * .6, `${before} to ${cost(s)}`); assert.ok(ms < 60, `${ms} ms`);
  assert.deepEqual([...s.left].sort(), [...left].sort()); const again = order(left, agents, right, wires, s); assert.deepEqual(again, s);
  // One more platform moves nobody.
  const more = order([...left, "new"], agents, right, [...wires, { agent: "a3", end: "new" }], s); assert.deepEqual(more.left.filter((x) => x !== "new"), s.left);
});
test("rows fit and never overlap", () => { for (const w of [358, 700, 1010, 1500]) for (const [l, a, r] of [[1, 1, 1], [8, 4, 3], [40, 25, 7], [0, 1, 0]] as const) { const p = plan(w, 700, { left: l, agents: a, right: r }, { left: 150, right: 110, agent: 180 }); for (const [row, n] of [[p.left, l], [p.agents, a], [p.right, r]] as const) { assert.equal(row.ys.length, n); for (let i = 1; i < n; i++) assert.ok(row.ys[i]! - row.ys[i - 1]! >= row.h - 1); if (n) { assert.ok(row.ys[0]! >= 0); assert.ok(row.ys[n - 1]! + row.h <= p.h + 1); } } assert.ok(p.agents.x >= p.left.w && p.agents.x + p.agents.w <= w - p.right.w, `${w} ${l}: ${JSON.stringify([p.left.w, p.agents, p.right.x])}`); } });
test("cables keep inside the plate", () => { for (const n of [1, 5, 14]) for (const h of [22, 88]) for (const y of slots(n, h)) assert.ok(y >= 4 && y <= h - 4); });
