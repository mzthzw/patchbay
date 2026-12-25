// The only way in. It listens on this machine alone, answers only to its own address and its own page, and asks for a key that
// is made new at every start, is carried once in the address the window opens with, and is a cookie from then on.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, sep } from "node:path";
import { brotliCompress, constants } from "node:zlib";
import { Stale } from "../blueprint/agents.ts";
import { NoSuch } from "../blueprint/file.ts";
import { Mistake } from "../cli/types.ts";
import type { Event, Me } from "./api.ts";
import { mayOf, sameKey } from "./people.ts";
import { Bytes, Json, matcher, Refusal, type Ask, type Route, type World } from "./route.ts";
import type { Events } from "./events.ts";
import type { Lane } from "./apart.ts";

export interface DoorOptions {
  world: World; events: Events; routes: Route[];
  /** Runs a route away from this thread. Absent: all is done here. */
  apart?: (lane: Lane, route: Route, ask: Ask) => Promise<unknown>;
  /** Made new at every start. */
  key: string;
  /** Whose key somebody else's is. */
  who(key: string): Me | undefined;
  /** The built page, and the marks. */
  page: string; logos: string;
  /** Asked first, once somebody is let in as the owner: the chat, which reads its own body. */
  first?: (q: IncomingMessage, r: ServerResponse) => boolean;
  /** Another address the page may be served from while it is worked on: "http://localhost:8801". */
  also?: string;
  /** Where a vendor sends somebody back. It stands on its own state, since no cookie comes with it. */
  back?: (q: URLSearchParams) => Promise<{ title: string; says: string; ok: boolean }>;
}
export const OWNER: Me = { id: "owner", name: "You", owner: true, may: { "*": "change" } };
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".woff2": "font/woff2", ".json": "application/json", ".webmanifest": "application/manifest+json", ".txt": "text/plain; charset=utf-8", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg", ".m4a": "audio/mp4" };
const SAFE: Record<string, string> = {
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; manifest-src 'self'; worker-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-opener-policy": "same-origin", "cross-origin-resource-policy": "same-origin", "x-frame-options": "DENY",
};
const SENDS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function door(o: DoorOptions): { server: Server; listen(port: number): Promise<number>; close(): Promise<void> } {
  const find = matcher(o.routes); let port = 0;
  const hosts = () => new Set([`localhost:${port}`, `127.0.0.1:${port}`, ...(o.also ? [new URL(o.also).host] : [])]), origins = () => new Set([...hosts()].map((h) => `http://${h}`));
  const cookie = () => `patchbay-${port}`;
  const keyOf = (q: IncomingMessage) => (q.headers.cookie ?? "").split(";").map((x) => x.trim()).find((x) => x.startsWith(`${cookie()}=`))?.slice(cookie().length + 1);
  const whoIs = (key: string | undefined | null): Me | undefined => (!key ? undefined : sameKey(key, o.key) ? OWNER : o.who(key));

  const give = async (q: IncomingMessage, r: ServerResponse, status: number, body: unknown) => {
    const head: Record<string, string> = { ...SAFE, "cache-control": "no-store" };
    // What was not read is let past, so that the answer arrives and not a broken line.
    if (!q.readableEnded) q.resume();
    if (body instanceof Bytes) { r.writeHead(status, { ...head, "content-type": body.type, "content-disposition": "attachment" }).end(body.data); return; }
    let out: string | Buffer = body instanceof Json ? body.text : JSON.stringify(body ?? {}); head["content-type"] = "application/json; charset=utf-8";
    if (out.length > 20_000 && /\bbr\b/.test(String(q.headers["accept-encoding"] ?? ""))) { out = await new Promise<Buffer>((y, n) => brotliCompress(out, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }, (e, b) => (e ? n(e) : y(b)))); head["content-encoding"] = "br"; }
    r.writeHead(status, head).end(q.method === "HEAD" ? undefined : out);
  };
  const file = (q: IncomingMessage, r: ServerResponse, root: string, path: string, keep: string): boolean => {
    const at = normalize(join(root, path)); if (!at.startsWith(root + sep) || !existsSync(at) || !statSync(at).isFile()) return false;
    const s = statSync(at), tag = `"${s.size.toString(36)}-${Math.floor(s.mtimeMs).toString(36)}"`, head = { ...SAFE, "content-type": TYPES[extname(at).toLowerCase()] ?? "application/octet-stream", "cache-control": keep, etag: tag };
    if (q.headers["if-none-match"] === tag) { r.writeHead(304, head).end(); return true; }
    r.writeHead(200, { ...head, "content-length": String(s.size) }).end(q.method === "HEAD" ? undefined : readFileSync(at)); return true;
  };
  const plainPage = (r: ServerResponse, status: number, title: string, says: string) => { const e = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`); r.writeHead(status, { ...SAFE, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(title)}</title><h1>${e(title)}</h1><p>${e(says)}</p></html>`); };
  const read = (q: IncomingMessage, most: number) => new Promise<Buffer>((yes, no) => {
    if (Number(q.headers["content-length"] ?? 0) > most) { no(new Refusal(413, `That is too large. The most is ${Math.round(most / 1e6)} MB.`)); q.resume(); return; }
    const all: Buffer[] = []; let n = 0; q.on("data", (d: Buffer) => { n += d.length; if (n > most) { no(new Refusal(413, `That is too large. The most is ${Math.round(most / 1e6)} MB.`)); all.length = 0; } else all.push(d); }); q.on("end", () => yes(Buffer.concat(all))); q.on("error", no);
  });

  async function answer(q: IncomingMessage, r: ServerResponse): Promise<void> {
    const method = q.method ?? "GET";
    // A page elsewhere that points a name of its own at this machine is turned away by the name.
    if (!hosts().has(String(q.headers.host ?? "").toLowerCase())) return give(q, r, 421, { error: "This is Patchbay on another person's machine, or under a name it does not know" });
    let url: URL, path: string; try { url = new URL(q.url ?? "/", "http://here"); path = decodeURIComponent(url.pathname); } catch { return give(q, r, 400, { error: "That is not an address" }); }
    if (path.includes("\0") || path.split("/").includes("..")) return give(q, r, 400, { error: "That is not an address" });
    const origin = q.headers.origin, site = q.headers["sec-fetch-site"];
    if (origin !== undefined && !origins().has(origin)) return give(q, r, 403, { error: "Only Patchbay's own page may ask this" });
    if (path === "/connect/back" && method === "GET") { if (!o.back) return plainPage(r, 404, "Nobody is signing in", "Go back to Patchbay and begin again."); const b = await o.back(url.searchParams); return plainPage(r, b.ok ? 200 : 400, b.title, b.says); }

    const api = path === "/api" || path.startsWith("/api/");
    if (!api) {
      if (method !== "GET" && method !== "HEAD") return give(q, r, 405, { error: "This can only be read" });
      const key = url.searchParams.get("key");
      if (key !== null) {
        // The key goes from the address to a cookie at once, so that it is in no history.
        if (!whoIs(key)) return plainPage(r, 403, "This address has run out", "A new one is made at every start. Close this and run patchbay again.");
        url.searchParams.delete("key"); r.writeHead(303, { ...SAFE, "set-cookie": `${cookie()}=${key}; HttpOnly; SameSite=Strict; Path=/`, location: `${url.pathname}${url.search}`, "cache-control": "no-store" }).end(); return;
      }
      if (path.startsWith("/logos/")) { if (file(q, r, o.logos, path.slice(7), "max-age=600")) return; return give(q, r, 404, { error: "There is no such mark" }); }
      if (path !== "/" && file(q, r, o.page, path.slice(1), path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache")) return;
      if (extname(path)) return give(q, r, 404, { error: "There is no such file" });
      if (file(q, r, o.page, "index.html", "no-cache")) return;
      return plainPage(r, 200, "The page has not been built", "In the terminal, in Patchbay's folder, run: npm run build. Then open this again.");
    }

    const who = whoIs(keyOf(q));
    if (!who) return give(q, r, 401, { error: "This page was opened without its key. Run patchbay again and it opens a new one." });
    // The cookie is sent by a browser to nothing but our own page. This holds even where one forgets to.
    if (SENDS.has(method) && origin === undefined && site !== undefined && site !== "same-origin" && site !== "none") return give(q, r, 403, { error: "Only Patchbay's own page may ask this" });
    if (path === "/api/events") {
      const seen = (e: Event) => who.owner || (e.agent ? !!mayOf(who, e.agent) && e.type !== "waiting" : e.type === "catalogue");
      return void o.events.open(r, Number(q.headers["last-event-id"]) || Number(url.searchParams.get("after")) || 0, seen);
    }
    if (path === "/api/talk" || path.startsWith("/api/talk/")) { if (!who.owner) return give(q, r, 403, { error: "The chat is for whoever this Patchbay belongs to" }); for (const [k, v] of Object.entries(SAFE)) r.setHeader(k, v); if (o.first?.(q, r)) return; }
    const hit = find(method === "HEAD" ? "GET" : method, path);
    if (!("route" in hit)) return give(q, r, hit.methods.length ? 405 : 404, { error: hit.methods.length ? `That address takes ${[...new Set(hit.methods)].join(", ")}` : "There is no such address" });
    const { route, at } = hit, name = path.startsWith("/api/agents/") ? at.name : undefined, may = name !== undefined ? mayOf(who, name) : undefined, need = route.may ?? (SENDS.has(method) ? (name !== undefined ? "change" : "owner") : "try");
    if (!who.owner) {
      if (name !== undefined && !may) return give(q, r, 404, { error: `There is no agent "${name}"` });
      if (need === "owner" || (need === "change" && may !== "change")) return give(q, r, 403, { error: need === "owner" ? "Only whoever this Patchbay belongs to can do that" : "You may try this agent and not change it", next: ["Ask whoever gave you this address"], may: may ?? "try" });
    }
    const bytes = SENDS.has(method) ? await read(q, route.most ?? 2_000_000) : Buffer.alloc(0), json = /\bjson\b/.test(String(q.headers["content-type"] ?? ""));
    let body: any = {}; if (bytes.length && method !== "PUT") { if (!json) return give(q, r, 415, { error: "Send it as JSON" }); try { body = JSON.parse(bytes.toString("utf8")); } catch { return give(q, r, 400, { error: "That is not JSON" }); } if (typeof body !== "object" || body === null) return give(q, r, 400, { error: "Send named values" }); }
    const ask: Ask = { method, path, at, q: url.searchParams, body, bytes, who, from() { const m = String(q.headers["if-match"] ?? "").replace(/^W\//, "").replace(/^"|"$/g, ""); if (!m) throw new Refusal(428, "Say in If-Match which revision this change was made from", { next: ["Read it again, and send its revision"] }); return m; } };
    const lane = o.apart && (typeof route.apart === "function" ? route.apart(ask, o.world) : route.apart);
    return give(q, r, 200, await (lane ? o.apart!(lane, route, ask) : route.run(ask, o.world)));
  }

  const server = createServer({ keepAliveTimeout: 30_000 }, (q, r) => {
    void answer(q, r).catch(async (e: unknown) => {
      if (r.headersSent) { r.end(); return; }
      const says = (e as Error)?.message ?? String(e), next = e instanceof Mistake && e.next.length ? { next: e.next } : {};
      if (e instanceof Refusal) return give(q, r, e.status, { error: says, ...e.more });
      if (e instanceof Stale) return give(q, r, 409, { error: says, ...next, clash: e.clash });
      if ((e as { waiting?: unknown }).waiting) return give(q, r, 409, { error: says, waiting: (e as { waiting: unknown }).waiting });
      if (e instanceof NoSuch) return give(q, r, 400, { error: says });
      if (e instanceof Mistake) return give(q, r, /^there is no (agent|try)\b|has no try/i.test(says) ? 404 : 400, { error: says, ...next });
      if (process.env.PATCHBAY_TRACE) console.error(e);
      return give(q, r, 500, { error: "That could not be done, and the fault is in Patchbay", says: says.split("\n")[0]!.slice(0, 200) });
    }).catch(() => r.destroy());
  });
  return {
    server,
    listen: (want) => new Promise((yes, no) => { server.once("error", no); server.listen(want, "127.0.0.1", () => { server.off("error", no); port = (server.address() as { port: number }).port; yes(port); }); }),
    close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }),
  };
}
