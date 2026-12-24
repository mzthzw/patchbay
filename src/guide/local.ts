// A workshop over the files of this repo alone: enough to go from a sentence to a finished blueprint with nothing running.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { basesIn, agentsIn, AGENT_NAME, inspectAgent, makeAgent, openAgent, patchAgent } from "../blueprint/agents.ts";
import { shelfAt } from "../blueprint/shelf.ts";
import { Mistake } from "../cli/types.ts";
import { houseOf } from "../options/house.ts";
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
    house: () => houseOf(root),
    async close() {},
    ...more,
  };
}

/** Runs a command the guide needs first, as a process of its own, and passes on what it says. */
export const fetched = (here: { root: string; signal?: AbortSignal }): NonNullable<Workshop["run"]> => (command, note) => new Promise((done) => {
  const cli = join(import.meta.dirname, "../../patchbay"); if (!existsSync(cli)) { note("Fetching is not part of this build yet"); return done(false); }
  const p = spawn(process.execPath, [cli, ...command.split(" ")], { cwd: here.root, stdio: ["ignore", "pipe", "pipe"], ...(here.signal ? { signal: here.signal } : {}) });
  for (const s of [p.stdout, p.stderr]) createInterface({ input: s }).on("line", (l) => { if (l.trim()) note(l.trim()); });
  p.on("error", (e) => { note(e.message); done(false); }); p.on("close", (code) => done(code === 0));
});
