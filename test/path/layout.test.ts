import assert from "node:assert/strict";
import { test } from "node:test";
import { graph, path, type Path } from "../../src/path/index.ts";
import { layout, unfolded, type Layout, type Placed } from "../../src/path/layout.ts";
import { CASES, large } from "./agents.ts";

const all = (p: Path) => new Set(p.stations.filter((s) => graph(p).kids.has(s.id)).map((s) => s.id));
/** What a person would see as a fault: things on top of each other, a line through a mark, a line that does not end where it leads. */
function faults(p: Path, l: Layout): string[] {
  const out: string[] = [], g = graph(p), box = (q: Placed) => q.box, hit = (a: Placed["box"], b: Placed["box"], by = 1) => a.x + by < b.x + b.w && b.x + by < a.x + a.w && a.y + by < b.y + b.h && b.y + by < a.y + a.h;
  l.placed.forEach((a, i) => { for (const b of l.placed.slice(i + 1)) if (hit(box(a), box(b))) out.push(`${a.id} and ${b.id} are on top of each other`); if (a.box.x < 0 || a.box.y < 0 || a.box.x + a.box.w > l.w + 1 || a.box.y + a.box.h > l.h + 1) out.push(`${a.id} is off the picture`); });
  for (const r of l.routes) {
    for (let i = 1; i < r.points.length; i++) { const [a, b] = [r.points[i - 1]!, r.points[i]!]; if (Math.abs(a[0] - b[0]) > .6 && Math.abs(a[1] - b[1]) > .6) out.push(`${r.id} is askew at ${i}: ${a} ${b}`); const s = { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }; for (const q of l.placed) if (q.id !== r.line.from && q.id !== r.line.to && !(q.ground && (g.by.get(r.line.from)!.id.startsWith(q.id) || r.line.to.startsWith(q.id))) && hit({ x: s.x - .5, y: s.y - .5, w: s.w + 1, h: s.h + 1 }, { x: q.x - 9, y: q.y - 9, w: 18, h: 18 })) out.push(`${r.id} goes through ${q.id}`); }
    if (r.points.some((q) => !q.every(Number.isFinite))) out.push(`${r.id} is nowhere`);
  }
  for (const id of new Set(p.stations.map((s) => s.id))) { const s = g.by.get(id)!; if (s.kind === "end" && !s.at) continue; const shut = (function up(x: string): boolean { const i = g.by.get(x)!.in; return !!i && (!l.by.get(i)?.ground || up(i)); })(id); if (!shut && !l.by.has(id)) out.push(`${id} is not in the picture`); }
  for (const x of p.lines) { const a = l.by.get(x.from), b = l.by.get(x.to); if (a && b && !l.routes.some((r) => r.id === x.id) && !a.outs.some((o) => o.line.id === x.id) && x.kind !== "back" && !(x.free && b.station.by === "free")) out.push(`${x.id} is not drawn`); }
  return out;
}
for (const [name, open] of [["at first", unfolded], ["all unfolded", all], ["all folded", () => new Set<string>()]] as const) for (const x of CASES) test(`${x.ask}, ${name}: nothing on top of anything`, () => { const p = path(x.b, { ...(x.books ? { books: x.books } : {}), ...(x.agents ? { agents: x.agents } : {}) }), l = layout(p, open(p)); assert.deepEqual(faults(p, l).slice(0, 6), []); });
test("the usual way is one straight line", () => { const p = path(CASES.find((x) => x.ask === "tax-and-audit/reverse-charge-sort")!.b), l = layout(p), ys = p.usual[0]!.stations.filter((id) => l.by.has(id)).map((id) => l.by.get(id)!.y); assert.equal(new Set(ys).size, 1, ys.join()); });
test("two hundred and forty steps", () => { const p = path(large(240)), t = performance.now(), l = layout(p), ms = performance.now() - t; assert.deepEqual(faults(p, l).slice(0, 5), []); assert.ok(ms < 300, `${ms.toFixed(0)} ms`); });
