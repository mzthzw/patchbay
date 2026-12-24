// NetSuite, whose descriptions name a few calls that take any of some two hundred records.
//   SOAP: the WSDL has one "add" for every record. Written out here as invoice.create, customer.create and so on.
//   REST: Oracle's guide has a page a record, with the name it goes by in the address and the fields it takes.
import { decode, type Draft, type Fault, type Files, type Reader, type Stored } from "./kit.ts";
import { openWsdl, readWsdl } from "./wsdl.ts";
import { words } from "../../src/catalogue/words.ts";

const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export const readNetsuiteSoap: Reader = (files) => {
  const general = readWsdl(files);
  const service = openWsdl(files);
  const { types, shapes } = service;
  const local = (q: string) => q.slice(q.indexOf("}") + 1);
  const isRecord = (q: string | undefined, depth = 0): boolean => !!q && depth < 6 && (local(q) === "Record" || isRecord(service.base(q), depth + 1));
  const byName = new Map(general.operations.map((o) => [o.name, o]));
  const records = [...types.keys()].filter((q) => local(q) !== "Record" && isRecord(q));
  const searches = new Set([...types.keys()].filter((q) => /SearchBasic$/.test(q)).map((q) => local(q).replace(/SearchBasic$/, "")));
  const operations = [...general.operations];
  const all: Draft[] = [];
  const xsi = "Set xsi:type to the record's own type";
  for (const q of records) {
    const name = local(q), space = q.slice(1, q.indexOf("}")), record = service.type(q), noun = [words(name).join(" ")];
    const id: Stored = { type: "object", fields: { "@type": { type: "string", choices: [lower(name)] }, "@internalId": { type: "string" }, "@externalId": { type: "string" } }, required: ["@type"], note: "Send either id" };
    const put = (call: string, verb: string, body: Stored) => { const o = byName.get(call); if (o) all.push({ ...o, name: `${call} ${name}`, noun, verb, summary: "", note: "", body }); };
    const whole: Stored = { type: "object", fields: { record: { ...record, note: `${xsi}, ${name} in ${space}` } }, required: ["record"] };
    put("add", "create", whole);
    put("update", "update", whole);
    put("upsert", "upsert", whole);
    put("delete", "delete", { type: "object", fields: { baseRef: id }, required: ["baseRef"] });
    put("get", "get", { type: "object", fields: { baseRef: id }, required: ["baseRef"] });
    const basic = searches.has(name) ? [...types.keys()].find((t) => local(t) === `${name}SearchBasic`) : undefined;
    if (basic) put("search", "search", { type: "object", fields: { searchRecord: { ...service.type(basic), note: `Set xsi:type to ${name}SearchBasic` } }, required: ["searchRecord"] });
  }
  if (!all.length) throw new Error("no records found in it");
  return { ...general, operations: [...operations, ...all], shapes: { ...general.shapes, ...shapes } };
};

const textOf = (html: string) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
/** Fields the guide marks as set by NetSuite. */
const READ_ONLY = /read[- ]only/i;

export const readNetsuiteRest: Reader = (files: Files) => {
  const main = files.text(files.main);
  if (main === undefined) throw new Error("the main file is missing");
  const links = [...main.matchAll(/<li>\s*<p[^>]*>\s*<a href="([^"#]+\.html)[^"]*"[^>]*>([^<]+)<\/a>/g)].map((m) => ({ url: new URL(m[1]!, files.main).href, title: textOf(m[2]!) }));
  const pages = links.map((l) => ({ ...l, html: files.text(l.url) ?? "" })).filter((p) => p.html);
  // The guide writes some names in small letters throughout, and as they are elsewhere. The commonest spelling with a capital wins.
  const spelt = new Map<string, Map<string, number>>();
  for (const p of pages) for (const m of p.html.matchAll(/(?:"|&quot;)([a-z][A-Za-z\d]+)(?:"|&quot;)\s*:|<li>\s*(?:<p[^>]*>)?\s*([a-z][A-Za-z\d]+)\s*[<(]/g)) { const w = m[1] ?? m[2]!; if (w !== w.toLowerCase()) { const k = w.toLowerCase(), by = spelt.get(k) ?? spelt.set(k, new Map()).get(k)!; by.set(w, (by.get(w) ?? 0) + 1); } }
  const spell = (w: string) => { const by = spelt.get(w.toLowerCase()); return by && w === w.toLowerCase() ? [...by].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]![0] : w; };
  const operations: Draft[] = [], shapes: Record<string, Stored> = {}, skipped: Fault[] = [], done = new Set<string>();
  const server = "/services/rest/record/v1";
  for (const { title, html } of pages) {
    const text = textOf(html.slice(Math.max(0, html.search(/<h1/))));
    const id = /record ID for the .{1,80}? is (?:the )?([A-Za-z][A-Za-z\d]+)\s?[.,]/.exec(text)?.[1] ?? /\/services\/rest\/record\/v1\/([A-Za-z][A-Za-z\d]+)/.exec(text)?.[1];
    if (!id) { skipped.push({ where: title, why: "its page gives no record id" }); continue; }
    const type = lower(id);
    if (done.has(type)) { skipped.push({ where: title, why: `${type} is already there` }); continue; }
    done.add(type);
    const list = /Exposed Elements[\s\S]*?<ul[^>]*>([\s\S]*?)<\/ul>/i.exec(html)?.[1] ?? "";
    const fields: Record<string, Stored> = {};
    for (const m of list.matchAll(/<li>([\s\S]*?)<\/li>/g)) {
      const said = textOf(m[1]!), name = /^([A-Za-z_]\w*)/.exec(said)?.[1];
      if (!name || (said.length > name.length && !/^\s*[(:,-]/.test(said.slice(name.length)))) continue;
      const note = said.slice(name.length).replace(/^[\s(:,-]+|[)\s]+$/g, "");
      fields[spell(name)] = { type: "any", ...(READ_ONLY.test(said) || name === "id" ? { readOnly: true as const } : {}), ...(note && !/^read[- ]only$/i.test(note) ? { note: note.slice(0, 140) } : {}) };
    }
    shapes[type] = { type: "object", ...(Object.keys(fields).length ? { fields } : {}), other: { type: "any" } };
    const record: Stored = { type: "object", ref: type }, noun = [title.replace(/\s*\(.*\)/, "")];
    const one = { name: "id", in: "path" as const, required: true, type: "string", note: "Internal id, or eid: and the external id" };
    const base = { protocol: "rest" as const, server, noun, summary: "", note: "", params: [] };
    const readOnly = /(this record|all fields|the record|records?) (is|are) read[- ]only/i.test(text) && !/Request Body/i.test(text);
    operations.push(
      { ...base, name: `list ${type}`, method: "GET", path: `/${type}`, verb: "list", params: [{ name: "q", in: "query", required: false, type: "string", note: "Conditions on fields of the record itself", example: "email START_WITH ana" }, { name: "limit", in: "query", required: false, type: "integer" }, { name: "offset", in: "query", required: false, type: "integer" }],
        result: { type: "object", fields: { items: { type: "array", items: { type: "object", fields: { id: { type: "string" }, links: { type: "array", items: { type: "any" } } } } }, count: { type: "integer" }, hasMore: { type: "boolean" }, offset: { type: "integer" }, totalResults: { type: "integer" } } }, pages: { how: "offset", ask: "offset", next: "hasMore", size: "limit" } },
      { ...base, name: `get ${type}`, method: "GET", path: `/${type}/{id}`, verb: "get", params: [one, { name: "expandSubResources", in: "query", required: false, type: "boolean", note: "Sublists and subrecords in full" }], result: record });
    if (readOnly) continue;
    operations.push(
      { ...base, name: `create ${type}`, method: "POST", path: `/${type}`, verb: "create", body: record },
      { ...base, name: `update ${type}`, method: "PATCH", path: `/${type}/{id}`, verb: "update", params: [one], body: record },
      { ...base, name: `upsert ${type}`, method: "PUT", path: `/${type}/{id}`, verb: "upsert", params: [{ ...one, note: "eid: and the external id" }], body: record },
      { ...base, name: `delete ${type}`, method: "DELETE", path: `/${type}/{id}`, verb: "delete", params: [one] });
  }
  if (!operations.length) throw new Error("no records found in it");
  operations.push(
    { name: "SuiteQL query", protocol: "rest", method: "POST", path: "/suiteql", server: "/services/rest/query/v1", noun: ["suiteql"], verb: "query", summary: "", note: "", effect: "read",
      params: [{ name: "Prefer", in: "header", required: true, type: "string", choices: ["transient"] }, { name: "limit", in: "query", required: false, type: "integer" }, { name: "offset", in: "query", required: false, type: "integer" }],
      body: { type: "object", fields: { q: { type: "string", note: "The query, e.g. SELECT id, email FROM customer WHERE email LIKE '%@example.com'" } }, required: ["q"] }, result: { type: "object", fields: { items: { type: "array", items: { type: "any" } }, count: { type: "integer" }, hasMore: { type: "boolean" }, offset: { type: "integer" }, totalResults: { type: "integer" } } }, pages: { how: "offset", ask: "offset", next: "hasMore", size: "limit" } },
    { name: "metadata catalog", protocol: "rest", method: "GET", path: "/metadata-catalog/{record}", server, noun: ["record type"], verb: "get", summary: "", note: "", params: [{ name: "record", in: "path", required: true, type: "string", note: "The record's name in the address, e.g. salesOrder" }], result: { type: "any" } },
    { name: "metadata catalog list", protocol: "rest", method: "GET", path: "/metadata-catalog", server, noun: ["record type"], verb: "list", summary: "", note: "", params: [], result: { type: "any" } });
  return { operations, shapes, skipped };
};
