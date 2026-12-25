// Everyday requests and the call that must be among the first five answers. Prints the score as it is.
//   npm run golden            the score, and every request that misses
//   npm run golden -- --plain  the short ones of test/plain.json, each asked of its platform
//   npm run golden -- --second those of test/plain-2.json, written after the search was tuned and before any answer to them was seen; it was not tuned on them
//   npm run golden -- --all   every request with its place
// The list, test/golden.json, was written before the search was tuned: [request, platform, "METHOD path", …others that will do].
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Catalogue } from "../src/catalogue/index.ts";
import type { Hit } from "../src/catalogue/index.ts";
import { ROOT } from "./raw.ts";

export type Golden = [ask: string, platform: string, ...calls: string[]];
/** test/plain.json: two to four plain words, asked of one platform. Its addresses come from the vendors' own pages, not from what the search answered. */
export const plainAsks = (file = "plain.json"): Golden[] => JSON.parse(readFileSync(join(ROOT, "test", file), "utf8")) as Golden[];
export const golden = (): Golden[] => (JSON.parse(readFileSync(join(ROOT, "test/golden.json"), "utf8")) as { asks: Golden[] } | Golden[]) as Golden[];
const plain = (path: string) => path.replace(/\{[^{}]*\}/g, "{}").replace(/\/+$/, "").toLowerCase();

/** Where the wanted call stands, from 1; 0 for not among the first `deep`. `gone`: addresses that no call has. */
export function placeOf([ask, platform, ...calls]: Golden, catalogue: Catalogue, find: (ask: string, limit: number) => Hit[], deep = 5): { at: number; gone: string[]; hits: Hit[] } {
  const by = new Map<string, Set<string>>();
  for (const o of catalogue.operations(platform)) for (const p of new Set([o.call.path, (o.call.base ?? "") + o.call.path])) { const k = `${o.call.method} ${plain(p)}`; by.set(k, (by.get(k) ?? new Set()).add(o.id)); }
  const want = new Set<string>(), gone: string[] = [];
  for (const c of calls) {
    const [method, ...rest] = c.split(" "), at = plain(rest.join(" "));
    // Written with or without the part of the address that every call shares.
    const ids = catalogue.get(c)?.id === c ? [c] : [...by].filter(([k]) => k.startsWith(`${method} `) && (k === `${method} ${at}` || k.endsWith(at))).flatMap(([, s]) => [...s]);
    if (ids.length) for (const id of ids) want.add(id); else gone.push(c);
  }
  const hits = find(ask, deep);
  return { at: hits.findIndex((h) => want.has(h.id)) + 1, gone, hits };
}

if (import.meta.main) {
  const catalogue = new Catalogue(undefined, { local: false }), all = process.argv.includes("--all"), second = process.argv.includes("--second"), short = second || process.argv.includes("--plain"), list = second ? plainAsks("plain-2.json") : short ? plainAsks() : golden();
  const scores = list.map((g) => ({ g, ...placeOf(g, catalogue, (ask, limit) => catalogue.find(ask, { limit, ...(short ? { platforms: [g[1]] } : {}) })) }));
  for (const s of scores) {
    if (s.gone.length === s.g.length - 2) console.log(`no such call: ${s.g[0]}: ${s.gone.join(", ")}`);
    else if (!s.at) console.log(`missed: ${s.g[0]} (${s.g[1]}: ${s.g[2]})\n${s.hits.map((h) => `    ${h.id}  ${h.title}`).join("\n")}`);
    else if (all) console.log(`${s.at}: ${s.g[0]}  ${s.hits[s.at - 1]!.id}`);
  }
  const n = (most: number) => scores.filter((s) => s.at && s.at <= most).length;
  console.log(`${n(5)} of ${list.length} in the first five, ${n(3)} in the first three, ${n(1)} first`);
}
