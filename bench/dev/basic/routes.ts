// The stand-in for the basic pages: agents made by the real guide, and its questions in Basic's words. Signing in is answered
// by dev/app/connect.ts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Shelf } from "../../../src/blueprint/shelf.ts";

interface Held { blueprint: Blueprint; revision: number; changed: number }
interface World { agents: Map<string, Held>; change: (name: string, patch: unknown, by: "page") => unknown; full: (h: never) => unknown }
interface Ask { path: string; method: string; body: any; send: (body: unknown, status?: number) => void }

const MINE = JSON.parse(readFileSync(new URL("./agents.json", import.meta.url), "utf8")) as Blueprint[];
let shelf: Shelf | undefined; const books = async () => shelf ??= (await import("../../../src/blueprint/shelf.ts")).shelfAt(fileURLToPath(new URL("../../../", import.meta.url)));
export function basic({ agents, change, full }: World) {
  const T0 = Date.now(); MINE.forEach((b, i) => agents.set(b.name, { blueprint: structuredClone(b), revision: 1, changed: T0 - (i + 1) * 47 * 60e3 }));
  return async ({ path, method, body, send }: Ask): Promise<boolean> => {
    const g = path.match(/^\/api\/agents\/([^/]+)\/guide$/), mine = g && MINE.some((b) => b.name === g[1]) ? agents.get(g[1]!) : undefined;
    if (mine) {
      const s = await books(), { where, answer, decide } = await import("../../../src/guide/where.ts"), seen = () => ({ blueprint: mine.blueprint, zone: "Europe/London" }), level = "basic" as const;
      if (method === "GET") { send(where(seen(), s, { level })); return true; }
      try { const done = body.decide ? decide(seen(), s, body.ask, { level }) : answer(seen(), s, body.ask, body.value, { level }); change(g![1]!, done.patch, "page"); send({ agent: full(mine as never), where: where(seen(), s, { level }), did: done.done.map((d) => d.did) }); } catch (e) { send({ error: (e as Error).message }, 400); }
      return true;
    }
    return false;
  };
}
