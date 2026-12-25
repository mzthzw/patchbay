// How each platform counts its money, from the vendor's own words beside its amounts: catalogue/money.json. Read once here,
// since going through a whole platform takes seconds. node tools/money.ts [platform ...]. Run it after compile.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Catalogue } from "../src/catalogue/index.ts";
import type { Counts } from "../src/catalogue/types.ts";
import { countsOf } from "../src/runtime/money.ts";

const at = fileURLToPath(new URL("../catalogue/money.json", import.meta.url)), only = process.argv.slice(2);
const out: Record<string, Counts> = only.length && existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) as Record<string, Counts> : {};
const shared = new Set((JSON.parse(readFileSync(fileURLToPath(new URL("../catalogue/platforms.json", import.meta.url)), "utf8")) as { id: string }[]).map((p) => p.id));
const all = new Catalogue(fileURLToPath(new URL("../catalogue", import.meta.url)));
for (const p of all.platforms()) {
  if (only.length ? !only.includes(p.id) : !shared.has(p.id)) continue;
  const ops = all.operations(p.id);
  if (ops.length) out[p.id] = countsOf(ops.map((o) => all.get(o.id)!)); else delete out[p.id];
}
writeFileSync(at, `{\n${Object.keys(out).sort().map((k) => `${JSON.stringify(k)}: ${JSON.stringify(out[k])}`).join(",\n")}\n}\n`);
const n = (f: (c: Counts) => boolean) => Object.values(out).filter(f).length;
console.log(`${Object.keys(out).length} platforms: ${n((c) => c.integer === "smallest")} count whole numbers in the smallest coin, ${n((c) => !Object.keys(c).length)} do not say, or say both`);
