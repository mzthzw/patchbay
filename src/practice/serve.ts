// The practice platforms over HTTP, for a written agent in another language, or anything else that can only send requests.
// Each platform is at /<its name>, in place of its own address: https://api.xero.com/api.xro/2.0/Invoices becomes
// http://127.0.0.1:<port>/xero/api.xro/2.0/Invoices. Only this machine can reach it.
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import type { Operation } from "../catalogue/types.ts";
import { soapAsks } from "../runtime/soap.ts";
import type { Practice } from "./index.ts";

const MOST = 20_000_000;
interface Route { op: Operation; path: RegExp; literal: number }

/** The call a request is for. Of several that fit, the one with the most of its address written out. */
export function routesOf(ops: Operation[]): (method: string, path: string, query: URLSearchParams, body: string) => Operation | undefined {
  const by = new Map<string, Route[]>();
  for (const op of ops) {
    const [route] = op.call.path.split("?");
    const parts = route!.split(/(\{\+?[^{}]+\})/), path = new RegExp(`${parts.map((p) => (/^\{\+/.test(p) ? "(.+)" : /^\{/.test(p) ? "([^/?]+?)" : p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("").replace(/\/+$/, "")}/?$`);
    const list = by.get(op.call.method) ?? [];
    list.push({ op, path, literal: parts.filter((p) => !p.startsWith("{")).join("").length });
    by.set(op.call.method, list);
  }
  for (const list of by.values()) list.sort((a, b) => b.literal - a.literal);
  return (method, path, query, body) => {
    const fits = (by.get(method) ?? []).filter((r) => r.path.test(path));
    const said = fits.filter(({ op }) => {
      if (op.call.protocol === "graphql") return asked(body) === op.call.action;
      if (op.call.protocol === "soap") return soapAsks(op, body);
      const fixed = new URLSearchParams(op.call.path.split("?")[1] ?? "");
      return [...fixed].every(([k, v]) => query.get(k) === v);
    });
    return said[0]?.op;
  };
}

/** The first field that a GraphQL request asks for, past its own name, its variables and another name given to the field. */
function asked(body: string): string | undefined {
  let q = body; try { q = (JSON.parse(body) as { query?: string }).query ?? body; } catch { /* sent as it is */ }
  const at = /^\s*(?:(?:query|mutation|subscription)\b[^({]*(?:\((?:[^()"]|"[^"]*"|\([^()]*\))*\))?[^{]*)?\{\s*(?:\w+\s*:\s*)?(\w+)/.exec(q.replace(/#[^\n]*/g, ""));
  return at?.[1];
}

async function read(req: IncomingMessage): Promise<Uint8Array | undefined> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of req as AsyncIterable<Buffer>) { size += part.length; if (size > MOST) return undefined; parts.push(part); }
  return Buffer.concat(parts);
}

export async function servePractice(practice: Practice, options: { port?: number } = {}): Promise<{ url: string; port: number; close(): Promise<void> }> {
  const routes = new Map(practice.platforms.map((name) => [name, routesOf(practice.on(name).calls())]));
  const server = createServer(async (req, res) => {
    const say = (status: number, error: string) => { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ error })); };
    try {
      const url = new URL(req.url ?? "/", "http://127.0.0.1"), [, name = "", ...rest] = url.pathname.split("/");
      if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host ?? "")) return say(403, "only this machine may ask");
      const route = routes.get(name);
      if (!route) return say(404, `there is no practice platform at /${name}; there is ${practice.platforms.map((p) => `/${p}`).join(", ")}`);
      const bytes = await read(req);
      if (!bytes) return say(413, "that is more than practice takes");
      const path = `/${rest.join("/")}`, body = new TextDecoder().decode(bytes), op = route(req.method ?? "GET", path, url.searchParams, body);
      if (!op) return say(404, `none of the calls this agent may make is ${req.method} ${path}`);
      const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !/^(host|connection|content-length|transfer-encoding|accept-encoding)$/.test(k)).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : v ?? ""]));
      const reply = await practice.transport(name).send({ method: req.method ?? "GET", url: `http://127.0.0.1${path}${url.search}`, headers, ...(bytes.length ? { body } : {}) }, op);
      res.writeHead(reply.status, Object.fromEntries(Object.entries(reply.headers).filter(([, v]) => v !== ""))).end(reply.body);
    } catch (e) {
      // A line that drops is a line that drops here too.
      if (e instanceof TypeError && e.message === "fetch failed") { req.socket.destroy(); return; }
      if (!res.headersSent) say(500, (e as Error).message);
    }
  });
  await new Promise<void>((done, no) => { server.once("error", no); server.listen(options.port ?? 0, "127.0.0.1", done); });
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, port, close: () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); }) };
}
