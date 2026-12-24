// Where runs are kept. A store needs four things of whatever is under it, and one of them must be sound: writing only if
// nothing changed since it was read. Postgres, DynamoDB, Cosmos and Firestore all have that; the shapes are at the foot.
import { randomUUID } from "node:crypto";
import { link, mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Store } from "../runtime/ports.ts";

/** Kept only while the program runs. For tests, and for trying a flow by hand. */
export { memory as memoryStore } from "../rules/memory.ts";

const name = (key: string) => encodeURIComponent(key).replaceAll("*", "%2A").replaceAll(".", "%2E");
/**
 * One folder for each key, one file for each version of it. A version is written whole under another name and then
 * linked into place, which the file system does for exactly one of any number of writers. A process killed at any
 * point leaves either the old version or the new one.
 */
export function fileStore(folder: string, now: () => number = Date.now): Store {
  const at = (key: string) => join(folder, ...key.split("/").map((p) => (p === "" ? "%00" : name(p))));
  const versions = async (dir: string): Promise<number[]> => { try { return (await readdir(dir)).flatMap((f) => { const m = /^v(\d+)\.json$/.exec(f); return m ? [Number(m[1])] : []; }).sort((a, b) => b - a); } catch (e) { if ((e as { code?: string }).code === "ENOENT" || (e as { code?: string }).code === "ENOTDIR") return []; throw e; } };
  type Kept = { value?: unknown; until?: number; gone?: true };
  const latest = async (key: string): Promise<{ n: number; kept: Kept | undefined }> => {
    const dir = at(key);
    for (let tries = 0; tries < 20; tries++) {
      const [n] = await versions(dir);
      if (n === undefined) return { n: 0, kept: undefined };
      try { const kept = JSON.parse(await readFile(join(dir, `v${n}.json`), "utf8")) as Kept; return { n, kept: kept.gone || (kept.until !== undefined && kept.until <= now()) ? undefined : kept }; }
      // Tidied away by a newer write between looking and reading.
      catch (e) { if ((e as { code?: string }).code !== "ENOENT") throw e; }
    }
    throw new Error(`${key} is written to faster than it can be read`);
  };
  const write = async (key: string, had: number, kept: Kept): Promise<number | undefined> => {
    const dir = at(key), n = had + 1, part = join(dir, `.${randomUUID()}`);
    await mkdir(dir, { recursive: true });
    await writeFile(part, JSON.stringify(kept), { flush: true });
    try { await link(part, join(dir, `v${n}.json`)); } catch (e) { if ((e as { code?: string }).code === "EEXIST") return undefined; throw e; } finally { await unlink(part).catch(() => {}); }
    // The two before are left, for whoever is reading them now.
    for (const old of (await versions(dir)).filter((v) => v < n - 2)) await unlink(join(dir, `v${old}.json`)).catch(() => {});
    return n;
  };
  return {
    async get(key) { const { n, kept } = await latest(key); return kept && { value: kept.value, version: String(n) }; },
    async set(key, value, options = {}) {
      const kept: Kept = { value, ...(options.keep ? { until: now() + options.keep * 1000 } : {}) };
      for (;;) {
        const { n, kept: had } = await latest(key);
        if (options.if !== undefined && (options.if ?? undefined) !== (had ? String(n) : undefined)) return undefined;
        const done = await write(key, n, kept);
        if (done !== undefined) return String(done);
        if (options.if !== undefined) return undefined;
      }
    },
    async delete(key) { for (;;) { const { n, kept } = await latest(key); if (!kept || (await write(key, n, { gone: true })) !== undefined) return; } },
    async list(prefix) {
      const out: string[] = [], cut = prefix.lastIndexOf("/"), top = cut < 0 ? [] : prefix.slice(0, cut).split("/");
      const walk = async (dir: string, path: string[]): Promise<void> => {
        let entries; try { entries = await readdir(dir, { withFileTypes: true }); } catch { return; }
        const key = path.join("/");
        if (entries.some((e) => e.isFile() && e.name.startsWith("v")) && key.startsWith(prefix) && (await latest(key)).kept) out.push(key);
        for (const e of entries) if (e.isDirectory()) { const next = [...path, e.name === "%00" ? "" : decodeURIComponent(e.name)], k = next.join("/"); if (k.startsWith(prefix) || prefix.startsWith(k)) await walk(join(dir, e.name), next); }
      };
      await walk(top.length ? join(folder, ...top.map((p) => (p === "" ? "%00" : name(p)))) : folder, top);
      return out.sort();
    },
  };
}

/** What a table must do for this to work. Any of these is a store with one statement to each part. */
export const SHAPES = {
  postgres: {
    make: "create table if not exists kept (key text collate \"C\" primary key, value jsonb not null, version bigint not null, until timestamptz)",
    get: "select value, version from kept where key = $1 and (until is null or until > now())",
    create: "insert into kept (key, value, version, until) values ($1, $2, 1, $3) on conflict (key) do update set value = excluded.value, version = kept.version + 1, until = excluded.until where kept.until <= now() returning version",
    change: "update kept set value = $2, version = version + 1, until = $3 where key = $1 and version = $4 and (until is null or until > now()) returning version",
    put: "insert into kept (key, value, version, until) values ($1, $2, 1, $3) on conflict (key) do update set value = excluded.value, version = kept.version + 1, until = excluded.until returning version",
    delete: "delete from kept where key = $1",
    list: "select key from kept where key >= $1 and key < $2 and (until is null or until > now()) order by key",
  },
  dynamodb: { get: "GetItem with ConsistentRead", set: "PutItem with ConditionExpression \"version = :v\", or \"attribute_not_exists(#key)\" for a new one", list: "Query on a fixed partition for each part of the key before the last slash, with begins_with on the rest" },
  cosmos: { get: "read item; its _etag is the version", set: "replace item with If-Match, or create item, which answers 409 where there is one", list: "select value c.id where startswith(c.id, @prefix) order by c.id" },
  firestore: { get: "get; updateTime is the version", set: "commit with the precondition updateTime, or exists: false", list: "a query on the key from the prefix to the prefix and \\uf8ff" },
} as const;

/** Anything that runs one statement with values and gives rows back: a pool of `pg`, Neon, or Cloud SQL alike. */
export type Sql = (text: string, values: unknown[]) => Promise<Record<string, unknown>[]>;
export function sqlStore(sql: Sql): Store & { make(): Promise<void> } {
  const s = SHAPES.postgres, until = (keep?: number) => (keep ? new Date(Date.now() + keep * 1000).toISOString() : null);
  // Kept as text in the statement and as json in the table, whichever way the driver sends an object.
  const version = (rows: Record<string, unknown>[]) => (rows[0] ? String(rows[0].version) : undefined);
  return {
    async make() { await sql(s.make, []); },
    async get(key) { const [r] = await sql(s.get, [key]); return r && { value: typeof r.value === "string" ? unquote(r.value) : r.value, version: String(r.version) }; },
    async set(key, value, options = {}) {
      const text = JSON.stringify(value), end = until(options.keep);
      if (options.if === undefined) return version(await sql(s.put, [key, text, end]));
      return version(options.if === null ? await sql(s.create, [key, text, end]) : await sql(s.change, [key, text, end, options.if]));
    },
    async delete(key) { await sql(s.delete, [key]); },
    async list(prefix) { return (await sql(s.list, [prefix, `${prefix}\u{10FFFF}`])).map((r) => String(r.key)); },
  };
}
const unquote = (s: string): unknown => { try { return JSON.parse(s); } catch { return s; } };
