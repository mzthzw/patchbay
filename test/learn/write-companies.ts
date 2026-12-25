// Writes the companies anew: node --import ./src/cli/strip.js test/learn/write-companies.ts
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { lay } from "./companies.ts";
import { ALL } from "./firms/all.ts";

const ROOT = join(import.meta.dirname, "../..");
for (const [f, seed, odd] of ALL) {
  const got = lay(f, seed, odd), folder = join(ROOT, "learn/companies", f.id); rmSync(folder, { recursive: true, force: true });
  for (const [name, text] of Object.entries(got.files)) { const at = join(folder, name); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text.endsWith("\n") ? text : `${text}\n`); }
  mkdirSync(join(ROOT, "test/learn/truth"), { recursive: true }); writeFileSync(join(ROOT, "test/learn/truth", `${f.id}.json`), `${JSON.stringify(got.truth, null, 1)}\n`);
  const ends = Object.values((got.truth as { ends: Record<string, string> }).ends); console.log(f.id, Object.keys(got.files).length, "files", JSON.stringify(ends.reduce<Record<string, number>>((n, e) => ({ ...n, [e]: (n[e] ?? 0) + 1 }), {})));
}
