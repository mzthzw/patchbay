// The stand-in for an agent's versions. Every save is kept as it happens. Each agent also starts with a few from before,
// made by taking parts of it away, so that there is something to go back to.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { between, inWords } from "../../../src/blueprint/versions.ts";
import type { Version, VersionFull } from "../../../src/server/api.ts";
import { iso } from "./world.ts";

interface Held { blueprint: Blueprint; revision: number; changed: number; written?: string; tests?: { passed: number; of: number } }
interface One { revision: string; at: number; by: Version["by"]; why?: string; blueprint: Blueprint; tests?: { passed: number; of: number }; written?: string[] }
const HOUR = 3600e3;

/** From before this server was started: the newest is the agent as it was found. */
function before(h: Held): One[] {
  const now = structuredClone(h.blueprint), was: One[] = [{ revision: String(h.revision), at: h.changed, by: "page", blueprint: now, ...(h.tests ? { tests: h.tests } : {}), ...(h.written ? { written: ["Project"] } : {}) }], add = (one: Omit<One, "revision" | "at">) => { const i = was.length; was.push({ revision: `e${i}`, at: h.changed - i * i * 5 * HOUR, ...one }); };
  if (now.tests.length > 1) add({ by: "coding agent", why: "Every rule has a test now", blueprint: { ...now, tests: now.tests.slice(0, -1) } });
  const last = was.at(-1)!.blueprint; if (last.fronts.length) add({ by: "chat", why: "Asked for in the chat", blueprint: { ...last, fronts: [], rules: { ...last.rules, ask: { ...last.rules.ask, send: "always" } } } });
  const older = was.at(-1)!.blueprint; if (older.tools.length > 1) add({ by: "guide", blueprint: { ...older, tools: older.tools.slice(0, -1), tests: [] } });
  return was;
}
export function versions({ agents, save, problems }: { agents: Map<string, Held>; save: (name: string, blueprint: Blueprint) => unknown; problems: (b: Blueprint) => number }) {
  const kept = new Map<string, One[]>();
  const look = (name: string, h: Held) => { let all = kept.get(name); if (!all) kept.set(name, all = before(h)); if (all[0]!.revision !== String(h.revision)) all.unshift({ revision: String(h.revision), at: h.changed, by: "page", blueprint: structuredClone(h.blueprint) }); else { if (h.tests) all[0]!.tests = h.tests; if (h.written && !all[0]!.written) all[0]!.written = ["Project"]; } return all; };
  const row = (o: One, older: One | undefined): Version => ({ revision: o.revision, at: iso(o.at), by: o.by, ...(o.why ? { why: o.why } : {}), says: older ? inWords(older.blueprint, o.blueprint) : ["Started"], problems: problems(o.blueprint), ...(o.tests ? { tests: o.tests } : {}), ...(o.written ? { written: o.written } : {}) });
  /** Called at every request, so that no save is missed. */
  const watch = () => { for (const [name, h] of agents) if (kept.has(name)) look(name, h); };
  return (path: string, method: string, send: (body: unknown, status?: number) => void): boolean => {
    watch(); const m = path.match(/^\/api\/agents\/([^/]+)\/versions(?:\/([^/]+)(\/back)?)?$/); if (!m) return false;
    const name = decodeURIComponent(m[1]!), h = agents.get(name); if (!h) { send({ error: `No agent named ${name}` }, 404); return true; } const all = look(name, h);
    if (!m[2]) { send(all.map((o, i) => row(o, all[i + 1]))); return true; }
    const i = all.findIndex((o) => o.revision === m[2]), one = all[i]; if (!one) { send({ error: "That version is not kept here any more." }, 404); return true; }
    if (m[3] && method === "POST") { send(save(name, structuredClone(one.blueprint))); return true; }
    send({ ...row(one, all[i + 1]), blueprint: one.blueprint, back: { says: inWords(h.blueprint, one.blueprint), patch: between(h.blueprint, one.blueprint) } } satisfies VersionFull); return true;
  };
}
