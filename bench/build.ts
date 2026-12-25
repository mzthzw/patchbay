// Builds the page into bench/dist, beside the one that is there: whoever has the old page open can still fetch its files.
// `patchbay` runs this at its first start and whenever something the page is made of has changed; `npm run build` does too.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { build } from "vite";
import { madeOf, STAMP, type Stamp } from "../src/server/page.ts";

const here = import.meta.dirname, root = join(here, ".."), dist = join(here, "dist"), fresh = join(dist, `.new-${process.pid}`);
const inside = (dir: string): string[] => existsSync(dir) ? readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name)) : [];
const named = (path: string) => relative(root, path).split(sep).join("/");

mkdirSync(dist, { recursive: true });
try {
  const got = await build({ root: here, configFile: join(here, "vite.config.ts"), logLevel: process.argv.includes("--quiet") ? "error" : "warn", build: { outDir: fresh, emptyOutDir: true } });
  const parts = (Array.isArray(got) ? got : [got]).flatMap((x) => "output" in x ? x.output : []).flatMap((x) => x.type === "chunk" ? x.moduleIds : []);
  // What it was made of, so that the next start can tell whether it still is. Packages are known by the lock.
  const own = parts.map((id) => id.replace(/[?#].*$/, "")).filter((id) => !id.startsWith("\0") && id.startsWith(root) && !id.includes("node_modules") && existsSync(id)).map((id) => resolve(id));
  const from = [...new Set([...own, ...inside(join(here, "public")), ...inside(join(here, "src/css")), join(here, "index.html"), join(here, "vite.config.ts"), join(root, "package-lock.json")].map(named))].sort();
  let was: Stamp | undefined; try { was = JSON.parse(readFileSync(join(dist, STAMP), "utf8")) as Stamp; } catch { /* The first, or one built another way. */ }
  const made = inside(fresh).map((f) => relative(fresh, f).split(sep).join("/")), stay = new Set([...made, ...(was?.made ?? []), STAMP]);
  for (const f of made.sort((a, b) => Number(a === "index.html") - Number(b === "index.html"))) { mkdirSync(dirname(join(dist, f)), { recursive: true }); renameSync(join(fresh, f), join(dist, f)); }
  if (was) for (const f of inside(join(dist, "assets"))) if (!stay.has(relative(dist, f).split(sep).join("/"))) rmSync(f);
  writeFileSync(`${fresh}.json`, JSON.stringify({ sum: madeOf(root, from), from, made } satisfies Stamp)); renameSync(`${fresh}.json`, join(dist, STAMP));
} finally { rmSync(fresh, { recursive: true, force: true }); }
