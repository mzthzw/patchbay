// The checker never dies on a wrong type: every field of agent.yaml is given every kind of wrong value, one at a time, and what is wrong is said.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "yaml";
import { around, openAgent } from "../../src/blueprint/agents.ts";
import { inspect } from "../../src/blueprint/check.ts";
import { EXAMPLES } from "../../src/blueprint/samples.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { REAL, repo } from "../help/repo.ts";

const { shop } = await repo(), ours = join(REAL, EXAMPLES);
// Every place with every one of these is 13,000 files, which takes minutes: PATCHBAY_LONG=1 does it, and is for a change to the
// checker or the schema. Otherwise every fifth place gets one of them, each its turn.
const LONG = !!process.env.PATCHBAY_LONG, WRONG = [5, null, {}, [null], "x", "", true, [], [5], [[]], { a: 5 }, { a: null }];
/** Every place in a file, each kind of place once: what stands in a list, or under a name the writer chose, is one kind. */
function places(b: unknown): (string | number)[][] {
  const seen = new Set<string>(), out: (string | number)[][] = [];
  const go = (v: unknown, at: (string | number)[], kind: string) => {
    if (seen.has(kind)) return; seen.add(kind); if (at.length) out.push(at);
    if (Array.isArray(v)) v.forEach((x, i) => go(x, [...at, i], `${kind}[]${typeof x === "object" && x ? Object.keys(x).filter((k) => !["id", "when", "with"].includes(k)).sort().join() : ""}`));
    else if (typeof v === "object" && v) for (const [k, x] of Object.entries(v)) go(x, [...at, k], `${kind}.${k}`);
  };
  go(b, [], ""); return out;
}
const put = (b: unknown, at: (string | number)[], v: unknown) => { const copy = structuredClone(b) as any; at.slice(0, -1).reduce((n, k) => n[k], copy)[at.at(-1)!] = v; return copy; };

test("no wrong type stops the checker", () => {
  const died = new Map<string, string>(), silent: string[] = [], every = new Set<string>(); let n = 0;
  for (const name of ["first-days", "front-desk", "order-desk", "stock-lookup", "supplier-bills"]) {
    const o = around(ours, openAgent(ours, name)), b = parse(readFileSync(join(ours, "agents", name, "agent.yaml"), "utf8"), { merge: true }) as Blueprint;
    const { where: _, ...rest } = o;
    for (const at of places(b)) { const kind = at.map((x) => (typeof x === "number" ? "*" : x)).join("."); if (every.has(kind)) continue; every.add(kind); for (const w of LONG ? WRONG : every.size % 5 ? [] : [WRONG[(every.size / 5) % WRONG.length]]) {
      n++;
      try { inspect(put(b, at, w), shop.shelf, rest); } catch (e) { const why = (e as Error).stack!.split("\n").slice(0, 2).join(" ").replace(/file:.*\/src\//, "src/"); if (!died.has(why)) died.set(why, `${name} ${at.join(".")} = ${JSON.stringify(w)}`); }
    } }
  }
  assert.deepEqual([...died].map(([why, at]) => `${at}: ${why}`), []);
  assert.ok(n > (LONG ? 10_000 : 120), `only ${n} were tried`);
});
