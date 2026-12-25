// Downloads the vendors' published descriptions into catalogue/raw/<source>/, which git ignores.
//   npm run pull -- --only xero,slack
//   npm run pull -- --all
// Reads each site's robots.txt first and leaves out what it rules out. Sends nothing about you: the user agent is "patchbay".
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { dirname } from "node:path/posix";
import { gunzipSync } from "node:zlib";
import { CATALOGUE, held, RAW, sources, type Held } from "./raw.ts";
import { mayFetch, pauses } from "./robots.ts";
import { sniff } from "./read/index.ts";
import { load } from "./read/openapi.ts";
import { linked } from "./read/pages.ts";
import { partAt } from "./read/openapi.ts";
import { importOf } from "./read/typescript.ts";
import { unzip } from "./zip.ts";
import type { Source } from "../src/catalogue/types.ts";

const AGENT = "patchbay";
const AT_ONCE = 6;
const MOST = 80;
const PARTS = 6000;
/** Longest wait a site may ask for before it is left for another day. */
const PATIENCE = 120;
/** Seconds between two pages of one site. */
const PAGE = 0.7;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

class Refused extends Error {}

/** Until when a site wants no more requests, by its own count. Sites of one host count together, so each is asked for itself. */
const rest = new Map<string, number>();
function heed(url: string, head: Headers) {
  const left = Number(head.get("x-ratelimit-remaining") ?? NaN), reset = Number(head.get("x-ratelimit-reset") ?? NaN);
  if (!(left < 3) || !(reset > 0)) return;
  const until = reset > 1e12 ? reset : reset > 1e9 ? reset * 1000 : Date.now() + reset * 1000;
  rest.set(new URL(url).origin, Math.min(until, Date.now() + PATIENCE * 1000));
}

async function once(address: string, most: number): Promise<Uint8Array> {
  let url = address;
  for (let hop = 0; hop < 6; hop++) {
    if (!url.startsWith("https://")) throw new Refused(`${url} is not https`);
    if (!(await mayFetch(url, AGENT))) throw new Refused(`robots.txt rules out ${url}`);
    const until = rest.get(new URL(url).origin) ?? 0;
    if (until > Date.now()) await pause(until - Date.now());
    const reply = await fetch(url, { headers: { "user-agent": AGENT, accept: "*/*" }, redirect: "manual", signal: AbortSignal.timeout(600_000) });
    const to = reply.headers.get("location");
    heed(url, reply.headers);
    if (reply.status >= 300 && reply.status < 400 && to) { await reply.body?.cancel(); url = new URL(to, url).href; continue; }
    const wait = Number(reply.headers.get("retry-after"));
    if (reply.status === 429 && hop < 3) { await reply.body?.cancel(); if (wait > PATIENCE) throw new Refused(`${new URL(url).host} asks to wait ${wait} seconds`); await pause((wait || 20) * 1000); continue; }
    if (!reply.ok) { await reply.body?.cancel(); const e = `${reply.status} from ${url}`; throw reply.status === 429 || reply.status >= 500 ? new Error(e) : new Refused(e); }
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of reply.body!) { size += part.length; if (size > most * 1e6) { throw new Refused(`larger than ${most} MB`); } parts.push(part); }
    return Buffer.concat(parts);
  }
  throw new Refused("sent on too many times");
}
/** One more try, for faults that may pass. */
export async function get(url: string, most: number): Promise<Uint8Array> {
  try { return await once(url, most); } catch (e) { if (e instanceof Refused) throw e; await pause(2000); return once(url, most); }
}

/** Files an OpenAPI file points at. Read as data, so that a pointer folded over two lines counts, and one inside an example does not. */
function refsIn(text: string): string[] {
  if (!/["']?\$ref["']?\s*:\s*(["']?[^#"'\s]|["']?\s*\n)/.test(text)) return [];
  const out = new Set<string>();
  let doc: unknown;
  try { doc = load(text); } catch { return []; }
  // Swagger 1.2 writes the bare name of a model there.
  if (typeof doc === "object" && doc !== null && "swaggerVersion" in doc) return [];
  const seen = new Set<object>(), todo: unknown[] = [doc];
  while (todo.length) {
    const v = todo.pop();
    if (typeof v !== "object" || v === null || seen.has(v)) continue;
    seen.add(v);
    for (const [k, x] of Object.entries(v)) if (k === "$ref" && typeof x === "string") { const file = x.trim().split("#")[0]!; if (file) out.add(file); } else if (!/^(examples?|x-ms-examples|x-examples?|x-code-?samples)$/i.test(k)) todo.push(x);
  }
  return [...out].reverse();
}

/** Addresses of the other files this one is made of, on the same site. `main`: the file it all starts from. */
export function partsOf(text: string, url: string, kind: Source["kind"], main = url, below?: string): string[] {
  const from = below ?? url;
  const found = new Set<string>();
  // A part that is only text says nothing about a call.
  const add = (ref: string) => { try { const u = new URL(partAt(ref, from)); u.hash = ""; if ((kind === "openapi" || kind === "swagger") && /\.mdx?$/i.test(u.pathname)) return; if (u.origin === new URL(url).origin && u.href !== url) found.add(u.href); } catch { /* not an address */ } };
  if (kind === "wsdl") for (const m of text.matchAll(/<(?:[\w.-]+:)?(?:import|include|redefine)\b[^>]*?\b(?:schemaLocation|location)\s*=\s*["']([^"']+)["']/g)) add(m[1]!.replace(/&amp;/g, "&"));
  if (kind === "openapi" || kind === "swagger") for (const ref of refsIn(text)) add(ref);
  if (kind === "pages") return url === main ? linked(text, url) : [];
  // A reference is one page, a list of pages, or pages below one folder.
  if (kind === "reference") {
    if (url !== main) return [];
    if (/\.(md|txt)$/.test(new URL(url).pathname)) return linked(text, url).filter((u) => u.startsWith(below ?? ""));
    if (below) for (const m of text.matchAll(/href="([^"#?]+)/g)) { const at = new URL(m[1]!, url).href; if (at.startsWith(from) && at !== from && !/\.\w+$/.test(at)) add(at); }
    return [...found];
  }
  // Only what lies in folders below the main file: the interfaces a client declares, not the client.
  if (kind === "typescript") for (const m of text.matchAll(/\b(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) { const at = importOf(url, m[1]!)[0]!; if (dirname(at) !== dirname(main) && at.startsWith(dirname(main) + "/")) add(at); }
  // A list links to its pages. The pages link to each other, and those links are not followed.
  if (kind === "list" && url === main) for (const m of text.matchAll(/\]\(([^)\s#]+\.md)\)|<li>\s*<p[^>]*>\s*<a href="([^"#:]+\.html)/g)) { const at = new URL(m[1] ?? m[2]!, url).href; if (dirname(at) === dirname(main)) add(at); }
  return [...found];
}

/** Pages in the folder a page of the vendor's docs stands for: "…/methods.md" links to "…/methods/chat.delete.md". */
export const pagesUnder = (text: string, url: string): string[] => [...new Set([...text.matchAll(/\]\(([^)\s#]+\.md)\)/g)].map((m) => new URL(m[1]!, url).href).filter((u) => u.startsWith(url.replace(/\.md$/, "/"))))];

const versionOf = (text: string, kind: Source["kind"]): string | undefined => {
  const head = text.slice(0, 200_000);
  if (kind === "discovery") return /"revision"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? /"version"\s*:\s*"([^"]+)"/.exec(head)?.[1];
  if (kind !== "openapi" && kind !== "swagger") return undefined;
  const info = /(^|[\n{,])\s*["']?info["']?\s*:/.exec(head);
  const v = info && /["']?version["']?\s*:\s*(?:"([^"\n]{1,60})"|'([^'\n]{1,60})'|([^\s"',}]{1,60}))/.exec(head.slice(info.index));
  return v ? (v[1] ?? v[2] ?? v[3]) : undefined;
};

const endOf = (url: string) => extname(new URL(url).pathname.replace(/\.gz$/, "")).slice(0, 8);

/** `given`: main files already downloaded, by address. */
export async function pullOne(source: Source, given: (url: string) => Uint8Array | undefined = () => undefined): Promise<Source["pulled"]> {
  const most = source.most ?? MOST;
  const dir = join(RAW, source.id), fresh = `${dir}.new`;
  rmSync(fresh, { recursive: true, force: true });
  mkdirSync(fresh, { recursive: true });
  try {
    const list: Held = { main: source.url, files: {} };
    const hash = createHash("sha256");
    let bytes = 0, version: string | undefined;
    const first = source.files ?? [source.url], todo = [...first, ...(source.also ?? [])], mains: string[] = [], parts = new Set<string>(), beside = new Set(source.also ?? []);
    for (let i = 0; i < todo.length; i++) {
      let url = todo[i]!;
      if (i) { const wait = pauses.get(new URL(url).origin); if (wait || source.kind === "pages" || source.kind === "reference") await pause(Math.max(wait ?? 0, PAGE) * 1000); }
      let body: Uint8Array;
      // "./admin" is admin.ts or admin/index.ts, and only asking tells which.
      try { body = (i < first.length ? given(url) : undefined) ?? await get(url, most); } catch (e) {
        if (i < first.length || !(e instanceof Refused)) throw e;
        if (source.kind === "typescript" && /^404/.test(e.message)) { url = url.replace(/\.ts$/, "/index.ts"); body = await get(url, most); }
        // A part that is not there, or that the site keeps to itself. What needs it is counted as broken when it is read.
        else if (parts.has(url)) { (list.gone ??= []).push(url); continue; }
        else throw e;
      }
      bytes += body.length;
      hash.update(body);
      if (body[0] === 0x1f && body[1] === 0x8b) body = gunzipSync(body, { maxOutputLength: most * 4e6 });
      if (i < first.length && body[0] === 0x50 && body[1] === 0x4b && body[2] === 3) {
        // Of a zip, only the descriptions are kept.
        const inside = [...unzip(body, most * 4e6, (n) => /\.(json|ya?ml|wsdl|xsd|xml|graphqls?)$/i.test(n))].sort(([a], [b]) => (a < b ? -1 : 1));
        inside.forEach(([entry, part], n) => {
          const at = `${url}!/${encodeURI(entry)}`, name = `${i || "main"}-${n}${endOf(at)}`;
          writeFileSync(join(fresh, name), part);
          list.files[at] = name;
          const kind = sniff(Buffer.from(part).toString("utf8"));
          if (kind === source.kind || (kind === "openapi" && source.kind === "swagger") || (kind === "swagger" && source.kind === "openapi")) mains.push(at);
        });
        if (!mains.length) throw new Refused("no description of this kind in the zip");
        continue;
      }
      if (i < first.length) mains.push(url);
      const name = i ? `${i}${endOf(url)}` : `main${endOf(url)}`;
      writeFileSync(join(fresh, name), body);
      list.files[url] = name;
      const text = body.length > 60e6 ? "" : Buffer.from(body).toString("utf8");
      if (!i) version = versionOf(text || Buffer.from(body.subarray(0, 400_000)).toString("utf8"), source.kind);
      // The pages beside a description lead to more pages, never to parts of the description.
      const more = source.also?.includes(url) ? pagesUnder(text, url) : beside.has(url) ? [] : partsOf(text, url, source.kind, source.url, url === source.url ? source.refs : undefined);
      for (const p of more) if (!todo.includes(p)) { if (todo.length >= PARTS) throw new Refused(`made of more than ${PARTS} files`); todo.push(p); parts.add(p); if (beside.has(url)) beside.add(p); }
    }
    list.main = mains[0]!;
    if (parts.size && list.gone && list.gone.length > Math.max(20, parts.size / 2)) throw new Refused(`${list.gone.length} of its ${parts.size} parts cannot be had, ${list.gone[0]} for one`);
    if (mains.length > 1) list.mains = mains;
    writeFileSync(join(fresh, "files.json"), JSON.stringify(list, null, 1));
    rmSync(dir, { recursive: true, force: true });
    renameSync(fresh, dir);
    const sha256 = hash.digest("hex");
    // The date moves only when the file does, so pulling twice changes nothing.
    const at = source.pulled?.sha256 === sha256 ? source.pulled.at : new Date().toISOString().slice(0, 10);
    return { at, sha256, bytes, ...(version ? { version } : {}) };
  } finally { rmSync(fresh, { recursive: true, force: true }); }
}

/** One source to a line of its own block, in the order they came. */
export const writeSources = (list: Source[]) => { const at = join(CATALOGUE, "sources.json"); writeFileSync(at + ".new", JSON.stringify(list, null, 1) + "\n"); renameSync(at + ".new", at); };

async function main() {
  const args = process.argv.slice(2);
  const named = args.includes("--only") ? (args[args.indexOf("--only") + 1] ?? "").split(",").filter(Boolean) : [];
  const list = sources();
  if (!named.length && !args.includes("--all")) {
    console.log("Say which platforms: npm run pull -- --only xero,slack   (or --all for every one)");
    console.log(`Platforms: ${[...new Set(list.map((s) => s.platform))].sort().join(", ")}`);
    process.exitCode = 1;
    return;
  }
  const unknown = named.filter((n) => !list.some((s) => s.platform === n));
  if (unknown.length) { console.log(`No such platform: ${unknown.join(", ")}`); process.exitCode = 1; return; }
  let mine = list.filter((s) => !named.length || named.includes(s.platform));
  if (args.includes("--missing")) mine = mine.filter((s) => !held(s.id));
  const known = mine.reduce((n, s) => n + (s.pulled?.bytes ?? 0), 0), blind = mine.filter((s) => !s.pulled).length;
  console.log(`${mine.length} files, ${(known / 1e6).toFixed(0)} MB${blind ? ` and ${blind} whose size is not known yet` : ""}`);

  // Left by a run that was cut short; one written to in the last half hour belongs to a run beside this one.
  for (const f of readdirSync(RAW)) if (f.endsWith(".new") && Date.now() - statSync(join(RAW, f)).mtimeMs > 1.8e6) rmSync(join(RAW, f), { recursive: true, force: true });
  // The few very large files come one after another, so that no more than one is in memory.
  const large = mine.filter((s) => (s.most ?? 0) > MOST), todo = mine.filter((s) => !large.includes(s));
  let good = 0, changed = 0;
  const bad: string[] = [];
  await Promise.all(Array.from({ length: AT_ONCE }, async (_, i) => {
    for (let s = (i ? undefined : large.shift()) ?? todo.shift(); s; s = (i ? undefined : large.shift()) ?? todo.shift()) {
      try {
        const pulled = await pullOne(s);
        if (pulled!.sha256 !== s.pulled?.sha256) changed++;
        s.pulled = pulled;
        good++;
      } catch (e) { bad.push(`${s.id}: ${(e as Error).message}${(e as Error).cause ? ` (${((e as Error).cause as Error).message})` : ""}`); }
    }
  }));
  // The list may have been changed since this run began: only what was pulled is written into it.
  const now = new Map(mine.map((s) => [s.id, s.pulled]));
  writeSources(sources().map((s) => (now.get(s.id) ? { ...s, pulled: now.get(s.id)! } : s)));
  console.log(`${good} pulled, ${changed} of them new or changed, ${bad.length} failed`);
  for (const s of mine) { const gone = held(s.id)?.gone; if (gone) console.log(`  ${s.id}: ${gone.length} of its parts are not there or not to be had, ${gone[0]} for one`); }
  for (const b of bad) console.log(`  ${b}`);
  if (bad.length) process.exitCode = 1;
}
if (!existsSync(RAW)) mkdirSync(RAW, { recursive: true });
if (import.meta.main) await main();
