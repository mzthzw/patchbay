// Meta's Graph API, from the lists its own client libraries are made from: one JSON file for each kind of object, with its
// fields and the calls under it. { "apis": [{ "method", "endpoint", "return", "params" }], "fields": [{ "name", "type" }] }
import { kebab, words } from "../../src/catalogue/words.ts";
import type { Param, Source } from "../../src/catalogue/types.ts";
import { isObject, pagesFrom, type Draft, type Fault, type Files, type Reading, type Stored } from "./kit.ts";

const PLAIN: Record<string, Stored> = {
  string: { type: "string" }, bool: { type: "boolean" }, boolean: { type: "boolean" }, int: { type: "integer" }, "unsigned int": { type: "integer" }, float: { type: "number" }, double: { type: "number" },
  datetime: { type: "string", format: "date-time" }, map: { type: "object" }, Object: { type: "object" }, file: { type: "string", format: "binary" }, list: { type: "array", items: { type: "any" } },
};

/** "list<AdLabel>", "map<string, int>", "campaign_objective_enum_param". */
export function typeOf(text: string, known: (name: string) => boolean): Stored {
  const t = text.trim(), inner = /^(list|map|enum)\s*<(.*)>$/s.exec(t);
  if (inner?.[1] === "list") return { type: "array", items: typeOf(inner[2]!, known) };
  if (inner?.[1] === "map") { const comma = inner[2]!.indexOf(","); return { type: "object", ...(comma < 0 ? {} : { other: typeOf(inner[2]!.slice(comma + 1), known) }) }; }
  if (Object.hasOwn(PLAIN, t)) return PLAIN[t]!;
  if (known(t)) return { type: "object", ref: t };
  return /^[a-z\d_]+$/.test(t) ? { type: "string" } : { type: "any" };
}

export function readMeta(files: Files, source: Source): Reading {
  const operations: Draft[] = [], shapes: Record<string, Stored> = {}, skipped: Fault[] = [];
  const specs = new Map<string, any>();
  for (const url of files.mains ?? [files.main]) {
    const name = decodeURIComponent(new URL(url).pathname.split("/").at(-1)!).replace(/\.json$/, "");
    try { const spec = JSON.parse(files.text(url) ?? ""); if (!isObject(spec)) throw new Error("not a list of calls"); specs.set(name, spec); } catch (e) { skipped.push({ where: name, why: `the file could not be read: ${(e as Error).message.slice(0, 100)}` }); }
  }
  const type = (t: unknown) => typeOf(String(t ?? ""), (n) => specs.has(n));
  for (const [name, spec] of specs) {
    const fields = (Array.isArray(spec.fields) ? spec.fields : []).filter((f: any) => typeof f?.name === "string").map((f: any) => [f.name, type(f.type)]);
    shapes[name] = { type: "object", ...(fields.length ? { fields: Object.fromEntries(fields) } : {}) };
    const own = kebab(words(name).join("-"));
    for (const api of Array.isArray(spec.apis) ? spec.apis : []) {
      const method = String(api?.method ?? "").toUpperCase(), edge = String(api?.endpoint ?? "").replace(/^\/+|\/+$/g, "");
      const where = `${method} ${name}/${edge}`;
      if (!["GET", "POST", "DELETE"].includes(method)) { skipped.push({ where, why: "the method is not one that is known" }); continue; }
      const path = `/{${own.replace(/-/g, "_")}_id}${edge ? `/${edge}` : ""}`;
      const given = (Array.isArray(api.params) ? api.params : []).filter((p: any) => typeof p?.name === "string");
      const params: Param[] = [{ name: `${own.replace(/-/g, "_")}_id`, in: "path", required: true, type: "string" }];
      let body: Stored | undefined;
      if (method === "GET") {
        // What an object answers with is only its id unless the fields are asked for.
        if (!given.some((p: any) => p.name === "fields")) params.push({ name: "fields", in: "query", required: false, type: "string[]", list: "," });
        for (const p of given) { const s = type(p.type); params.push({ name: p.name, in: "query", required: p.required === true, type: s.type === "array" ? `${s.items!.type}[]` : s.format ?? s.type, ...(s.type === "array" ? { list: "," as const } : {}) }); }
        if (edge) for (const [n, t] of [["limit", "integer"], ["after", "string"]] as const) if (!given.some((p: any) => p.name === n)) params.push({ name: n, in: "query", required: false, type: t });
      } else if (given.length) {
        const need = given.filter((p: any) => p.required === true).map((p: any) => p.name);
        body = { type: "object", fields: Object.fromEntries(given.map((p: any) => [p.name, type(p.type)])), ...(need.length ? { required: need } : {}) };
      }
      const answer = type(api.return);
      const many = method === "GET" && edge;
      const result: Stored = many ? { type: "object", fields: { data: { type: "array", items: answer }, paging: { type: "object", fields: { cursors: { type: "object", fields: { before: { type: "string" }, after: { type: "string" } } }, next: { type: "string" } } } } } : answer;
      const pages = many ? pagesFrom(params, ["paging.next.after"]) : undefined;
      operations.push({
        name: "", protocol: "rest", method, path, server: source.base, summary: "", note: "", noun: edge ? [own, kebab(words(edge).join("-"))] : [own],
        verb: method === "GET" ? (edge ? "list" : "get") : method === "DELETE" ? (edge ? "remove" : "delete") : edge ? "create" : "update",
        params, ...(body ? { body, media: "application/x-www-form-urlencoded" } : {}), ...(result.type === "any" ? {} : { result }), ...(pages ? { pages } : {}),
      });
    }
  }
  return { operations, shapes, skipped };
}
