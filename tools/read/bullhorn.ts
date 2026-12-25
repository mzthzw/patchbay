// Bullhorn's reference: the heading names the call, "PUT /entity", and its address with all its parts stands in a line below:
// {corpToken}/entity/{entityType}. In its API PUT makes a record and POST changes one.
import type { Param, Source } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, plain, type Draft, type Files, type Reading, type Stored } from "./kit.ts";
import { readReference } from "./reference.ts";

export function readBullhorn(files: Files, source: Source): Reading {
  const page = files.text(files.main) ?? "";
  // Each address is put in its heading, where the reader of references looks for it, and one with several has several headings.
  const text = page.split(/(?=<h2\b)/).map((part) => {
    const head = /<h2[^>]*>\s*(?:<span[^>]*>)?\s*(GET|PUT|POST|DELETE)\s*(?:<\/span>)?\s*\/(\S+?)\s*<\/h2>/.exec(part);
    if (!head) return part;
    const at = [...part.matchAll(/<code class="prettyprint">\s*(?:GET )?\{corp(?:Token|oration-token)\}(\/[^<\s]*?)<\/code>/g)].map((m) => m[1]!.replace(/&amp;[^<]*|\?.*$/g, "").replace(/\/\//g, "/").replace(/\{\{?[\w-]+\},\{[\w-]+\},\*\}/, "{ids}").replace(/\(\/raw\)/, "").replace(/\{(\w+)\}s(?=\/|$)/, "{$1}").replace(/\/value1,\*\}$/, "").replace(/,\*\}|\}\}$/g, "}").replace(/ /g, "").replace(/\/$/, "")).filter((p) => (p.match(/\{/g) ?? []).length === (p.match(/\}/g) ?? []).length);
    const kept = [...new Set(at)].filter((p) => p.startsWith(`/${head[2]!.split("/")[0]!.replace(/\{.*/, "")}`));
    if (!kept.length) return part;
    const body = part.slice(head[0].length + head.index);
    return kept.map((p) => `<h2>${head[1]} ${p}</h2>${body}`).join("\n");
  }).join("");
  const out = readReference({ ...files, text: () => text, all: () => [files.main] }, source);
  // Titles of its sections name a page, not a call: ours are made from the address.
  for (const d of out.operations) { d.summary = ""; if (d.method === "DELETE") d.params = d.params.filter((p) => p.in === "path"); }
  const any: Stored = { type: "object", note: "The fields of the kind of record named in the path", other: { type: "any" } }, id: Param = { name: "entityId", in: "path", required: true, type: "integer" }, kind: Param = { name: "entityType", in: "path", required: true, type: "string", note: "Candidate, JobOrder, Placement and so on" };
  const general = (d: Partial<Draft> & Pick<Draft, "method" | "path" | "summary" | "verb">): Draft => ({ name: "", protocol: "rest", note: "", params: [kind], noun: ["entities"], ...d });
  const operations = out.operations.filter((d) => !(d.method !== "GET" && /^\/entity\/\{entityType\}(\/\{\w+\})?$/.test(d.path)));
  operations.push(
    general({ method: "PUT", path: "/entity/{entityType}", verb: "create", effect: "create", summary: "Create a record of any kind", body: any, media: "application/json" }),
    general({ method: "POST", path: "/entity/{entityType}/{entityId}", verb: "update", effect: "change", summary: "Change a record of any kind", params: [kind, id], body: any, media: "application/json" }),
    general({ method: "DELETE", path: "/entity/{entityType}/{entityId}", verb: "delete", summary: "Delete a record of any kind", params: [kind, id] }),
  );
  const shapes: Record<string, Stored> = { ...out.shapes }, searched = new Set((/following entity types support the search operation:([\s\S]*?)<\/ul>/.exec(page)?.[1] ?? "").match(/[A-Z]\w+/g) ?? []);
  // The page beside it has a table of fields for each kind of record. The everyday ones become calls of their own.
  const beside = (source.also ?? []).map((u) => files.text(u) ?? "").join("\n");
  for (const part of beside.split(/(?=<h1\b)/)) {
    const name = /^<h1[^>]*>([A-Z]\w+)<\/h1>/.exec(part)?.[1];
    if (!name || /History|Lookup|Version|Configuration|Mappable|Flowback|Meta$/.test(name)) continue;
    const fields: Record<string, Stored> = {}, required: string[] = [];
    for (const row of part.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)) {
      const [field, type = "", says = "", needed = "", fixed = ""] = [...row[1]!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => plain(c[1]!, FIELD_NOTE));
      if (!field || !/^[a-z]\w*$/.test(field)) continue;
      const pointer: Stored = { type: "object", fields: { id: { type: "integer" } }, required: ["id"] };
      const one: Stored = /^to-one/i.test(type) ? pointer : /^to-many/i.test(type) ? { type: "array", items: pointer } : /^(integer|long|timestamp)/i.test(type) ? { type: "integer" } : /^(double|bigdecimal|float|decimal)/i.test(type) ? { type: "number" } : /^boolean/i.test(type) ? { type: "boolean" } : /^(string|text)/i.test(type) ? { type: "string" } : /^(composite|address|\w*(object|json))/i.test(type) ? { type: "object" } : { type: "any" };
      // A set of records is joined on afterwards, by a call of its own.
      fields[field] = { ...one, ...(says ? { note: says } : {}), ...(fixed || /^to-many/i.test(type) ? { readOnly: true as const } : {}) };
      if (field === "id") fields[field]!.readOnly = true;
      if (needed && !fixed && !/default/i.test(says) && !/^(isDeleted|dateAdded|dateLastModified|owner|status)$/.test(field)) required.push(field);
    }
    if (Object.keys(fields).length < 3) continue;
    shapes[name] = { type: "object", fields };
    const words = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), many = `${words.replace(/(?<=[^aeiou])y$/, "ie").replace(/(s|ch)$/, "$1e")}s`, noun = [many.replace(/ /g, "-")], a = /^[aeiou]/.test(words) ? "an" : "a", of: Stored = { type: "object", ref: name }, asks = searched.has(name) ? "search" : "query";
    const add = (d: Partial<Draft> & Pick<Draft, "method" | "path" | "summary" | "verb">) => operations.push({ name: "", protocol: "rest", note: "", params: [id], noun, ...d });
    const wanted: Param = { name: "fields", in: "query", required: true, type: "string", note: "Names of the fields to give back, with commas; * is all of them" };
    add({ method: "GET", path: `/${asks}/${name}`, verb: "search", summary: `Search ${many}`, params: [
      { name: asks === "search" ? "query" : "where", in: "query", required: true, type: "string", note: asks === "search" ? "As in Lucene: lastName:Smith AND isDeleted:0" : "As in SQL: id > 0 AND isDeleted = false" }, wanted,
      { name: asks === "search" ? "sort" : "orderBy", in: "query", required: false, type: "string", note: "Field to order by; with - in front, the other way round" }, { name: "count", in: "query", required: false, type: "integer" }, { name: "start", in: "query", required: false, type: "integer" },
    ], pages: { how: "offset", ask: "start", size: "count" }, result: { type: "object", fields: { total: { type: "integer" }, start: { type: "integer" }, count: { type: "integer" }, data: { type: "array", items: of } } } });
    add({ method: "GET", path: `/entity/${name}/{entityId}`, verb: "get", summary: `Get ${a} ${words}`, params: [id, wanted], result: { type: "object", fields: { data: of } } });
    if (/read-only entity/i.test(part.slice(0, 900))) continue;
    const changed: Stored = { type: "object", fields: { changedEntityType: { type: "string" }, changedEntityId: { type: "integer" }, changeType: { type: "string" } } };
    add({ method: "PUT", path: `/entity/${name}`, verb: "create", effect: "create", summary: `Create ${a} ${words}`, params: [], body: { type: "object", fields, ...(required.length ? { required } : {}) }, media: "application/json", result: changed });
    add({ method: "POST", path: `/entity/${name}/{entityId}`, verb: "update", effect: "change", summary: `Change ${a} ${words}`, body: of, media: "application/json", result: changed });
    add({ method: "DELETE", path: `/entity/${name}/{entityId}`, verb: "delete", summary: `Delete ${a} ${words}`, result: changed });
  }
  return { ...out, operations, shapes };
}
