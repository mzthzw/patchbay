// The chat over HTTP, for the page. It is mounted behind the server's own door, which lets in only our page: nothing here looks at
// who is calling, and nothing here may be mounted anywhere else. The last ones are a person's, and no tool leads to them.
//
// GET  /api/talk?from=n        { entries, state }: the last 400, or those from n on
// GET  /api/talk/events?after=n server-sent: "entry" for each new one, "live" for what is not kept
// POST /api/talk/say           { id, text, about?, page? } gives { id } or { secret, open }
// POST /api/talk/page          Page or null. POST /api/talk/stop { set? }. POST /api/talk/undo { set } gives { agents }
// POST /api/talk/seen          { agent, parts }. POST /api/talk/pass { set, to }
// POST /api/talk/settings      { carrier?: Kind | null, limit? }
import type { IncomingMessage, ServerResponse } from "node:http";
import { Mistake } from "../cli/types.ts";
import type { Talk, Told } from "./talk.ts";

const FIRST = 400, BODY = 200_000;
function read(q: IncomingMessage): Promise<any> {
  return new Promise((yes, no) => {
    const parts: Buffer[] = []; let n = 0;
    q.on("data", (d: Buffer) => { n += d.length; if (n > BODY) { no(new Mistake("that is too long")); q.destroy(); } else parts.push(d); });
    q.on("error", no); q.on("end", () => { try { yes(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {}); } catch { no(new Mistake("that could not be read")); } });
  });
}
export function talkRoutes(talk: Talk): (q: IncomingMessage, r: ServerResponse) => boolean {
  const give = (r: ServerResponse, v: unknown, code = 200) => { r.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); r.end(JSON.stringify(v)); };
  return (q, r) => {
    const url = new URL(q.url ?? "/", "http://here"), at = url.pathname;
    if (at !== "/api/talk" && !at.startsWith("/api/talk/")) return false;
    const number = (k: string) => { const n = Number(url.searchParams.get(k)); return Number.isInteger(n) && n > 0 ? n : 0; };
    if (q.method === "GET" && at === "/api/talk") { talk.log.look(); const all = talk.log.all(), from = number("from"); give(r, { entries: from ? all.filter((e) => e.n >= from).slice(0, 2000) : all.slice(-FIRST), state: talk.state() }); return true; }
    if (q.method === "GET" && at === "/api/talk/events") {
      r.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" });
      const send = (t: Told) => { r.write("entry" in t ? `id: ${t.entry.n}\nevent: entry\ndata: ${JSON.stringify(t.entry)}\n\n` : `event: live\ndata: ${JSON.stringify(t.live)}\n\n`); };
      const after = Number(q.headers["last-event-id"]) || number("after");
      if (after) for (const entry of talk.log.all().filter((e) => e.n > after)) send({ entry });
      send({ live: { type: "state", state: talk.state() } });
      const off = talk.on(send, true), beat = setInterval(() => r.write(": here\n\n"), 20_000); beat.unref();
      r.on("close", () => { off(); clearInterval(beat); });
      return true;
    }
    if (q.method !== "POST") { give(r, { error: "there is no such address" }, 404); return true; }
    void (async () => {
      try {
        const b = await read(q);
        if (at === "/api/talk/say") give(r, talk.say(b));
        else if (at === "/api/talk/page") { talk.page(b && b.at ? b : undefined); give(r, {}); }
        else if (at === "/api/talk/stop") { await talk.stop(b?.set); give(r, {}); }
        else if (at === "/api/talk/undo") give(r, talk.undo(String(b?.set)));
        else if (at === "/api/talk/seen") { talk.seen(String(b?.agent ?? ""), Array.isArray(b?.parts) ? b.parts : []); give(r, {}); }
        else if (at === "/api/talk/pass") { talk.pass(String(b?.set), b?.to); give(r, talk.state()); }
        else if (at === "/api/talk/settings") { talk.set({ ...(b?.carrier !== undefined ? { carrier: b.carrier } : {}), ...(b?.limit !== undefined ? { limit: b.limit } : {}) }); give(r, talk.state()); }
        else give(r, { error: "there is no such address" }, 404);
      } catch (e) { if (r.headersSent) { r.end(); return; } if (e instanceof Mistake) give(r, { error: e.message, ...(e.next.length ? { next: e.next } : {}) }, e.name === "Stale" || /changed since/.test(e.message) ? 409 : 400); else give(r, { error: "That could not be done." }, 500); }
    })();
    return true;
  };
}
