// Typed clients: a list of calls and the interfaces they take and answer with. Reads declarations only and runs nothing.
//   bindApiCall<Args, Answer>(this, 'chat.postMessage')     as in Slack's own client
import { dirname } from "node:path/posix";
import { FIELD_NOTE, NOTE, pagesFrom, plain, type Draft, type Reader, type Stored } from "./kit.ts";

type Token = { t: string; k: "word" | "text" | "mark" | "doc" };
/** A type as written, before names are looked up. */
type Node =
  | { is: "name"; name: string; args: Node[] } | { is: "text"; value: string } | { is: "all" | "any-of"; of: Node[] }
  | { is: "list"; of: Node } | { is: "fields"; fields: { name: string; optional: boolean; type: Node; doc: string }[]; other?: Node } | { is: "unknown" };
interface Declared { args: string[]; type: Node; doc: string }
interface Module { types: Map<string, Declared>; from: Map<string, { url: string; name: string }>; all: string[] }

function tokens(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(/\/\*\*([\s\S]*?)\*\/|\/\*[\s\S]*?\*\/|\/\/[^\n]*|'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`(?:[^`\\]|\\.)*`|[A-Za-z_$][\w$]*|\d[\w.]*|=>|\.\.\.|[^\s\w]/g)) {
    const s = m[0];
    if (m[1] !== undefined) out.push({ t: m[1].replace(/^\s*\* ?/gm, ""), k: "doc" });
    else if (s.startsWith("/*") || s.startsWith("//")) continue;
    else if (s[0] === "'" || s[0] === '"') out.push({ t: (m[2] ?? m[3])!.replace(/\\(.)/g, "$1"), k: "text" });
    else out.push({ t: s, k: /^[\w$]/.test(s) ? "word" : "mark" });
  }
  return out;
}

class Parser {
  at = 0; #list: Token[];
  constructor(list: Token[]) { this.#list = list; }
  peek(n = 0) { let i = this.at; for (;;) { const t = this.#list[i]; if (!t) return undefined; if (t.k === "doc") { i++; continue; } if (n-- === 0) return t; i++; } }
  is(t: string, n = 0) { const x = this.peek(n); return x !== undefined && x.t === t && x.k !== "text"; }
  next(): Token { while (this.#list[this.at]?.k === "doc") this.at++; const t = this.#list[this.at++]; if (!t) throw new Error("ended early"); return t; }
  take(t: string) { if (!this.is(t)) return false; this.next(); return true; }
  need(t: string) { if (!this.take(t)) throw new Error(`expected ${t}, found ${this.peek()?.t}`); }
  doc(): string { let d = ""; while (this.#list[this.at]?.k === "doc") d = this.#list[this.at++]!.t; return d; }

  type(): Node { this.take("|"); const of = [this.#all()]; while (this.take("|")) of.push(this.#all()); if (this.is("extends")) { this.skipTo([";"]); return { is: "unknown" }; } return of.length > 1 ? { is: "any-of", of } : of[0]!; }
  #all(): Node { this.take("&"); const of = [this.#suffixed()]; while (this.take("&")) of.push(this.#suffixed()); return of.length > 1 ? { is: "all", of } : of[0]!; }
  #suffixed(): Node {
    let n = this.#one();
    for (;;) {
      if (this.is("[") && this.is("]", 1)) { this.next(); this.next(); n = { is: "list", of: n }; }
      else if (this.is("[")) { this.next(); this.type(); this.need("]"); n = { is: "unknown" }; }
      else return n;
    }
  }
  #one(): Node {
    const t = this.next();
    if (t.k === "text") return { is: "text", value: t.t };
    if (t.t === "{") return this.fields();
    if (t.t === "(") {
      // A bracketed type, or the arguments of a function.
      const start = this.at;
      try { const n = this.type(); if (this.take(")") && !this.is("=>")) return n; } catch { /* a function */ }
      this.at = start; this.skipTo([")"]); this.need(")"); if (this.take("=>")) this.type();
      return { is: "unknown" };
    }
    if (t.t === "[") { const of: Node[] = []; while (!this.take("]")) { this.take("..."); let n = this.type(); if (n.is === "list") n = n.of; of.push(n); this.take(","); } return { is: "list", of: of[0] ?? { is: "unknown" } }; }
    if (t.t === "readonly") return this.#suffixed();
    if (t.t === "keyof" || t.t === "typeof" || t.t === "unique") { this.#suffixed(); return { is: "unknown" }; }
    if (t.t === "-") { this.next(); return { is: "name", name: "number", args: [] }; }
    if (/^\d/.test(t.t)) return { is: "name", name: "number", args: [] };
    if (t.k !== "word") throw new Error(`unexpected ${t.t}`);
    let name = t.t;
    while (this.is(".")) { this.next(); name = this.next().t; }
    return { is: "name", name, args: this.args() };
  }
  args(): Node[] { const out: Node[] = []; if (this.take("<")) { while (!this.take(">")) { out.push(this.type()); this.take(","); } } return out; }
  fields(): Node {
    const fields: { name: string; optional: boolean; type: Node; doc: string }[] = [];
    let other: Node | undefined;
    for (;;) {
      const doc = this.doc();
      if (this.take("}")) break;
      if (this.take(";") || this.take(",")) continue;
      if (this.is("readonly") && !this.is(":", 1) && !this.is("?", 1)) this.next();
      if (this.take("[")) { while (!this.take("]")) this.next(); this.need(":"); other = this.type(); continue; }
      const name = this.next().t;
      if (this.is("(") || this.is("<")) { this.skipTo([";", "}"]); continue; }
      const optional = this.take("?");
      this.need(":");
      fields.push({ name, optional, type: this.type(), doc });
    }
    return { is: "fields", fields, ...(other ? { other } : {}) };
  }
  /** To the next of these marks at this depth, not past it. */
  skipTo(ends: string[]) { let deep = 0; for (let t = this.peek(); t; t = this.peek()) { if (deep === 0 && t.k !== "text" && ends.includes(t.t)) return; if (t.k !== "text" && /^[({[]$/.test(t.t)) deep++; if (t.k !== "text" && /^[)}\]]$/.test(t.t)) deep--; this.next(); } }
}

/** The file an import names, as an address. Only files in folders below the main file are ever read. */
export function importOf(from: string, spec: string): string[] {
  if (!spec.startsWith(".")) return [];
  const u = new URL(spec.replace(/\.js$/, ""), from).href;
  return u.endsWith(".ts") ? [u] : [`${u}.ts`, `${u}/index.ts`];
}

function moduleOf(text: string, url: string, has: (u: string) => boolean): Module {
  const m: Module = { types: new Map(), from: new Map(), all: [] };
  const find = (spec: string) => importOf(url, spec).find(has);
  for (const i of text.matchAll(/\b(?:import|export)\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) {
    const at = find(i[2]!);
    if (at) for (const part of i[1]!.replace(/\/\/[^\n]*/g, "").split(",")) { const [name, as] = part.replace(/\btype\s+/, "").trim().split(/\s+as\s+/); if (name) m.from.set(as ?? name, { url: at, name }); }
  }
  for (const i of text.matchAll(/\bexport\s+(?:type\s+)?\*\s*from\s*['"]([^'"]+)['"]/g)) { const at = find(i[1]!); if (at) m.all.push(at); }
  const list = tokens(text);
  for (let i = 0; i < list.length; i++) {
    const t = list[i]!, name = list[i + 1];
    if (t.k !== "word" || (t.t !== "interface" && t.t !== "type") || name?.k !== "word" || (i && list[i - 1]!.k === "mark" && !/^[;}]$/.test(list[i - 1]!.t))) continue;
    let d = i - 1;
    while (list[d]?.k === "word" && /^(export|declare)$/.test(list[d]!.t)) d--;
    const p = new Parser(list);
    p.at = i + 2;
    try {
      const args = p.args().map((a) => (a.is === "name" ? a.name : ""));
      const of: Node[] = [];
      if (t.t === "interface") { if (p.take("extends")) do of.push(p.type()); while (p.take(",")); p.need("{"); of.push(p.fields()); } else { p.need("="); of.push(p.type()); }
      m.types.set(name.t, { args, type: of.length > 1 ? { is: "all", of } : of[0]!, doc: list[d]?.k === "doc" ? list[d]!.t : "" });
      i = p.at - 1;
    } catch { m.types.set(name.t, { args: [], type: { is: "unknown" }, doc: "" }); }
  }
  return m;
}

const SCALAR: Record<string, Stored> = { string: { type: "string" }, number: { type: "number" }, boolean: { type: "boolean" }, true: { type: "boolean", choices: ["true"] }, false: { type: "boolean", choices: ["false"] }, bigint: { type: "integer" }, Date: { type: "string", format: "date-time" }, Buffer: { type: "string", format: "binary" }, Stream: { type: "string", format: "binary" } };
export const docNote = (doc: string, most: number) => plain((/@description\s+([\s\S]*?)(?=\n\s*@\w|$)/.exec(doc)?.[1] ?? doc.replace(/(^|\n)\s*@[\s\S]*$/, "")).replace(/\{@link\s+\S+?(?:\s+([^}]*))?\}/g, "$1"), most);

/** The types in a set of files, turned into shapes. */
export class Types {
  readonly shapes: Record<string, Stored> = {};
  #modules = new Map<string, Module | undefined>(); #text: (url: string) => string | undefined; #open = new Set<string>();
  constructor(text: (url: string) => string | undefined) { this.#text = text; }
  module(url: string) { if (!this.#modules.has(url)) { const text = this.#text(url); this.#modules.set(url, text === undefined ? undefined : moduleOf(text, url, (u) => this.#text(u) !== undefined)); } return this.#modules.get(url); }
  /** Where a name is declared, following imports. */
  where(name: string, url: string, hops = 0): { url: string; found: Declared; name: string } | undefined {
    const m = this.module(url);
    if (!m || hops > 8) return;
    const found = m.types.get(name);
    if (found) return { url, found, name };
    const from = m.from.get(name);
    if (from) return this.where(from.name, from.url, hops + 1);
    for (const u of m.all) { const w = this.where(name, u, hops + 1); if (w) return w; }
  }
  named(name: string, url: string, deep = 0, given: Node[] = []): Stored {
    const at = this.where(name, url);
    if (!at) return { type: "object", more: true };
    const key = `${at.url}#${at.name}`;
    if (at.found.args.length || deep > 12) return deep > 12 ? { type: "any", more: true } : this.of(fill(at.found.type, new Map(at.found.args.map((a, i) => [a, given[i] ?? { is: "unknown" }]))), at.url, deep + 1);
    if (this.#open.has(key)) return { type: this.shapes[key]?.type ?? "object", ref: key };
    if (!this.shapes[key]) {
      this.#open.add(key);
      this.shapes[key] = { type: "object" };
      this.shapes[key] = this.of(at.found.type, at.url, 0);
      this.#open.delete(key);
    }
    const s = this.shapes[key]!;
    return s.fields || s.other ? { type: s.type, ref: key } : s;
  }
  /** With a name's own fields laid open, for joining. */
  #flat(n: Node, url: string, deep: number): Stored { const s = this.of(n, url, deep); return s.ref ? this.shapes[s.ref] ?? s : s; }
  of(n: Node, url: string, deep: number): Stored {
    if (deep > 14) return { type: "any", more: true };
    switch (n.is) {
      case "text": return { type: "string", choices: [n.value] };
      case "list": return { type: "array", items: this.of(n.of, url, deep + 1) };
      case "unknown": return { type: "any" };
      case "fields": {
        const out: Stored = { type: "object", fields: {} }, required: string[] = [];
        for (const f of n.fields) {
          if (f.type.is === "name" && f.type.name === "never") continue;
          const s = this.of(f.type, url, deep + 1), note = docNote(f.doc, FIELD_NOTE);
          out.fields![f.name] = note ? { ...s, note } : s;
          if (!f.optional) required.push(f.name);
        }
        if (required.length) out.required = required;
        if (n.other) { out.other = this.of(n.other, url, deep + 1); if (!n.fields.length) delete out.fields; }
        return out;
      }
      case "all": return join(n.of.filter((x) => !(x.is === "name" && x.name === "WebAPICallResult")).map((x) => this.#flat(x, url, deep + 1)), "all");
      case "any-of": {
        const of = n.of.filter((x) => !(x.is === "name" && /^(null|undefined|never)$/.test(x.name)));
        return join(of.map((x) => (of.length > 1 ? this.#flat(x, url, deep + 1) : this.of(x, url, deep + 1))), "any");
      }
      case "name": {
        const [a, b] = n.args;
        if (Object.hasOwn(SCALAR, n.name)) return { ...SCALAR[n.name]! };
        if (/^(any|unknown|object|null|undefined|never|void)$/.test(n.name)) return { type: n.name === "object" ? "object" : "any" };
        if ((n.name === "Array" || n.name === "ReadonlyArray" || n.name === "Set") && a) return { type: "array", items: this.of(a, url, deep + 1) };
        if (n.name === "Record") return { type: "object", other: b ? this.of(b, url, deep + 1) : { type: "any" } };
        if (n.name === "Partial" && a) { const { required: _, ...s } = this.#flat(a, url, deep + 1); return s; }
        if (n.name === "Required" && a) { const s = this.#flat(a, url, deep + 1); return s.fields ? { ...s, required: Object.keys(s.fields) } : s; }
        if (/^(OptionalArgument|Readonly|NonNullable|Awaited)$/.test(n.name) && a) return this.of(a, url, deep + 1);
        if (/^(Omit|Pick|ExcludeFromUnion)$/.test(n.name) && a && b) {
          const keys = new Set((b.is === "any-of" ? b.of : [b]).flatMap((x) => (x.is === "text" ? [x.value] : [])));
          const s = this.#flat(a, url, deep + 1), kept = (k: string) => (n.name === "Pick") === keys.has(k);
          if (!s.fields) return s;
          const required = s.required?.filter(kept);
          const { required: _, ...rest } = s;
          return { ...rest, fields: Object.fromEntries(Object.entries(s.fields).filter(([k]) => kept(k))), ...(required?.length ? { required } : {}) };
        }
        return this.named(n.name, url, deep + 1, n.args);
      }
    }
  }
}
function fill(n: Node, by: Map<string, Node>): Node {
  switch (n.is) {
    case "name": return !n.args.length && by.has(n.name) ? by.get(n.name)! : { ...n, args: n.args.map((a) => fill(a, by)) };
    case "all": case "any-of": return { is: n.is, of: n.of.map((x) => fill(x, by)) };
    case "list": return { is: "list", of: fill(n.of, by) };
    case "fields": return { ...n, fields: n.fields.map((f) => ({ ...f, type: fill(f.type, by) })) };
    default: return n;
  }
}
/** "all": every field of each. "any": every field too, but only what all of them require is required. */
function join(list: Stored[], how: "all" | "any"): Stored {
  if (list.length === 1) return list[0]!;
  if (!list.length) return { type: "any" };
  const objects = list.filter((s) => s.fields || s.other || s.type === "object");
  if (!objects.length) {
    if (how === "any" && list.every((s) => s.type === list[0]!.type)) { const choices = list.every((s) => s.choices) ? [...new Set(list.flatMap((s) => s.choices!))] : undefined; const { choices: _, ...first } = list[0]!; return choices && !(first.type === "boolean" && choices.length > 1) ? { ...first, choices } : first; }
    return { type: "any" };
  }
  if (objects.length < list.length && how === "any") return list.every((s) => s.type === "object" || s.type === "any") ? join(objects, how) : { type: "any" };
  const fields: Record<string, Stored> = {};
  for (const o of objects) for (const [k, v] of Object.entries(o.fields ?? {})) if (!Object.hasOwn(fields, k) || (fields[k]!.type === "any" && v.type !== "any")) fields[k] = v; else if (how === "any" && fields[k]!.choices && v.choices && v.type === fields[k]!.type) { const c = [...new Set([...fields[k]!.choices!, ...v.choices])]; const { choices: _, ...rest } = fields[k]!; fields[k] = rest.type === "boolean" && c.length > 1 ? rest : { ...rest, choices: c }; } else if (how === "any" && !v.choices) { const { choices: _, ...rest } = fields[k]!; fields[k] = rest; }
  const lists = objects.map((o) => o.required ?? []);
  const required = how === "all" ? [...new Set(lists.flat())] : lists[0]!.filter((k) => lists.every((l) => l.includes(k)));
  const other = objects.find((o) => o.other)?.other;
  return { type: "object", ...(Object.keys(fields).length || !other ? { fields } : {}), ...(required.length ? { required } : {}), ...(other ? { other } : {}), ...(objects.some((o) => o.more) ? { more: true as const } : {}) };
}

export const readTypescript: Reader = (files) => {
  const main = files.text(files.main);
  if (main === undefined) throw new Error("the main file is missing");
  const types = new Types((u) => (u === files.main || u.startsWith(dirname(files.main) + "/") ? files.text(u) : undefined));
  const operations: Draft[] = [], skipped = [];
  for (const m of main.matchAll(/(?:\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*)?[\w$]+\s*:\s*bindApiCall\w*<\s*(\w+)\s*,\s*(\w+)\s*,?\s*>\(\s*this,\s*'([\w.]+)'/g)) {
    const [, rawDoc = "", args, answer, call] = m as unknown as [string, string | undefined, string, string, string];
    const doc = rawDoc.replace(/^\s*\* ?/gm, "");
    const words = call.split("."), verb = words.pop()!;
    const flat = (name: string): Stored | undefined => { const s = types.named(name, files.main); return s.ref ? types.shapes[s.ref] : s; };
    if (!types.where(args, files.main)) { skipped.push({ where: call, why: `${args} is not declared in the files that were read` }); continue; }
    let body = flat(args);
    // The token goes in a header, as for every other call.
    if (body?.fields?.token) { const { token: _, ...fields } = body.fields; body = { ...body, fields }; if (body.required) body.required = body.required.filter((r) => r !== "token"); }
    if (body && !Object.keys(body.fields ?? {}).length && !body.more) body = undefined;
    const result = types.where(answer, files.main) ? types.named(answer, files.main) : undefined;
    const top = result?.ref ? types.shapes[result.ref] : result;
    const pages = pagesFrom(Object.keys(body?.fields ?? {}).map((name) => ({ name, in: "query", required: false, type: "string" })), [...Object.keys(top?.fields ?? {}), ...(top?.fields?.response_metadata ? ["response_metadata.next_cursor"] : [])]);
    const note = docNote(doc, NOTE);
    operations.push({
      name: call, protocol: "rest", method: "POST", path: `/${call}`, summary: note.split(/(?<=\.)\s/)[0]!, note, noun: words, verb, params: [],
      ...(body ? { body } : {}), ...(result ? { result } : {}), ...(pages ? { pages } : {}), ...(/@deprecated/.test(doc) ? { deprecated: true as const } : {}),
    });
  }
  if (!operations.length && !skipped.length) throw new Error("no calls found in it");
  return { operations, shapes: types.shapes, skipped };
};
