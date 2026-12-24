import assert from "node:assert/strict";
import { test } from "node:test";
import { path, planned } from "../../src/path/index.ts";
import { CASES } from "../../test/path/agents.ts";
import { shortOf } from "../src/path/short.ts";
const known = (c: (typeof CASES)[number]) => ({ ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) });

test("a case on one line: every step has a name, it moves one way, and stands in one place", () => {
  for (const c of CASES) { const p = path(c.b, known(c)); assert.ok(shortOf(p).length > 0 && shortOf(p).every((s) => s.name && !s.went && !s.here && !s.on && !s.says), c.b.name);
    for (const t of c.b.tests) { const play = planned(p, t); let went = 0; for (let i = 0; i < play.beats.length; i++) { const now = shortOf(p, play, i), n = now.filter((s) => s.went).length; assert.ok(n >= went, `${c.b.name}, ${t.name}: nothing is taken back`); went = n; assert.ok(now.filter((s) => s.here).length <= 1); if (i === play.beats.length - 1) assert.ok(!now.some((s) => s.here), "at the end it stands nowhere"); }
      const all = shortOf(p, play); assert.ok(went > 0, `${c.b.name}, ${t.name}: goes somewhere`); assert.deepEqual(all, shortOf(p, play, play.beats.length - 1)); } }
});
test("a no, a failure and nobody answering are said at the step", () => {
  const b = CASES[0]!.b, p = path(b), no = shortOf(p, planned(p, b.tests[1]!)), down = shortOf(p, planned(p, b.tests[0]!, { platform: "xero", does: "is down" })), ask = p.stations.find((s) => s.kind === "ask")!.id, late = shortOf(p, planned(p, b.tests[1]!, { station: ask, answer: "nobody" })), says = (x: typeof no) => x.map((s) => s.says).filter(Boolean);
  assert.ok(says(no).includes("Asked, said no")); assert.ok(says(down).includes("Did not work")); assert.ok(says(late).includes("Asked, no answer"));
});
