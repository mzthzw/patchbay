// Smithy models in JSON, as AWS publishes them.
import type { Param } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, isObject, NOTE, plain, type Draft, type Fault, type Files, type Json, type Reading, type Stored } from "./kit.ts";
import { words } from "../name.ts";

const t = (s: Json | undefined, name: string) => s?.traits?.[`smithy.api#${name}`];
const PLAIN: Record<string, Stored> = {
  string: { type: "string" }, enum: { type: "string" }, boolean: { type: "boolean" }, byte: { type: "integer" }, short: { type: "integer" }, integer: { type: "integer" }, long: { type: "integer" }, intEnum: { type: "integer" }, bigInteger: { type: "integer" },
  float: { type: "number" }, double: { type: "number" }, bigDecimal: { type: "number" }, timestamp: { type: "string", format: "date-time" }, blob: { type: "string", format: "byte" }, document: { type: "any" },
};

export function readSmithy(files: Files): Reading {
  const main: Json = JSON.parse(files.text(files.main) ?? "");
  if (!isObject(main.shapes)) throw new Error("not a Smithy model");
  const all = main.shapes as Record<string, Json>;
  const local = (id: string) => id.slice(id.indexOf("#") + 1);
  const entry = Object.entries(all).find(([, s]) => s.type === "service");
  if (!entry) throw new Error("the model has no service");
  const [serviceId, service] = entry;
  const traits = Object.keys(service.traits ?? {});
  const style = traits.find((x) => x.startsWith("aws.protocols#"))?.slice(14) ?? "restJson1";
  const prefix = service.traits?.["aws.api#service"]?.arnNamespace;
  const signing = service.traits?.["aws.auth#sigv4"]?.name ?? prefix;

  const shapes: Record<string, Stored> = {};
  const shape = (id: string): Stored => {
    if (id.startsWith("smithy.api#")) { const n = local(id).toLowerCase().replace(/^primitive/, ""); return n === "unit" ? { type: "object" } : PLAIN[n] ?? { type: "any" }; }
    const s = all[id];
    if (!s) return { type: "any" };
    const simple = PLAIN[s.type];
    if (simple) {
      const old = t(s, "enum");
      const choices = s.type === "enum" || s.type === "intEnum" ? Object.entries(s.members ?? {}).map(([k, m]: [string, any]) => String(t(m, "enumValue") ?? k)) : Array.isArray(old) ? old.map((e: Json) => String(e.value)) : [];
      return { ...simple, ...(choices.length ? { choices: choices.slice(0, 100), ...(choices.length > 100 ? { more: true as const } : {}) } : {}) };
    }
    if (s.type === "list" || s.type === "set") return { type: "array", items: shape(s.member?.target ?? "") };
    if (s.type === "map") return { type: "object", other: shape(s.value?.target ?? "") };
    if (s.type !== "structure" && s.type !== "union") return { type: "any" };
    const name = local(id);
    if (!(name in shapes)) { shapes[name] = { type: "object" }; shapes[name] = members(s, Object.keys(s.members ?? {})); }
    return { type: "object", ref: name };
  };
  const members = (s: Json, names: string[]): Stored => {
    const out: Stored = { type: "object" };
    for (const name of names) {
      const m = s.members[name];
      const note = plain(t(m, "documentation"), FIELD_NOTE);
      (out.fields ??= {})[t(m, "jsonName") ?? name] = note ? { ...shape(m.target), note } : shape(m.target);
    }
    const need = s.type === "union" ? [] : names.filter((n) => t(s.members[n], "required") !== undefined).map((n) => t(s.members[n], "jsonName") ?? n);
    if (need.length) out.required = need;
    return out;
  };

  const operations: Draft[] = [];
  const skipped: Fault[] = [];
  const found: string[] = [];
  const from = (node: Json) => {
    for (const o of [...(node.operations ?? []), ...(node.collectionOperations ?? []), ...["create", "put", "read", "update", "delete", "list"].map((k) => node[k]).filter(Boolean)]) found.push(o.target);
    for (const r of node.resources ?? []) { const inner = all[r.target]; if (inner) from(inner); }
  };
  from(service);
  for (const id of [...new Set(found)]) {
    const op = all[id];
    const name = local(id);
    if (!op) { skipped.push({ where: name, why: "named by the service and not in the file" }); continue; }
    const input = all[op.input?.target ?? ""], output = op.output?.target && op.output.target !== "smithy.api#Unit" ? op.output.target : undefined;
    const http = t(op, "http"), names = Object.keys(input?.members ?? {});
    const rest = style.startsWith("rest") && http;
    const params: Param[] = [];
    const inBody: string[] = [];
    let payload: string | undefined;
    for (const n of names) {
      const m = input!.members[n];
      const s = shape(m.target);
      const spot = !rest ? undefined : t(m, "httpLabel") !== undefined ? ["path", n] : t(m, "httpQuery") ? ["query", t(m, "httpQuery")] : t(m, "httpHeader") ? ["header", t(m, "httpHeader")] : t(m, "httpPrefixHeaders") ? ["header", `${t(m, "httpPrefixHeaders")}*`] : undefined;
      if (!spot) { if (rest && t(m, "httpPayload") !== undefined) payload = n; else if (!rest || t(m, "httpQueryParams") === undefined) inBody.push(n); continue; }
      const note = plain(t(m, "documentation"), FIELD_NOTE);
      params.push({ name: spot[1], in: spot[0] as Param["in"], required: spot[0] === "path" || t(m, "required") !== undefined, type: s.type === "array" ? `${s.items?.type ?? "string"}[]` : s.format ?? s.type, ...(note ? { note } : {}), ...(s.choices ? { choices: s.choices } : {}) });
    }
    params.sort((a, b) => Number(b.required) - Number(a.required));
    const body = payload ? shape(input!.members[payload].target) : inBody.length ? (inBody.length === names.length && input ? shape(op.input.target) : members(input!, inBody)) : undefined;
    const paged = { ...t(service, "paginated"), ...t(op, "paginated") } as Json;
    const wire = (n: string | undefined) => (n ? params.find((p) => p.name.toLowerCase().replace(/-/g, "") === n.toLowerCase())?.name ?? n : undefined);
    const [verb, ...noun] = words(name);
    const path: string = rest ? String(http.uri).replace(/\+\}/g, "}").replace(/\?.*$/, "") : "/";
    const target = `${local(serviceId)}.${name}`;
    const queries = rest ? new URLSearchParams(String(http.uri).split("?")[1] ?? "") : undefined;
    operations.push({
      name, protocol: rest ? "rest" : "rpc", method: rest ? http.method : "POST", path: path + (queries?.size ? `?${[...queries].map(([k, v]) => (v ? `${k}=${v}` : k)).join("&")}` : ""), noun, verb: verb ?? name,
      ...(rest ? {} : { action: /Query$/i.test(style) ? name : target }), ...(!rest && /Query$/i.test(style) && service.version ? { version: String(service.version) } : {}), summary: "", note: plain(t(op, "documentation"), NOTE), params,
      ...(body ? { body } : {}), ...(output ? { result: shape(output) } : {}),
      ...(style === "restXml" ? { media: "application/xml" } : /Query$/i.test(style) ? { media: "application/x-www-form-urlencoded" } : style === "awsJson1_0" ? { media: "application/x-amz-json-1.0" } : style === "awsJson1_1" ? { media: "application/x-amz-json-1.1" } : {}),
      ...(signing ? { scopes: [`${prefix ?? signing}:${name}`] } : {}),
      ...(t(op, "paginated") !== undefined && paged.inputToken ? { pages: { how: "token" as const, ask: wire(paged.inputToken)!, ...(paged.outputToken ? { next: paged.outputToken } : {}), ...(paged.pageSize ? { size: wire(paged.pageSize)! } : {}) } } : {}),
      ...(t(op, "readonly") !== undefined ? { effect: "read" as const } : {}), ...(t(op, "deprecated") !== undefined ? { deprecated: true as const } : {}),
    });
  }
  return { title: t(service, "title") ?? local(serviceId), version: service.version, operations, shapes, skipped };
}
