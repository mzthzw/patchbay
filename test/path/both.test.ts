import assert from "node:assert/strict";
import test from "node:test";
import { both, counted, layout, path, unfolded, type Path } from "../../src/path/index.ts";
import { CASES } from "./agents.ts";

const flows = CASES.filter((c) => c.b.flows?.length), made = (b: (typeof CASES)[number]["b"], c: (typeof CASES)[number]) => path(b, { ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }), whole = (p: Path) => { const l = layout(p, unfolded(p)); for (const q of l.placed) assert.ok([q.x, q.y, q.box.w, q.box.h].every(Number.isFinite)); for (const r of l.routes) assert.ok(r.points.flat().every(Number.isFinite)); return l; };

test("a version laid over itself is that version", () => { for (const c of CASES) { const p = made(c.b, c), b = both(p, p); assert.deepEqual(b.order, []); assert.deepEqual(b.lines, {}); assert.deepEqual(b.path.stations, p.stations); assert.equal(b.path.lines.length, p.lines.length); assert.match(counted(b), /^Nothing/); } });
test("a step put in is new, the same step taken out has gone, and nothing around it is news", () => {
  for (const c of flows) {
    const f = c.b.flows![0]!, i = f.steps.findIndex((s, n) => n < f.steps.length - 1 && !("choose" in s) && !s.then); if (i < 0) continue; const more = { ...c.b, flows: [{ ...f, steps: [...f.steps.slice(0, i + 1), { id: "put_in", title: "Stands still a while", wait: { for: "1 day" } }, ...f.steps.slice(i + 1)] }, ...c.b.flows!.slice(1)] } as typeof c.b, a = made(c.b, c), z = made(more, c);
    const put = both(a, z), id = z.stations.find((s) => s.at.endsWith(".put_in"))!.id; assert.equal(put.stations[id], "new", c.b.name); assert.deepEqual(put.order, [id], `${c.b.name}: only that is news: ${JSON.stringify(put.says)}`); assert.equal(put.path.stations.length, new Set([...a.stations, ...z.stations].map((s) => s.id)).size); assert.ok(put.path.lines.filter((l) => l.to === id).every((l) => put.lines[l.id] === "new")); assert.ok(!Object.entries(put.lines).some(([l, m]) => m === "gone" && put.path.lines.find((x) => x.id === l)?.kind === "usual"), `${c.b.name}: ${JSON.stringify(put.lines)}`); whole(put.path);
    const out = both(z, a); assert.equal(out.stations[id], "gone"); assert.deepEqual(out.order, [id], `${c.b.name}: ${JSON.stringify(out.says)}`); const at = out.path.stations.findIndex((s) => s.id === id); assert.ok(at > 0); assert.ok(out.path.lines.some((l) => l.to === id && out.lines[l.id] === "gone")); assert.ok(!Object.entries(out.lines).some(([l, m]) => m === "new" && out.path.lines.find((x) => x.id === l)?.kind === "usual"), `${c.b.name}: ${JSON.stringify(out.lines)}`); assert.ok(whole(out.path).placed.some((q) => q.id === id), `${c.b.name}: what has gone is in the picture`); assert.match(counted(out), /1 taken out|taken out/);
  }
});
test("two quite different agents can be laid over each other without anything being lost", () => { for (let i = 1; i < CASES.length; i++) { const a = made(CASES[i - 1]!.b, CASES[i - 1]!), z = made(CASES[i]!.b, CASES[i]!), b = both(a, z), ids = new Set(b.path.stations.map((s) => s.id)); assert.equal(ids.size, b.path.stations.length); assert.ok(b.path.lines.every((l) => ids.has(l.from) && ids.has(l.to))); whole(b.path); } });
test("a question and what it guards are one difference", () => {
  const c = CASES.find((x) => x.b.tools.length && made(x.b, x).stations.some((s) => /^tools\.\w+\.yes$/.test(s.id)))!, z = made(c.b, c), ask = z.stations.find((s) => /^tools\.\w+\.yes$/.test(s.id))!, tool = ask.id.replace(/\.yes$/, ""), a = made({ ...c.b, tools: c.b.tools.filter((t) => `tools.${t.name}` !== tool) } as typeof c.b, c);
  const put = both(a, z); assert.ok(put.order.includes(tool) && !put.order.includes(ask.id)); assert.deepEqual(put.says[tool], ["New, asks first"]); assert.equal(put.stations[ask.id], "new"); assert.deepEqual(both(z, a).says[tool], ["Taken out, asked first"]);
  const free = { ...z, stations: z.stations.filter((s) => s.id !== ask.id), lines: z.lines.filter((l) => l.from !== ask.id && l.to !== ask.id) }, now = both(free, z); assert.ok(now.says[tool]!.some((x) => /^Asks .+ first now$/.test(x)), JSON.stringify(now.says[tool])); assert.ok(!now.order.includes(ask.id));
});
