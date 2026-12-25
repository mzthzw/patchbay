// Turns the pulled descriptions into the catalogue.
//   npm run compile                      every platform whose files are here
//   npm run compile -- --only xero,slack
//
// catalogue/data/<platform>.json.gz    shared facts, committed. The same input gives the same bytes.
// catalogue/local/<platform>.json.gz   yours: the vendor's words where they may not be shipped, and your files in own/<platform>/.
// catalogue/index.json, skipped.json, search.json.gz
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { BOTH } from "../src/catalogue/scopes.ts";
import { effectOf } from "./effect.ts";
import { eventsOf } from "./events.ts";
import { idOf, name, settle, titleOf, vendorTitle, type Entry } from "./name.ts";
import { records, type Known } from "./record.ts";
import { leastFirst } from "./scopes.ts";
import { CATALOGUE, held, OWN, ownPlatforms, platforms, RAW, rawFiles, sources } from "./raw.ts";
import { read, sniff } from "./read/index.ts";
import { TRYING, type Draft, type Fault, type Files, type Reading, type Stored } from "./read/kit.ts";
import { pack, unpack, type Kept, type KeptOperation, type PlatformFile } from "../src/catalogue/store.ts";
import { searchTable, withPlatform, type Table } from "../src/catalogue/search.ts";
import { hasBlank } from "../src/catalogue/names.ts";
import type { Effect, Param, PlatformEvent, Platform, Source } from "../src/catalogue/types.ts";
import { kebab, stem, words as wordsOf } from "../src/catalogue/words.ts";
import { Catalogue } from "../src/catalogue/index.ts";
import { factFaults, faultsIn, mustFaults, type Must } from "./faults.ts";

export const EFFECTS: Effect[] = ["read", "create", "change", "delete", "send", "money", "access"];
/** Files over this many bytes are read in a child process, one at a time. */
const LARGE = 20_000_000;
const CHILD_MB = 7000;

const sha = (b: string | Uint8Array) => createHash("sha256").update(b).digest("hex");
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const readers = new Map<string, string>();
/** Hash of the code that reads this kind, so that a kept reading is not used after its reader has changed. */
function readerHash({ kind, platform }: Source): string {
  const which = `${platform} ${kind}`;
  let out = readers.get(which);
  if (!out) {
    const dir = join(import.meta.dirname, "read"), own = kind === "swagger" ? "openapi" : kind;
    const files = readdirSync(dir).filter((f) => ["kit.ts", "shape.ts", "xml.ts", `${own}.ts`, `${platform}.ts`].includes(f)).sort();
    readers.set(which, (out = sha(files.map((f) => readFileSync(join(dir, f), "utf8")).join("") + ["../src/catalogue/words.ts", "scopes.ts"].map((f) => readFileSync(join(import.meta.dirname, f), "utf8")).join(""))));
  }
  return out;
}

export function reading(source: Source): Reading {
  const list = held(source.id)!;
  const size = Math.max(...(list.mains ?? [list.main]).map((m) => statSync(join(RAW, source.id, list.files[m]!)).size));
  if (size < LARGE) return read(rawFiles(source.id), source);
  const dir = join(RAW, ".read");
  mkdirSync(dir, { recursive: true });
  const key = sha(readerHash(source) + JSON.stringify([source.base, source.root, source.also]) + source.id + source.kind + (source.pulled?.sha256 ?? size)).slice(0, 16);
  const out = join(dir, `${source.id}.${key}.json`);
  if (!existsSync(out)) {
    for (const f of readdirSync(dir)) if (f.startsWith(source.id + ".")) rmSync(join(dir, f));
    const given = join(dir, `${source.id}.source.json`);
    writeFileSync(given, JSON.stringify(source));
    const run = spawnSync(process.execPath, [`--max-old-space-size=${CHILD_MB}`, join(import.meta.dirname, "read/child.ts"), given, out], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" });
    if (run.status !== 0) throw new Error(`reading failed: ${(run.stderr || run.signal || "").trim().split("\n").filter((l) => /Error|memory/.test(l)).slice(0, 2).join(" ").slice(0, 300)}`);
  }
  return JSON.parse(readFileSync(out, "utf8"));
}

/** Words vendors put where the customer's own part of an address goes, and hosts nobody has. */
const PART = "sub[-_]?domain|domain|company|tenant|instance|store|shop|site|org|organi[sz]ation|workspace|server|host|customer|account|team|client";
const FOR_SHOW = new RegExp(`^(your[-_]?(own[-_]?)?|my[-_]?(?!account|team|client|host))(${PART})([-_]?(name|id|here))?$|^your[-_][-\\w]+$|^(acme|contoso|x{3,})$`, "i");
/** These only at the front: "https://instance.service-now.com", but not "https://api.domain.com.au". */
const FOR_SHOW_FIRST = /^(sub[-_]?domain|domain|company|tenant|instance|customer|organi[sz]ation)([-_]?(name|id|here))?$/i;
const NOWHERE = /^(https?:\/\/)?([\w.-]+\.)?(example\.(com|org|net|io)|localhost|127\.0\.0\.1|0\.0\.0\.0|swagger\.io|[\w-]+\.(local|internal|test|invalid|example))(:\d+)?$/i;
/** An address with blanks where the description has made-up ones: "https://your-domain.atlassian.net" is "https://{domain}.atlassian.net". Undefined where it is nobody's address. */
export function realOrigin(origin: string, platform: Platform): string | undefined {
  const m = /^([a-z][a-z\d+.-]*:\/\/)?(.*)$/i.exec(origin.replace(/\$?\{\{?([^{}]+)\}\}?/g, "{$1}").replace(/<([^<>]+)>|\[([^[\]]+)\]/g, (_, a, b) => `{${a ?? b}}`))!;
  if (NOWHERE.test(m[2]!)) return;
  // Inside a blank nothing is split or changed. "psrc-00000.region.provider.confluent.cloud" has three.
  const parts = m[2]!.replace(/(^|\.)([a-z]+)-0{4,}(?=\.)/g, "$1{$2}").replace(/\.(region|provider)(?=\.)/g, ".{$1}").match(/\{[^{}]*\}|[^.{}]+|\./g) ?? [];
  let out = (m[1] ?? "https://") + parts.map((p, i) => (p === "." || p.startsWith("{") ? p : parts.length > 1 && (FOR_SHOW.test(p) || (!i && parts.length > 3 && FOR_SHOW_FIRST.test(p))) ? `{${kebab(p.replace(/^(your|my|the)[-_]?/i, "")).replace(/-/g, "_")}}` : p)).join("");
  const blank = [...out.matchAll(/\{([^{}]+)\}/g)].map((b) => b[1]!);
  // An address that is one blank says only what the platform's own does, unless it is named for a server the customer runs.
  if (blank.length === 1 && !/web-?server|gateway|appliance/i.test(blank[0]!) && /^[a-z]+:\/\/\{[^{}]+\}(:\d+)?$/i.test(out)) return;
  if (blank.length === 1 && platform.blanks.length === 1 && !/^[a-z]+:\/\/\{[^{}]+\}(?=[:/]|$)/i.test(platform.host) && !platform.blanks.some((b) => b.name === blank[0])) out = out.replace(/\{[^{}]+\}/, `{${platform.blanks[0]!.name}}`);
  return out;
}

/** "https://api.staging.acorn.com" where the platform is at "https://api.acorn.com": the description names the place to try things, the platform's own address is the one in use. */
function forTrying(origin: string, home: string): boolean {
  const labels = (s: string) => s.replace(/^[a-z]+:\/\//i, "").replace(/[:/].*$/, "").toLowerCase().split(".");
  const at = labels(origin), live = labels(home), own = live.slice(live.at(-1)!.length === 2 && live.at(-2)!.length <= 3 ? -3 : -2), front = at.slice(0, -own.length).join(".");
  if (at.slice(-own.length).join(".") !== own.join(".") || !TRYING.test(front) || TRYING.test(live.slice(0, -own.length).join("."))) return false;
  const left = front.replace(new RegExp(TRYING.source, "gi"), "$1").replace(/[.-]+$|^[.-]+/g, "");
  return !left || left === live.slice(0, -own.length).join(".");
}

const shapeOfHost = (s: string) => s.toLowerCase().replace(/\{[^}]*\}/g, "{}").replace(/\/+$/, "");
/** Parts of an address that are the customer's to say, whatever the vendor puts there as an example. */
const THEIRS = new RegExp(`(^|[-_])(${PART}|region|zone|data-?cent(er|re)|cluster|project|${PART.split("|").filter((p) => p.length > 3).join("|")})([-_]?(name|id|here))?$`, "i");
const NOWHERE_IN = /(^|\.)example\./i, OF_THEIR_OWN = /(^|[-_ ])(url|uri|ip-address)$/i;
/** Blanks by names that can be written in an address, in the path and among the parameters alike. */
function readable(d: Draft): Draft {
  const odd = [...new Set(hasBlank(d.path))].filter((n) => /[^\w.+$-]/.test(n) && !/^[+?]/.test(n));
  if (!odd.length) return d;
  const to = (n: string) => (odd.includes(n) ? n.trim().replace(/[^\w.$-]+/g, "_").replace(/^_+|_+$/g, "") || n : n);
  return { ...d, path: d.path.replace(/\{([^{}]+)\}/g, (_, n: string) => `{${to(n)}}`), params: d.params.map((p) => (p.in === "path" ? { ...p, name: to(p.name) } : p)) };
}
/** The server's address with what never changes filled in: "{protocol}://{host}:{port}/{basePath}" is "https://{host}:8080/api/v1". */
export function filled(d: Draft, platform: Platform): string {
  const own = platform.id.split("-")[0]!;
  return (d.server ?? "").replace(/<([^<>/]+)>/g, "{$1}").replace(/\{(\w[\w-]*)\}/g, (all, name: string) => {
    if (platform.blanks.some((b) => b.name === name)) return all;
    // Some give a whole address where only the host belongs.
    const value = d.usual?.[name]?.value?.replace(/^https?:\/\/(?=[^/]+$)/, "");
    if (value && NOWHERE_IN.test(value)) return all;
    if (/^(protocol|scheme|schema)$/i.test(name)) return /^https?$/.test(value ?? "") && value === "https" ? value : "https";
    if (value === undefined || /\s|^(unknown|example|demo|test|localhost)|^[\da-f-]{16,}$/i.test(value) || kebab(value) === kebab(name) || /^(your|my)[-_]/i.test(name)) return all;
    return THEIRS.test(name) && !value.includes(own) ? all : value;
  }).replace(/:\{port\}/i, "");
}
/** Server and path as one path on the platform's host, or on another base where it differs. */
export function place(d: Draft, source: Source, platform: Platform): { path: string; base?: string } {
  // GraphQL has one address for everything, just as the vendor's page writes it: some end in "/", most do not.
  const whole = d.protocol === "graphql" && !d.path && source.base ? /^([a-z]+:\/\/[^/]+)(.*)$/i.exec(source.base) : undefined;
  if (whole) return { path: whole[2]!, ...(shapeOfHost(whole[1]!) === shapeOfHost(platform.host) ? {} : { base: whole[1]! }) };
  const server = (source.base ?? filled(d, platform)).replace(/\/+$/, "");
  const m = /^([a-z][a-z\d+.-]*:\/\/[^/]*|\$?\{[^/]+?\}(?=\/|$))?(.*)$/i.exec(server)!;
  const prefix = m[2] ?? "", named = m[1] && !/^\$?\{[^/]+\}$/.test(m[1]) ? realOrigin(m[1], platform) : undefined, origin = named && forTrying(named, platform.host) ? undefined : named;
  // An address the customer runs, or a machine of theirs.
  if (/^\{[^{}]+\}$/.test(server) && OF_THEIR_OWN.test(server.slice(1, -1))) return { path: d.path, base: `https://${server}` };
  let path = prefix && !/^https?:/.test(prefix) ? (prefix.startsWith("/") ? prefix : "/" + prefix) + (d.path === "/" ? "" : d.path) : d.path;
  if (path && !path.startsWith("/")) path = "/" + path;
  // The version said by the server and once more by the path.
  path = path.replace(/\/{2,}/g, "/").replace(/\/(v\d[\w.]*)\/\1(?=\/|$)/, "/$1") || "/";
  // The platform's host may go on into a path: https://slack.com/api.
  const host = /^([a-z]+:\/\/[^/]+)(\/.*?)?\/?$/i.exec(platform.host), start = host?.[2] ?? "";
  const same = !origin || shapeOfHost(origin) === shapeOfHost(host?.[1] ?? platform.host);
  if (same && start) { if (path === start || path.startsWith(start + "/")) return { path: path.slice(start.length) }; if (m[1]) return { path, base: host![1]! }; }
  return same ? { path } : { path, base: origin! };
}

const move = (s: Kept, to: (n: number) => number): Kept => ({
  ...s, ...(s.ref === undefined ? {} : { ref: to(s.ref) }), ...(s.fields ? { fields: Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, move(v, to)])) } : {}),
  ...(s.items ? { items: move(s.items, to) } : {}), ...(s.other ? { other: move(s.other, to) } : {}),
});
const moveAll = (operations: KeptOperation[], to: (n: number) => number) => { for (const o of operations) { if (o.body) o.body = move(o.body, to); if (o.result) o.result = move(o.result, to); } };
const pointers = (s: Kept, out: number[] = []): number[] => { if (s.ref !== undefined) out.push(s.ref); for (const f of Object.values(s.fields ?? {})) pointers(f, out); if (s.items) pointers(s.items, out); if (s.other) pointers(s.other, out); return out; };

/** Keeps one of the shapes that say the same, leaves out those nothing uses, and numbers the rest as they are first met. */
export function fold(shapes: Kept[], operations: KeptOperation[]): Kept[] {
  const to = shapes.map((_, i) => i), users: Set<number>[] = shapes.map(() => new Set()), text = new Map<string, number>(), now = [...shapes];
  shapes.forEach((s, i) => { for (const r of pointers(s)) users[r]!.add(i); });
  let todo = shapes.map((_, i) => i);
  while (todo.length) {
    const again = new Set<number>();
    for (const i of todo) {
      if (to[i] !== i) continue;
      const key = JSON.stringify(now[i]), had = text.get(key);
      if (had === undefined || had === i || to[had] !== had) { text.set(key, i); continue; }
      const [keep, drop] = had < i ? [had, i] : [i, had];
      to[drop] = keep;
      text.set(key, keep);
      for (const u of users[drop]!) { if (to[u] === u) again.add(u); users[keep]!.add(u); }
    }
    for (const u of again) now[u] = move(now[u]!, (n) => { while (to[n] !== n) n = to[n]!; return n; });
    todo = [...again].sort((a, b) => a - b);
  }
  const end = (n: number) => { while (to[n] !== n) n = to[n]!; return n; };
  const place = new Map<number, number>(), order: number[] = [];
  const meet = (list: number[]) => { const next = list.map(end).filter((n) => !place.has(n) && place.set(n, place.size)); for (const n of next) order.push(n); };
  for (const o of operations) { if (o.body) meet(pointers(o.body)); if (o.result) meet(pointers(o.result)); }
  for (let i = 0; i < order.length; i++) meet(pointers(now[order[i]!]!));
  const number = (n: number) => place.get(end(n))!;
  moveAll(operations, number);
  return order.map((n) => move(now[n]!, number));
}

/** How many calls have their rights stated, and how many a record the vendor names somewhere else than in the path. */
export interface Stated { scopes: number; kinds: number; words: number; records: number }
interface Made { stated: Stated; events: PlatformEvent[]; operations: KeptOperation[]; shapes: Kept[]; per: Map<string, number>; skipped: Map<string, Fault[]>; clashes: { shared: number; numbered: number } }

/** Whether a note only says the title again: "Creates an invoice" under "Create an invoice". */
const sameWords = (a: string, b: string) => { const f = (s: string) => wordsOf(s).map(stem).join(" "); return a.length < b.length * 1.4 + 12 && f(a) === f(b); };

let renewals: Record<string, { now: [path: string, was: string, now: string][] }> | undefined;
/** Rights a vendor has split since, and that its description does not know yet (catalogue/rights.json). The new ones come first; the old stay, for those who have them. */
function renewed(source: string, path: string, scopes: string[] | undefined): string[] | undefined {
  renewals ??= existsSync(join(CATALOGUE, "rights.json")) ? JSON.parse(readFileSync(join(CATALOGUE, "rights.json"), "utf8")) as NonNullable<typeof renewals> : {};
  const rule = scopes && renewals[source]?.now.find(([at]) => new RegExp(at).test(path));
  if (!rule) return scopes;
  const fresh = scopes.flatMap((s) => { const all = s.split(BOTH).map((p) => (p === rule[1] || p === `${rule[1]}.read` ? p.replace(rule[1], rule[2]) : p)).join(BOTH); return all === s ? [] : [all]; });
  return [...fresh, ...scopes];
}

/** Drops every word of the vendor's from a shape. */
function bare(s: Stored): Stored {
  const { note: _, fields, items, other, ...rest } = s;
  return { ...rest, ...(fields ? { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, bare(v)])) } : {}), ...(items ? { items: bare(items) } : {}), ...(other ? { other: bare(other) } : {}) };
}

/** Readings of one platform put together: named, marked, and with every shape kept once. */
export function make(platform: Platform, list: { source: Source; reading: Reading }[], words: "shippable" | "all", taken: Iterable<string> = []): Made {
  const entries: (Entry & { source: Source })[] = [];
  const skipped = new Map<string, Fault[]>(), per = new Map<string, number>(), first = new Map<string, string>();
  for (const { source, reading: r } of list) {
    const left = [...r.skipped];
    skipped.set(source.id, left);
    const methods = new Map<string, Set<string>>();
    const all = r.operations.map(readable).filter((d) => {
      const why = /\{[^{}]*callback[^{}]*\}/i.test(d.server ?? "") ? "the vendor calls this one at an address of yours" : /[^/]>\/|\s/.test(d.path) ? "its address is broken in the vendor's file" : "";
      if (why) left.push({ where: `${d.method} ${d.path}`, why });
      return !why;
    });
    for (const d of all) methods.set(d.path, (methods.get(d.path) ?? new Set()).add(d.method));
    let kept = 0;
    // Some vendors describe one call in several files of the same API. Where one file has several calls on one address
    // (a query for each object), the address does not say which call it is.
    const key = (draft: Draft) => `${source.api ?? source.id} ${draft.method} ${shapeOfHost(source.base ?? draft.server ?? "")}${draft.path.replace(/\{[^{}]*\}/g, "{}")} ${draft.protocol === "rest" ? "" : `${draft.action ?? ""} ${draft.name}`}`;
    const often = new Map<string, number>();
    for (const draft of all) often.set(key(draft), (often.get(key(draft)) ?? 0) + 1);
    for (const draft of all) {
      const same = key(draft), had = first.get(same);
      if (had && had !== source.id && often.get(same) === 1) { left.push({ where: `${draft.method} ${draft.path}`, why: `the same call is in ${had}` }); continue; }
      first.set(same, source.id);
      kept++;
      const named = name(draft, source, methods.get(draft.path)!); entries.push({ draft, named, id: idOf(named, source), source });
    }
    per.set(source.id, kept);
  }
  const clashes = settle(entries, taken);
  entries.sort((a, b) => byText(a.id, b.id));

  // Shapes: kept once by what they say. A shape used by name is numbered when first met; an unnamed one that comes up again is shared too.
  const shapes: Kept[] = [];
  const named = new Map<string, number>(), same = new Map<string, number>();
  const from = new Map(list.map((l) => [l.source.id, l]));
  const count = new Map<string, number>();
  const weigh = (s: Stored) => { if (s.ref !== undefined || (!s.fields && !s.items && !s.other)) return; const text = JSON.stringify(s); if (text.length > 160) count.set(text, (count.get(text) ?? 0) + 1); for (const f of Object.values(s.fields ?? {})) weigh(f); if (s.items) weigh(s.items); if (s.other) weigh(s.other); };
  const strip = new Map(list.map(({ source }) => [source.id, words === "shippable" && !source.redistribute]));
  const prepared = entries.map((e) => { const cut = strip.get(e.source.id)! ? bare : (s: Stored) => s; const body = e.draft.body && cut(e.draft.body), result = e.draft.result && cut(e.draft.result); if (body) weigh(body); if (result) weigh(result); return { body, result }; });
  const keep = (s: Stored, sourceId: string, top = false): Kept => {
    const { ref, fields, items, other, all: _all, ...rest } = s;
    if (ref !== undefined) {
      const key = `${sourceId}\n${ref}`;
      let n = named.get(key);
      if (n === undefined) {
        n = shapes.push({ type: "object" }) - 1;
        named.set(key, n);
        const shared = from.get(sourceId)!.reading.shapes[ref] ?? { type: "any" };
        shapes[n] = keep(strip.get(sourceId) ? bare(shared) : shared, sourceId, true);
      }
      return { ...rest, ref: n };
    }
    if (!fields && !items && !other) return rest;
    const text = top ? "" : JSON.stringify(s);
    const often = (count.get(text) ?? 0) > 1;
    if (often) { const n = same.get(`${sourceId}\n${text}`); if (n !== undefined) return { type: rest.type, ref: n }; }
    const out: Kept = { ...rest, ...(fields ? { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, keep(v, sourceId)])) } : {}), ...(items ? { items: keep(items, sourceId) } : {}), ...(other ? { other: keep(other, sourceId) } : {}) };
    if (often) { const n = shapes.push(out) - 1; same.set(`${sourceId}\n${text}`, n); return { type: rest.type, ref: n }; }
    return out;
  };

  const kindOf = records(entries, (id) => from.get(id)!.reading.shapes), how: Record<Known, number> = { kind: 0, words: 0, path: 0 };
  const operations = entries.map((e, i): KeptOperation => {
    const { draft: d, source } = e;
    const cut = strip.get(source.id)!;
    const { record, known } = kindOf.get(e)!;
    how[known]++;
    const effect = effectOf(d, e.named, platform.category), rights = d.scopes ?? source.scopes, scopes = renewed(source.id, d.path, rights && (d.ordered ? rights : leastFirst(rights, effect, `${record} ${e.named.nouns.join(" ")}`)));
    const { path, base } = place(d, source, platform);
    // What is still open in the address, and nobody has said yet, is asked for with the call.
    const said = new Set([...platform.blanks.map((b) => b.name), ...platform.auth.flatMap((a) => (a.kind === "key" && a.in === "path" ? [a.name] : [])), ...d.params.filter((p) => p.in === "path").map((p) => p.name)]);
    const open = [...new Set(hasBlank(`${base ?? ""}${path}`))].filter((n) => !said.has(n)).map((n): Param => { const u = d.usual?.[n]; return { name: n, in: "path", required: true, type: "string", ...(u?.choices ? { choices: u.choices } : {}), ...(!cut && u?.value ? { example: u.value } : {}) }; });
    const always = Object.entries(source.headers ?? {}).filter(([n]) => !d.params.some((p) => p.in === "header" && p.name.toLowerCase() === n.toLowerCase())).map(([n, value]): Param => ({ name: n, in: "header", required: true, type: "string", choices: [value] }));
    const params = [...open, ...always, ...d.params];
    const title = (!cut && vendorTitle(d.summary, e.named, d.method)) || titleOf(e.named, record, d.method, effect, d.path);
    const note = cut || !d.note || sameWords(d.note, title) ? undefined : d.note;
    const alias = d.name && !(cut && source.kind === "postman") ? d.name : undefined;
    const { body, result } = prepared[i]!;
    return {
      id: e.id, source: source.id, ...(alias ? { alias } : {}), title, ...(note ? { note } : {}), record, effect,
      call: { protocol: d.protocol, method: d.method, path, ...(base ? { base } : {}), ...(d.action ? { action: d.action } : {}), ...(d.version ? { version: d.version } : {}), ...(d.element ? { element: d.element } : {}) },
      params: cut ? params.map(({ note: _, example: __, ...p }) => p) : params,
      ...(body ? { body: keep(body, source.id) } : {}), ...(d.media ? { media: d.media } : {}), ...(result ? { result: keep(result, source.id) } : {}),
      ...(scopes?.length ? { scopes } : {}), ...(d.pages ? { pages: d.pages } : {}), ...(d.deprecated ? { deprecated: true as const } : {}),
    };
  });
  const stated: Stated = { scopes: operations.filter((o) => o.scopes).length, kinds: how.kind, words: how.words, records: new Set(operations.map((o) => o.record)).size };
  const events = eventsOf(list.map((l) => ({ reading: l.reading, entries: entries.filter((e) => e.source.id === l.source.id) })));
  return { stated, events, operations, shapes: fold(shapes, operations), per, skipped, clashes };
}

/** Files people put in own/<platform>/ themselves. */
export function ownReadings(platform: Platform, dir = join(OWN, platform.id)): { source: Source; reading: Reading }[] {
  if (!existsSync(dir)) return [];
  const out: { source: Source; reading: Reading }[] = [];
  for (const file of (readdirSync(dir, { recursive: true }) as string[]).sort(byText)) {
    const at = join(dir, file);
    if (!statSync(at).isFile() || ![".json", ".yaml", ".yml", ".wsdl", ".xml", ".edmx", ".graphql", ".gql", ".graphqls"].includes(extname(file).toLowerCase())) continue;
    const text = readFileSync(at, "utf8");
    const kind = sniff(text);
    if (!kind) { console.log(`  own/${platform.id}/${file}: not a kind of description that can be read, left out`); continue; }
    const said = kebab(file.replace(/\.\w+$/, "")), api = /^(description|openapi|swagger|index|api|schema)$/.test(said) || said === platform.id ? "" : said;
    const source: Source = { id: `${platform.id}-own-${said}`, platform: platform.id, api, name: file, kind, url: pathToFileURL(at).href, docs: platform.site, licence: "yours", redistribute: false };
    const files: Files = { main: source.url, text: (url) => { try { return url.startsWith(pathToFileURL(dir).href + "/") ? readFileSync(new URL(url), "utf8") : undefined; } catch { return undefined; } } };
    try { out.push({ source, reading: read(files, source) }); } catch (e) { console.log(`  own/${platform.id}/${file}: ${(e as Error).message}`); }
  }
  return out;
}

export interface IndexEntry { id: string; name: string; operations: number; effects: Record<Effect, number>; stated: Stated; bytes: number; sha256: string; sources: { id: string; name: string; operations: number; skipped: number; redistribute: boolean; copied?: string }[] }

function main() {
  const at = process.argv.indexOf("--only");
  const only = at > 0 ? new Set((process.argv[at + 1] ?? "").split(",")) : undefined;
  const shared = platforms(), all = [...shared, ...ownPlatforms().filter((o) => !shared.some((p) => p.id === o.id))], from = sources();
  const file = (p: string, where = "data") => join(CATALOGUE, where, `${p}.json.gz`);
  for (const d of ["data", "local"]) mkdirSync(join(CATALOGUE, d), { recursive: true });
  const had = existsSync(join(CATALOGUE, "index.json")) ? (JSON.parse(readFileSync(join(CATALOGUE, "index.json"), "utf8")).platforms as IndexEntry[]) : [];
  const index = new Map(had.filter((h) => all.some((p) => p.id === h.id)).map((h) => [h.id, h]));
  const faults: Record<string, Record<string, string[]>> = existsSync(join(CATALOGUE, "skipped.json")) ? JSON.parse(readFileSync(join(CATALOGUE, "skipped.json"), "utf8")) : {};
  let failed = 0;
  const wrong: string[] = [];

  for (const platform of all) {
    if (only && !only.has(platform.id)) continue;
    const mine = from.filter((s) => s.platform === platform.id);
    const own = ownReadings(platform);
    const missing = mine.filter((s) => !held(s.id));
    let list: { source: Source; reading: Reading }[] = [];
    if (mine.length && !missing.length) {
      for (const source of mine) {
        try { list.push({ source, reading: reading(source) }); }
        catch (e) { failed++; console.log(`  ${source.id}: could not be read: ${(e as Error).message}`); list.push({ source, reading: { operations: [], shapes: {}, skipped: [{ where: source.url, why: (e as Error).message.slice(0, 200) }] } }); }
      }
      let made: Made;
      // One platform that cannot be put together does not stop the rest; what was made of it before stays.
      try { made = make(platform, list, "shippable"); } catch (e) { failed++; console.log(`  ${platform.id}: could not be put together: ${(e as Error).message}`); continue; }
      // An empty platform is never written over one that has calls.
      if (!made.operations.length) { failed++; wrong.push(`${platform.id}: no calls at all, ${existsSync(file(platform.id)) ? "left as it was" : "left out"}: ${[...made.skipped.values()].flat()[0]?.why ?? "no reason given"}`); if (index.get(platform.id)?.operations === 0) { index.delete(platform.id); rmSync(file(platform.id), { force: true }); } continue; }
      const data: PlatformFile = { format: 1, platform: platform.id, ...pick(made) };
      const bytes = pack(data);
      writeFileSync(file(platform.id), bytes);
      wrong.push(...faultsIn(data, platform).map((f) => `${platform.id}: ${f}`));
      const effects = Object.fromEntries(EFFECTS.map((e) => [e, made.operations.filter((o) => o.effect === e).length])) as Record<Effect, number>;
      index.set(platform.id, { id: platform.id, name: platform.name, operations: made.operations.length, effects, stated: made.stated, bytes: bytes.length, sha256: sha(bytes), sources: mine.map((s) => ({ id: s.id, name: s.name, operations: made.per.get(s.id) ?? 0, skipped: made.skipped.get(s.id)?.length ?? 0, redistribute: s.redistribute, ...(s.copied ? { copied: s.copied.on } : {}) })) });
      // A description that gives nothing at all is a fault of the reader or of the pull.
      for (const { source: s, reading: r } of list) if (!r.operations.length && !r.events?.length) wrong.push(`${platform.id}: nothing could be read from ${s.id}${r.skipped[0] ? `: ${r.skipped[0].why}` : ""}`);
      for (const s of mine) {
        delete faults[s.id];
        const list = made.skipped.get(s.id) ?? [];
        if (list.length) { const by: Record<string, string[]> = {}; for (const f of list) (by[f.why] ??= []).push(f.where); faults[s.id] = by; }
      }
      console.log(`${platform.id}: ${made.operations.length} calls, ${(bytes.length / 1e6).toFixed(2)} MB, ${made.shapes.length} shapes, ${[...made.skipped.values()].flat().length} skipped, ${made.clashes.shared} ids told apart (${made.clashes.numbered} by number)`);
    } else if (missing.length && missing.length < mine.length) console.log(`${platform.id}: left as it was, ${missing.length} of ${mine.length} files not pulled: ${missing.slice(0, 5).map((s) => s.id).join(", ")}`);

    // What is only for this machine.
    const words = list.some((l) => !l.source.redistribute);
    if (!own.length && !words) { if (list.length || !existsSync(file(platform.id))) rmSync(file(platform.id, "local"), { force: true }); continue; }
    const beside = existsSync(file(platform.id)) ? sha(readFileSync(file(platform.id))) : "";
    const base: PlatformFile = list.length ? { format: 1, platform: platform.id, ...pick(make(platform, list, "all")) } : beside ? unpack<PlatformFile>(readFileSync(file(platform.id))) : { format: 1, platform: platform.id, shapes: [], operations: [] };
    if (own.length) {
      const extra = make(platform, own, "all", base.operations.map((o) => o.id));
      const shift = base.shapes.length;
      for (const s of extra.shapes) base.shapes.push(move(s, (n) => n + shift));
      moveAll(extra.operations, (n) => n + shift);
      base.operations.push(...extra.operations);
      if (extra.events.length) base.events = [...new Map([...(base.events ?? []), ...extra.events].map((e) => [e.id, e])).values()];
      console.log(`${platform.id}: ${extra.operations.length} calls from your own files`);
    }
    writeFileSync(file(platform.id, "local"), pack({ ...base, beside }));
    // Told, and no reason to refuse a file people have: what is odd in it is the vendor's.
    if (own.length) for (const f of faultsIn(base, platform)) console.log(`  ${platform.id}, with your own files: ${f}`);
    if (!base.operations.length) wrong.push(`${platform.id}: no calls could be read from your files`);
  }

  const order = [...index.values()].sort((a, b) => byText(a.id, b.id));
  const total = Object.fromEntries(EFFECTS.map((e) => [e, order.reduce((n, p) => n + p.effects[e], 0)]));
  writeFileSync(join(CATALOGUE, "index.json"), JSON.stringify({ operations: order.reduce((n, p) => n + p.operations, 0), effects: total, platforms: order }, null, 1) + "\n");
  writeFileSync(join(CATALOGUE, "skipped.json"), JSON.stringify(Object.fromEntries(Object.entries(faults).filter(([id]) => from.some((s) => s.id === id)).sort(([a], [b]) => byText(a, b))), null, 1) + "\n");
  // One platform in memory at a time. Where only some were asked for, only they change in the tables.
  const each = function* <T>(list: T[], open: (t: T) => PlatformFile) { for (const t of list) yield open(t); };
  const at2 = join(CATALOGUE, "search.json.gz"), before = existsSync(at2) ? readFileSync(at2) : undefined, tables = only && before ? { shared: unpack<Table>(before), local: existsSync(file("search", "local")) ? unpack<Table>(readFileSync(file("search", "local"))) : undefined } : undefined;
  const some = [...(only ?? [])].filter((id) => all.some((p) => p.id === id)).sort(byText), sharedOf = (id: string) => (index.has(id) ? unpack<PlatformFile>(readFileSync(file(id))) : undefined);
  const current = tables && JSON.stringify([...new Set([...tables.shared.platforms, ...some])].filter((p) => index.has(p)).sort(byText)) === JSON.stringify(order.map((p) => p.id));
  const packed = pack(current ? some.reduce((t, id) => withPlatform(t, id, sharedOf(id)), tables.shared) : searchTable(each(order, (p) => unpack<PlatformFile>(readFileSync(file(p.id))))));
  writeFileSync(at2, packed);
  // The same with what is only on this machine, so that nothing has to be made again when it is first asked.
  const hash = sha(packed), locals = readdirSync(join(CATALOGUE, "local")).filter((f) => f !== "search.json.gz" && f.endsWith(".json.gz")).map((f) => f.slice(0, -8));
  if (locals.length) {
    const every = [...new Set([...order.map((p) => p.id), ...locals])].sort(byText);
    const mine = (id: string) => {
      const shared = existsSync(file(id)) ? readFileSync(file(id)) : undefined, own = locals.includes(id) ? unpack<PlatformFile>(readFileSync(file(id, "local"))) : undefined;
      return own && own.beside === (shared ? sha(shared) : "") ? own : unpack<PlatformFile>(shared!);
    };
    const same = current && tables.local?.beside === sha(before!) && JSON.stringify([...new Set([...tables.local.platforms, ...some])].filter((p) => every.includes(p)).sort(byText)) === JSON.stringify(every);
    const table = same ? some.reduce((t, id) => withPlatform(t, id, every.includes(id) ? mine(id) : undefined), tables.local!) : searchTable(each(every, mine));
    writeFileSync(file("search", "local"), pack({ ...table, beside: hash }));
  }
  const size = order.reduce((n, p) => n + p.bytes, 0);
  console.log(`${order.length} platforms, ${order.reduce((n, p) => n + p.operations, 0)} calls, ${(size / 1e6).toFixed(1)} MB of data, ${(packed.length / 1e6).toFixed(1)} MB of search`);
  // What went wrong once, checked every time. The rules others gathered are listed, not failed: they are mended there or here.
  const catalogue = new Catalogue(CATALOGUE, { local: false });
  const must = existsSync(join(CATALOGUE, "must.json")) ? JSON.parse(readFileSync(join(CATALOGUE, "must.json"), "utf8")) as Record<string, Must> : {};
  wrong.push(...mustFaults(Object.fromEntries(Object.entries(must).filter(([id]) => { const p = id.split(".")[0]!; return index.has(p) && (!only || only.has(p)); })), (id) => catalogue.get(id)));
  if (wrong.length) { console.log(`${wrong.length} faults`); for (const w of wrong) console.log(`  ${w}`); process.exitCode = 1; }
  const unmatched = factFaults(catalogue, join(CATALOGUE, "facts"), only);
  if (unmatched.length) { console.log(`${unmatched.length} names in catalogue/facts that match no record or call`); for (const u of unmatched) console.log(`  ${u}`); }
  if (failed) { console.log(`${failed} sources could not be read`); process.exitCode = 1; }
}
const pick = (m: Made) => ({ shapes: m.shapes, operations: m.operations, ...(m.events.length ? { events: m.events } : {}) });

if (import.meta.main ?? process.argv[1] === import.meta.filename) main();
