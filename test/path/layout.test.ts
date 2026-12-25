import assert from "node:assert/strict";
import { test } from "node:test";
import { graph, path, type Path } from "../../src/path/index.ts";
import { arrange, layout, REST, SIZE, unfolded, type Layout, type Placed } from "../../src/path/layout.ts";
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
  for (const id of new Set(p.stations.map((s) => s.id))) { const s = g.by.get(id)!; if (s.kind === "end" && !s.at) continue; const shut = (function up(x: string): boolean { const i = g.by.get(x)!.in; return !!i && (!l.by.get(i)?.ground || up(i)); })(id); if (!shut && !l.by.has(id) && !l.ways.has(id)) out.push(`${id} is not in the picture`); }
  for (const x of p.lines) { const a = l.by.get(x.from), b = l.by.get(x.to); if (a && b && !l.routes.some((r) => r.id === x.id) && !a.outs.some((o) => o.line.id === x.id) && x.kind !== "back" && !(x.free && b.station.by === "free")) out.push(`${x.id} is not drawn`); }
  return out;
}
type Box = Placed["box"];
/** Everything written, with whom it belongs to. */
function written(l: Layout): { of: string; what: string; box: Box }[] {
  const box = (w: { x: number; y: number; lines: string[] }, char: number): Box => ({ x: w.x, y: w.y - 11, w: Math.max(...w.lines.map((s) => s.length)) * char * .93, h: w.lines.length * SIZE.line - 5 });
  return [...l.placed.flatMap((q) => [{ of: q.id, what: "name", box: box(q.title, SIZE.title) }, ...(q.says ? [{ of: q.id, what: "says", box: box(q.says, SIZE.char) }] : []), ...q.outs.map((o) => ({ of: q.id, what: `way out "${o.words.lines.join(" ")}"`, box: box(o.words, SIZE.char) })), ...q.gates.map((g) => ({ of: q.id, what: `rule "${g.words.lines.join(" ")}"`, box: box(g.words, SIZE.char) }))]), ...l.routes.flatMap((r) => (r.label ? [{ of: r.id, what: "words", box: box(r.label, SIZE.char) }] : [])), ...l.needs.map((n) => ({ of: `${n.from}<${n.to}`, what: "need", box: box(n.label, SIZE.char) }))];
}
/** Words a line goes through, words on words, and words over the edge of a frame. */
function smudged(l: Layout): string[] {
  const out: string[] = [], all = written(l), hit = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, segs = [...l.routes.map((r) => ({ id: r.id, p: r.points })), ...l.needs.map((n) => ({ id: `need ${n.from} ${n.to}`, p: n.points })), ...l.rails.map((r) => ({ id: `rail ${r.station}`, p: [r.from, r.to] }))];
  for (const s of segs) for (let i = 1; i < s.p.length; i++) { const [a, b] = [s.p[i - 1]!, s.p[i]!], q = { x: Math.min(a[0], b[0]) - .5, y: Math.min(a[1], b[1]) - .5, w: Math.abs(a[0] - b[0]) + 1, h: Math.abs(a[1] - b[1]) + 1 }; for (const w of all) if (hit(q, w.box)) out.push(`${s.id} goes through the ${w.what} of ${w.of}`); }
  all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (hit(a.box, b.box)) out.push(`the ${a.what} of ${a.of} is on the ${b.what} of ${b.of}`); });
  for (const q of l.placed) if (q.ground) for (const w of all) { const g = q.ground, b = w.box; if (hit(b, g) && !(b.x >= g.x && b.y >= g.y && b.x + b.w <= g.x + g.w && b.y + b.h <= g.y + g.h)) out.push(`the ${w.what} of ${w.of} is over the edge of ${q.id}`); }
  return [...new Set(out)];
}
for (const [name, open] of [["at first", unfolded], ["all unfolded", all], ["all folded", () => new Set<string>()]] as const) for (const x of CASES) test(`${x.ask}, ${name}: nothing on top of anything`, () => { const p = path(x.b, { ...(x.books ? { books: x.books } : {}), ...(x.agents ? { agents: x.agents } : {}) }), l = layout(p, open(p)); assert.deepEqual(faults(p, l).slice(0, 6), []); });
test("the usual way is one straight line", () => { const p = path(CASES.find((x) => x.ask === "tax-and-audit/reverse-charge-sort")!.b), l = layout(p), ys = p.usual[0]!.stations.filter((id) => l.by.has(id)).map((id) => l.by.get(id)!.y); assert.equal(new Set(ys).size, 1, ys.join()); });
test("two hundred and forty steps", () => { const p = path(large(240)), took = [1, 2, 3, 4, 5].map(() => { const t = performance.now(); layout(p); return performance.now() - t; }), l = layout(p), ms = Math.min(...took); assert.deepEqual(faults(p, l).slice(0, 5), []); assert.ok(ms < 300, `${ms.toFixed(0)} ms`); });

for (const [name, open] of [["at first", unfolded], ["all unfolded", all]] as const) test(`no line goes through words and no words go over a frame, ${name}`, () => {
  const bad: string[] = []; for (const x of [...CASES.map((c) => ({ name: c.ask, p: path(c.b, { ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }) })), { name: "large", p: path(large(200)) }]) for (const fit of [undefined, { rows: 2, air: 30 }, { rows: 3, air: 0 }]) for (const f of [...smudged(layout(x.p, open(x.p), fit)), ...faults(x.p, layout(x.p, open(x.p), fit))]) bad.push(`${x.name}: ${f}`); assert.equal(bad.length, 0, `${bad.length}\n${bad.slice(0, 40).join("\n")}`);
});
test("a line goes right to the mark it leads to, and the choices are broken into rows that fill a wide panel", () => {
  let whole = 0; for (const c of CASES) { const p = path(c.b, { ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }), open = unfolded(p), fit = arrange(p, open, 1404, 520), one = layout(p, open), l = layout(p, open, fit), near = (x: Layout) => Math.min(1404 / x.w, 520 / x.h); assert.ok(near(l) >= Math.min(REST, near(one)) - .001 || l.w <= one.w, c.ask); if (near(l) >= REST) whole++; for (const r of l.routes) { const q = l.by.get(r.line.to), e = r.points.at(-1)!; if (q && !(q.ground && r.line.kind === "back")) assert.ok(Math.hypot(e[0] - q.x, e[1] - q.y) < SIZE.mark + 4 || Math.abs(e[0] - q.x) < 1, `${c.ask}: ${r.id} ends ${Math.hypot(e[0] - q.x, e[1] - q.y).toFixed(0)} short`); } }
  assert.ok(whole > CASES.length * .45, `${whole} of ${CASES.length} stand whole at full size`);
});
const known = (c: (typeof CASES)[number]) => ({ ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }), everything = (p: Path) => { const open = all(p); for (let n = -1; n !== open.size;) { n = open.size; for (const f of layout(p, open, { rows: 1, air: 0, down: 354 }).ways.values()) for (const w of f.ways) open.add(w); } return open; };
for (const [name, open] of [["at first", unfolded], ["with every way and thing unfolded", everything], ["all folded", () => new Set<string>()]] as const) test(`from top to bottom ${name}: nothing on top of anything, and no wider than its room`, () => {
  const bad: string[] = []; for (const c of [...CASES.map((c) => ({ name: c.ask, p: path(c.b, known(c)) })), { name: "large", p: path(large(200)) }]) for (const down of [354, 480]) { const l = layout(c.p, open(c.p), { rows: 1, air: 0, down }); assert.equal(l.w, down); for (const f of [...faults(c.p, l), ...smudged(l)]) bad.push(`${c.name} ${down}: ${f}`); }
  assert.equal(bad.length, 0, `${bad.length}\n${bad.slice(0, 30).join("\n")}`);
});
test("from top to bottom the usual way runs straight down, and every other way is told at the step it leaves from", () => {
  for (const c of CASES) { const p = path(c.b, known(c)), l = layout(p, new Set(), { rows: 1, air: 0, down: 354 }), on = p.usual[0]!.stations.filter((id) => l.by.has(id)).map((id) => l.by.get(id)!); assert.equal(new Set(on.map((q) => q.x)).size, 1, c.ask); on.forEach((q, i) => { if (i) assert.ok(q.y > on[i - 1]!.y, `${c.ask}: ${q.id}`); });
    for (const [id, f] of l.ways) if (!l.by.has(id)) assert.ok(l.placed.some((q) => q.outs.some((o) => o.way && f.ways.includes(o.way))), `${c.ask}: no way to unfold ${id}`); }
});
