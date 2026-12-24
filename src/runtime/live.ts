// The way to a real platform. A sign-in goes only to the address it was made for, over https, and never along with a redirect.
import type { Operation, Platform } from "../catalogue/types.ts";
import { hostOf, WireError, type Base, type Reply, type Transport, type Wire } from "./wire.ts";

const MOST = 25_000_000, HOPS = 3;
export const nearby = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]";

/** Where a call may go: the platform's own address for it, with the names this sign-in was made with. */
export function originOf(op: Operation, platform: Platform, base: Base = {}): string {
  return new URL(hostOf(op, platform, base).replace(/\{([^{}]+)\}/g, (_, n: string) => {
    const v = base.where?.[n]; if (v === undefined || !/^[\w.-]+(:\d{1,5})?$/.test(v)) throw new WireError(`${platform.name} was signed in to without its ${platform.blanks.find((b) => b.name === n)?.label.toLowerCase() ?? n}`); return v;
  })).origin;
}

/** `where`: what the sign-in in use was made with. A blueprint may name another customer's address, and it is not sent there. */
export function liveLine(platform: Platform, where: () => Base | undefined, get: typeof fetch = fetch): Transport {
  return {
    async send(wire: Wire, op: Operation, signal?: AbortSignal): Promise<Reply> {
      let url = new URL(wire.url); const home = originOf(op, platform, where());
      if (url.origin !== home) throw new WireError(`${op.id} would go to ${url.origin}, and the sign-in is for ${home}`);
      if (url.protocol !== "https:" && !nearby(url.hostname)) throw new WireError(`${url.origin} is not a safe address: it has to begin with https`);
      let headers: Record<string, string> = { "User-Agent": "Patchbay", ...wire.headers }, body = wire.body, method = wire.method;
      for (let hop = 0; ; hop++) {
        const r = await get(url, { method, headers, redirect: "manual", ...(body !== undefined ? { body: body as BodyInit } : {}), ...(signal ? { signal } : {}) }), to = r.headers.get("location");
        if (r.status >= 300 && r.status < 400 && to && r.status !== 304) {
          await r.body?.cancel();
          const next = new URL(to, url);
          // Files are often kept elsewhere. They are fetched there without the sign-in; anything but a read is not sent on.
          if (method !== "GET" || hop >= HOPS || (next.protocol !== "https:" && !nearby(next.hostname))) return { status: r.status, headers: {}, body: JSON.stringify({ message: `it sent the call on to ${next.host}, which was not followed` }) };
          if (next.origin !== url.origin) { headers = { "User-Agent": "Patchbay", ...(headers.Accept ? { Accept: headers.Accept } : {}) }; body = undefined; }
          url = next; continue;
        }
        const data = await whole(r, platform.name), type = r.headers.get("content-type") ?? "", text = !type || /json|xml|text|javascript|x-www-form|graphql/i.test(type);
        return { status: r.status, headers: Object.fromEntries(r.headers), body: text ? new TextDecoder().decode(data) : Buffer.from(data).toString("latin1"), data };
      }
    },
  };
}
async function whole(r: Response, name: string): Promise<Uint8Array> {
  const parts: Uint8Array[] = []; let n = 0; if (!r.body) return new Uint8Array();
  for await (const p of r.body as unknown as AsyncIterable<Uint8Array>) { n += p.length; if (n > MOST) throw new WireError(`${name} answered with more than ${MOST / 1e6} MB, which was not read`); parts.push(p); }
  return Buffer.concat(parts);
}
