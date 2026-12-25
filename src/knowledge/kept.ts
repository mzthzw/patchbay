// Where a base stands on disk: knowledge/<name>/ holds base.yaml and what people put in, and .built/ inside it what a build
// made of that. A written project carries the built file alone, straight in the base's folder.
import { closeSync, existsSync, openSync, readFileSync, readSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Files } from "./store/file.ts";
import { headIn } from "./store/file.ts";
import type { Head } from "./store/types.ts";
import type { Built } from "./types.ts";

/** `HELD`: what was made of each piece when they were held against each other. For the next build only. */
export const BUILT = ".built", INDEX = "index.kb", REPORT = "report.json", HELD = "held.bin";

/** The folder that holds the built file of a base, if there is one. */
export const builtIn = (dir: string): string | undefined => [join(dir, BUILT), dir].find((d) => existsSync(join(d, INDEX)));

export const filesAt = (dir: string): Files => ({
  read: (name) => readFile(join(dir, name)).then((b) => new Uint8Array(b.buffer, b.byteOffset, b.byteLength), () => undefined),
  /** All of the file or none of it, whatever stops the program. */
  async write(name, data) {
    await mkdir(dir, { recursive: true });
    const all = join(dir, ".gitignore");
    if (dir.endsWith(BUILT) && !existsSync(all)) await writeFile(all, "# made by `patchbay kb build` from what is beside it\n*\n");
    const beside = join(dir, `${name}.${process.pid}.new`);
    await writeFile(beside, data); await rename(beside, join(dir, name));
  },
  mark: (name) => stat(join(dir, name)).then((s) => `${s.size}-${s.mtimeMs}-${s.ino}`, () => undefined),
});

/** What is kept once for a base, without reading the rest of its file. */
export function headAt(dir: string): Head {
  const f = openSync(join(dir, INDEX), "r");
  try { return headIn((from, length) => { const b = new Uint8Array(length); const n = readSync(f, b, 0, length, from); return b.subarray(0, n); }); } finally { closeSync(f); }
}
export function reportAt(dir: string): Built | undefined {
  const at = builtIn(dir);
  try { return at ? (JSON.parse(readFileSync(join(at, REPORT), "utf8")) as Built) : undefined; } catch { return undefined; }
}
