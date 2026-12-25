// The catalogue, as everything else uses it: find a call in plain words, read one in full, look inside a part of it, and
// see which read gives the ids it needs. Each platform is loaded when it is first asked for.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { lay, open, unpack, type Kept, type KeptOperation, type PlatformFile } from "./store.ts";
import type { Facts } from "./facts.ts";
import { Names, Search, searchTable, type Filter, type Hit, type Product, type Table } from "./search.ts";
import { countsOf } from "../runtime/money.ts";
import type { Counts, Effect, Operation, Platform, OwnField, PlatformEvent, Shape, Source } from "./types.ts";
import { absentFrom, absentIn, type Absent } from "./absent.ts";
import { hitsText, operationText, partText } from "./text.ts";
import { singular, stem, words } from "./words.ts";
export type { Filter, Hit, Product } from "./search.ts";
export { ownField } from "./own.ts";
export { absentText, type Absent } from "./absent.ts";
export type * from "./types.ts";
export type { Facts } from "./facts.ts";

export interface Related {
  /** What the call needs, e.g. "path.InvoiceID" or "body.Contact". */
  needs: string;
  required: boolean;
  /** The read that finds it. */
  id: string;
  title: string;
}
export interface Summary { id: string; name: string; operations: number; effects: Record<Effect, number>; sha256: string; sources: { id: string; name: string; operations: number; skipped: number; redistribute: boolean; /** A copy others keep, last changed then. */ copied?: string }[] }

interface Loaded { file: PlatformFile; byId: Map<string, KeptOperation>; byAlias: Map<string, KeptOperation | null>; loose: Map<string, KeptOperation | null> }

/** How deep `get` lays a shape out before it says there is more. */
const DEEP = 4;

const loosely = (id: string) => words(id).map(singular).join(" ");

/** Part of the catalogue is not on this machine. The message says what, and the command that gets it. */
export class CatalogueMissing extends Error {
  constructor(name: string) {
    super(/^(platforms|sources)\.json$/.test(name)
      ? `This copy of Patchbay is not complete: catalogue/${name} is missing. It is ${name === "platforms.json" ? "the list of platforms" : "the list of where each description is published"}, which the catalogue is built from, so no command here can make it. Copy it from a complete copy of Patchbay, then build with: npm run pull -- --all, and then: npm run compile`
      : `The catalogue has not been built on this machine (catalogue/${name} is missing). Build it with: npm run pull -- --all, and then: npm run compile. For a few platforms only, end both with: -- --only xero,slack`);
    this.name = "CatalogueMissing";
  }
}

export class Catalogue {
  #dir: string;
  #loaded = new Map<string, Loaded | undefined>();
  #platforms: Platform[] | undefined; #sources: Source[] | undefined;
  #index: { operations: number; effects: Record<Effect, number>; platforms: Summary[] } | undefined;
  #search: Search | undefined;

  #facts = new Map<string, Facts | undefined>();
  #mine: boolean;

  /** `local: false` leaves out what was made on this machine: the vendors' own words and your own files. */
  constructor(dir = join(import.meta.dirname, "../../catalogue"), options: { local?: boolean } = {}) { this.#dir = dir; this.#mine = options.local !== false; }
  #json<T>(name: string): T {
    const at = join(this.#dir, name);
    if (!existsSync(at)) throw new CatalogueMissing(name);
    return JSON.parse(readFileSync(at, "utf8")) as T;
  }

  /** The shared ones, and those you added yourself (tools/own.ts). */
  platforms(): Platform[] {
    if (this.#platforms) return this.#platforms;
    const shared = this.#json<Platform[]>("platforms.json"), at = join(this.#dir, "../own/platforms.json");
    const own = this.#mine && existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as Platform[]).filter((o) => !shared.some((p) => p.id === o.id)) : [];
    return (this.#platforms = own.length ? [...shared, ...own] : shared);
  }
  platform(id: string): Platform | undefined { return this.platforms().find((p) => p.id === id); }
  sources(): Source[] { return (this.#sources ??= this.#json<Source[]>("sources.json")); }
  /** Counts for every platform that has been compiled. */
  index() { return (this.#index ??= this.#json<{ operations: number; effects: Record<Effect, number>; platforms: Summary[] }>("index.json")); }

  /** One platform's line in it. Undefined before `npm run compile`. */
  summary(id: string): Summary | undefined { return existsSync(join(this.#dir, "index.json")) ? this.index().platforms.find((p) => p.id === id) : undefined; }

  /** Yours if it was made beside the shared file that is here now, otherwise the shared one. */
  #file(id: string): { file: PlatformFile; local: boolean } | undefined {
    const shared = join(this.#dir, "data", `${id}.json.gz`), mine = join(this.#dir, "local", `${id}.json.gz`);
    if (!/^[a-z\d-]+$/.test(id)) return;
    const bytes = existsSync(shared) ? readFileSync(shared) : undefined;
    if (this.#mine && existsSync(mine)) {
      const file = unpack<PlatformFile>(readFileSync(mine));
      if (file.beside === (bytes ? createHash("sha256").update(bytes).digest("hex") : "")) return { file, local: true };
    }
    return bytes && { file: unpack<PlatformFile>(bytes), local: false };
  }
  #load(id: string): Loaded | undefined {
    if (this.#loaded.has(id)) return this.#loaded.get(id);
    const file = this.#file(id)?.file;
    let out: Loaded | undefined;
    if (file) {
      const byId = new Map(file.operations.map((o) => [o.id, o]));
      const byAlias = new Map<string, KeptOperation | null>(), loose = new Map<string, KeptOperation | null>();
      const put = (map: Map<string, KeptOperation | null>, key: string, o: KeptOperation) => map.set(key, map.has(key) && map.get(key) !== o ? null : o);
      for (const o of file.operations) {
        if (o.alias) put(byAlias, o.alias, o);
        put(loose, loosely(o.id), o);
        // "xero.invoices.create" will do where only one API has it.
        const parts = o.id.split(".");
        if (parts.length > 3) put(loose, loosely([parts[0], ...parts.slice(2)].join(".")), o);
      }
      out = { file, byId, byAlias, loose };
    }
    this.#loaded.set(id, out);
    return out;
  }

  /** What a first try gets wrong on this platform, gathered from the vendor's pages. Undefined where nobody has yet. */
  facts(platform: string): Facts | undefined {
    if (!this.#facts.has(platform)) { const at = join(this.#dir, "facts", `${platform}.json`); this.#facts.set(platform, /^[a-z\d-]+$/.test(platform) && existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) as Facts : undefined); }
    return this.#facts.get(platform);
  }

  #counts: Record<string, Counts> | undefined;
  /** How a platform counts its money: from catalogue/money.json (tools/money.ts), and one of your own from its calls. */
  #money(platform: string): Counts | undefined {
    const at = join(this.#dir, "money.json"), all = (this.#counts ??= existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) as Record<string, Counts> : {});
    if (!Object.hasOwn(all, platform)) { all[platform] = {}; all[platform] = countsOf((this.#load(platform)?.file.operations ?? []).map((o) => this.get(o.id)!)); }
    const page = this.facts(platform)?.money, key = `page/${platform}`;
    if (page) return (all[key] ??= { ...all[platform], integer: page.unit, ...(page.places ? { places: page.places } : {}) });
    return Object.keys(all[platform]!).length ? all[platform] : undefined;
  }

  #own: Record<string, OwnField[]> | undefined;
  /** How this platform names the fields its customers add. */
  ownFields(platform: string): OwnField[] {
    const at = join(this.#dir, "own-fields.json");
    this.#own ??= existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) as Record<string, OwnField[]> : {};
    return Object.hasOwn(this.#own, platform) ? this.#own[platform]! : [];
  }

  #absent: Absent[] | undefined;
  /** Platforms a sentence names whose calls are not here, each with why and what a person can do instead. */
  absent(sentence: string): Absent[] {
    if (!this.#absent) {
      const at = join(this.#dir, "missing.json");
      this.#absent = existsSync(at) ? absentFrom(JSON.parse(readFileSync(at, "utf8"))) : [];
    }
    return absentIn(sentence, this.#absent, this.platforms().filter((p) => this.summary(p.id)?.operations).map((p) => p.name));
  }

  #find(id: string): { platform: Loaded; operation: KeptOperation } | undefined {
    const name = id.split(".")[0]!;
    const platform = this.#load(name);
    if (!platform) return;
    const operation = platform.byId.get(id) ?? platform.byAlias.get(id) ?? platform.byAlias.get(id.slice(name.length + 1)) ?? platform.loose.get(loosely(id)) ?? undefined;
    return operation && { platform, operation };
  }

  /** All calls of one platform, without their shapes laid out. */
  operations(platform: string): Omit<Operation, "body" | "result">[] { return this.#load(platform)?.file.operations.map(({ body: _, result: __, ...o }) => o) ?? []; }

  /** What the platform tells about by itself, where its description says. Empty: none known, not none there are. */
  events(platform: string): PlatformEvent[] { return this.#load(platform)?.file.events ?? []; }

  /** The nearest calls to an id that is not there. */
  near(id: string, limit = 5): string[] {
    const [name, ...rest] = id.split(".");
    if (!this.#load(name!)) return this.platforms().filter((p) => p.id.includes(name!) || name!.includes(p.id)).map((p) => p.id).slice(0, limit);
    const action = rest.at(-1) ?? "";
    return this.find([action, ...rest.slice(0, -1).reverse()].join(" ").replace(/[-_]/g, " "), { platforms: [name!], limit }).map((h) => h.id);
  }

  find(ask: string, filter: Filter = {}): Hit[] {
    const search = this.#searcher(), old = this.#older;
    // A platform only this machine has is looked for in the table that knows it, though that was made beside shared data of an earlier day.
    if (old && (filter.platforms ?? this.named(ask).map((n) => n.platform)).some((p) => old.only.has(p))) return old.search.find(ask, filter);
    return search.find(ask, filter);
  }
  #older: { search: Search; only: Set<string> } | undefined;
  #searcher(): Search {
    if (this.#search) return this.#search;
    const at = join(this.#dir, "search.json.gz"), own = join(this.#dir, "local/search.json.gz");
    const bytes = existsSync(at) ? readFileSync(at) : undefined;
    // Tables are made by `npm run compile` and never here: over every platform that takes minutes.
    const shared = bytes && unpack<Table>(bytes);
    if (this.#mine && existsSync(own)) {
      const table = unpack<Table>(readFileSync(own));
      if (table.beside === (bytes ? createHash("sha256").update(bytes).digest("hex") : "")) return (this.#search = new Search(table, this.#names()));
      const only = new Set(table.platforms.filter((p) => !shared?.platforms.includes(p)));
      if (only.size) this.#older = { search: new Search(table, this.#names()), only };
    }
    return (this.#search = new Search(shared ?? searchTable([]), this.#names()));
  }
  #known: Names | undefined; #products: Product[] | undefined;
  #names(): Names { return (this.#known ??= new Names(this.products())); }
  /** Every name a platform or a part of one goes by: its own, its id, and those in catalogue/names.json. */
  products(): Product[] {
    if (this.#products) return this.#products;
    const more = existsSync(join(this.#dir, "names.json")) ? this.#json<Record<string, Omit<Product, "platform">[]>>("names.json") : {};
    return (this.#products = this.platforms().flatMap((p) => {
      const known = more[p.id] ?? [], whole = known.find((n) => !n.in);
      const own = { platform: p.id, name: whole?.name ?? p.name, says: [...new Set([p.name, p.id, p.name.replace(/[^\p{L}\p{N}]+/gu, ""), ...(whole?.says ?? [])])] };
      return [own, ...known.filter((n) => n !== whole).map((n) => ({ platform: p.id, ...n }))];
    }));
  }
  /** The products a sentence names, in the order they stand, each by its own name: "an Outlook email" is Outlook, part of microsoft-graph. */
  named(sentence: string): { platform: string; name: string; in?: string[] }[] {
    const out = new Map<string, { platform: string; name: string; in?: string[] }>();
    for (const { product: p } of this.#names().find(words(sentence), sentence)) if (!out.has(`${p.platform} ${p.name}`)) out.set(`${p.platform} ${p.name}`, { platform: p.platform, name: p.name, ...(p.in ? { in: p.in } : {}) });
    return [...out.values()];
  }

  /** One call in full; or, with a path such as "body.lines", what is in that part of it. */
  get(id: string): Operation | undefined;
  get(id: string, part: string): Shape | undefined;
  get(id: string, part?: string): Operation | Shape | undefined {
    const found = this.#find(id);
    if (!found) return;
    const { operation: o, platform: { file: { shapes } } } = found;
    if (part !== undefined) { const at = this.#part(o, part, shapes); return at && lay(at.shape, shapes, DEEP, at.sending); }
    const { body, result, ...rest } = o, money = this.#money(id.split(".")[0]!), own = body ? this.ownFields(id.split(".")[0]!) : [];
    return { ...rest, ...(money ? { money } : {}), ...(own.length ? { own } : {}), ...(body ? { body: lay(body, shapes, DEEP, true) } : {}), ...(result ? { result: lay(result, shapes, DEEP) } : {}) };
  }

  /** One call, or a part of one, as plain text with its rules and where its ids come from. For a model, and for `patchbay show`. */
  text(id: string, part?: string): string {
    const o = this.get(id);
    if (!o) { const near = this.near(id); return `There is no call "${id}".${near.length ? ` Nearest: ${near.join(", ")}` : ""}`; }
    if (part !== undefined) { const s = this.get(o.id, part); return s ? partText(o.id, part, s) : `${o.id} has no part "${part}".`; }
    const platform = o.id.split(".")[0]!;
    const from = this.summary(platform)?.sources ?? [], old = from.length && from.every((s) => s.copied) ? from.map((s) => s.copied!).sort()[0] : undefined;
    return operationText(o, this.platform(platform), this.related(o.id), this.facts(platform), old);
  }

  #part(o: KeptOperation, part: string, shapes: Kept[]): { shape: Kept; sending: boolean | "inside" } | undefined {
    const [top, ...names] = part.split(".");
    let at = top === "body" ? o.body : top === "result" ? o.result : undefined;
    const through = (s: Kept | undefined) => { let x = s && open(s, shapes); while (x?.items) x = open(x.items, shapes); return x; };
    for (let i = 0; i < names.length && at; i++) {
      const here = through(at);
      // Field names may hold dots themselves.
      let next: Kept | undefined;
      for (let n = names.length; n > i && !next; n--) { const key = names.slice(i, n).join("."); if (here?.fields && Object.hasOwn(here.fields, key)) { next = here.fields[key]; i = n - 1; } }
      at = next ?? here?.other;
    }
    return at && { shape: at, sending: top === "body" && (names.length > (Object.keys((o.body && open(o.body, shapes).fields) ?? {}).length === 1 ? 1 : 0) ? "inside" : true) };
  }

  /** The reads that find the ids a call needs, most needed first. */
  related(id: string): Related[] {
    const found = this.#find(id);
    if (!found) return [];
    const { operation: o, platform: { file } } = found;
    const wants: { needs: string; required: boolean; thing: string; deep: number }[] = [];
    // A blank in a path belongs to the word before it: /invoices/{id}.
    const steps = o.call.path.split("/"), fixed = new Set(this.platform(o.id.split(".")[0]!)?.blanks.map((b) => b.name));
    steps.forEach((step, i) => {
      const blank = /\{\+?([^{}]+)\}/.exec(step)?.[1];
      // What belongs to the customer's address is told once, not looked up.
      if (!blank || fixed.has(blank)) return;
      const inside = /^([\w.-]+)\(/.exec(step)?.[1];
      const before = inside ?? steps.slice(0, i).reverse().find((s) => s && !s.includes("{") && !/^v?\d/.test(s));
      wants.push({ needs: `path.${blank}`, required: true, thing: bareName(blank) || before || "", deep: 0 });
      if (before && bareName(blank)) wants.push({ needs: `path.${blank}`, required: true, thing: before, deep: 0 });
    });
    const own = key(o.record);
    const walk = (s: Kept | undefined, at: string, sure: boolean, deep: number) => {
      const here = s && open(s, file.shapes);
      for (const [name, field] of Object.entries(here?.fields ?? {})) {
        const f = open(field, file.shapes);
        // Of an object that is sent, an id is what it points with, marked read-only or not.
        if (f.readOnly && !(deep && /^(id|uuid)$/i.test(name))) continue;
        const need = sure && !!here!.required?.includes(name);
        const inner = f.items ? open(f.items, file.shapes) : f;
        const mine = key(bareName(name)) === own;
        const names = Object.keys(inner.fields ?? {});
        if (!inner.fields && POINTS.test(name)) { if (bareName(name) && !mine) wants.push({ needs: `${at}.${name}`, required: need, thing: bareName(name), deep }); }
        // An object that holds an id of its own, or little else, stands for a record elsewhere. No need to look inside it as well.
        else if (names.some((k) => /^(id|uuid|value)$/i.test(k) || key(bareName(k)) === key(name) && POINTS.test(k)) && !mine) wants.push({ needs: `${at}.${name}`, required: need, thing: name, deep });
        else if (inner.fields && deep < 2) walk(inner, `${at}.${name}`, need, deep + 1);
      }
    };
    if (o.effect !== "read") walk(o.body, "body", true, 0);
    for (const p of o.params) if (p.in !== "path" && p.required && /id$/i.test(p.name) && bareName(p.name)) wants.push({ needs: `${p.in}.${p.name}`, required: true, thing: bareName(p.name), deep: 0 });

    const reads = file.operations.filter((r) => r.effect === "read" && r.id !== o.id && !r.deprecated && /^(list|search|find|query|get)(-|$)/.test(r.id.split(".").at(-1)!) && !(/^get/.test(r.id.split(".").at(-1)!) && r.params.some((p) => p.in === "path" && p.required && !fixed.has(p.name))));
    const byThing = new Map<string, KeptOperation[]>();
    for (const r of reads) { const k = key(r.record); let list = byThing.get(k); if (!list) byThing.set(k, (list = [])); list.push(r); }
    const cost = (r: KeptOperation) => { const action = r.id.split(".").at(-1)!; return (r.source === o.source ? 0 : 3) + (/^(list|search|find|query)$/.test(action) ? 0 : /^(list|search|find|query)/.test(action) ? 2 : 6) + r.params.filter((p) => p.required).length * 2 + r.id.split(".").length * 0.5; };
    const out: Related[] = [], done = new Set<string>();
    for (const want of wants.sort((a, b) => Number(b.required) - Number(a.required) || a.deep - b.deep)) {
      if (done.has(want.needs) || out.length >= 12) continue;
      const w = words(want.thing).map(singular);
      let best: KeptOperation | undefined;
      for (let i = 0; i < w.length && !best; i++) best = (byThing.get(w.slice(i).map(stem).join(" ")) ?? []).slice().sort((a, b) => cost(a) - cost(b) || (a.id < b.id ? -1 : 1))[0];
      if (!best) continue;
      done.add(want.needs);
      out.push({ needs: want.needs, required: want.required, id: best.id, title: best.title });
    }
    return out;
  }
}
/** Names that point at another record: customerId, account_id, AccountCode, manager_ref. */
const POINTS = /(^id|[a-z\d]I[Dd]s?|[_-]ids?|[Rr]ef|[Gg]uid|[Uu]uid|[a-z]Code|_code)$/;
const key = (record: string) => words(record).map(stem).join(" ");
/** "invoicesUniqID" to "invoices", "supplier_id" to "supplier", "id" to "". */
const bareName = (name: string) => words(name.replace(/ID/g, "Id")).filter((w) => !/^(id|ids|uniq|unique|uuid|guid|sys|ref|key|identifier|sid|gid|or|slug|number|code|new|merged|to)$/.test(w)).join(" ");

const shared = new Catalogue();
export const platforms = () => shared.platforms();
export const platform = (id: string) => shared.platform(id);
export const sources = () => shared.sources();
export const events = (platform: string) => shared.events(platform);
export const index = () => shared.index();
export const operations = (platform: string) => shared.operations(platform);
export const find = (ask: string, filter?: Filter) => shared.find(ask, filter);
export const facts = (platform: string) => shared.facts(platform);
export const named = (sentence: string) => shared.named(sentence);
export const products = () => shared.products();
export const near = (id: string, limit?: number) => shared.near(id, limit);
export const related = (id: string) => shared.related(id);
export function get(id: string): Operation | undefined;
export function get(id: string, part: string): Shape | undefined;
export function get(id: string, part?: string): Operation | Shape | undefined { return part === undefined ? shared.get(id) : shared.get(id, part); }
export const text = (id: string, part?: string) => shared.text(id, part);
export { hitsText, operationText, partText };
