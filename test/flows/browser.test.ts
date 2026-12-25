// The page runs parts of src/ in the browser, where no module of Node is there: one that is reached, however far down,
// and the page does not come up. The built copy only warns of it, so it is followed here.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";

const ROOT = resolve(import.meta.dirname, "../.."), PAGE = join(ROOT, "bench/src");
const bare = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
/** What a file still imports once its types are gone. `import { type A } from` is kept: its module is loaded all the same. */
export const imports = (text: string): string[] => [
  ...bare(text).matchAll(/^\s*(?:import|export)\s+(?!type[\s{])(?:[\w$*{][^;"']*?\s+from\s*)?["']([^"'\n]+)["']/gm), ...bare(text).matchAll(/\bimport\(\s*["']([^"'\n]+)["']\s*\)/g),
].map((m) => m[1]!);
const file = (from: string, to: string) => [resolve(dirname(from), to)].flatMap((p) => [p, `${p}.ts`, `${p}.tsx`, join(p, "index.ts"), join(p, "index.tsx")]).find((p) => existsSync(p) && statSync(p).isFile());

/** Every way from these files to a module of Node, as the files on it. */
export function doors(starts: string[]): string[] {
  const from = new Map<string, string | undefined>(starts.map((s) => [s, undefined])), out: string[] = [];
  const way = (f: string | undefined): string => (f === undefined ? "" : `${way(from.get(f))}${from.get(f) ? " -> " : ""}${relative(ROOT, f)}`);
  for (const f of from.keys()) {
    if (!/\.tsx?$/.test(f)) continue;
    for (const to of imports(readFileSync(f, "utf8"))) {
      if (to.startsWith("node:") || builtinModules.includes(to)) out.push(`${way(f)} -> ${to}`);
      else if (to.startsWith(".")) { const next = file(f, to.replace(/\?.*$/, "")); if (next && !from.has(next)) from.set(next, f); }
    }
  }
  return out;
}

test("an import is read as the browser would load it", () => {
  assert.deepEqual(imports('import type { A } from "./a.ts";\nimport { type B } from "./b.ts";\nimport "./c.ts";\nexport { d } from "./d.ts";\nexport type { E } from "./e.ts";\nimport {\n  f,\n  g,\n} from "./f.ts";\n// import x from "./no.ts";\nconst h = import("./h.ts");'), ["./b.ts", "./c.ts", "./d.ts", "./f.ts", "./h.ts"]);
  assert.match(doors([join(ROOT, "src/flows/walk.ts")])[0]!, /^src\/flows\/walk\.ts -> .*node:crypto$/);
});

test("nothing the page is made of reaches a module of Node", () => {
  const all = (readdirSync(PAGE, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => join(PAGE, f));
  assert.ok(all.length > 20);
  assert.deepEqual(doors(all), []);
});
