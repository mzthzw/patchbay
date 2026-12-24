// Swagger 1.2, in which models are named without a path and each file describes one kind of thing. Rewritten as Swagger 2.
import { isObject, type Json } from "./kit.ts";

const PLAIN = new Set(["string", "integer", "number", "boolean", "array", "object"]);
const OLD: Record<string, Json> = { int: { type: "integer" }, long: { type: "integer" }, float: { type: "number" }, double: { type: "number" }, date: { type: "string", format: "date" }, datetime: { type: "string", format: "date-time" }, file: { type: "string", format: "binary" }, void: {} };

export function upgrade(doc: Json): Json {
  const models: Json = isObject(doc.models) ? doc.models : {};
  const point = (name: string): Json => {
    const list = /^(?:array|list|set|collection)\s*[[<]\s*([^\]>]+)[\]>]$/i.exec(name)?.[1];
    if (list) return { type: "array", items: point(list.trim()) };
    if (Object.hasOwn(models, name)) return { $ref: `#/definitions/${name.replace(/~/g, "~0").replace(/\//g, "~1")}` };
    return PLAIN.has(name) ? { type: name } : { ...(OLD[name.toLowerCase()] ?? {}) };
  };
  const shape = (s: Json): Json => {
    const { type, $ref, items, required, ...rest } = s;
    const base = typeof $ref === "string" ? point($ref) : typeof type === "string" ? point(type) : {};
    return { ...(isObject(items) ? { items: shape(items) } : {}), ...rest, ...base };
  };
  const definitions = Object.fromEntries(Object.entries(models).map(([name, m]) => {
    const fields = Object.entries(isObject(m.properties) ? m.properties : {}) as [string, Json][];
    return [name, { type: "object", description: m.description, required: Array.isArray(m.required) ? m.required : fields.filter(([, f]) => f.required === true || f.required === "true").map(([k]) => k), properties: Object.fromEntries(fields.map(([k, f]) => [k, shape(f)])) }];
  }));
  const paths: Json = {};
  for (const api of Array.isArray(doc.apis) ? doc.apis : []) {
    const item: Json = (paths[api.path] ??= {});
    for (const op of Array.isArray(api.operations) ? api.operations : []) {
      const parameters = (Array.isArray(op.parameters) ? op.parameters : []).map((p: Json) => {
        const s = shape(p), at = p.paramType === "form" ? "formData" : p.paramType;
        const { paramType, allowMultiple, ...rest } = s;
        if (at === "body") return { name: p.name, in: "body", required: p.required, schema: shape({ type: p.type, $ref: p.$ref, items: p.items }) };
        return { ...rest, in: at, required: p.required === true || p.required === "true", ...(allowMultiple === true ? { type: "array", items: { type: rest.type }, collectionFormat: "csv" } : {}) };
      });
      const result = shape({ type: op.type ?? op.responseClass, items: op.items });
      const scopes = Object.values(isObject(op.authorizations) ? op.authorizations : {}).flatMap((l) => (Array.isArray(l) ? l.map((s: Json) => s?.scope) : [])).filter((s) => typeof s === "string");
      item[String(op.method ?? op.httpMethod).toLowerCase()] = {
        operationId: op.nickname, summary: op.summary, description: op.notes, parameters, consumes: op.consumes, deprecated: op.deprecated === true || op.deprecated === "true",
        responses: { 200: { description: "", ...(result.type || result.$ref ? { schema: result } : {}) } }, ...(scopes.length ? { security: scopes.map((s) => ({ oauth2: [s] })) } : {}),
      };
    }
  }
  const at = typeof doc.basePath === "string" ? /^(?:(https?):\/\/([^/]+))?(\/.*)?$/.exec(doc.basePath) : null;
  return { swagger: "2.0", info: { title: doc.info?.title, version: doc.apiVersion }, ...(at?.[2] ? { schemes: [at[1]], host: at[2] } : {}), basePath: at?.[3], consumes: doc.consumes, paths, definitions, securityDefinitions: { oauth2: { type: "oauth2" } } };
}
