import assert from "node:assert/strict";
import { test } from "node:test";
import { layout, type FlowStep, type Layout } from "../../src/flows/index.ts";
import { flowsIn } from "../../src/flows/file.ts";
import { call, flow } from "./bed.ts";

const s = (id: string, more: Record<string, unknown> = {}): FlowStep => ({ id, title: id, do: [call("x", "p.x")], ...more }) as FlowStep;
const spot = (l: Layout, id: string) => l.spots.find((x) => x.id === id)!;
function sound(l: Layout): void {
  const flat = l.spots;
  for (const a of flat) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= l.w + 0.5 && a.y + a.h <= l.h + 0.5, `${a.id} is off the page`);
    for (const b of flat) if (a !== b && a.in === b.in) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} lies on ${b.id}`);
    if (a.in) { const f = spot(l, a.in); assert.ok(a.x >= f.x && a.x + a.w <= f.x + f.w && a.y >= f.y && a.y + a.h <= f.y + f.h, `${a.id} is outside ${a.in}`); }
  }
  for (const w of l.wires) {
    assert.ok(w.points.length >= 2);
    for (const [i, p] of w.points.entries()) if (i) assert.ok(p.x === w.points[i - 1]!.x || p.y === w.points[i - 1]!.y, "lines go straight down or across");
    // No line goes through a step it has nothing to do with.
    for (const [i, p] of w.points.entries()) if (i) { const q = w.points[i - 1]!, [x1, x2, y1, y2] = [Math.min(p.x, q.x), Math.max(p.x, q.x), Math.min(p.y, q.y), Math.max(p.y, q.y)];
      for (const b of flat) if (b.id !== w.from && b.id !== w.to && !b.frame) assert.ok(x2 <= b.x || x1 >= b.x + b.w || y2 <= b.y || y1 >= b.y + b.h, `${w.from} to ${w.to} goes through ${b.id}`); }
  }
}

test("steps in order go straight down in one line", () => {
  const l = layout(flow({ steps: [s("a"), s("b"), s("c")] })); sound(l);
  assert.deepEqual(l.wires.map((w) => `${w.from}>${w.to}`), ["start>a", "a>b", "b>c", "c>end"]);
  assert.ok(l.wires.every((w) => w.points.length === 2)); assert.ok(spot(l, "a").y < spot(l, "b").y && spot(l, "b").y < spot(l, "c").y);
});
test("a choice parts and comes together with no crossing", () => {
  const l = layout(flow({ steps: [{ id: "q", title: "Q", choose: [{ when: "input.a", go: "x" }, { when: "input.b", go: "y" }], else: "z" }, s("x", { then: "last" }), s("y", { then: "last" }), s("z"), s("last")] })); sound(l);
  assert.equal(l.crossings, 0); assert.equal(spot(l, "x").y, spot(l, "z").y); assert.deepEqual(l.wires.filter((w) => w.from === "q").map((w) => w.says).sort(), ["input.a", "input.b", "otherwise"]);
});
test("a line past several rows has room of its own", () => {
  const l = layout(flow({ steps: [{ id: "q", title: "Q", choose: [{ when: "input.a", go: "last" }], else: "a" }, s("a"), s("b"), s("c"), s("last")] })); sound(l); assert.equal(l.crossings, 0);
});
test("a way back goes round the side", () => {
  const l = layout(flow({ steps: [s("a"), { id: "q", title: "Q", choose: [{ when: "input.a", go: "b" }], else: "a" }, s("b")] })); sound(l);
  const back = l.wires.find((w) => w.back)!; assert.equal(back.to, "a"); assert.ok(back.points[1]!.x < spot(l, "a").x);
});
test("lines side by side and a loop inside one are frames that hold their steps", () => {
  const l = layout(flow({ steps: [s("a"), { id: "t", title: "T", need: "all", together: [[s("x"), { id: "e", title: "E", each: "input.l", most: 3, steps: [s("i"), s("j")] }], [s("y")]] }, s("b")] })); sound(l);
  assert.equal(spot(l, "i").in, "e"); assert.equal(spot(l, "e").in, "t"); assert.ok(spot(l, "x").x + spot(l, "x").w <= spot(l, "y").x); assert.ok(spot(l, "b").y >= spot(l, "t").y + spot(l, "t").h);
});
test("the examples here lie well, and 300 steps take under two seconds", () => {
  for (const f of flowsIn(process.cwd())) { const l = layout(f.flow); sound(l); assert.ok(l.crossings <= 2, `${f.name}: ${l.crossings} crossings`); }
  const at = performance.now(); sound(layout(flow({ steps: Array.from({ length: 300 }, (_, i) => (i % 7 === 3 && i < 290 ? { id: `s${i}`, title: "Q", choose: [{ when: "input.a", go: `s${i + 2}` }], else: `s${i + 1}` } as FlowStep : s(`s${i}`))) })));
  assert.ok(performance.now() - at < 2000, `${performance.now() - at} ms`);
});
