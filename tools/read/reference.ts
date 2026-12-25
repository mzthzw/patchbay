// Reference pages written for people, where a vendor publishes nothing else: a heading, "POST /tickets", and a table of
// what it takes. Only that is taken: method, address, names and types, and the rights it needs where they are listed.
import { FIELD_NOTE, isObject, NOTE, pagesFrom, plain, decode, type Draft, type Reader, type Stored } from "./kit.ts";
import { topFields } from "./shape.ts";
import type { Param } from "../../src/catalogue/types.ts";

type Block = { k: "h"; level: number; text: string } | { k: "pre" | "text"; text: string } | { k: "row"; cells: string[]; head: boolean } | { k: "term"; name: string; text: string; type: string; need: string };
const tidy = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const code = (s: string) => decode(s.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")).trim();

/** The same of a page in Markdown. A field is "**name** string required" with what it is below it. */
function marked(page: string): Block[] {
  const out: Block[] = [];
  const text = page.replace(/^(`{3,})[^\n]*\n([\s\S]*?)\n\1[ \t]*$/gm, (_, __, inside: string) => { out.push({ k: "pre", text: inside }); return `\u0001${out.length - 1}`; });
  const code = out.splice(0), clean = (s: string) => plain(s, 2000);
  for (const raw of text.split("\n")) {
    const l = raw.trim(), last = out.at(-1);
    if (!l) continue;
    if (l[0] === "\u0001") { out.push(code[Number(l.slice(1))]!); continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(l), f = /^\*\*([\w$.@[\]-]+)\*\*\s*([a-z][\w-]*(?:\\?\[\\?\])*)((?:\s+(?:nullable|required|deprecated|<[^>]*>|\([^)]*\)))*)$/.exec(l.replace(/\\_/g, "_"));
    // A field with any name the sender likes.
    const free = /^\*\*property name\\?\*\*\*\s*(\w*)/.exec(l);
    if (free) { out.push({ k: "term", name: "*", type: free[1]!, need: "", text: "" }); continue; }
    if (h) out.push({ k: "h", level: h[1]!.length, text: clean(h[2]!) });
    else if (/^\|.*\|$/.test(l)) { if (/^[|\s:-]*-[|\s:-]*$/.test(l)) { if (last?.k === "row") last.head = true; } else if (!/^[|\s:-]+$/.test(l)) out.push({ k: "row", cells: l.slice(1, -1).split(/(?<!\\)\|/).map(clean), head: last?.k !== "row" }); }
    else if (f) out.push({ k: "term", name: f[1]!, type: (f[2] ?? "").replace(/\\/g, ""), need: f[3]!.trim(), text: "" });
    else if (/^\*\*[^*]+\*\*$/.test(l)) out.push({ k: "h", level: 6, text: clean(l) });
    else if (last?.k === "term" && !last.text && !/^[-*] /.test(l) && !/^\*\*(Possible|Default)/.test(l)) last.text = clean(l);
    else out.push({ k: "text", text: clean(l.replace(/^(?:[-*]|\d+\.)\s+/, "")) });
  }
  return out.filter((b) => b.k !== "text" || b.text);
}

/** The page as headings, code, table rows and lines of text, in the order they stand. */
function blocks(page: string): Block[] {
  if (!/<(h[1-6]|pre|table|div)\b/i.test(page)) return marked(page);
  const out: Block[] = [];
  const html = page.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|svg|nav|head)\b[\s\S]*?<\/\1>/gi, " ").replace(/<span class="?[\w-]+-(?:tag|badge)"?>[^<]*<\/span>/gi, " ").replace(/<td class="gutter[\s\S]*?<\/td>/gi, "");
  const lines = (s: string) => { for (const l of s.replace(/<\/?(p|div|li|ul|ol|section|br|table|tbody|thead|dl|aside|blockquote|code)\b[^>]*>/gi, "\n").split("\n")) { const t = tidy(l); if (t) out.push({ k: "text", text: t }); } };
  // A heading that is never closed must not swallow the page.
  const part = /<h([1-6])\b[^>]*>((?:(?!<h[1-6]\b)[\s\S]){0,900}?)<\/h\1>|<pre\b[^>]*>([\s\S]*?)<\/pre>|<tr\b[^>]*>([\s\S]*?)<\/tr>|<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi;
  let at = 0;
  for (const m of html.matchAll(part)) {
    lines(html.slice(at, m.index)); at = m.index + m[0].length;
    if (m[1]) out.push({ k: "h", level: Number(m[1]), text: tidy(m[2]!) });
    else if (m[3] !== undefined) out.push({ k: "pre", text: code(m[3]) });
    else if (m[4] !== undefined) out.push({ k: "row", cells: [...m[4].matchAll(/<t([dh])\b[^>]*>([\s\S]*?)<\/t\1>/gi)].map((c) => tidy(c[2]!)), head: /<th\b/i.test(m[4]) });
    else { const span = (c: string) => tidy(new RegExp(`<span class="${c}">([\\s\\S]*?)</span>`).exec(m[6]!)?.[1] ?? ""); out.push({ k: "term", name: tidy(m[5]!), type: span("type"), need: span("usage"), text: tidy(m[6]!.replace(/<(span|pre|code class="example")[\s\S]*?<\/(span|pre|code)>/g, " ")) }); }
  }
  lines(html.slice(at));
  return out;
}

/** Leaves out tables of values and of steps: "Stage | Value", "From | To". Only one that begins with names tells what a call takes. */
function ofNames(all: Block[]): Block[] {
  let other = false;
  return all.filter((b) => {
    if (b.k !== "row") { other = false; return true; }
    // A field whose own fields are a table inside its row looks like a head, and is none.
    if (b.head) other = b.cells.length > 1 && !!b.cells[0] && !(/^[a-z][a-z_\d]*$/.test(b.cells[0]) && TYPE.test(b.cells[1]!)) && !/attribute|param|field|name|key|propert|argument|option|element|column|variable|member|query|\bid\b|input/i.test(b.cells[0]);
    return !other;
  });
}

const CALL = /^(GET|POST|PUT|PATCH|DELETE)\s*:?\s+((?:https?:\/\/[^\s/]+)?\/[^\s?]*)(\?\S*)?$/i, ALONE = /^(GET|POST|PUT|PATCH|DELETE)$/i, PATH = /^((?:https?:\/\/[^\s/]+)?\/[^\s?]*)(\?\S*)?$/;
const PLAIN = /^(http requests?|definitions?.*|examples?.*|(.*\b)?requests?|(.*\b)?responses?.*|(.*\b)?(parameters|arguments|attributes|fields)|oauth.*|errors?.*|notes?:?|headers|returns|sample.*|usage|availability.*|javascript|curl)$/i;
const TYPE = /^(array|list|hash|object|string|text|integer|int|number|float|decimal|double|boolean|bool|date-?time|datetime|timestamp|date|time|file|uuid|uri|url|email|mixed|enum|dictionary|collection|json|id)\b/i;
function typed(said: string): Stored {
  const s = said.toLowerCase();
  const one = (t: string): Stored => /^(int|integer|long)/.test(t) ? { type: "integer" } : /^(number|float|decimal|double)/.test(t) ? { type: "number" } : /^bool/.test(t) ? { type: "boolean" } : /^(date-?time|timestamp)/.test(t) ? { type: "string", format: "date-time" } : /^date/.test(t) ? { type: "string", format: "date" } : /^(object|hash|dictionary|json)/.test(t) ? { type: "object" } : /^(mixed|enum|file)/.test(t) || !t ? { type: "any" } : { type: "string" };
  if (/^(array|list|collection)\b|\[\]$/.test(s)) { const of = one(s.replace(/^(array|list|collection)( of)?[\s:<(]*/, "").replace(/\[\]$/, "").replace(/^(strings|integers|numbers|objects|dates|hashes)/, (x) => x.replace(/e?s$/, ""))); return { type: "array", ...(of.type === "any" ? {} : { items: of }) }; }
  return one(s);
}
/** What a sample shows: the names in it and the kinds of value, never the values. */
export function shown(v: unknown, deep = 0): Stored {
  if (Array.isArray(v)) return { type: "array", ...(v.length && deep < 6 ? { items: shown(v[0], deep + 1) } : {}) };
  if (isObject(v)) { const f = Object.entries(v).filter(([k]) => /^[\w$.@: -]{1,60}$/.test(k) && k !== "__proto__"); return { type: "object", ...(f.length && deep < 6 ? { seen: true as const } : {}), ...(f.length && deep < 6 ? { fields: Object.fromEntries(f.map(([k, x]) => [k, shown(x, deep + 1)])) } : {}) }; }
  return v === null || v === undefined ? { type: "any" } : typeof v === "number" ? { type: "number" } : typeof v === "boolean" ? { type: "boolean" } : /^\d{4}-\d\d-\d\dT/.test(String(v)) ? { type: "string", format: "date-time" } : { type: "string" };
}
function sampleIn(text: string): unknown {
  const from = text.search(/[{[]\s*(["{[\]}]|$)/); if (from < 0) return;
  const to = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]")); if (to < from) return;
  const s = text.slice(from, to + 1).replace(/\\\n/g, "\n").replace(/,(\s*[}\]])/g, "$1").replace(/\.\.\.,?/g, "");
  try { const v = JSON.parse(s) as unknown; return typeof v === "object" ? v : undefined; } catch { return; }
}

interface Row { name: string; type: Stored; needed: boolean; note: string; readOnly: boolean; see?: string; where?: "path" | "query" }
/** One line of a table of what goes in, or nothing where it is of something else. */
function rowOf(b: Block, where: Row["where"]): Row | undefined {
  let name = "", rest = "", type = "", note = "";
  if (b.k === "term") { name = b.name; type = b.type; note = b.text; rest = b.need; }
  else if (b.k === "row" && b.cells.length > 1 && !b.head) {
    const m = /^([\w$@.[\]-]+?):?(?:\s+(.*))?$/.exec(b.cells[0]!.replace(/\s*\*$/, "")); if (!m) return;
    name = m[1]!; rest = m[2] ?? "";
    const more = b.cells.slice(1);
    const t = [rest, ...more.slice(0, -1), ...(more.length === 1 && TYPE.test(more[0]!) && more[0]!.length < 25 ? more : [])].find((c) => TYPE.test(c.trim())); type = t ?? "";
    note = more.at(-1) === type && more.length > 1 ? "" : more.at(-1)!; rest += ` ${more.slice(0, -1).filter((c) => c !== t).join(" ")}${t === rest ? "" : ` ${t ?? ""}`}`;
    const kind = /JSON data type: ([\w ]+)/i.exec(note)?.[1]; if (!type && kind) type = kind;
  } else return;
  if (!/^[A-Za-z_$@][\w$@.[\]-]*$/.test(name) || /^(attribute|parameter|param|name|field|key|argument|property|header|code|type)$/i.test(name) && /^(type|description|value|required)$/i.test(note)) return;
  const needed = /\b(required|mandatory)\b(?! (if|when|unless|for|in|on))/i.test(rest) && !/(optional|one of|not required|either)/i.test(rest) || /^\s*(yes|true)\s*$/i.test(rest);
  const see = /See (?:the )?(.{3,60}? (?:properties|attributes|fields))\b/i.exec(note)?.[1];
  return { name, type: typed(type.trim()), needed, note: plain(note.replace(/\b(read|write)-only\b\.?|\bmandatory\b|JSON data type:.*$/gi, " "), FIELD_NOTE), readOnly: /\bread[- ]only\b/i.test(note), ...(see ? { see: see.toLowerCase() } : {}), ...(where ? { where } : {}) };
}

export const readReference: Reader = (files, source) => {
  // The part of the address that every call shares stands in some places and not in others.
  const shared = source.base ? new URL(source.base.replace(/[{}]/g, ""), "https://any.example").pathname.replace(/\/+$/, "") : "", root = shared ? new RegExp(`^${shared.replace(/[.]/g, "\\.")}(?=/|$)`) : /^$/;
  const from = new Map<string, string>(), operations: Draft[] = [], shapes: Record<string, Stored> = {}, skipped: { where: string; why: string }[] = [], had = new Set<string>();
  for (const url of files.all?.() ?? [files.main]) {
    const text = files.text(url); if (!text) continue;
    const all = ofNames(blocks(text));
    // Tables with a heading of their own, "Order properties", which the calls beside them speak of.
    const tables = new Map<string, Row[]>(), first = new Map<number, string>();
    const above: number[] = []; { const open: number[] = []; all.forEach((b, i) => { if (b.k === "h") { while (open.length && (all[open.at(-1)!] as { level: number }).level >= b.level) open.pop(); above[i] = open.at(-1) ?? -1; open.push(i); } }); }
    let heading = "", group = -1, called = -1;
    all.forEach((b, i) => {
      if (b.k === "h") { group = above[i]!; heading = b.text.toLowerCase(); if (/^(attributes|properties)$/.test(heading) && called < group && group >= 0) heading = `${(all[group] as { text: string }).text.toLowerCase()} ${heading}`; }
      else if ((b.k === "row" || b.k === "term") && /\b(properties|attributes|schema)$/.test(heading) && called < group && !/^(request|query|path|response)?\s*(properties|attributes)$/.test(heading)) { const r = rowOf(b, undefined); if (r) { tables.set(heading, [...(tables.get(heading) ?? []), r]); if (!first.has(group)) first.set(group, heading); } }
      if ((b.k === "pre" || b.k === "text" || b.k === "h") && (CALL.test(b.text.split("\n")[0]!.trim()) || ALONE.test(b.text))) called = i;
    });
    const nest = (rows: Row[], deep = 0): Stored => {
      const out: Stored = { type: "object" };
      for (const r of rows) {
        const steps = r.name.replace(/\[(\w*)\]/g, ".$1").replace(/\.$/, "").split(".").map((x) => x || "0").filter((x) => !/^\d+$/.test(x));
        let at = out;
        steps.forEach((step, i) => {
          if (at.type === "array") at = (at.items ??= { type: "object" });
          if (i < steps.length - 1) { at = ((at.fields ??= {})[step] ??= { type: "object" }); if (at.type !== "array") at.type = "object"; return; }
          const s: Stored = { ...r.type, ...(r.note ? { note: r.note } : {}), ...(r.readOnly ? { readOnly: true as const } : {}) };
          const inner = r.see && deep < 3 ? tables.get(r.see) : undefined;
          if (inner) { const o = nest(inner, deep + 1); if (s.type === "array") s.items = o; else { s.type = "object"; s.fields = o.fields!; } }
          const was = (at.fields ??= {})[step];
          at.fields[step] = was?.fields && !s.fields ? { ...s, type: was.type, fields: was.fields } : s;
          if (r.needed) at.required = [...new Set([...(at.required ?? []), step])];
        });
      }
      return out;
    };
    // "Order properties" are those of an order. Two pages may each have a table of one name.
    const named = (table: string) => { const name = table.replace(/^documentation /, "").replace(/ (properties|attributes|fields|schema)$/, ""), of = from.get(name) ?? url; from.set(name, of); return of === url ? name : `${name} ${from.size}`; };
    // Where each call is, with the heading it stands under.
    const calls: { i: number; method: string; path: string; asks: string; title: number }[] = [];
    let title = -1;
    all.forEach((b, i) => {
      if (b.k === "row" || b.k === "term") return;
      const line = b.k === "pre" ? b.text.split("\n")[0]!.trim() : b.text, m = CALL.exec(line), next = all[i + 1];
      const n = !m && ALONE.test(line) && next && (next.k === "text" || next.k === "h") ? PATH.exec(next.text) : null;
      // Said again below its own heading, to show what may be asked in the address.
      const said = (m || n) && calls.at(-1), again = said && b.k !== "h" && said.title === title && said.method === (m ? m[1]! : line).toUpperCase() && said.path === (m ? m[2]! : n![1]!);
      if (again) { said.asks ||= (m ? m[3] : n![2]) ?? ""; return; }
      if (m || n) { calls.push({ i, method: (m ? m[1]! : line).toUpperCase(), path: m ? m[2]! : n![1]!, asks: (m ? m[3] : n![2]) ?? "", title }); if (b.k === "h") title = i; }
      else if (b.k === "h" && !PATH.test(b.text) && !PLAIN.test(b.text)) title = i;
    });
    const hosts = calls.filter((c) => /^https?:/.test(c.path)).length;
    calls.forEach((c, n) => {
      const level = c.title >= 0 ? (all[c.title] as { level: number }).level : 0;
      if (/[|*\\]/.test(c.path)) { skipped.push({ where: `${c.method} ${c.path}`, why: "its address is not written out" }); return; }
      // An address of the reader's own, which the vendor calls.
      if (hosts > calls.length * 0.7 && !/^https?:/.test(c.path)) return;
      let path = c.path.replace(/^https?:\/\/[^/]+/, "").replace(root, "").replace(/:(\w+)/g, "{$1}").replace(/<([^>]+)>|\[([^\]]+)\]/g, (_, a, b) => `{${a ?? b}}`).replace(/\{([^{}]*)\}/g, (_, x: string) => `{${x.trim().replace(/[^\w]+/g, "_").replace(/^[A-Z\d_]+$/, (u) => u.toLowerCase())}}`).replace(/\/+$/, "") || "/";
      // "/notes/{id}/tasks/{id}": two places cannot share a name.
      const names = new Set<string>(); path = path.replace(/([\w-]+)\/\{(\w+)\}/g, (all, before: string, x: string) => { const name = names.has(x) ? `${before.replace(/ies$/, "y").replace(/s$/, "").replace(/-/g, "_")}_${x}` : x; names.add(name); return `${before}/{${name}}`; });
      const key = `${c.method} ${path.replace(/\{[^}]*\}/g, "{}")}`;
      if (had.has(key)) return;
      had.add(key);
      // "Add links: POST /addLinks. Remove links: POST /removeLinks. Fields: links": what follows the last belongs to all of them.
      const beside = (a?: typeof c, b?: typeof c) => !!a && !!b && a.title === b.title && all[b.i]!.k !== "h" && b.i - a.i === 2 && all[a.i + 1]!.k === "text" && a.method === b.method && a.path !== b.path;
      const pair = beside(c, calls[n + 1]) || beside(calls[n - 1], c), before = all[c.i - 1];
      let last = n; while (beside(calls[last], calls[last + 1])) last++;
      const until = calls[last + 1];
      let end = all.length;
      for (let i = calls[last]!.i + 1; i < all.length; i++) { const b = all[i]!; if ((b.k === "h" && b.level <= level && !PLAIN.test(b.text) && !PATH.test(b.text)) || (until && i >= (until.title > c.i ? until.title : until.i))) { end = i; break; } }
      const start = c.title >= 0 && !calls.slice(0, n).some((x) => x.title === c.title) ? c.title + 1 : c.i + 1;
      const rows: Row[] = [], scopes: string[] = []; let where: Row["where"] | "off", note = "", asked: unknown, told: unknown, wrap = "", rights = false, kept = 0, free = false;
      for (let i = start; i < end; i++) {
        const b = all[i]!;
        const line = b.k === "h" || b.k === "text" ? b.text : "";
        if (b.k === "h" || (line && line.length < 60)) {
          if (/scope/i.test(line)) rights = true; else if (b.k === "h") rights = false;
          if (/^path (params?|parameters)/i.test(line)) where = "path"; else if (/^(url|query)( string)? (params?|parameters)/i.test(line)) where = "query"; else if (/^(errors?|responses?|returns|response (attributes|fields)|status codes?|headers)\b/i.test(line)) where = "off"; else if (/(parameters|arguments|attributes|fields|body)$/i.test(line)) where = undefined;
        }
        if (rights) for (const s of (b.k === "pre" || b.k === "text" ? b.text : b.k === "row" ? b.cells.join(" ") : "").split(/[\s,|]+/)) if (/^[a-z][\w-]*([.:][\w-]+)+$/i.test(s) && scopes.length < 12) scopes.push(s);
        if (!note && b.k === "text" && b.text.length > 25 && !CALL.test(b.text) && !/^(note|example)/i.test(b.text) && where === undefined) note = plain(b.text, NOTE);
        const cells = b.k === "row" ? b.cells : undefined;
        const w = b.k === "text" && /wrapped (?:by|in) an? (\w+) object/i.exec(b.text); if (w) wrap = w[1]!;
        if (b.k === "pre" || cells?.length === 1) { const t = cells?.[0] ?? (b as { text: string }).text, v = sampleIn(t); if (v !== undefined) { if (/\bcurl\b|^\s*(POST|PUT|PATCH)\b/.test(t)) asked ??= v; else told ??= v; } }
        if (where === undefined && b.k === "term" && b.name === "*") free = true;
        if (where !== "off" && (b.k === "row" || b.k === "term") && kept < 300) { const r = rowOf(b, where); if (r) { rows.push(r); kept++; } }
      }
      const inPath = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]!), low = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, ""), sends = /^(POST|PUT|PATCH)$/.test(c.method);
      const params: Param[] = inPath.map((name) => { const r = rows.find((x) => low(x.name) === low(name)); return { name, in: "path", required: true, type: r?.type.type === "integer" || r?.type.type === "number" ? r.type.type : "string", ...(r?.note ? { note: r.note } : {}) }; });
      const left = rows.filter((r) => r.where !== "path" && !inPath.some((p) => low(p) === low(r.name)) && !(low(r.name) === "id" && inPath.length && !sends) && r.name !== "BhRestToken");
      const query = left.filter((r) => r.where === "query" || !sends);
      for (const x of c.asks.slice(1).split("&")) { const name = x.split("=")[0]!; if (/^[\w[\].-]+$/.test(name) && !query.some((r) => r.name === name)) query.push({ name, type: { type: "string" }, needed: false, note: "", readOnly: false }); }
      for (const r of query) if (!params.some((p) => p.name === r.name)) params.push({ name: r.name, in: "query", required: r.needed, type: r.type.type === "array" || r.type.type === "object" || r.type.type === "any" ? "string" : r.type.type, ...(r.note ? { note: r.note } : {}) });
      const table = c.title >= 0 ? first.get(above[c.title]!) : undefined, inner = left.filter((r) => r.where !== "query");
      let body: Stored | undefined;
      if (sends) {
        const seen = asked && isObject(asked) ? shown(asked) : undefined, lone = seen?.fields && Object.keys(seen.fields).length === 1 ? Object.entries(seen.fields)[0]! : undefined;
        if (inner.length) { body = nest(inner); if (seen?.fields) { const into = lone?.[1].fields && !body.fields?.[lone[0]] ? (wrap ||= lone[0], lone[1].fields) : seen.fields; for (const [k, v] of Object.entries(into)) if (body.fields && !body.fields[k]) body.fields[k] = v; else if (body.fields?.[k] && !body.fields[k]!.fields && !body.fields[k]!.items && (v.fields || v.items)) body.fields[k] = { ...body.fields[k]!, ...v }; } if (wrap && !body.fields?.[wrap]) body = { type: "object", required: [wrap], fields: { [wrap]: body } }; }
        else if (table && !(/\/batch$/.test(path) && asked !== undefined)) body = { type: "object", ref: named(table) };
        else if (asked !== undefined) body = shown(asked);
      }
      if (sends && free && !body?.ref) body = { ...(body ?? { type: "object" }), other: { type: "any" } };
      if (table) shapes[named(table)] ??= nest(tables.get(table)!);
      const result = told !== undefined ? shown(told) : undefined, name = pair && before?.k === "text" && before.text.length < 90 ? before.text : c.title >= 0 ? (all[c.title] as { text: string }).text : "", own = CALL.test(name) || PLAIN.test(name) || (/^(PUT|PATCH|DELETE)$/.test(c.method) || /\/(un)?archive$/.test(path)) && /^(retrieve|list|view|get|lookup)\b/i.test(name) ? "" : name;
      const pages = c.method === "GET" ? pagesFrom(params, topFields(result, shapes)) : undefined;
      operations.push({ name: "", protocol: "rest", method: c.method, path, summary: own.slice(0, 120), note, params, ...(body ? { body, media: "application/json" } : {}), ...(result ? { result } : {}), ...(scopes.length ? { scopes: [...new Set(scopes)] } : {}), ...(pages ? { pages } : {}), ...(/deprecated/i.test(name) ? { deprecated: true as const } : {}) });
    });
  }
  if (!operations.length) throw new Error("no calls found in the page");
  return { operations, shapes, skipped };
};
