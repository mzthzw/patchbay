// Every address of the server: its own, and what each part keeps in src/<part>/routes.ts, exported as `routes`.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { about } from "./about.ts";
import { agents } from "./agents.ts";
import { connections } from "./connections.ts";
import type { Route } from "./route.ts";
import { rules } from "./rules.ts";
import { settings } from "./settings.ts";

export async function routesOf(): Promise<Route[]> {
  const src = join(import.meta.dirname, ".."), own: Route[] = [];
  for (const d of readdirSync(src).sort()) { const at = join(src, d, "routes.ts"); if (d !== "server" && existsSync(at)) { const m = (await import(pathToFileURL(at).href)) as { routes?: Route[] }; if (Array.isArray(m.routes)) own.push(...m.routes); } }
  // What a part keeps for itself stands before ours, so that it can take a route over.
  const names = new Set(own.map((r) => r.at)); return [...own, ...[...about, ...agents, ...rules, ...settings, ...connections].filter((r) => !names.has(r.at))];
}
