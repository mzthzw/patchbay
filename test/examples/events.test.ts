// An event is matched by its exact name, so an agent that waits for one by a name its platform never sends would never start.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { events } from "../../src/catalogue/index.ts";
import { REAL } from "../help/repo.ts";

const agentsIn = (dir: string) => (existsSync(join(REAL, dir, "agents")) ? readdirSync(join(REAL, dir, "agents")).map((n) => join(dir, "agents", n, "agent.yaml")).filter((f) => existsSync(join(REAL, f))) : []);
const homes = [...readdirSync(join(REAL, "examples")).map((id) => join("examples", id)), "src/blueprint/examples", "exports/samples"], basic = "bench/dev/basic/agents.json";
const shipped: [string, any][] = [...homes.flatMap(agentsIn).map((f): [string, any] => [f, parse(readFileSync(join(REAL, f), "utf8"))]), ...JSON.parse(readFileSync(join(REAL, basic), "utf8")).map((b: any): [string, any] => [`${basic}, ${b.name}`, b])];

/** Every event an agent names, wherever it stands: what starts it or one of its flows, what a flow waits for, and what comes in later in a test. */
function named(agent: any): [platform: string, event: string][] {
  const of = new Map<string, string>((agent.platforms ?? []).map((p: any) => [p.alias ?? p.id, p.id])), out: [string, string][] = [];
  const split = (e: string): [string, string] => [e.slice(0, e.indexOf(".")), e.slice(e.indexOf(".") + 1)];
  const walk = (v: any): void => {
    if (Array.isArray(v)) return v.forEach(walk); if (typeof v !== "object" || v === null) return;
    if (v.on === "event") out.push([v.platform, v.event]); else if (typeof v.wait?.event === "string") out.push(split(v.wait.event));
    Object.values(v).forEach(walk);
  };
  walk(agent.starts); walk(agent.flows); for (const t of agent.tests ?? []) for (const l of t.later ?? []) if (typeof l.event === "string") out.push(split(l.event));
  return out.map(([p, e]) => [of.get(p) ?? p, e]);
}

test("every event a shipped agent names is one its platform sends", () => {
  let held = 0; const wrong: string[] = [];
  for (const [from, agent] of shipped) for (const [platform, event] of named(agent)) { const all = events(platform); if (!all.length) continue; held++; if (!all.some((e) => e.id === event)) wrong.push(`${from}: ${platform} sends no "${event}"`); }
  assert.deepEqual(wrong, []); assert(shipped.length >= 14, `only ${shipped.length} agents were read`); assert(held >= 8, `only ${held} events were held against a list`);
});
