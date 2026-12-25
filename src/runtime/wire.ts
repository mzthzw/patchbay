// From a call and its values to a request, and from the answer back to values. Nothing here signs in or sends.
import type { Operation, Param, Platform, Shape } from "../catalogue/types.ts";
import { fixed, isObject, listAt, place, MADE_UP } from "./calls.ts";
import { fromXml, soapAnswer, soapRequest, xmlOf } from "./soap.ts";
import { empty, text } from "./values.ts";

export interface Wire { method: string; url: string; headers: Record<string, string>; body?: string | Uint8Array }
export interface Reply { status: number; headers: Record<string, string>; body: string; /** The same as it came. */ data?: Uint8Array; /** Milliseconds it took by the clock of a test. Absent: as long as it really took. */ took?: number }
export interface Transport { send(wire: Wire, op: Operation, signal?: AbortSignal): Promise<Reply> }

/** What a connection adds to every call: the blanks in its address, and headers or parameters all calls carry. */
export interface Base { /** The address of its sandbox, in place of its usual one. */ host?: string; where?: Record<string, string>; always?: { in: "header" | "query" | "path"; name: string; value: string }[]; user?: { name: string; secret: string } }

export class WireError extends Error {}

/** A file to send: its name, type and content. */
export interface FileValue { name: string; type?: string; data: Uint8Array | string }
const isFile = (v: unknown): v is FileValue => isObject(v) && typeof v.name === "string" && (typeof v.data === "string" || v.data instanceof Uint8Array);

export function hostOf(op: Operation, platform: Platform, base?: Pick<Base, "host">): string {
  const bare = (s: string) => s.replace(/\/+$/, ""), usual = bare(platform.host), own = op.call.base && !MADE_UP.test(op.call.base) ? bare(op.call.base) : usual;
  if (!base?.host) return own;
  const there = bare(/^https?:/.test(base.host) ? base.host : `https://${base.host}`), root = (s: string) => /^https?:\/\/[^/]+/.exec(s)?.[0] ?? s;
  if (own === usual || own.startsWith(`${usual}/`)) return (there === root(there) ? there + usual.slice(root(usual).length) : there) + own.slice(usual.length);
  return root(own) === root(usual) ? root(there) + own.slice(root(own).length) : own;
}
/** A key that stands in the address itself, as Telegram's "/bot{token}". Its place stays marked until the request is signed, so an address that is shown or kept never holds it. */
export const keyPlaces = (platform: Pick<Platform, "auth">): string[] => platform.auth.flatMap((a) => (a.kind === "key" && a.in === "path" ? [a.name] : []));
export const placeOf = (name: string) => `%7B${encodeURIComponent(name)}%7D`;
/** Blanks in the address that are neither a parameter nor known. */
export const blanksOf = (op: Operation, platform: Platform): string[] => [...new Set([...`${hostOf(op, platform)}${op.call.path}`.matchAll(/\{\+?([^{}]+)\}/g)].map((m) => m[1]!))].filter((n) => !op.params.some((p) => p.in === "path" && p.name === n) && !keyPlaces(platform).includes(n));

/** The path as sent, or an error naming what was not filled in. */
export function build(op: Operation, platform: Platform, given: Record<string, unknown>, base: Base = {}, /** GraphQL: put after the one thing asked for. */ mark = ""): Wire {
  const placed = place(op, given), headers: Record<string, string> = {};
  if (placed.unknown.length) throw new WireError(`${op.id} takes no ${placed.unknown.map((n) => `"${n}"`).join(", ")}`);
  const always = base.always ?? [];
  const known = (name: string) => placed.path[name] ?? base.where?.[name] ?? always.find((a) => a.in === "path" && a.name === name)?.value;
  const fill = (s: string) => s.replace(/\{(\+?)([^{}]+)\}/g, (_, open: string, name: string) => {
    const v = known(name);
    if (empty(v)) throw new WireError(`${op.id} needs "${name}" for its address`);
    const one = Array.isArray(v) ? v.map(text).join(",") : text(v);
    // A value may not climb out of its place in the path.
    if (/^\.{1,2}$/.test(one) || (open && one.split("/").some((p) => p === ".." || p === "."))) throw new WireError(`"${name}" cannot be ${JSON.stringify(one)}`);
    return open ? one.split("/").map(encodeURIComponent).join("/") : encodeURIComponent(one);
  });
  const host = hostOf(op, platform, base).replace(/\{([^{}]+)\}/g, (_, name: string) => {
    if (keyPlaces(platform).includes(name)) return placeOf(name);
    const v = known(name);
    if (empty(v)) throw new WireError(`${platform.name} needs its ${platform.blanks.find((b) => b.name === name)?.label.toLowerCase() ?? `"${name}"`}`);
    if (!/^[\w.-]+(:\d{1,5})?$/.test(text(v))) throw new WireError(`"${name}" cannot be ${JSON.stringify(v)}: it is part of an address`);
    return text(v);
  });
  const url = new URL(host + fill(op.call.path));
  for (const p of op.params) {
    // What there is only one of is sent without being asked for.
    const v = placed[p.in][p.name] ?? (p.in !== "path" && p.choices?.length === 1 && p.required ? p.choices[0] : fixed(op, p) && p.in === "query" ? p.example : undefined);
    if (v === undefined || v === null || p.in === "path") continue;
    if (p.in === "query") query(url.searchParams, p, v); else headers[p.name] = text(v);
  }
  for (const a of always) if (a.in === "header") headers[a.name] ??= a.value; else if (a.in === "query" && !url.searchParams.has(a.name)) url.searchParams.set(a.name, a.value);
  const wire: Wire = { method: op.call.method, url: url.href, headers };
  if (op.call.protocol === "soap") return { ...wire, headers: { ...headers, "Content-Type": /soap\+xml/.test(op.media ?? "") ? `application/soap+xml; charset=utf-8${op.call.action ? `; action="${op.call.action}"` : ""}` : "text/xml; charset=utf-8", ...(op.call.action && !/soap\+xml/.test(op.media ?? "") ? { SOAPAction: `"${op.call.action}"` } : {}) }, body: soapRequest(op, placed.body, base.user) };
  headers.Accept ??= "application/json";
  if (op.call.protocol === "graphql") return { ...wire, headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ query: graphql(op, isObject(placed.body) ? placed.body : {}, mark) }) };
  if (op.call.protocol === "rpc" && op.call.action && /x-amz-json/.test(op.media ?? "")) headers["X-Amz-Target"] = op.call.action;
  if (placed.body === undefined) { if (op.body && op.call.method !== "GET" && op.media === undefined) return { ...wire, headers: { ...headers, "Content-Type": "application/json" }, body: "{}" }; return wire; }
  const media = op.media ?? "application/json";
  if (/x-www-form-urlencoded/.test(media)) { const q = new URLSearchParams(op.call.action && op.call.protocol === "rpc" ? { Action: op.call.action } : {}); if (isObject(placed.body)) for (const [k, v] of Object.entries(placed.body)) brackets(q, k, v); return { ...wire, headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" }, body: q.toString() }; }
  if (/^multipart/.test(media)) { const { type, body } = multipart(placed.body); return { ...wire, headers: { ...headers, "Content-Type": type }, body }; }
  if (/json|^\*|\/\*$/.test(media)) return { ...wire, headers: { ...headers, "Content-Type": /\*$/.test(media) ? "application/json" : media }, body: JSON.stringify(placed.body) };
  if (/xml/.test(media)) return { ...wire, headers: { ...headers, Accept: media, "Content-Type": media }, body: xmlOf(op.record.replace(/\s+/g, ""), placed.body, op.body) };
  const file = isFile(placed.body) ? placed.body : isObject(placed.body) && isFile(placed.body.file) ? placed.body.file : undefined;
  return { ...wire, headers: { ...headers, "Content-Type": file?.type ?? media }, body: file ? file.data : text(placed.body) };
}

function query(q: URLSearchParams, p: Param, v: unknown) {
  // How a list is written, where the description says: "a,b", "ids[]=a&ids[]=b". Otherwise the name is repeated.
  const how = p.list;
  if (Array.isArray(v)) { if (how && how !== "[]") q.append(p.name, v.map(text).join(how)); else for (const x of v) q.append(how === "[]" && !p.name.endsWith("[]") ? `${p.name}[]` : p.name, text(x)); return; }
  if (isObject(v)) { if (p.type === "object") return brackets(q, p.name, v); q.append(p.name, JSON.stringify(v)); return; }
  q.append(p.name, text(v));
}
function brackets(q: URLSearchParams, name: string, v: unknown) {
  if (v === undefined) return;
  if (Array.isArray(v)) return v.forEach((x, i) => brackets(q, `${name}[${i}]`, x));
  if (isObject(v)) { for (const [k, x] of Object.entries(v)) brackets(q, `${name}[${k}]`, x); return; }
  q.append(name, text(v));
}
function multipart(body: unknown): { type: string; body: Uint8Array } {
  const mark = `patchbay-${crypto.randomUUID()}`, parts: Uint8Array[] = [], put = (s: string | Uint8Array) => parts.push(typeof s === "string" ? new TextEncoder().encode(s) : s);
  const name = (s: string) => s.replace(/[\r\n"]/g, "_");
  for (const [k, v] of Object.entries(isObject(body) ? body : { file: body })) for (const x of Array.isArray(v) && v.some(isFile) ? v : [v]) {
    if (x === undefined || x === null) continue;
    put(`--${mark}\r\nContent-Disposition: form-data; name="${name(k)}"`);
    if (isFile(x)) { put(`; filename="${name(x.name)}"\r\nContent-Type: ${name(x.type ?? "application/octet-stream")}\r\n\r\n`); put(x.data); } else put(`${typeof x === "object" ? "\r\nContent-Type: application/json" : ""}\r\n\r\n${text(x)}`);
    put("\r\n");
  }
  put(`--${mark}--\r\n`);
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return { type: `multipart/form-data; boundary=${mark}`, body: all };
}

// ---- GraphQL

/** A value as GraphQL writes it. An enum is a bare word, which the description shows by listing its choices. */
function literal(v: unknown, s: Shape | undefined): string {
  if (Array.isArray(v)) return `[${v.map((x) => literal(x, s?.type === "array" ? s.items : s)).join(", ")}]`;
  if (isObject(v)) return `{${Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => `${k}: ${literal(x, s?.fields?.[k])}`).join(", ")}}`;
  if (s?.type === "array") s = s.items;
  if (typeof v === "string" && s?.choices?.includes(v) && /^[_A-Za-z]\w*$/.test(v)) return v;
  if (typeof v === "string" && (s?.type === "integer" || s?.type === "number") && v.trim() !== "" && !Number.isNaN(Number(v))) return v;
  return JSON.stringify(v ?? null);
}
function graphql(op: Operation, args: Record<string, unknown>, mark: string): string {
  const sent = { ...args };
  // Lists have no size of their own here and many services refuse a list without one.
  const size = op.pages?.size, most = rowsOf(op);
  if (size && sent.last === undefined) sent[size] = Math.min(Number(sent[size] ?? most) || most, most);
  const inner = Object.entries(sent).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${literal(v, op.body?.fields?.[k])}`).join(", ");
  return `${op.effect === "read" ? "query" : "mutation"} { ${op.call.action}${inner ? `(${inner})` : ""}${mark && ` ${mark}`}${choose(asked(op), manyOf(op))} }`;
}
/**
 * What a question weighs, as these services count it: one for each thing, times how many of it are asked for. Shopify
 * refuses one over 1,000 before it runs, whatever the plan. https://shopify.dev/docs/apps/build/apis/graphql-admin/rate-limits
 */
const MOST = 900, ROWS = 50, INNER = [20, 10, 5, 2];
export function weight(s: Shape | undefined, many: number): number {
  if (s?.type === "array") s = s.items;
  if (s?.type !== "object") return 0;
  const f = Object.entries(s.fields ?? {}), list = !!(s.fields?.nodes ?? s.fields?.edges);
  return 1 + f.reduce((n, [k, x]) => n + weight(x, many) * (list && (k === "nodes" || k === "edges") ? many : 1), 0);
}
/** How many rows of this list fit in one question. The rest is on the next pages. */
export const rowsOf = (op: Operation): number => (op.call.protocol === "graphql" && op.pages?.size ? Math.max(1, Math.min(ROWS, Math.floor(MOST / Math.max(1, weight(asked(op), 1))))) : ROWS);
/** How many of each list inside one record fit. */
export const manyOf = (op: Operation): number => (op.pages ? 1 : INNER.find((n) => weight(asked(op), n) <= MOST) ?? 1);
/**
 * What a GraphQL answer has in it, since only what is asked for comes back: plain fields, and one level into what they point
 * at. A list inside a record that stands in a list itself costs a page for each, and is asked for by opening that record.
 * Practice answers with the same and no more, and the check reads its names from here.
 */
export function asked(op: Pick<Operation, "call" | "result">): Shape | undefined {
  if (op.call.protocol !== "graphql" || !op.result) return op.result;
  let is = picks.get(op.result);
  // A shape grows when more of it is looked up.
  const size = Object.keys((op.result.type === "array" ? op.result.items : op.result)?.fields ?? {}).length;
  if (!is || is.size !== size) picks.set(op.result, is = { size, shape: pick(op.result, 0) });
  return is.shape;
}
const picks = new WeakMap<Shape, { size: number; shape: Shape }>();
function pick(s: Shape, deep: number): Shape {
  if (s.type === "array") return s.items ? { ...s, items: pick(s.items, deep) } : s;
  if (s.type !== "object" || !s.fields) return s;
  const fields: Record<string, Shape> = {}, many = !!s.fields.nodes;
  for (const [k, f] of Object.entries(s.fields)) {
    if (many && k === "edges") continue;
    const inner = f.type === "array" ? f.items : f;
    if (inner?.type !== "object") { if (!f.more) fields[k] = f; continue; }
    if (!inner.fields) continue;
    const list = inner.fields.nodes || inner.fields.edges, row = k === "nodes" || k === "edges" || k === "node";
    if (deep >= 3 || (list && deep > 0) || (deep >= 1 && f.type === "array" && !row)) continue;
    const is = deep >= 2 || (deep >= 1 && !row && k !== "pageInfo") ? short(inner) : pick(inner, row ? 1 : deep + 1);
    if (is.type === "object" && !Object.keys(is.fields ?? {}).length) continue;
    fields[k] = f.type === "array" ? { ...f, items: is } : is;
  }
  return { ...s, fields };
}
const PLAIN = /^(id|name|title|email|displayName|key|identifier|number|url|state|status|login|amount|currencyCode|hasNextPage|endCursor)$/;
/** What says which one it is, and an amount that stands one deeper: a price is { shopMoney: { amount, currencyCode } }. */
function short(s: Shape): Shape {
  const all = Object.entries(s.fields ?? {}), own = all.filter(([k, f]) => f.type !== "object" && f.type !== "array" && PLAIN.test(k));
  const under = own.length ? [] : all.filter(([, f]) => f.type === "object" && f.fields?.amount && f.fields.amount.type !== "object").map(([k, f]) => [k, short(f)] as const);
  return { ...s, fields: Object.fromEntries(under.length ? under : own) };
}
/** That, as a question. */
function choose(s: Shape | undefined, many: number): string {
  if (s?.type === "array") s = s.items;
  if (!s || s.type !== "object") return "";
  return ` { ${Object.entries(s.fields ?? {}).map(([k, f]) => { const inner = f.type === "array" ? f.items : f; return `${k}${inner?.fields?.nodes || inner?.fields?.edges ? `(first: ${many})` : ""}${choose(inner, many)}`; }).join(" ") || "__typename"} }`;
}

// ---- answers

export type Answer = { ok: true; status: number; value: unknown; next?: string } | { ok: false; status: number; says: string; code?: string; wait?: number; value?: unknown };

/** The answer as values, or why there is none. `reason`: where the platform puts it, from its facts. */
export function answer(op: Operation, reply: Reply, reason?: string): Answer {
  const head = Object.fromEntries(Object.entries(reply.headers).map(([k, v]) => [k.toLowerCase(), v]));
  const after = head["retry-after"], wait = after === undefined ? undefined : /^\d+(\.\d+)?$/.test(after) ? Number(after) : Math.max(0, Math.ceil((Date.parse(after) - Date.now()) / 1000));
  const no = (says: string, value?: unknown, code?: string): Answer => ({ ok: false, status: reply.status, says: says.slice(0, 600), ...(code ? { code } : {}), ...(wait !== undefined && !Number.isNaN(wait) ? { wait } : {}), ...(value !== undefined ? { value } : {}) });
  const good = reply.status >= 200 && reply.status < 300;
  if (op.call.protocol === "soap" && /<(\w+:)?Envelope/.test(reply.body)) {
    let got: ReturnType<typeof soapAnswer>;
    try { got = soapAnswer(op, reply.body); } catch (e) { return no(`the answer could not be read: ${(e as Error).message}`); }
    return "fault" in got ? no(got.fault, undefined, got.code) : { ok: true, status: reply.status, value: got.value };
  }
  let value: unknown = reply.body;
  if (reply.body && (/json/.test(head["content-type"] ?? "") || /^\s*[[{]/.test(reply.body))) { try { value = JSON.parse(reply.body.replace(/^\uFEFF/, "")); } catch { if (good) return no("the answer is not the JSON it says it is"); } }
  else if (/xml/.test(head["content-type"] ?? "") && good) { try { value = fromXml(reply.body, op.result); } catch { /* kept as text */ } }
  if (!good) return no(why(value, reason) ?? `answered ${reply.status}`, value, isObject(value) ? text(deep(value, ["code", "error_code", "errorCode", "ErrorNumber", "type"])) || undefined : undefined);
  if (op.call.protocol === "graphql" && isObject(value)) {
    const errors = value.errors;
    if (Array.isArray(errors) ? errors.length : !empty(errors)) {
      const all = Array.isArray(errors) ? errors : [errors], codes = all.map((e) => (isObject(e) ? text(deep(e, ["code", "type"])) : "")).join(" "), got = no(all.map((e) => (isObject(e) ? text(e.message) || JSON.stringify(e) : text(e))).join("; "), value, codes.trim() || undefined);
      // It says that it is busy, or not working, in an answer that is otherwise well.
      return /THROTTLED|RATE_?LIMIT|TOO_MANY/i.test(codes) ? { ...got, status: 429 } : /INTERNAL_SERVER_ERROR|SERVICE_UNAVAILABLE/i.test(codes) ? { ...got, status: 503 } : got;
    }
    if (!("data" in value)) return no(why(value, reason) ?? "the answer has no data in it", value);
    const own = isObject(value.data) ? value.data[op.call.action ?? ""] : undefined;
    const said = isObject(own) ? own.userErrors ?? own.errors : undefined;
    if (Array.isArray(said) && said.length) return no(said.map((e) => (isObject(e) ? text(e.message) : text(e))).join("; "), own);
    return { ok: true, status: reply.status, value: own ?? null };
  }
  // Some answer 200 and say no inside: { ok: false, error: "channel_not_found" }.
  if (isObject(value) && (value.ok === false || value.success === false) && (value.error !== undefined || value.errors !== undefined || value.message !== undefined)) return no(why(value, reason) ?? "refused", value, typeof value.error === "string" ? value.error : undefined);
  const link = /<([^>]+)>\s*;\s*rel="?next"?/i.exec(head.link ?? "")?.[1];
  return { ok: true, status: reply.status, value: reply.body === "" ? undefined : value, ...(link ? { next: link } : {}) };
}
const deep = (v: unknown, names: string[], left = 3): unknown => { if (!isObject(v)) return Array.isArray(v) && left > 0 ? deep(v[0], names, left - 1) : undefined; for (const n of names) if (v[n] !== undefined && typeof v[n] !== "object") return v[n]; if (left > 0) for (const x of Object.values(v)) if (typeof x === "object") { const got = deep(x, names, left - 1); if (got !== undefined) return got; } return undefined; };
function why(value: unknown, reason?: string): string | undefined {
  if (typeof value === "string") return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() || undefined;
  if (reason) { const got = reason.replace(/\[(\d*|\*)\]/g, ".$1").split(".").filter(Boolean).reduce<unknown>((v, k) => (Array.isArray(v) ? (/^\d+$/.test(k) ? v[Number(k)] : k === "*" ? v[0] : isObject(v[0]) ? v[0][k] : undefined) : isObject(v) ? v[k] : undefined), value); if (!empty(got)) return text(got); }
  const details: string[] = [];
  const look = (v: unknown, left: number) => { if (Array.isArray(v)) return v.forEach((x) => look(x, left)); if (!isObject(v) || left < 0) return; for (const [k, x] of Object.entries(v)) if (typeof x === "string" && x && /^(message|detail|details|error_?description|title|reason|description|error|error_?message|errorsummary)$/i.test(k)) details.push(x); else if (typeof x === "object") look(x, left - 1); };
  look(value, 4);
  return details.length ? [...new Set(details)].join("; ") : undefined;
}

/** The records of a list answer, wherever the platform puts them. */
export function listOf(op: Operation, value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  const at = listAt(op.result, op.record);
  const got = at?.reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), value);
  return Array.isArray(got) ? got : undefined;
}

/** What to send for the page after this one. Undefined: there is none. */
export function nextPage(op: Operation, given: Record<string, unknown>, got: { value: unknown; next?: string }, seen: number): { given: Record<string, unknown> } | { url: string } | undefined {
  const p = op.pages;
  if (got.next) return { url: got.next };
  if (!p) return undefined;
  const rows = listOf(op, got.value), said = p.next && isObject(got.value) ? along(got.value, p.next.replace(/^result\./, "")) : undefined;
  if (!rows?.length) return undefined;
  const more = isObject(got.value) ? deep(got.value, ["has_more", "hasMore", "hasNextPage", "more"], 2) : undefined;
  if (more === false) return undefined;
  if (typeof said === "string" && /^https?:\/\//.test(said)) return { url: said };
  if (!empty(said) && said !== false) return { given: { ...given, [p.ask]: said } };
  if (p.next && p.how !== "page" && p.how !== "offset") return undefined;
  if (p.how === "offset") return short_(p, given, rows) ? undefined : { given: { ...given, [p.ask]: seen } };
  if (p.how === "page") return short_(p, given, rows) ? undefined : { given: { ...given, [p.ask]: Number(given[p.ask] ?? 1) + 1 } };
  const last = rows.at(-1);
  // "Start after this one."
  if (p.how === "cursor" && isObject(last) && /after/i.test(p.ask) && more === true) return { given: { ...given, [p.ask]: last.id } };
  return undefined;
}
const short_ = (p: NonNullable<Operation["pages"]>, given: Record<string, unknown>, rows: unknown[]) => { const size = p.size ? Number(given[p.size]) : NaN; return Number.isFinite(size) && size > 0 && rows.length < size; };
/** Follows a dotted name, where a name may hold a dot itself: "@odata.nextLink". */
function along(v: unknown, path: string): unknown { if (!isObject(v)) return undefined; if (path in v) return v[path]; for (let i = path.indexOf("."); i > 0; i = path.indexOf(".", i + 1)) { const head = path.slice(0, i); if (isObject(v[head])) return along(v[head], path.slice(i + 1)); } return undefined; }
