// Postman collections, version 2. There is no schema in one, so the shape of a body is read from its example.
import { tidyPath } from "./openapi.ts";
import type { Param } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, isObject, NOTE, pagesFrom, plain, type Draft, type Fault, type Files, type Json, type Reading, type Stored } from "./kit.ts";

export function fromExample(value: unknown, depth = 0): Stored {
  if (depth > 6) return { type: "any", more: true };
  if (value === null || value === undefined) return { type: "any" };
  if (Array.isArray(value)) return { type: "array", items: value.length ? fromExample(value[0], depth + 1) : { type: "any" } };
  if (typeof value === "object") { const e = Object.entries(value); return { type: "object", ...(e.length ? { seen: true as const } : {}), ...(e.length ? { fields: Object.fromEntries(e.slice(0, 200).map(([k, v]) => [k, fromExample(v, depth + 1)])) } : {}) }; }
  if (typeof value === "number") return { type: Number.isInteger(value) ? "integer" : "number" };
  if (typeof value === "boolean") return { type: "boolean" };
  return /^\d{4}-\d\d-\d\d(T[\d:.]+(Z|[+-]\d\d:?\d\d)?)?$/.test(String(value)) ? { type: "string", format: String(value).length > 10 ? "date-time" : "date" } : { type: "string" };
}

const words = (d: unknown): string => (typeof d === "string" ? d : isObject(d) && typeof d.content === "string" ? d.content : "");
/** {{blank}} and :blank both become {blank}. */
const blanks = (s: string) => s.replace(/\{\{\s*\$?([^{}]+?)\s*\}\}/g, (_, n: string) => `{${n.replace(/^_+/, "").replace(/\s+/g, "_")}}`);

/** The first version of Postman's format, rewritten as the second. */
function first(old: Json): Json {
  const item = (r: Json): Json => {
    const header = String(r.headers ?? "").split("\n").flatMap((l) => { const m = /^([^:]+):\s*(.*)$/.exec(l); return m ? [{ key: m[1], value: m[2] }] : []; });
    const body = r.dataMode === "raw" ? { mode: "raw", raw: r.rawModeData ?? (typeof r.data === "string" ? r.data : "") } : r.dataMode === "params" ? { mode: "formdata", formdata: r.data } : r.dataMode === "urlencoded" ? { mode: "urlencoded", urlencoded: r.data } : undefined;
    return { name: r.name, request: { method: r.method, url: r.url, description: r.description, header, ...(body ? { body } : {}) } };
  };
  return { info: { name: old.name }, item: (old.requests as Json[]).filter(isObject).map(item) };
}

export function readPostman(files: Files): Reading {
  const file: Json = JSON.parse(files.text(files.main) ?? "");
  let main: Json = isObject(file.collection) ? file.collection : file;
  if (!Array.isArray(main.item) && Array.isArray(main.requests)) main = first(main);
  if (!Array.isArray(main.item)) throw new Error("not a Postman collection");
  const operations: Draft[] = [];
  const skipped: Fault[] = [];
  const seen = new Set<string>();
  const fixed = new Map<string, string>((main.variable ?? []).filter((v: Json) => typeof v?.value === "string" && /^https?:\/\//.test(v.value)).map((v: Json) => [v.key, v.value.replace(/\/$/, "")]));

  // A blank for the API's version that the collection fills in itself is part of the address.
  for (const v of (main.variable ?? []) as Json[]) if (typeof v?.value === "string" && /version$/i.test(v.key ?? "") && /^v?\d[\w.-]*$/.test(v.value)) fixed.set(v.key, v.value);

  const walk = (items: any[], trail: string[]) => {
    for (const item of items) {
      if (!isObject(item)) continue;
      if (Array.isArray(item.item)) { walk(item.item, [...trail, String(item.name ?? "")]); continue; }
      const where = [...trail, item.name].join(" / ");
      const r = typeof item.request === "string" ? { method: "GET", url: item.request } : item.request;
      if (!isObject(r)) { skipped.push({ where, why: "no request in it" }); continue; }
      const written: string = typeof r.url === "string" ? r.url : r.url?.raw ?? [...(r.url?.host ?? []).slice(0, 1), ...(r.url?.path ?? [])].join("/");
      if (!written) { skipped.push({ where, why: "the request has no address" }); continue; }
      let address = written.replace(/\s+/g, "").replace(/#.*$/, "").replace(/\{\{([^{}]+)\}\}/g, (all, n: string) => fixed.get(n.trim()) ?? all);
      const query = address.indexOf("?") < 0 ? "" : address.slice(address.indexOf("?") + 1);
      address = blanks(query || address.endsWith("?") ? address.slice(0, address.indexOf("?")) : address);
      const m = /^(?:(https?:\/\/[^/]*)|(\{[^{}]+\}(?=\/|$)))?(\/.*)?$/.exec(address);
      // "https://login.example.net{site}": a part that most leave empty, never another host.
      const server = m?.[1]?.replace(/^(https?:\/\/[^/{}]+\.[^/{}]+)\{[^{}]+\}$/, "$1");
      const path = tidyPath((m ? m[3] ?? "/" : "/" + address).replace(/\/:([A-Za-z_][\w-]*)/g, "/{$1}").replace(/(.)\/+$/, "$1"));
      const method = String(r.method ?? "GET").toUpperCase();
      if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) { skipped.push({ where, why: `method ${method}` }); continue; }
      const params: Param[] = [];
      const about = new Map<string, string>((isObject(r.url) ? r.url.variable ?? [] : []).map((v: Json) => [v.key, words(v.description)]));
      for (const [, name] of path.matchAll(/\{([^{}]+)\}/g)) if (!params.some((p) => p.name === name)) { const note = plain(about.get(name!), FIELD_NOTE); params.push({ name: name!, in: "path", required: true, type: "string", ...(note ? { note } : {}) }); }
      const asked: Json[] = isObject(r.url) && Array.isArray(r.url.query) ? r.url.query : [...new URLSearchParams(query)].map(([key, value]) => ({ key, value }));
      for (const q of asked) if (q?.key && !params.some((p) => p.name === q.key)) { const note = plain(words(q.description), FIELD_NOTE); params.push({ name: String(q.key), in: "query", required: false, type: fromQuery(q.value), ...(note ? { note } : {}) }); }
      for (const h of Array.isArray(r.header) ? r.header : []) if (h?.key && !h.disabled && !/^(accept|content-type|authorization|user-agent|host|cache-control|cookie|x-api-key|postman-token)$/i.test(h.key) && !params.some((p) => p.name === h.key)) params.push({ name: String(h.key), in: "header", required: false, type: "string" });
      let body: Stored | undefined, type: string | undefined;
      const b = r.body;
      if (isObject(b)) {
        if (b.mode === "raw" && typeof b.raw === "string" && b.raw.trim()) {
          const text = b.raw.replace(/("(?:[^"\\]|\\.)*")|\{\{[^{}]*\}\}/g, (all: string, str: string) => (str ? str : "0"));
          try { body = fromExample(JSON.parse(text)); } catch { body = { type: "any" }; type = /^\s*</.test(b.raw) ? "application/xml" : undefined; }
        } else if (b.mode === "urlencoded" || b.mode === "formdata") {
          const list: Json[] = Array.isArray(b[b.mode]) ? b[b.mode] : [];
          body = { type: "object", fields: Object.fromEntries(list.filter((f) => f?.key).map((f) => { const note = plain(words(f.description), FIELD_NOTE); return [String(f.key), { type: "string" as const, ...(f.type === "file" ? { format: "binary" } : {}), ...(note ? { note } : {}) }]; })) };
          type = b.mode === "urlencoded" ? "application/x-www-form-urlencoded" : "multipart/form-data";
        } else if (b.mode === "graphql") body = { type: "object", fields: { query: { type: "string" }, variables: { type: "object" } }, required: ["query"] };
      }
      const sample = (Array.isArray(item.response) ? item.response : []).find((x: Json) => x?.code >= 200 && x.code < 300 && typeof x.body === "string");
      let result: Stored | undefined;
      if (sample) { try { result = fromExample(JSON.parse(sample.body)); } catch { /* the example is not JSON */ } }
      // Collections often hold the same call several times with different examples.
      const same = `${method} ${server ?? ""}${path} ${/soap|xml/i.test(type ?? "") ? item.name : ""}`;
      if (seen.has(same)) { skipped.push({ where, why: "the same call as one before it" }); continue; }
      seen.add(same);
      const pages = method === "GET" ? pagesFrom(params, Object.keys(result?.fields ?? {})) : undefined;
      operations.push({ name: String(item.name ?? ""), protocol: "rest", method, path, ...(server ? { server } : {}), summary: plain(String(item.name ?? ""), 160), note: plain(words(r.description) || words(item.description), NOTE), params, ...(body ? { body } : {}), ...(type ? { media: type } : {}), ...(result ? { result } : {}), ...(pages ? { pages } : {}) });
    }
  };
  walk(main.item, []);
  return { title: main.info?.name, version: typeof main.info?.version === "string" ? main.info.version : undefined, operations, shapes: {}, skipped };
}
const fromQuery = (v: unknown) => (/^-?\d{1,9}$/.test(String(v ?? "")) ? "integer" : /^(true|false)$/.test(String(v ?? "")) ? "boolean" : "string");
