// Microsoft Graph: the calls from its OpenAPI file, and the rights from the list Microsoft keeps for its own Graph Explorer,
// which says for each right the paths it opens and whether it is the least one that does.
import type { Files, Reading } from "./kit.ts";
import type { Source } from "../../src/catalogue/types.ts";
import { BOTH } from "../../src/catalogue/scopes.ts";
import { readOpenapi } from "./openapi.ts";

/** "/users/{user-id}/messages/delta(x='{y}')" and "/users/{id}/messages/delta(x={value})" are the same path. */
const same = (path: string) => path.toLowerCase().replace(/^\/(v1\.0|beta)(?=\/)/, "").replace(/=\s*'?\{[^{}]*\}'?/g, "={value}").replace(/\{[^{}]*\}/g, (b) => (b === "{value}" ? b : "{id}")).replace(/\(\)$/, "").replace(/\/microsoft\.graph\.(?=[a-z])/g, "/").replace(/\(\)(?=\/)/g, "");

interface Right { name: string; least: number; level: number }
export function rightsList(text: string): Map<string, string[]> {
  const list = JSON.parse(text).permissions as Record<string, { schemes?: Record<string, { privilegeLevel?: number }>; pathSets?: { schemeKeys: string[]; methods: string[]; paths: Record<string, string> }[] }>;
  const found = new Map<string, Map<string, Right>>();
  for (const [name, p] of Object.entries(list)) for (const set of p.pathSets ?? []) {
    const level = Math.min(...set.schemeKeys.map((k) => p.schemes?.[k]?.privilegeLevel ?? 9));
    for (const [path, say] of Object.entries(set.paths)) {
      const least = /least=([\w,]*)/.exec(say)?.[1] ?? "", more = /AlsoRequires=([\w.,-]+)/.exec(say)?.[1]?.split(",") ?? [];
      // Where another right is needed as well, any of those named will do.
      const names = more.length ? more.map((m) => [name, m].sort().join(BOTH)) : [name];
      for (const method of set.methods) {
        const key = `${method.toUpperCase()} ${same(path)}`, rights = found.get(key) ?? new Map<string, Right>();
        // Least for someone signed in comes before least for a program on its own.
        for (const n of names) { const rank = /Delegated/.test(least) ? 0 : least ? 1 : 2, had = rights.get(n); if (!had || rank < had.least) rights.set(n, { name: n, least: rank, level }); }
        found.set(key, rights);
      }
    }
  }
  const byName = (a: Right, b: Right) => a.least - b.least || a.level - b.level || (a.name < b.name ? -1 : 1);
  return new Map([...found].map(([k, rights]) => [k, [...rights.values()].sort(byName).map((r) => r.name)]));
}

export function readGraph(files: Files, source: Source): Reading {
  const out = readOpenapi(files, source), text = source.also?.[0] && files.text(source.also[0]);
  if (!text) return out;
  const rights = rightsList(text);
  // "…/$count" and "…/$value" are opened by what opens the thing itself.
  for (const d of out.operations) { const path = same(d.path), scopes = rights.get(`${d.method} ${path}`) ?? rights.get(`${d.method} ${path.replace(/\/\$(count|value)$/, "")}`); if (scopes) { d.scopes = scopes; d.ordered = true; } }
  return out;
}
