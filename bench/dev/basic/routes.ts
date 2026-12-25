// The stand-in for the basic pages: agents made by the real guide, and its questions in Basic's words. Signing in is answered
// by dev/app/connect.ts. What is tried is really played, on the practice platforms, by the code the server itself uses
// (src/server/tries.ts), from a folder of its own among the machine's temporary files.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Shelf } from "../../../src/blueprint/shelf.ts";
import { modelOf } from "../model.ts";

interface Held { blueprint: Blueprint; revision: number; changed: number; tests?: { passed: number; of: number } }
interface World { agents: Map<string, Held>; change: (name: string, patch: unknown, by: "page") => unknown; full: (h: never) => unknown; tell: (e: never) => void }
interface Ask { path: string; q: URLSearchParams; method: string; body: any; send: (body: unknown, status?: number) => void }

/** What the colleague does, as the server reads it. */
const actOf = (b: { act: string; by?: string; text?: string }) => { const by = b.by || "A colleague", t = b.text?.trim(); return (b.act === "say" ? { act: "say", by, text: t ?? "" } : b.act === "back" ? { act: "back", by, ...(t ? { note: t } : {}) } : b.act === "close" ? { act: "close", by, ...(t ? { says: t } : {}) } : { act: "take", by }) as import("../../../src/runtime/handover.ts").Act; };

const MINE = JSON.parse(readFileSync(new URL("./agents.json", import.meta.url), "utf8")) as Blueprint[];
let shelf: Shelf | undefined; const books = async () => shelf ??= (await import("../../../src/blueprint/shelf.ts")).shelfAt(fileURLToPath(new URL("../../../", import.meta.url)));
export function basic({ agents, change, full, tell }: World) {
  const T0 = Date.now(); MINE.forEach((b, i) => agents.set(b.name, { blueprint: structuredClone(b), revision: 1, changed: T0 - (i + 1) * 47 * 60e3 }));
  // The try's own names for a version, and the numbers this stand-in gives them.
  const at = new Map<string, string>(), as = (r: string) => at.get(r) ?? r; let tries: Promise<import("../../../src/server/tries.ts").Tries> | undefined, root = "";
  const playing = () => tries ??= (async () => { const { Tries } = await import("../../../src/server/tries.ts"); root = mkdtempSync(join(tmpdir(), "patchbay-basic-")); process.on("exit", () => rmSync(root, { recursive: true, force: true })); return new Tries({ root, shelf: await books(), models: { portOf: async (b: Blueprint) => modelOf(b.name) } as never, tell: tell as never }); })();
  /** The agent as it is now, where the real code reads it from. What it knows and its books of rules are kept elsewhere here, so a try goes without them. */
  const lay = async (h: Held) => { const { openAgent } = await import("../../../src/blueprint/agents.ts"), dir = join(root, "agents", h.blueprint.name); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "agent.yaml"), JSON.stringify({ ...h.blueprint, knowledge: undefined, rules: { ...h.blueprint.rules, books: undefined } }, null, 2)); at.set(openAgent(root, h.blueprint.name).sheet.revision, String(h.revision)); };
  return async ({ path, q, method, body, send }: Ask): Promise<boolean> => {
    const g = path.match(/^\/api\/agents\/([^/]+)\/guide$/), mine = g && MINE.some((b) => b.name === g[1]) ? agents.get(g[1]!) : undefined;
    if (mine) {
      const s = await books(), { where, answer, decide } = await import("../../../src/guide/where.ts"), seen = () => ({ blueprint: mine.blueprint, zone: "Europe/London" }), level = "basic" as const;
      if (method === "GET") { send(where(seen(), s, { level })); return true; }
      try { const done = body.decide ? decide(seen(), s, body.ask, { level }) : answer(seen(), s, body.ask, body.value, { level }); change(g![1]!, done.patch, "page"); send({ agent: full(mine as never), where: where(seen(), s, { level }), did: done.done.map((d) => d.did) }); } catch (e) { send({ error: (e as Error).message }, 400); }
      return true;
    }
    const t = path.match(/^\/api\/agents\/([^/]+)\/(tries|say|start|test)(?:\/([\w-]+)(\/test)?)?$/), its = t ? agents.get(t[1]!) : undefined;
    if (t && its) {
      const name = t[1]!, T = await playing();
      try {
        await lay(its);
        if (t[2] === "tries") { if (!t[3]) send(T.list(name, { ...(q.get("kind") ? { kind: q.get("kind")! } : {}), limit: Number(q.get("limit") ?? 100) }).map((r) => ({ ...r, revision: as(r.revision) }))); else if (t[4]) send(T.testOf(name, t[3], q.get("name") ?? undefined)); else if (method === "DELETE") { T.remove(name, t[3]); send({}); } else { const r = T.get(name, t[3]); send({ ...r, revision: as(r.revision) }); } }
        else if (t[2] === "say") { const r = await T.say(name, body.handed ? { conversation: body.conversation, handed: body.handed, act: actOf(body) } : body); send({ conversation: r.conversation, run: r.run }); }
        else if (t[2] === "start") { const r = await T.start(name, typeof body.start === "string" ? body.start : Number(body.start ?? 0), {}); send("says" in r ? r : { conversation: r.conversation, run: r.run }); }
        else { await T.test(name, { ...(body.tests ? { tests: body.tests } : {}), ...(body.model ? { model: true } : {}) }); const all = T.tests(name); if (all) its.tests = { passed: Object.values(all.by).filter(Boolean).length, of: all.of }; send({}); }
      } catch (e) { send({ error: (e as Error).message }, 400); }
      return true;
    }
    return false;
  };
}
