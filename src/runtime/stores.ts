// Where a running agent keeps things: in memory for tests, in a folder on one machine. A host with more than one copy of the
// agent running gives a store of its own that meets the same type (src/hosts).
import { createHash, randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Store } from "./ports.ts";

type Kept = { value: unknown; version: string; until?: number };
const alive = (k: Kept | undefined, now: number) => (k && (k.until === undefined || k.until > now) ? k : undefined);

export function memoryStore(now: () => number = Date.now): Store {
  const all = new Map<string, Kept>();
  let n = 0;
  return {
    async get(key) { const k = alive(all.get(key), now()); return k && { value: structuredClone(k.value), version: k.version }; },
    async set(key, value, o = {}) {
      const had = alive(all.get(key), now());
      if (o.if !== undefined && (had?.version ?? null) !== o.if) return undefined;
      const version = String(++n);
      all.set(key, { value: structuredClone(value), version, ...(o.keep ? { until: now() + o.keep * 1000 } : {}) });
      return version;
    },
    async delete(key) { all.delete(key); },
    async list(prefix) { return [...all].filter(([k, v]) => k.startsWith(prefix) && alive(v, now())).map(([k]) => k).sort(); },
  };
}

/**
 * A folder, one file for each key, readable by its owner only. Safe between processes of one machine: a write takes the
 * key's own lock, and a file appears whole or not at all.
 */
export function folderStore(folder: string, now: () => number = Date.now): Store {
  // A key is a path with "/" in it. Each part is written so that no name can lead out of the folder or clash with another.
  const part = (s: string) => { const safe = encodeURIComponent(s).replace(/[.*~'()!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`); return safe.length > 150 ? `${safe.slice(0, 100)}+${createHash("sha256").update(s).digest("hex").slice(0, 24)}` : safe || "%00"; };
  const at = (key: string) => join(folder, ...key.split("/").map(part)) + ".json";
  const read = (file: string): (Kept & { key: string }) | undefined => { try { return JSON.parse(readFileSync(file, "utf8")); } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined; throw e; } };
  const locked = async <T>(file: string, work: () => T): Promise<T> => {
    const lock = `${file}.lock`;
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    for (let i = 0; ; i++) {
      try { closeSync(openSync(lock, "wx", 0o600)); break; } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        // Left behind by something that stopped half way: the work under a lock takes milliseconds.
        try { if (Date.now() - statSync(lock).mtimeMs > 10_000) { rmSync(lock, { force: true }); continue; } } catch { continue; }
        await new Promise((r) => setTimeout(r, Math.min(5 + i * 2, 50)));
      }
    }
    try { return work(); } finally { rmSync(lock, { force: true }); }
  };
  return {
    async get(key) { const k = alive(read(at(key)), now()); return k && { value: k.value, version: k.version }; },
    set(key, value, o = {}) {
      const file = at(key);
      return locked(file, () => {
        const had = alive(read(file), now());
        if (o.if !== undefined && (had?.version ?? null) !== o.if) return undefined;
        const version = randomUUID(), half = `${file}.${version}.half`;
        writeFileSync(half, JSON.stringify({ key, version, value, ...(o.keep ? { until: now() + o.keep * 1000 } : {}) }), { mode: 0o600 });
        renameSync(half, file);
        return version;
      });
    },
    async delete(key) { rmSync(at(key), { force: true }); },
    async list(prefix) {
      const out: string[] = [], parts = prefix.split("/").slice(0, -1);
      const walk = (dir: string) => {
        let names; try { names = readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const n of names) {
          if (n.isDirectory()) walk(join(dir, n.name));
          else if (n.name.endsWith(".json")) { const k = read(join(dir, n.name)); if (k?.key.startsWith(prefix) && alive(k, now())) out.push(k.key); }
        }
      };
      walk(join(folder, ...parts.map(part)));
      return out.sort();
    },
  };
}

/** The part of a store whose keys start so. */
export const under = (store: Store, start: string): Store => ({
  get: (k) => store.get(start + k), set: (k, v, o) => store.set(start + k, v, o), delete: (k) => store.delete(start + k),
  list: async (p) => (await store.list(start + p)).map((k) => k.slice(start.length)),
});

/** Changes a kept value from what it is now, however many do so at once. `change` gives undefined to leave it. */
export async function update<T>(store: Store, key: string, change: (was: T | undefined) => T | undefined, keep?: number): Promise<T | undefined> {
  for (let i = 0; i < 200; i++) {
    const was = await store.get(key), now = change(was?.value as T | undefined);
    if (now === undefined) return was?.value as T | undefined;
    if (await store.set(key, now, { if: was?.version ?? null, ...(keep ? { keep } : {}) })) return now;
  }
  throw new Error(`${key} is changed too often to be written`);
}
