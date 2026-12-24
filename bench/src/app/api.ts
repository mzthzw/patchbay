// What the screens outside one agent ask of the server. Shapes: src/server/api.ts.
import type { AgentFull, Library, Settings } from "../../../src/server/api.ts";
import type { Connection } from "../../../src/server/connect.ts";
import type { Jobs } from "../reading/shapes.ts";
import type { Where } from "../../../src/guide/types.ts";
import { Refused } from "../data/api.ts";

export type { AgentFull, Connection, Library, Settings };
const AWAY = "The server on this machine is not answering.";
export async function ask<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response; try { res = await fetch(`/api${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) }); } catch { throw new Refused(0, AWAY); }
  const text = await res.text(); let got: unknown; try { got = text ? JSON.parse(text) : {}; } catch { got = undefined; }
  if (!res.ok || got === undefined) throw new Refused(res.status, (got as { error?: string } | undefined)?.error ?? (res.status >= 500 ? AWAY : `The server answered ${res.status}.`)); return got as T;
}
const e = encodeURIComponent;
export const from = {
  connections: () => ask<Connection[]>("GET", "/connections"),
  settings: () => ask<Settings>("GET", "/settings"),
  library: () => ask<Library>("GET", "/library"),
  jobs: (q: string, area: string, limit: number) => ask<Jobs>("GET", `/library/jobs?${new URLSearchParams({ q, area, limit: String(limit) })}`),
  where: (name: string) => ask<Where>("GET", `/agents/${e(name)}/guide`),
  answer: (name: string, body: unknown) => ask<{ agent: AgentFull; where: Where; did: string[] }>("POST", `/agents/${e(name)}/guide`, body),
};
