// JSON Schema, in all the ways vendors write it, to the one shape the catalogue stores.
import { FIELD_NOTE, isObject, plain, type Json, type Stored } from "./kit.ts";

const DEEP = 8;
const CHOICES = 100;
const SCALARS = new Set(["string", "number", "integer", "boolean"]);

/** A name as it goes over the wire, where the vendor wrote it for Markdown: "end\-time". */
const unescaped = (name: string) => name.replace(/\\(?=[^\w\\])/g, "");

export class Shapes {
  /** Shared shapes met so far, by name. Filled as they are referred to. */
  readonly named: Record<string, Stored> = {};
  #find: (ref: string) => { name?: string; schema: any } | undefined;
  #merging = new Set<string>();

  constructor(find: (ref: string) => { name?: string; schema: any } | undefined) { this.#find = find; }

  from(schema: any, depth = 0): Stored {
    if (schema === true || schema === undefined || schema === null || !isObject(schema)) return { type: "any" };
    if (typeof schema.$ref === "string") return this.#ref(schema, depth);
    const out = this.#plain(schema, depth);
    const note = plain(schema.description ?? schema.title, FIELD_NOTE);
    if (note) out.note = note;
    if (schema.readOnly === true) out.readOnly = true;
    return out;
  }

  #ref(schema: Json, depth: number): Stored {
    const found = this.#find(schema.$ref);
    if (!found) return { type: "any" };
    const note = plain(schema.description, FIELD_NOTE);
    const extra = { ...(note ? { note } : {}), ...(schema.readOnly === true ? { readOnly: true as const } : {}) };
    const { name } = found;
    if (name === undefined) return depth > DEEP ? { type: "any", more: true } : { ...this.from(found.schema, depth + 1), ...extra };
    if (!(name in this.named)) {
      this.named[name] = { type: "object" };
      this.named[name] = this.from(found.schema, 0);
    }
    const shared = this.named[name]!;
    // A named plain value is not worth a hop. One still being read is an object by construction or a loop.
    if (SCALARS.has(shared.type) && !shared.ref) return { ...shared, ...extra };
    return { type: shared.type, ref: name, ...extra };
  }

  #plain(schema: Json, depth: number): Stored {
    if (depth > DEEP) return { type: "any", more: true };
    if (Array.isArray(schema.allOf) && schema.allOf.length) return this.#all(schema, depth);
    const either = schema.oneOf ?? schema.anyOf;
    if (Array.isArray(either) && either.length && !isObject(schema.properties)) return this.#either(schema, either, depth);
    let type = schema.type;
    const mixed = Array.isArray(type) && type.filter((t: string) => t !== "null").length > 1;
    if (Array.isArray(type)) type = type.filter((t: string) => t !== "null").length === 1 ? type.find((t: string) => t !== "null") : type.includes("object") ? "object" : type.includes("array") ? "array" : type.includes("string") ? "string" : type[0];
    if (type === undefined) type = isObject(schema.properties) || isObject(schema.additionalProperties) ? "object" : schema.items ? "array" : Array.isArray(schema.enum) ? (typeof schema.enum.find((v: unknown) => v !== null)) : "const" in schema ? typeof schema.const : undefined;
    if (type === "file") return { type: "string", format: "binary" };
    if (type === "array") return { type: "array", ...(mixed ? { or: true as const } : {}), items: this.from(schema.items ?? (Array.isArray(schema.prefixItems) ? schema.prefixItems[0] : undefined), depth + 1) };
    if (type === "object") {
      const out: Stored = { type: "object", ...(mixed ? { or: true as const } : {}) };
      this.#fields(out, schema, depth);
      return out;
    }
    if (!SCALARS.has(type)) return { type: "any" };
    const out: Stored = { type };
    if (typeof schema.format === "string") out.format = schema.format;
    const choices = Array.isArray(schema.enum) ? schema.enum : "const" in schema ? [schema.const] : undefined;
    if (choices) this.#choose(out, choices);
    return out;
  }

  #choose(out: Stored, values: unknown[]) {
    const list = [...new Set(values.filter((v) => v !== null && typeof v !== "object").map(String))].filter((v) => v !== "");
    if (!list.length || out.type === "boolean") return;
    out.choices = list.slice(0, CHOICES);
    if (list.length > CHOICES) { out.more = true; out.all = list; }
  }

  #fields(out: Stored, schema: Json, depth: number) {
    if (isObject(schema.properties)) {
      const fields: Record<string, Stored> = out.fields ?? {};
      for (const [key, value] of Object.entries(schema.properties)) if (key !== "__proto__") fields[unescaped(key)] = this.from(value, depth + 1);
      if (Object.keys(fields).length) out.fields = fields;
    }
    if (Array.isArray(schema.required)) {
      const need = schema.required.map((r: unknown) => (typeof r === "string" ? unescaped(r) : r)).filter((r: unknown): r is string => typeof r === "string" && !!out.fields && Object.hasOwn(out.fields, r) && !r.startsWith("@"));
      if (need.length) out.required = [...new Set([...(out.required ?? []), ...need])];
    }
    if (isObject(schema.additionalProperties) && Object.keys(schema.additionalProperties).length) out.other = this.from(schema.additionalProperties, depth + 1);
  }

  /** The object behind a reference, laid out in full, so that several can be put together. */
  #open(part: any, depth: number): Stored {
    if (!isObject(part) || typeof part.$ref !== "string") return this.from(part, depth);
    if (this.#merging.has(part.$ref)) return { type: "object" };
    const found = this.#find(part.$ref);
    if (!found) return { type: "any" };
    this.#merging.add(part.$ref);
    try { return this.from(found.schema, depth); } finally { this.#merging.delete(part.$ref); }
  }

  #all(schema: Json, depth: number): Stored {
    const parts: any[] = schema.allOf.filter((p: any) => isObject(p) && Object.keys(p).some((k) => k !== "description" && k !== "example" && k !== "title" && k !== "default" && k !== "nullable" && k !== "readOnly" && k !== "xml"));
    const own = isObject(schema.properties) || isObject(schema.additionalProperties);
    if (parts.length === 1 && !own) {
      const one = this.from(parts[0], depth + 1);
      return schema.allOf.some((p: any) => p?.readOnly === true) ? { ...one, readOnly: true } : one;
    }
    const out: Stored = { type: "object" };
    let plainOne: Stored | undefined;
    for (const part of parts) {
      const p = this.#open(part, depth + 1);
      const laid = p.ref ? this.named[p.ref] ?? p : p;
      if (laid.type === "object") {
        if (laid.fields) out.fields = { ...out.fields, ...laid.fields };
        if (laid.required) out.required = [...new Set([...(out.required ?? []), ...laid.required])];
        if (laid.other) out.other = laid.other;
      } else if (laid.type !== "any") plainOne = p;
    }
    this.#fields(out, schema, depth);
    if (!out.fields && !out.other && plainOne) return { ...plainOne };
    // One part may give the fields and the next only say which of them are needed.
    const need = [...new Set([...(out.required ?? []), ...this.#needs(schema, 0)])].filter((r) => out.fields && Object.hasOwn(out.fields, r) && !r.startsWith("@"));
    if (need.length) out.required = need; else delete out.required;
    return out;
  }

  /** What a schema and the parts it is put together from say is needed. */
  #needs(part: any, deep: number): string[] {
    if (!isObject(part) || deep > 8) return [];
    if (typeof part.$ref === "string") return this.#needs(this.#find(part.$ref)?.schema, deep + 1);
    const own = Array.isArray(part.required) ? part.required.filter((r: unknown): r is string => typeof r === "string").map(unescaped) : [];
    return Array.isArray(part.allOf) ? [...own, ...part.allOf.flatMap((p: any) => this.#needs(p, deep + 1))] : own;
  }

  /** One of several: the same thing written twice becomes one, objects are laid together, and an object beats a bare id. */
  #either(schema: Json, list: any[], depth: number): Stored {
    const parts = list.filter((p) => isObject(p) && p.type !== "null" && !(Array.isArray(p.enum) && p.enum.every((v: unknown) => v === "" || v === null)));
    if (!parts.length) return { type: "any" };
    if (parts.length === 1) return this.from(parts[0], depth + 1);
    // Stripe marks an id that can be answered in full on request. What comes back by default is the id.
    if ("x-expansionResources" in schema) return { type: "string" };
    const read = parts.slice(0, 40).map((p) => this.from(p, depth + 1));
    const objects = read.filter((r) => r.type === "object");
    const or = read.some((r) => r.type !== "object") ? { or: true as const } : {};
    if (objects.length === 1) return { ...objects[0]!, ...or };
    if (objects.length > 1) {
      const out: Stored = { type: "object", ...or };
      let need: string[] | undefined;
      for (const part of parts.slice(0, 40)) {
        const laid = this.#open(part, depth + 1);
        const full = laid.ref ? this.named[laid.ref] ?? laid : laid;
        if (full.type !== "object") continue;
        for (const [key, value] of Object.entries(full.fields ?? {})) {
          const had = (out.fields ??= {})[key];
          if (!had) out.fields[key] = value;
          else if (had.choices && value.choices) out.fields[key] = { ...had, choices: [...new Set([...had.choices, ...value.choices])].slice(0, CHOICES) };
        }
        need = need ? need.filter((r) => full.required?.includes(r)) : [...(full.required ?? [])];
      }
      if (need?.length) out.required = need;
      return out;
    }
    const array = read.find((r) => r.type === "array");
    if (array) return { ...array, ...(read.some((r) => r.type !== "array") ? { or: true as const } : {}) };
    const types = new Set(read.map((r) => r.type));
    const out: Stored = { type: types.size === 1 ? read[0]!.type : types.has("string") ? "string" : types.has("number") ? "number" : "any" };
    if (read.every((r) => r.choices)) this.#choose(out, read.flatMap((r) => r.choices!));
    const formats = new Set(read.map((r) => r.format));
    if (formats.size === 1 && read[0]!.format) out.format = read[0]!.format;
    return out;
  }
}

/** Names of the fields at the top of an answer, one level into a wrapper too, for spotting how pages are walked. */
export function topFields(shape: Stored | undefined, named: Record<string, Stored>): string[] {
  const open = (s: Stored | undefined) => (s?.ref ? named[s.ref] : s);
  const top = open(shape);
  const out = Object.keys(top?.fields ?? {});
  for (const wrap of ["paging", "response_metadata", "meta", "pagination", "links", "_links", "page_info", "pageInfo"]) {
    const inner = top?.fields && Object.hasOwn(top.fields, wrap) ? open(top.fields[wrap]) : undefined;
    for (const key of Object.keys(inner?.fields ?? {})) {
      const deeper = key === "next" ? open(inner!.fields![key]) : undefined;
      if (deeper?.fields?.after) out.push(`${wrap}.next.after`); else out.push(`${wrap}.${key}`);
    }
  }
  return out;
}
