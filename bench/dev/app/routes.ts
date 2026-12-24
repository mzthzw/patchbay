// The stand-in for the screens outside one agent: agents made, the library's counts, connections and settings.
//   PATCHBAY_COMPANY=14 node dev/server.ts   the company has made 14 more agents, up to 21
//   PATCHBAY_COMPANY=none                    nobody has made or signed in to anything yet
import { readdirSync, readFileSync } from "node:fs";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Operation } from "../../../src/catalogue/types.ts";
import type { Library, Parts, Settings } from "../../../src/server/api.ts";
import type { House } from "../../../src/options/types.ts";
import { LIST } from "../platforms.ts";
import type { ConnectEvent } from "../../../src/server/connect.ts";
import { connect } from "./connect.ts";
import { versions } from "./versions.ts";
import { HOUR, ME, PEOPLE, company } from "./world.ts";

interface Held { blueprint: Blueprint; revision: number; changed: number; written?: string; tests?: { passed: number; of: number } }
interface World { save: (name: string, b: Blueprint) => unknown; problems: (b: Blueprint) => number; tell: (e: ConnectEvent) => void; agents: Map<string, Held>; chaser: Blueprint; calls: (id: string) => Operation[]; shelf: () => { platforms: number; calls: number }; workers: () => Parts["workers"] }
interface Ask { path: string; q: URLSearchParams; method: string; body: any; send: (body: unknown, status?: number) => void }

const ASKS = new URL("../../../trials/asks/", import.meta.url); let jobs = 0;
const NAMES = new Map<string, string>([...LIST, ...((d: { platforms?: { id: string; name: string }[] } | { id: string; name: string }[]) => Array.isArray(d) ? d : d.platforms ?? [])(JSON.parse(readFileSync(new URL("../../../catalogue/platforms.json", import.meta.url), "utf8")))].map((p) => [p.id, p.name]));
const jobsOf = () => jobs ||= readdirSync(ASKS).filter((f) => f.endsWith(".json")).reduce((n, f) => { const d = JSON.parse(readFileSync(new URL(f, ASKS), "utf8")) as unknown[] | { asks?: unknown[] }; return n + (Array.isArray(d) ? d : d.asks ?? []).length; }, 0);

export function app(w: World) {
  const T0 = Date.now(), none = process.env.PATCHBAY_COMPANY === "none"; if (none) w.agents.clear();
  else company(w.chaser, Number(process.env.PATCHBAY_COMPANY ?? 2)).forEach((b, i) => {
    // One action each, so that nothing hangs loose.
    b.tools = b.platforms.flatMap((p) => { const op = w.calls(p.id).find((o) => o.effect === "read"); return op ? [{ name: `look_${p.id.replaceAll("-", "_")}`, use: `${op.title}.`, input: {}, steps: [{ id: "found", call: op.id }] }] : []; });
    w.agents.set(b.name, { blueprint: b, revision: 1 + i % 7, changed: T0 - (i + 2) * 31 * HOUR, ...(i % 5 === 1 ? {} : { written: `out/${b.name}` }), tests: { passed: i % 9 === 4 ? 2 : 3, of: 3 } });
  });

  const house: House = { patchbay: 1, name: "tarnbrook", title: "Tarnbrook Joinery", set: { "people.zone": "Europe/London", "money.currency": "GBP" }, fixed: [] };
  const settings = (): Settings => ({ house, options: [], people: PEOPLE, groups: [...new Set(PEOPLE.flatMap((p) => p.groups))].map((id) => ({ id, about: "", people: PEOPLE.filter((p) => p.groups.includes(id)).length })), models: [{ through: "anthropic", state: "ready", says: "Signed in as this machine" }, { through: "bedrock", state: "not looked" }, { through: "foundry", state: "not signed in" }], workers: w.workers() });
  const users = (id: string) => [...w.agents.values()].filter((h) => h.blueprint.platforms.some((p) => p.id === id)).map((h) => h.blueprint.name);
  const signed = connect({ none, users, uses: (name) => w.agents.get(name)?.blueprint.platforms.map((p) => p.id), nameOf: (id) => NAMES.get(id), tell: w.tell });
  const back = versions(w);
  const library = (): Library => ({ ...w.shelf(), jobs: jobsOf(), bases: [], books: [], flows: [] });

  return async ({ path, q, method, body, send }: Ask): Promise<boolean> => {
    if (path === "/api/settings") { send(settings()); return true; }
    if (path === "/api/me") { send({ id: ME.id, name: ME.name, owner: true, may: { "*": "change" } }); return true; }
    if (path === "/api/library") { send(library()); return true; }
    if (back(path, method, send)) return true;
    return path.startsWith("/api/connections") && signed.answer(path, q, method, body, send);
  };
}
