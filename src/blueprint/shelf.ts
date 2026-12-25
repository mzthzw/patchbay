// The catalogue as the checker, the practice platforms and the writer use it: calls with the vendor's known rules beside
// them, and corrected by what real answers have taught on this machine.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Catalogue, type Absent, type Hit, type Product, type Related } from "../catalogue/index.ts";
import type { Facts } from "../catalogue/facts.ts";
import type { Effect, Operation, Platform, PlatformEvent, Shape } from "../catalogue/types.ts";
import { taught, type Lesson } from "../runtime/facts.ts";
import { likeness } from "./words.ts";

export type Light = Omit<Operation, "body" | "result">;

export interface Shelf {
  platforms(): Platform[];
  platform(id: string): Platform | undefined;
  /** Every call of a platform, without what it sends and gives. */
  calls(platform: string): Light[];
  /** How many it has, without reading them. 0: not fetched. */
  count(platform: string): number;
  /** One call in full. The same object each time it is asked for. */
  get(id: string): Operation | undefined;
  /** What is inside a part of a call that `get` did not lay out: "result.Response_Data.Worker". */
  part(id: string, at: string): Shape | undefined;
  find(words: string, options?: { platforms?: string[]; effects?: Effect[]; limit?: number }): Hit[];
  /** Ids nearest to one that does not exist. */
  near(id: string, options?: { effects?: Effect[]; limit?: number }): string[];
  /** The reads that find the ids a call needs. */
  related(id: string): Related[];
  facts(platform: string): Facts | undefined;
  /** What it tells of by itself, by its own names for them: "ORDERS_CANCELLED". Empty: it has none, or its list was not found. */
  events?(platform: string): PlatformEvent[];
  /** Platforms a sentence names that are not in the catalogue, why, and how to bring each in. */
  absent?(sentence: string): Absent[];
  /** Every name a platform or a part of one goes by, and those a sentence says. */
  products(): Product[];
  named(sentence: string): { platform: string; name: string; in?: string[] }[];
}

/** Operation ids begin with their platform's. */
export const platformOf = (call: string) => call.split(".")[0]!;

/** What this machine has learned from real answers. */
export const HOME = process.env.PATCHBAY_HOME || join(homedir(), ".patchbay");

export function shelfOf(catalogue: Catalogue, from: { facts: string; learned?: string }): Shelf {
  const ops = new Map<string, Operation | undefined>(), rules = new Map<string, Facts | undefined>(), lessons = new Map<string, Lesson[]>(), light = new Map<string, Light[]>();
  const json = <T>(file: string): T | undefined => (existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : undefined);
  const safe = (id: string) => /^[a-z\d-]+$/.test(id);
  const learned = (platform: string) => {
    if (!lessons.has(platform)) lessons.set(platform, (from.learned && safe(platform) && json<Lesson[]>(join(from.learned, `${platform}.json`))) || []);
    return lessons.get(platform)!;
  };
  const shelf: Shelf = {
    platforms: () => catalogue.platforms(),
    platform: (id) => catalogue.platform(id),
    calls(platform) { let l = light.get(platform); if (!l) light.set(platform, (l = catalogue.operations(platform))); return l; },
    count: (platform) => catalogue.summary(platform)?.operations || shelf.calls(platform).length,
    get(id) {
      if (!ops.has(id)) { const op = catalogue.get(id); ops.set(id, op && taught(op, learned(platformOf(op.id)))); }
      return ops.get(id);
    },
    part: (id, at) => catalogue.get(id, at),
    find: (words, options) => catalogue.find(words, options),
    near(id, { effects, limit = 3 } = {}) {
      const home = catalogue.platform(platformOf(id));
      const words = id.split(".").slice(home ? 1 : 0).join(" ").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[-_]/g, " ");
      const hits = catalogue.find(words, { limit: 12, ...(home ? { platforms: [home.id] } : {}), ...(effects ? { effects } : {}) });
      const score = new Map(hits.map((h, i) => [h.id, 0.5 - i * 0.03]));
      // Letters as well as words, for a slip of the keys. Only among calls that share a word, so it is quick on the largest.
      const roots = words.toLowerCase().split(/\s+/).filter((w) => w.length > 2).map((w) => w.slice(0, Math.max(3, w.length - 2)));
      const pool = home ? catalogue.operations(home.id).filter((o) => (!effects || effects.includes(o.effect)) && roots.some((r) => o.id.includes(r))) : [];
      if (pool.length < 1500) for (const o of pool) { const l = likeness(id, o.id); if (l > 0.6) score.set(o.id, (score.get(o.id) ?? 0) + l); }
      return [...score].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([n]) => n);
    },
    related: (id) => catalogue.related(id),
    products: () => catalogue.products(),
    named: (sentence) => catalogue.named(sentence),
    events: (platform) => catalogue.events(platform),
    absent: (sentence) => catalogue.absent(sentence),
    facts(platform) {
      if (!rules.has(platform)) rules.set(platform, safe(platform) ? json<Facts>(join(from.facts, `${platform}.json`)) : undefined);
      return rules.get(platform);
    },
  };
  return shelf;
}

/** The shelf of a repo. */
export const shelfAt = (root: string, home = HOME, catalogue = new Catalogue(join(root, "catalogue"))): Shelf => shelfOf(catalogue, { facts: join(root, "catalogue", "facts"), learned: join(home, "learned") });

/** Lays a call out along a path, where the catalogue stopped short of it. Names only; lists are gone into. */
export function widen(shelf: Pick<Shelf, "part">, op: Operation, side: "body" | "result", path: readonly string[]): void {
  let s: Shape | undefined = op[side];
  const at: string[] = [side];
  const lay = () => {
    if (!s?.more) return;
    const more = shelf.part(op.id, at.join("."));
    if (!more) return;
    delete s.more;
    const { note, readOnly } = s;
    Object.assign(s, more, note !== undefined ? { note } : {}, readOnly ? { readOnly } : {});
  };
  for (const name of path) {
    lay();
    while (s?.type === "array" && s.items) { s = s.items; lay(); }
    if (name === "*" || /^\d+$/.test(name)) continue;
    s = s?.fields?.[name] ?? s?.other;
    if (!s) return;
    at.push(name);
  }
  lay();
}
