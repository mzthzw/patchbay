// Google's discovery documents.
import type { Param } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, isObject, NOTE, pagesFrom, plain, type Draft, type Fault, type Files, type Json, type Reading } from "./kit.ts";
import { Shapes, topFields } from "./shape.ts";

export function readDiscovery(files: Files): Reading {
  const main: Json = JSON.parse(files.text(files.main) ?? "");
  if (!main.discoveryVersion) throw new Error("not a discovery document");
  // A schema's $ref is a bare name, and `required` is a flag on each field.
  const tidy = (s: any): any => {
    if (!isObject(s)) return s;
    if (typeof s.$ref === "string") return { ...s, $ref: s.$ref };
    const out: Json = { ...s };
    if (isObject(s.properties)) {
      out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, tidy(v)]));
      const need = Object.entries(s.properties).filter(([, v]: [string, any]) => v?.required === true || v?.annotations?.required?.length).map(([k]) => k);
      if (need.length) out.required = need; else delete out.required;
    } else delete out.required;
    if (s.items) out.items = tidy(s.items);
    if (s.additionalProperties) out.additionalProperties = tidy(s.additionalProperties);
    return out;
  };
  const schemas = isObject(main.schemas) ? main.schemas : {};
  const shapes = new Shapes((ref) => (Object.hasOwn(schemas, ref) ? { name: ref, schema: tidy(schemas[ref]) } : undefined));
  const operations: Draft[] = [];
  const skipped: Fault[] = [];
  const server = main.baseUrl ?? `${main.rootUrl ?? ""}${main.servicePath ?? ""}`;

  const walk = (node: Json, trail: string[]) => {
    for (const [name, raw] of Object.entries(node.methods ?? {})) {
      const where = [...trail, name].join(".");
      const m = raw as Json;
      if (!isObject(m) || typeof m.httpMethod !== "string" || typeof (m.flatPath ?? m.path) !== "string") { skipped.push({ where, why: "no method or path" }); continue; }
      const params: Param[] = [];
      const path: string = m.path ?? m.flatPath;
      for (const [key, p] of Object.entries(m.parameters ?? {}) as [string, Json][]) {
        const note = plain(p.description, FIELD_NOTE);
        const choices = Array.isArray(p.enum) ? p.enum.filter((v: string) => !/_UNSPECIFIED$/.test(v)).map(String) : [];
        params.push({ name: key, in: p.location === "path" ? "path" : "query", required: p.required === true || p.location === "path", type: p.repeated ? `${p.type}[]` : p.format && p.type === "string" ? p.format : p.type ?? "string", ...(note ? { note } : {}), ...(choices.length ? { choices } : {}) });
      }
      params.sort((a, b) => Number(b.required) - Number(a.required));
      const result = m.response?.$ref ? shapes.from({ $ref: m.response.$ref }) : undefined;
      const pages = pagesFrom(params, topFields(result, shapes.named));
      operations.push({
        name: m.id ?? where, protocol: "rest", method: m.httpMethod, path: "/" + path.replace(/^\//, ""), server, noun: trail, verb: name,
        summary: "", note: plain(m.description, NOTE), params,
        ...(m.request?.$ref ? { body: shapes.from({ $ref: m.request.$ref }) } : {}), ...(result ? { result } : {}),
        ...(Array.isArray(m.scopes) && m.scopes.length ? { scopes: m.scopes } : {}), ...(pages ? { pages } : {}), ...(m.deprecated === true ? { deprecated: true as const } : {}),
      });
    }
    for (const [name, child] of Object.entries(node.resources ?? {})) if (isObject(child)) walk(child, [...trail, name]);
  };
  walk(main, []);
  return { title: main.title, version: main.version, operations, shapes: shapes.named, skipped };
}
