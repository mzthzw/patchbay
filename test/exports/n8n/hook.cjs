// Loaded into n8n before anything else, so that workflows can be run exactly as they are written: a request to a platform's
// own address is answered by the practice platform on this machine. Any other address outside this machine is refused, so
// a test can never reach a live service. PATCHBAY_HOSTS: { "api.xero.com": "http://127.0.0.1:4000/xero" }, * for any part.
"use strict";
const http = require("node:http"), https = require("node:https"), { appendFileSync } = require("node:fs");
const map = Object.entries(JSON.parse(process.env.PATCHBAY_HOSTS || "{}")).map(([host, to]) => [new RegExp(`^${host.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^.]+")}$`, "i"), new URL(to)]);
const HERE = /^(127\.0\.0\.1|localhost|::1|\[::1\])$/i;
const note = (line) => { if (process.env.PATCHBAY_LOG) appendFileSync(process.env.PATCHBAY_LOG, `${line}\n`); };
const placeOf = (host) => map.find(([re]) => re.test(host))?.[1];

for (const [mod, scheme] of [[http, "http:"], [https, "https:"]]) {
  const request = mod.request.bind(mod), plain = http.request.bind(http);
  const own = mod === http ? request : plain;
  mod.request = function (...args) {
    let url, options = {}, done;
    if (typeof args[0] === "string" || args[0] instanceof URL) { url = new URL(args[0]); options = typeof args[1] === "object" && args[1] ? args[1] : {}; done = args.find((a) => typeof a === "function"); }
    else { options = args[0] ?? {}; done = args[1]; }
    if (options.socketPath) return request(...args);
    const host = String(options.hostname ?? options.host ?? url?.hostname ?? "localhost").replace(/:\d+$/, "");
    if (HERE.test(host)) return request(...args);
    const to = placeOf(host);
    if (!to) { note(`refused ${scheme}//${host}`); const e = new Error(`${host} is not on this machine, and this is a test`); e.code = "ECONNREFUSED"; return own({ host: "127.0.0.1", port: 9, path: "/" }, done).once("newListener", () => {}).destroy(e); }
    const path = options.path ?? (url ? url.pathname + url.search : "/");
    const headers = Object.fromEntries(Object.entries(options.headers ?? {}).filter(([k]) => k.toLowerCase() !== "host"));
    return own({ method: options.method ?? "GET", hostname: to.hostname, port: to.port, path: to.pathname.replace(/\/$/, "") + path, headers: { ...headers, host: to.host }, ...(options.timeout ? { timeout: options.timeout } : {}), ...(options.signal ? { signal: options.signal } : {}), ...(options.auth ? { auth: options.auth } : {}) }, done);
  };
  mod.get = function (...args) { const r = mod.request(...args); r.end(); return r; };
}

const go = globalThis.fetch;
globalThis.fetch = async function (what, init = {}) {
  const asked = what instanceof Request ? what.url : String(what), url = new URL(asked);
  if (HERE.test(url.hostname) || !/^https?:$/.test(url.protocol)) return go(what, init);
  const to = placeOf(url.hostname);
  if (!to) { note(`refused ${url.origin}`); throw new TypeError("fetch failed", { cause: new Error(`${url.hostname} is not on this machine, and this is a test`) }); }
  const next = to.origin + to.pathname.replace(/\/$/, "") + url.pathname + url.search, { dispatcher: _, ...rest } = init;
  return go(what instanceof Request ? new Request(next, what) : next, rest);
};
