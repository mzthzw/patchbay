// How often the rules say rightly what a call does, against calls marked by hand.
//   npm run effects                         the score, and every one that is wrong
//   npm run effects -- --draw 200 --seed 7  draws calls to be marked: first a platform, each as likely as the next, then one of its calls
//   npm run effects -- --draw 200 --seed 7 --blind        the same, without what the catalogue says of them, for marking first
//   npm run effects -- --draw 200 --seed 7 --by calls     every call as likely as the next, so the largest platforms weigh most
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Catalogue } from "../src/catalogue/index.ts";
import { unpack, type KeptOperation, type PlatformFile } from "../src/catalogue/store.ts";
import type { Effect } from "../src/catalogue/types.ts";
import { CATALOGUE, ROOT } from "./raw.ts";

export interface Marked { id: string; method: string; path: string; name?: string; effect: Effect; /** Why, where it is not plain. */ why?: string }
export interface Sample { how: string; seed: number; /** What the rules said when it was drawn. */ first: Record<string, Effect>; calls: Marked[] }

/** The same numbers for the same seed (mulberry32). */
export function numbers(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const all = (id: string) => unpack<PlatformFile>(readFileSync(join(CATALOGUE, "data", `${id}.json.gz`))).operations;

export function draw(sizes: [string, number][], many: number, seed: number, by: "platforms" | "calls"): [string, number][] {
  const next = numbers(seed), out = new Map<string, [string, number]>(), total = sizes.reduce((n, [, s]) => n + s, 0);
  const most = Math.min(many, total);
  while (out.size < most) {
    let id: string, n: number;
    if (by === "platforms") { const [p, size] = sizes[Math.floor(next() * sizes.length)]!; id = p; n = Math.floor(next() * size); }
    else { n = Math.floor(next() * total); let i = 0; while (n >= sizes[i]![1]) n -= sizes[i++]![1]; id = sizes[i]![0]; }
    out.set(`${id} ${n}`, [id, n]);
  }
  return [...out.values()].sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] < b[0] ? -1 : 1));
}

if (import.meta.main) {
  const args = process.argv.slice(2), arg = (n: string) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
  const catalogue = new Catalogue(CATALOGUE, { local: false });
  if (arg("--draw")) {
    const sizes = catalogue.index().platforms.map((p): [string, number] => [p.id, p.operations]).filter(([, n]) => n), kept = new Map<string, KeptOperation[]>();
    for (const [id, n] of draw(sizes, Number(arg("--draw")), Number(arg("--seed") ?? 1), arg("--by") === "calls" ? "calls" : "platforms")) {
      if (!kept.has(id)) { kept.clear(); kept.set(id, all(id)); }
      const o = kept.get(id)![n]!;
      console.log(JSON.stringify({ id: o.id, method: o.call.method, path: o.call.path, ...(o.alias ? { name: o.alias } : {}), ...(args.includes("--blind") ? {} : { effect: o.effect, title: o.title }), ...(o.note ? { note: o.note.slice(0, 160) } : {}) }));
    }
  } else {
    const at = join(ROOT, "test/effects.json");
    if (!existsSync(at)) { console.log("There is no test/effects.json yet. Draw some calls first."); process.exit(1); }
    for (const s of JSON.parse(readFileSync(at, "utf8")).samples as Sample[]) {
      let right = 0, first = 0, gone = 0;
      const wrong: string[] = [], worst: string[] = [];
      for (const m of s.calls) {
        // Ids may be told apart anew when a platform grows, so the address decides.
        const o = [catalogue.get(m.id)].find((o) => o?.call.path === m.path && o.call.method === m.method) ?? catalogue.operations(m.id.split(".")[0]!).find((o) => o.call.path === m.path && o.call.method === m.method && (o.alias ?? "") === (m.name ?? ""));
        if ((s.first[m.id] ?? m.effect) === m.effect) first++;
        if (!o) { gone++; continue; }
        if (o.effect === m.effect) right++;
        else { const line = `  ${m.id}: is ${m.effect}, marked ${o.effect}${m.why ? ` (${m.why})` : ""}`; wrong.push(line); if (o.effect === "read") worst.push(line); }
      }
      console.log(`${s.how}, seed ${s.seed}: ${right} of ${s.calls.length} right; ${first} before any rule was changed${gone ? `; ${gone} no longer there` : ""}`);
      if (wrong.length) console.log(wrong.join("\n"));
      console.log(worst.length ? `${worst.length} of them change something and are called reads` : "None that change something are called reads");
    }
  }
}
