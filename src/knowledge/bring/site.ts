// Pages of a site, one request at a time, no more than the site allows and no further than the base says. A page that asks
// not to be read is not read. What has not changed is asked about and not fetched.
import { decode, read, READERS, Unreadable, type Doc } from "../read/index.ts";
import { readHtml, whole as address } from "../read/html.ts";
import { matcher } from "../readers.ts";
import type { From } from "../types.ts";
import { sum } from "./folder.ts";
import { robots, type Robots } from "./robots.ts";
import type { Before, Item, Listing, Opened } from "./types.ts";

export const AGENT = "patchbay/0.1 (knowledge base reader)";
const FILES = /\.(pdf|docx|pptx|xlsx|csv|md|txt)$/i, NOT = /\.(png|jpe?g|gif|svg|webp|ico|css|js|mjs|json|xml|zip|gz|exe|dmg|mp4|mp3|woff2?|ttf|rss|atom)$/i;
const MOST = 30 * 1024 * 1024;
export type Fetch = (url: string, init: { headers: Record<string, string>; redirect: "manual"; signal: AbortSignal }) => Promise<Response>;

export interface SiteOptions { fetch?: Fetch; wait?: (ms: number) => Promise<void>; signal?: AbortSignal; note?: (line: string) => void; /** What is known of each page from last time. */ before?: (path: string) => Before | undefined; /** Less than this between two requests is never done, in milliseconds. */ least?: number }

/** One way to write an address, so a page is not read twice: no fragment, no tracking marks, the rest in order. */
function tidy(url: string): string | undefined {
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  if (!/^https?:$/.test(u.protocol)) return undefined;
  u.hash = ""; u.username = ""; u.password = "";
  for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|ref$|session|sid$)/i.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  u.pathname = u.pathname.replace(/\/index\.html?$/i, "/");
  return u.href;
}

export async function site(from: Extract<From, { from: "site" }>, o: SiteOptions = {}): Promise<Listing> {
  const start = tidy(from.start);
  if (!start) throw new Error(`${from.start} is not an address of a site`);
  const within = from.within ? address(from.within, start)! : start.replace(/[^/]*$/, ""), host = new URL(start).host;
  const most = from.most ?? 2000, not = (from.not === undefined ? [] : Array.isArray(from.not) ? from.not : [from.not]).map((p) => matcher(p.replace(/^https?:\/\/[^/]+\//, "")));
  const get = o.fetch ?? (fetch as unknown as Fetch), wait = o.wait ?? ((ms) => new Promise<void>((r) => { setTimeout(r, ms); }));
  const left: { what: string; why: string }[] = [], rules = new Map<string, Robots>();
  let last = 0, problem: string | undefined, enough = false;

  /** One request, after the pause the site asks for. Slows down when told to. */
  const ask = async (url: string, headers: Record<string, string> = {}): Promise<{ status: number; res?: Response; url: string }> => {
    for (let hop = 0, tries = 0; hop < 6; ) {
      const u = new URL(url), pause = Math.max(o.least ?? 250, (rules.get(u.host)?.delay ?? 0) * 1000) - (Date.now() - last);
      if (pause > 0) await wait(pause);
      let res: Response;
      try { res = await get(url, { headers: { "user-agent": AGENT, accept: "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.5", ...headers }, redirect: "manual", signal: o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) }); }
      catch (e) { if (o.signal?.aborted) throw e; last = Date.now(); if (++tries < 3) { await wait(1000 * tries); continue; } return { status: 0, url }; }
      last = Date.now();
      if (res.status >= 300 && res.status < 400 && res.status !== 304) { const to = tidy(new URL(res.headers.get("location") ?? "", url).href); await res.body?.cancel(); if (!to) return { status: 404, url }; url = to; hop++; if (!inside(url) && !url.endsWith("/robots.txt")) return { status: 399, url }; if (!(await allowed(url))) return { status: 398, url }; continue; }
      if ((res.status === 429 || res.status === 503) && ++tries < 4) { const after = res.headers.get("retry-after") ?? ""; await res.body?.cancel(); await wait(Math.min(120, /^\d+$/.test(after) ? +after : 5 * 2 ** tries) * 1000); continue; }
      return { status: res.status, res, url };
    }
    return { status: 310, url };
  };
  const inside = (url: string) => url.startsWith(within) || tidy(url) === start;
  const allowed = async (url: string): Promise<boolean> => {
    const u = new URL(url);
    if (!rules.has(u.host)) {
      rules.set(u.host, { may: () => true, delay: 0, maps: [] });
      const r = await ask(`${u.origin}/robots.txt`);
      // Not there: all is open. Not answering: nothing is, as the standard says.
      rules.set(u.host, r.status === 200 ? robots(await r.res!.text()) : r.status === 0 || r.status >= 500 ? { may: () => false, delay: 0, maps: [] } : { may: () => true, delay: 0, maps: [] });
      if (r.status === 0 || r.status >= 500) problem = `${u.host} does not answer`;
    }
    return rules.get(u.host)!.may(u.pathname + u.search);
  };
  const body = async (res: Response): Promise<Uint8Array | undefined> => {
    if (+(res.headers.get("content-length") ?? 0) > MOST) { await res.body?.cancel(); return undefined; }
    const parts: Uint8Array[] = []; let size = 0;
    for await (const p of res.body as unknown as AsyncIterable<Uint8Array>) { size += p.length; if (size > MOST) return undefined; parts.push(p); }
    const out = new Uint8Array(size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
  };
  const place = (url: string) => { const u = new URL(url); return ((u.host === host ? "" : `${u.host}/`) + u.pathname.slice(1) + u.search) || "index"; };

  if (!(await allowed(start))) throw new Error(problem ?? `${host} asks programs not to read ${new URL(start).pathname} (its robots.txt)`);

  async function* pages(): AsyncGenerator<Item> {
    const seen = new Set<string>([start!]), queue = [start!], done = new Set<string>();
    // A list of pages the site gives is used as well as its links.
    for (const map of (rules.get(host)?.maps ?? []).filter((m) => { const t = tidy(m); return t && new URL(t).host === host; }).slice(0, 5)) for (const u of await mapped(map, 0)) if (inside(u) && !seen.has(u) && !NOT.test(new URL(u).pathname)) { seen.add(u); queue.push(u); }
    let taken = 0;
    while (queue.length) {
      if (o.signal?.aborted) throw o.signal.reason;
      const url = queue.shift()!, path = place(url);
      if (not.some((m) => m(new URL(url).pathname.slice(1)))) continue;
      if (taken >= most) { enough = true; left.push({ what: `${queue.length + 1} more pages`, why: `only ${most} are read; "most" in base.yaml changes that` }); return; }
      if (!(await allowed(url))) { left.push({ what: path, why: "the site asks programs not to read it (robots.txt)" }); continue; }
      taken++;
      if (taken % 25 === 0) o.note?.(`${taken} pages read, ${queue.length} found and waiting`);
      const before = o.before?.(path);
      let r = await ask(url, { ...(before?.was?.tag ? { "if-none-match": String(before.was.tag) } : {}), ...(before?.was?.since ? { "if-modified-since": String(before.was.since) } : {}) });
      const follow = (links: string[], from: string) => { for (const l of links) { const t = tidy(address(l, from) ?? ""); if (t && inside(t) && !seen.has(t) && !NOT.test(new URL(t).pathname)) { seen.add(t); queue.push(t); } } };
      if (r.status === 304 && before) {
        // Its links are needed to go on, and were kept.
        follow(String(before.was?.links ?? "").split("\n").filter(Boolean), url);
        done.add(url);
        yield { path, mark: before.mark, open: async () => ({ is: "same", mark: before.mark, was: before.was ?? {} }) };
        continue;
      }
      if (r.status === 399 || r.status === 398) { if (r.status === 398) left.push({ what: path, why: "it leads to a page the site asks programs not to read" }); continue; }
      if (r.status === 404 || r.status === 410) { yield { path, open: async () => ({ is: "gone" }) }; continue; }
      if (r.status === 401 || r.status === 403) { yield { path, open: async () => ({ is: "left", why: "it can only be read after signing in" }) }; continue; }
      if (r.status !== 200) { problem ??= `${path} gave no page (${r.status || "no answer"})`; yield { path, open: async () => ({ is: "left", why: `the site gave an error (${r.status || "no answer"})`, keep: true }) }; continue; }
      const landed = r.url;
      if (landed !== url) { if (done.has(landed)) { await r.res!.body?.cancel(); continue; } seen.add(landed); }
      done.add(landed);
      const type = r.res!.headers.get("content-type") ?? "", data = await body(r.res!), at = place(landed);
      if (!data) { yield { path: at, open: async () => ({ is: "left", why: "it is larger than 30 MB" }) }; continue; }
      const tag = r.res!.headers.get("etag") ?? "", since = r.res!.headers.get("last-modified") ?? "";
      const was: Record<string, string | number> = { ...(tag ? { tag } : {}), ...(since ? { since } : {}) };
      if (/html/i.test(type) || (!type && !FILES.test(at))) {
        const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(Buffer.from(data.subarray(0, 2048)).toString("latin1"))?.[1];
        const page = readHtml(decode(data, charset), landed), canonical = page.canonical && tidy(page.canonical);
        if (page.robots.follow) { follow(page.links, landed); was.links = page.links.map((l) => tidy(address(l, landed) ?? "")).filter((l): l is string => !!l && inside(l)).join("\n"); }
        // The same page under another address is read there.
        if (canonical && canonical !== landed && inside(canonical)) { if (!seen.has(canonical)) { seen.add(canonical); queue.push(canonical); } if (page.links.length || done.has(canonical)) continue; }
        if (!page.robots.index) { left.push({ what: at, why: "the page asks not to be kept" }); continue; }
        // Marked by its words, since menus and tokens change on every visit.
        const mark = `${sum(JSON.stringify(page.doc.blocks) + page.doc.title)}-${READERS}`;
        if (since && !page.doc.changed && !Number.isNaN(Date.parse(since))) page.doc.changed = new Date(since).toISOString().slice(0, 10);
        yield { path: at, mark, open: async () => (page.doc.blocks.length ? { is: "doc", doc: page.doc, mark, was, bytes: data.length } : { is: "left", why: "there are no words on the page; it may be drawn by a script" }) };
      } else {
        const mark = `${sum(data)}-${READERS}`, day = since && !Number.isNaN(Date.parse(since)) ? new Date(since).toISOString().slice(0, 10) : undefined;
        yield { path: at, mark, open: async (): Promise<Opened> => { let doc: Doc; try { doc = await read(data, new URL(landed).pathname, type, landed); } catch (e) { if (e instanceof Unreadable) return { is: "left", why: e.message, mark }; throw e; } return { is: "doc", doc: { ...doc, link: landed, ...(doc.changed ?? day ? { changed: doc.changed ?? day! } : {}) }, mark, was, bytes: data.length }; } };
      }
    }
  }
  const mapped = async (url: string, deep: number): Promise<string[]> => {
    const r = await ask(url);
    if (r.status !== 200) return [];
    const text = await r.res!.text(), all = [...text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => tidy(m[1]!.replace(/&amp;/g, "&"))).filter((u): u is string => !!u);
    if (!/<sitemapindex/i.test(text)) return all;
    const out: string[] = [];
    if (deep < 2) for (const u of all.slice(0, 50)) if (new URL(u).host === host) out.push(...await mapped(u, deep + 1));
    return out;
  };
  return { items: pages(), whole: () => problem ?? (enough ? `only ${most} pages were read` : true), left: () => left };
}
