// The plugs on the panel while it is shut: every one has its own room, and the next step stands clear of the last of them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { path } from "../../src/path/index.ts";
import { plan } from "../src/board/plan.ts";
import { faceOf } from "../src/path/face.ts";

const desk = parse(readFileSync(new URL("../../examples/customer-incident-desk/agents/customer-incident-desk/agent.yaml", import.meta.url), "utf8")) as Blueprint;
/** One step that chooses among tools of so many platforms. */
const chooses = (n: number): Blueprint => { const ids = Array.from({ length: n }, (_, i) => `platform-${i}`); return { ...desk, name: "chooses", platforms: ids.map((id) => ({ id })), knowledge: [], rules: [], flows: [], agents: [], tools: ids.map((id, i) => ({ name: `look_${i}`, use: "Look.", input: {}, steps: [{ id: "read", call: `${id}.things.list` }] })) } as unknown as Blueprint; };
// The board beside its page at 1440 and with less height, a wide screen, and the Board tab of a phone. `whole`: there is room for
// the full size of nine plugs. With more, or less height, they close up.
const SIZES = [["1440", 900, 750, true], ["1920", 1300, 930, true], ["low", 835, 520, false], ["phone", 390, 658, true], ["short phone", 390, 480, false]] as const;

test("a step never stands on the plugs of the one before it, for up to 12 platforms", () => {
  let most = 0;
  for (const b of [desk, ...Array.from({ length: 12 }, (_, i) => chooses(i + 1))]) for (const [says, w, h, tall] of SIZES) {
    const whole = tall && b.platforms.length < 10, p = plan(w, h, b.platforms.length, 1), k = p.k, ids = b.platforms.map((x) => x.alias ?? x.id), f = faceOf(path(b, {}), { w: p.agent.w, h: p.agent.h, k, platforms: ids, fronts: ["slack"], host: "docker" }), name = `${b.name} ${ids.length}, ${says}`;
    const left = ids.map((id) => f.plugs.get(id)!), ys = left.map((x) => x.y).sort((a, c) => a - c); assert.equal(new Set(ys).size, ids.length, name); most = Math.max(most, ...f.rows.map((r) => r.jacks));
    f.rows.forEach((r, i) => { const last = Math.max(r.y, ...left.filter((x) => x.station === r.station).map((x) => x.y)), next = f.rows[i + 1]; if (next) assert.ok(next.y - last >= 18 * k, `${name}: ${((next.y - last) / k).toFixed(1)} to the next step`); });
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i]! - ys[i - 1]! >= (whole ? 18 : 6) * k, `${name}: plugs ${((ys[i]! - ys[i - 1]!) / k).toFixed(1)} apart`);
    assert.ok(Math.max(...ys, f.rows.at(-1)!.y) <= p.agent.h - 61 * k, `${name}: clear of the plug below`); assert.ok(p.host.y + 62 * k <= h, `${name}: the host is on the board`);
  }
  assert.equal(most, 12);
});
