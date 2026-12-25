// GraphQL, as schema text or as the answer to an introspection query. Each field of Query and Mutation is one call.
import { FIELD_NOTE, isObject, NOTE, plain, type Draft, type Fault, type Files, type Json, type Reading, type Stored } from "./kit.ts";
import { load } from "./openapi.ts";
import { words } from "../name.ts";

interface Arg { name: string; type: string; note: string; hasDefault: boolean }
interface Field extends Arg { args: Arg[]; deprecated: boolean }
interface Type { kind: "object" | "input" | "enum" | "union" | "scalar"; fields: Field[]; values: string[]; note: string; /** What is said of each value. */ notes?: string[] }

const NATIVE: Record<string, Stored> = { ID: { type: "string" }, String: { type: "string" }, Int: { type: "integer" }, Float: { type: "number" }, Boolean: { type: "boolean" }, JSON: { type: "any" }, JSONObject: { type: "object" }, Date: { type: "string", format: "date" }, DateTime: { type: "string", format: "date-time" }, ISO8601Date: { type: "string", format: "date" }, ISO8601DateTime: { type: "string", format: "date-time" }, URL: { type: "string", format: "uri" }, URI: { type: "string", format: "uri" }, UUID: { type: "string", format: "uuid" } };

function fromText(text: string): { types: Map<string, Type>; roots: { query: string; mutation: string } } {
  const tokens: string[] = [];
  const token = /[\s,\uFEFF]+|#[^\n]*|("""(?:\\"""|[\s\S])*?""")|("(?:[^"\\\n]|\\.)*")|(\.\.\.|[!$&()/:=@[\]{|}])|([_A-Za-z]\w*)|(-?\d[\w.+-]*)/y;
  while (token.lastIndex < text.length) {
    const at = token.lastIndex, m = token.exec(text);
    if (!m) throw new Error(`GraphQL: cannot read "${text.slice(at, at + 20)}"`);
    const t = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5];
    if (t !== undefined) tokens.push(t);
  }
  let i = 0;
  const peek = () => tokens[i], next = () => tokens[i++] ?? "";
  const need = (t: string) => { const got = next(); if (got !== t) throw new Error(`GraphQL: expected "${t}", found "${got}" near "${tokens.slice(Math.max(0, i - 6), i + 3).join(" ")}"`); };
  const words = () => { if (!peek()?.startsWith('"')) return ""; const s = next(); return s.startsWith('"""') ? s.slice(3, -3) : s.slice(1, -1).replace(/\\n/g, " ").replace(/\\(.)/g, "$1"); };
  const value = (): void => { const t = next(); if (t === "[") { while (peek() !== "]") value(); next(); } else if (t === "{") { while (peek() !== "}") { next(); need(":"); value(); } next(); } else if (t === "$") next(); };
  const directives = () => { let old = false; while (peek() === "@") { next(); if (next() === "deprecated") old = true; if (peek() === "(") { next(); while (peek() !== ")") { next(); need(":"); value(); } next(); } } return old; };
  const type = (): string => { let t: string; if (peek() === "[") { next(); t = `[${type()}]`; need("]"); } else t = next(); if (peek() === "!") { next(); t += "!"; } return t; };
  const arg = (): Arg => { const note = words(), name = next(); need(":"); const t = type(); let has = false; if (peek() === "=") { next(); value(); has = true; } directives(); return { name, type: t, note, hasDefault: has }; };
  const types = new Map<string, Type>();
  const roots = { query: "Query", mutation: "Mutation" };
  while (i < tokens.length) {
    const note = words();
    let word = next();
    if (word === "extend") word = next();
    if (word === "schema") { directives(); if (peek() === "{") { next(); while (peek() !== "}") { words(); const k = next(); need(":"); const n = next(); if (k === "query" || k === "mutation") roots[k] = n; } next(); } continue; }
    if (word === "directive") { need("@"); next(); if (peek() === "(") { next(); while (peek() !== ")") arg(); next(); } if (peek() === "repeatable") next(); need("on"); if (peek() === "|") next(); next(); while (peek() === "|") { next(); next(); } continue; }
    if (!["type", "interface", "input", "enum", "union", "scalar"].includes(word)) throw new Error(`GraphQL: "${word}" is not a definition`);
    const name = next();
    const kind = word === "type" || word === "interface" ? "object" : word as Type["kind"];
    const out: Type = types.get(name) ?? { kind, fields: [], values: [], note };
    types.set(name, out);
    if (peek() === "implements") { next(); while (peek() !== "{" && peek() !== "@" && i < tokens.length && !["type", "interface", "input", "enum", "union", "scalar", "extend", "directive", "schema"].includes(peek()!) && !peek()!.startsWith('"')) next(); }
    directives();
    if (kind === "union") { if (peek() === "=") { next(); if (peek() === "|") next(); out.values.push(next()); while (peek() === "|") { next(); out.values.push(next()); } } continue; }
    if (peek() !== "{") continue;
    next();
    while (peek() !== "}") {
      if (i >= tokens.length) throw new Error(`GraphQL: ${name} is never closed`);
      if (kind === "enum") { words(); out.values.push(next()); directives(); continue; }
      if (kind === "input") { out.fields.push({ ...arg(), args: [], deprecated: false }); continue; }
      const note = words(), field = next(), args: Arg[] = [];
      if (peek() === "(") { next(); while (peek() !== ")") args.push(arg()); next(); }
      need(":");
      const t = type();
      out.fields.push({ name: field, type: t, note, args, hasDefault: false, deprecated: directives() });
    }
    next();
  }
  return { types, roots };
}

function fromIntrospection(schema: Json): ReturnType<typeof fromText> {
  const type = (t: Json | null): string => (!t ? "String" : t.kind === "NON_NULL" ? `${type(t.ofType)}!` : t.kind === "LIST" ? `[${type(t.ofType)}]` : t.name);
  const arg = (a: Json): Arg => ({ name: a.name, type: type(a.type), note: a.description ?? "", hasDefault: a.defaultValue !== null && a.defaultValue !== undefined });
  const types = new Map<string, Type>();
  for (const t of schema.types ?? []) types.set(t.name, {
    kind: t.kind === "INPUT_OBJECT" ? "input" : t.kind === "ENUM" ? "enum" : t.kind === "UNION" ? "union" : t.kind === "SCALAR" ? "scalar" : "object", note: t.description ?? "",
    fields: [...(t.fields ?? []).map((f: Json) => ({ ...arg(f), args: (f.args ?? []).map(arg), deprecated: !!f.isDeprecated })), ...(t.inputFields ?? []).map((f: Json) => ({ ...arg(f), args: [], deprecated: false }))],
    values: t.kind === "UNION" ? (t.possibleTypes ?? []).map((p: Json) => p.name) : (t.enumValues ?? []).map((v: Json) => v.name), ...(t.kind === "ENUM" ? { notes: (t.enumValues ?? []).map((v: Json) => v.description ?? "") } : {}),
  });
  return { types, roots: { query: schema.queryType?.name ?? "Query", mutation: schema.mutationType?.name ?? "Mutation" } };
}

export function readGraphql(files: Files): Reading {
  const text = files.text(files.main) ?? "";
  let parsed: ReturnType<typeof fromText>;
  if (/^\s*\{/.test(text.replace(/^\uFEFF/, ""))) { const o = load(text); const s = (isObject(o?.data) ? o.data : o)?.__schema; if (!s) throw new Error("no GraphQL schema in it"); parsed = fromIntrospection(s); } else parsed = fromText(text);
  const { types, roots } = parsed;
  const shapes: Record<string, Stored> = {};
  const shape = (written: string): Stored => {
    const t = written.replace(/!$/, "");
    if (t.startsWith("[")) return { type: "array", items: shape(t.slice(1, -1)) };
    const node = types.get(t);
    if (NATIVE[t] && (!node || node.kind === "scalar")) return { ...NATIVE[t]! };
    if (!node || node.kind === "scalar") return { type: "string" };
    if (node.kind === "enum") return { type: "string", choices: node.values.slice(0, 100), ...(node.values.length > 100 ? { more: true as const, all: node.values } : {}) };
    if (!(t in shapes)) {
      shapes[t] = { type: "object" };
      if (node.kind === "union") { const fields: Record<string, Stored> = {}; for (const v of node.values) Object.assign(fields, (shape(v), shapes[v]?.fields)); shapes[t] = { type: "object", fields }; }
      else shapes[t] = laid(node.fields, node.kind === "input");
    }
    return { type: "object", ref: t };
  };
  // We ask for an answer's fields without arguments, save "first". One that cannot be asked for so would have the whole question refused.
  const asked = (f: Arg): boolean => !(f as Field).args?.some((a) => a.type.endsWith("!") && !a.hasDefault && a.name !== "first");
  const laid = (all: Arg[], input: boolean): Stored => {
    const fields = input ? all : all.filter(asked);
    const need = input ? fields.filter((f) => f.type.endsWith("!") && !f.hasDefault).map((f) => f.name) : [];
    return { type: "object", ...(fields.length ? { fields: Object.fromEntries(fields.map((f) => { const note = plain(f.note, FIELD_NOTE); return [f.name, note ? { ...shape(f.type), note } : shape(f.type)]; })) } : {}), ...(need.length ? { required: need } : {}) };
  };
  const operations: Draft[] = [];
  const skipped: Fault[] = [];
  for (const [root, reads] of [[roots.query, true], [roots.mutation, false]] as const) {
    for (const f of types.get(root)?.fields ?? []) {
      if (f.name.startsWith("__")) continue;
      const bare = f.type.replace(/[!\]]+$/g, "").replace(/^\[/, "");
      const many = /^\[/.test(f.type) || /(Connection|List|Page|Collection)$/.test(bare) || f.args.some((a) => a.name === "first" || a.name === "limit");
      const parts = words(f.name);
      const cursor = f.args.some((a) => a.name === "after") ? { how: "cursor" as const, ask: "after", next: "pageInfo.endCursor", ...(f.args.some((a) => a.name === "first") ? { size: "first" } : {}) } : undefined;
      operations.push({
        name: f.name, protocol: "graphql", method: "POST", path: "", action: f.name, summary: "", note: plain(f.note, NOTE), params: [],
        ...(reads ? { noun: parts, verb: many ? "list" : "get", effect: "read" as const } : { noun: parts }),
        ...(f.args.length ? { body: laid(f.args, true) } : {}), result: shape(f.type), ...(cursor ? { pages: cursor } : {}), ...(f.deprecated ? { deprecated: true as const } : {}),
      });
    }
  }
  if (!operations.length) skipped.push({ where: roots.query, why: "the schema has no queries or mutations" });
  // Shopify's topics are ORDERS_FULFILLED where they are asked for and "orders/fulfilled" where they arrive; only the note says so.
  const events = [...types].filter(([name]) => /webhook.*(topic|event)/i.test(name)).flatMap(([, t]) => (t.notes ?? []).flatMap((n) => /`([a-z_]+\/[a-z_]+)`/.exec(n)?.[1] ?? []));
  return { operations, shapes, skipped, ...(events.length ? { events: [...new Set(events)] } : {}) };
}
