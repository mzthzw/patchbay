// The sample agents as an exporter is given them, with the few calls they make kept beside the tests, so that these say the
// same whatever is being pulled into the catalogue.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { parse } from "yaml";
import { openAgent } from "../../src/blueprint/agents.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Operation } from "../../src/catalogue/types.ts";
import type { Whole } from "../../src/exports/types.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import type { Made } from "../../src/runtime/trial.ts";
import type { Calls } from "../../src/runtime/world.ts";

const root = join(import.meta.dirname, "../.."), samples = join(root, "exports/samples");
const all = JSON.parse(readFileSync(join(import.meta.dirname, "fixtures/calls.json"), "utf8")) as Record<string, Operation>;

export function sample(name: string): { whole: Whole; made: Made } {
  const agent = openAgent(samples, name), blueprint = agent.sheet.blueprint, shelf = shelfAt(root);
  if (agent.sheet.faults.length) throw new Error(JSON.stringify(agent.sheet.faults));
  const books = (blueprint.rules.books ?? []).map((b) => parse(readFileSync(join(samples, `rules/${b}.yaml`), "utf8")) as RuleBook);
  const ids = blueprint.platforms.map((p) => p.id), mine = Object.values(all).filter((o) => ids.some((p) => o.id.startsWith(`${p}.`)));
  const calls: Calls = { platform: (id) => shelf.platform(id), get: (id) => all[id], calls: (p) => mine.filter((o) => o.id.startsWith(`${p}.`)), facts: (id) => shelf.facts(id) } as Calls;
  const files = [...JSON.stringify([blueprint.tools, blueprint.flows ?? []]).matchAll(/"code":"([^"]+)"/g)].map((m) => m[1]!), team = (blueprint.team?.members ?? []).map((m) => sample(m.agent));
  return {
    whole: {
      blueprint, books, bases: [], team: team.map((t) => t.whole), calls: Object.fromEntries(mine.map((o) => [o.id, o])),
      platforms: Object.fromEntries(ids.map((id) => [id, shelf.platform(id)!])), facts: Object.fromEntries(ids.map((id) => [id, shelf.facts(id)!]).filter(([, f]) => f)),
      code: Object.fromEntries(files.map((f) => [f, readFileSync(join(agent.path, f), "utf8")])),
    },
    made: { blueprint, version: "1", calls, books, code: async (f: string) => (await import(pathToFileURL(join(agent.path, f)).href)).default, team: async (name: string) => team.find((t) => t.whole.blueprint.name === name)?.made },
  };
}
