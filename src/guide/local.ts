// A workshop over the files of this repo alone: enough to go from a sentence to a finished blueprint with nothing running.
import { basesIn, agentsIn, AGENT_NAME, inspectAgent, makeAgent, openAgent, patchAgent } from "../blueprint/agents.ts";
import { shelfAt } from "../blueprint/shelf.ts";
import { Mistake } from "../cli/types.ts";
import { cap, spaced } from "./words.ts";
import type { Workshop } from "./workshop.ts";

export function local(root: string, more: Partial<Workshop> = {}): Workshop {
  const shelf = more.shelf ?? shelfAt(root);
  const stand = (name: string) => { const i = inspectAgent(root, name, shelf); return { blueprint: i.agent.sheet.blueprint, revision: i.agent.sheet.revision, problems: i.problems }; };
  return {
    root, shelf,
    async agents() { return agentsIn(root).flatMap((name) => { try { const b = openAgent(root, name).sheet.blueprint; return [{ name, title: b?.title ?? name, job: b?.job ?? "" }]; } catch { return []; } }); },
    async create(name, blueprint) {
      const base = AGENT_NAME.test(name) ? name : "agent", taken = new Set(agentsIn(root)); let n = base;
      for (let i = 2; ; i++) { if (!taken.has(n)) try { makeAgent(root, n, blueprint); return { name: n }; } catch (e) { if (!(e instanceof Mistake) || !/already/.test(e.message)) throw e; } n = `${base}-${i}`; }
    },
    async read(name) { return stand(name); },
    async patch(name, patch, by = "guide") { patchAgent(root, name, patch, undefined, { by }); return stand(name); },
    bases: () => basesIn(root).map((b) => ({ name: b.name, title: cap(spaced(b.name)) })),
    async close() {},
    ...more,
  };
}
