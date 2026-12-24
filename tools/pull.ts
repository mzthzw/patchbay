// Downloads the vendors' published descriptions into catalogue/raw/<source>/, which git ignores.
//   npm run pull -- --only xero,slack
//   npm run pull -- --all
// Reads each site's robots.txt first and leaves out what it rules out. Sends nothing about you: the user agent is "patchbay".
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { dirname } from "node:path/posix";
import { gunzipSync } from "node:zlib";
import { CATALOGUE, held, RAW, sources, type Held } from "./raw.ts";
import { mayFetch, pauses } from "./robots.ts";
import { sniff } from "./read/index.ts";
import { importOf } from "./read/typescript.ts";
import { unzip } from "./zip.ts";
import type { Source } from "../src/catalogue/types.ts";

const AGENT = "patchbay";
const AT_ONCE = 6;
const MOST = 80;
const PARTS = 700;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

class Refused extends Error {}

async function once(address: string, most: number): Promise<Uint8Array> {
  let url = address;
  for (let hop = 0; hop < 6; hop++) {
    if (!url.startsWith("https://")) throw new Refused(`${url} is not https`);
    if (!(await mayFetch(url, AGENT))) throw new Refused(`robots.txt rules out ${url}`);
    const reply = await fetch(url, { headers: { "user-agent": AGENT, accept: "*/*" }, redirect: "manual", signal: AbortSignal.timeout(600_000) });
    const to = reply.headers.get("location");
    if (reply.status >= 300 && reply.status < 400 && to) { await reply.body?.cancel(); url = new URL(to, url).href; continue; }
    if (!reply.ok) { await reply.body?.cancel(); const e = `${reply.status} from ${url}`; throw reply.status === 429 || reply.status >= 500 ? new Error(e) : new Refused(e); }
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of reply.body!) { size += part.length; if (size > most * 1e6) { throw new Refused(`larger than ${most} MB`); } parts.push(part); }
    return Buffer.concat(parts);
  }
  throw new Refused("sent on too many times");
}
/** One more try, for faults that may pass. */
async function get(url: string, most: number): Promise<Uint8Array> {
  try { return await once(url, most); } catch (e) { if (e instanceof Refused) throw e; await pause(2000); return once(url, most); }
}

/** Addresses of the other files this one is made of, on the same site. `main`: the file it all starts from. */
export function partsOf(text: string, url: string, kind: Source["kind"], main = url): string[] {
  const found = new Set<string>();
  const add = (ref: string) => { try { const u = new URL(ref, url); u.hash = ""; if (u.origin === new URL(url).origin && u.href !== url) found.add(u.href); } catch { /* not an address */ } };
  if (kind === "wsdl") for (const m of text.matchAll(/<(?:[\w.-]+:)?(?:import|include|redefine)\b[^>]*?\b(?:schemaLocation|location)\s*=\s*["']([^"']+)["']/g)) add(m[1]!.replace(/&amp;/g, "&"));
  if (kind === "openapi" || kind === "swagger") for (const m of text.matchAll(/["']?\$ref["']?\s*:\s*["']?([^#"'\s,}][^#"'\s,}]*)/g)) add(m[1]!);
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
    const first = source.files ?? [source.url], todo = [...first, ...(source.also ?? [])], mains: string[] = [];
    for (let i = 0; i < todo.length; i++) {
      let url = todo[i]!;
      if (i) { const wait = pauses.get(new URL(url).origin); if (wait) await pause(wait * 1000); }
      let body: Uint8Array;
      // "./admin" is admin.ts or admin/index.ts, and only asking tells which.
      try { body = (i < first.length ? given(url) : undefined) ?? await get(url, most); } catch (e) { if (source.kind !== "typescript" || !i || !/^404/.test((e as Error).message)) throw e; url = url.replace(/\.ts$/, "/index.ts"); body = await get(url, most); }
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
      for (const p of source.also?.includes(url) ? pagesUnder(text, url) : i >= first.length && source.also ? [] : partsOf(text, url, source.kind, source.url)) if (!todo.includes(p)) { if (todo.length >= PARTS) throw new Refused(`made of more than ${PARTS} files`); todo.push(p); }
    }
    list.main = mains[0]!;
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
  writeSources(list);
  console.log(`${good} pulled, ${changed} of them new or changed, ${bad.length} failed`);
  for (const b of bad) console.log(`  ${b}`);
  if (bad.length) process.exitCode = 1;
}
if (!existsSync(RAW)) mkdirSync(RAW, { recursive: true });
for (const f of readdirSync(RAW)) if (f.endsWith(".new")) rmSync(join(RAW, f), { recursive: true, force: true });
if (import.meta.main) await main();
