// What a call needs, worked out from its description: where each value goes, what is missing, what does not fit.
import { ownField } from "../catalogue/own.ts";
import type { Effect, Operation, Param, Shape } from "../catalogue/types.ts";
import { empty, isDate, text } from "./values.ts";

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const WRITES: Effect[] = ["create", "change", "delete", "send", "money", "access"];
/** From least to most serious. A tool is as serious as its most serious call. */
export const strongest = (effects: Effect[]): Effect => { const order: Effect[] = ["read", "create", "change", "send", "delete", "access", "money"]; return effects.reduce((m, e) => (order.indexOf(e) > order.indexOf(m) ? e : m), "read" as Effect); };

/** The call that takes back what this one made, where the platform has one. */
export function undoes<T extends { id: string; effect: Effect; record: string }>(op: Pick<Operation, "id" | "effect" | "record">, among: readonly T[]): T | undefined {
  const head = op.id.slice(0, op.id.lastIndexOf("."));
  return op.effect === "create" || op.effect === "send" ? among.find((o) => o.effect === "delete" && o.record === op.record && o.id.slice(0, o.id.lastIndexOf(".")) === head && /\.(delete|remove)$/.test(o.id)) : undefined;
}

/** The fields a question asks for, by the name each has in the answer. */
export interface Want { [as: string]: { of: string; first?: number; in?: Want } }
export interface Placed { path: Record<string, unknown>; query: Record<string, unknown>; header: Record<string, unknown>; body?: unknown; unknown: string[]; /** What of the answer was asked for, where the question itself says so. */ want?: Want }

/** Splits `with` into parameters and body. A name that is both goes to both. `body` stands for the whole body where the call has no field of that name. */
export function place(op: Operation, given: Record<string, unknown>): Placed {
  const out: Placed = { path: {}, query: {}, header: {}, unknown: [] };
  const fields = op.body?.type === "object" ? op.body.fields ?? {} : undefined;
  const open = op.body && (op.body.type === "any" || op.body.more || op.body.other || (op.body.type === "object" && !op.body.fields));
  const body: Record<string, unknown> = {};
  let whole: unknown;
  for (const [name, value] of Object.entries(given)) {
    if (value === undefined) continue;
    const params = op.params.filter((p) => p.name === name);
    for (const p of params) out[p.in][name] = value;
    const inBody = fields && Object.hasOwn(fields, name);
    if (inBody) body[name] = value;
    else if (!params.length) {
      if (name === "body" && op.body) whole = value;
      // One the customer added, or one beside those an example shows: it goes along, and the platform says whether it takes it.
      else if (open || (fields && (op.body!.seen || ownField(op, name)))) body[name] = value;
      else out.unknown.push(name);
    }
  }
  // As it is where nothing is laid beside it: a file, or what a step yet to come will give.
  if (whole !== undefined) out.body = isObject(whole) && Object.keys(body).length ? { ...whole, ...body } : whole;
  else if (op.body && (Object.keys(body).length || op.body.type === "object")) out.body = body;
  if (out.body !== undefined && isObject(out.body) && !Object.keys(out.body).length && !op.body?.required?.length) delete out.body;
  return out;
}

/** Names `with` may use for a call. */
export const namesFor = (op: Operation): string[] => [...op.params.map((p) => p.name), ...Object.entries(op.body?.fields ?? {}).filter(([, s]) => !s.readOnly).map(([n]) => n)];

export interface Misfit { at: string[]; why: "missing" | "unknown" | "type" | "choice"; says: string; among?: string[]; got?: string; /** The description does not know, so it is said and nothing is refused: a field the customer added, or one beside those of an example. */ maybe?: true }

const KIND: Record<string, string> = { string: "text", number: "a number", integer: "a whole number", boolean: "true or false", object: "a set of fields", array: "a list" };
const paramShape = (p: Param): Shape => {
  const inner = p.type.endsWith("[]") ? p.type.slice(0, -2) : undefined;
  const base = (t: string): Shape => (["string", "number", "integer", "boolean", "object", "any"].includes(t) ? { type: t as Shape["type"] } : { type: "string", format: t });
  const s = base(inner ?? p.type);
  if (p.choices) s.choices = p.choices;
  return inner ? { type: "array", items: s } : s;
};
export { paramShape };

/** Notes about a value rather than part of it, such as "@odata.type". Descriptions call them needed and the services do not. */
const quiet = (name: string) => name.startsWith("@");
/** What does not fit. `skip` tells values not known yet (expressions) from the rest. */
export const misfits = (op: Operation, given: Record<string, unknown>, skip?: (v: unknown) => boolean): Misfit[] => misplaced(op, place(op, given), skip, isObject(given.body) || Array.isArray(given.body) ? ["body"] : []);

/** Addresses in a description that stand for the customer's own ("https://your-domain.example") say nothing. */
export const MADE_UP = /<[^>]+>|\/\/(your|my|example|tenant|subdomain|company|yourdomain|instance)[-._a-z]*\.|example\.(com|org)|localhost|\/\/\{/i;
/** A blank of such an address, which is not the one used. Nothing hangs on it. */
const idle = (op: Operation, p: Param): boolean => p.in === "path" && !!op.call.base && MADE_UP.test(op.call.base) && !op.call.path.includes(`{${p.name}}`) && !op.call.path.includes(`{+${p.name}}`);

/** The same for a request already taken apart. `under`: what the body is called in the places given back. */
export function misplaced(op: Operation, placed: Placed, skip: (v: unknown) => boolean = () => false, under: string[] = []): Misfit[] {
  const out: Misfit[] = [];
  const added = (name: string, at: string[]) => { const says = ownField(op, name); if (says) out.push({ at, why: "unknown", says, got: name, maybe: true }); return !!says; };
  for (const name of placed.unknown) out.push({ at: [name], why: "unknown", says: `${op.title.toLowerCase() === op.title ? op.title : `"${op.title}"`} takes no "${name}"`, among: namesFor(op), got: name });
  for (const p of op.params) {
    const v = placed[p.in][p.name];
    if (v === undefined || (empty(v) && p.in === "path")) { if (p.required && !fixed(op, p) && !isSetting(p) && !idle(op, p)) out.push({ at: [p.name], why: "missing", says: `"${p.name}" is needed` }); continue; }
    if (skip(v)) continue;
    const shape = paramShape(p);
    // One value where a list may go is fine in an address.
    fit(v, shape.type === "array" && !Array.isArray(v) ? shape.items! : shape, [p.name]);
  }
  if (op.body) {
    if (placed.body === undefined) { for (const name of op.body.required ?? []) if (!op.body.fields?.[name]?.readOnly && !quiet(name)) out.push({ at: [name], why: "missing", says: `"${name}" is needed` }); }
    else if (!skip(placed.body)) fit(placed.body, op.body, under);
  }
  return out.filter((m, i) => out.findIndex((x) => x.at.join() === m.at.join() && x.why === m.why) === i);

  function fit(v: unknown, s: Shape, at: string[]): void {
    if (skip(v) || v === undefined || v === null || s.type === "any") return;
    // The vendor takes another kind here too.
    if (s.or && (s.type === "object" ? !isObject(v) : s.type === "array" ? !Array.isArray(v) : typeof v === "object")) return;
    const wrong = () => out.push({ at, why: "type", says: `${at.length ? `"${at.at(-1)}"` : "the body"} is ${KIND[s.type]}, not ${Array.isArray(v) ? "a list" : isObject(v) ? "a set of fields" : JSON.stringify(v)}` });
    if (s.type === "object") {
      if (!isObject(v)) return void wrong();
      for (const [k, x] of Object.entries(v)) {
        const f = s.fields?.[k];
        if (f?.readOnly && at.length === 0 && !op.params.some((p) => p.name === k)) out.push({ at: [...at, k], why: "unknown", says: `"${k}" is set by the platform and cannot be sent`, among: Object.entries(s.fields ?? {}).filter(([, y]) => !y.readOnly).map(([n]) => n), got: k });
        else if (f) fit(x, f, [...at, k]);
        else if (s.other) fit(x, s.other, [...at, k]);
        else if (s.fields && s.seen) out.push({ at: [...at, k], why: "unknown", says: `the example this is known from has no "${k}", so nothing here can check it`, got: k, maybe: true });
        else if (s.fields && !s.more && !(at.length === 0 && placed.unknown.includes(k)) && !added(k, [...at, k])) out.push({ at: [...at, k], why: "unknown", says: `there is no "${k}" here`, among: Object.keys(s.fields), got: k });
      }
      for (const k of s.required ?? []) if (v[k] === undefined && !s.fields?.[k]?.readOnly && !quiet(k)) out.push({ at: [...at, k], why: "missing", says: `"${k}" is needed` });
      return;
    }
    // byte[]: a file, sent as it is.
    if (s.type === "array" && s.items?.format === "byte" && typeof v === "string") return;
    if (s.type === "array") {
      if (!Array.isArray(v)) return void wrong();
      if (s.items) v.forEach((x, i) => fit(x, s.items!, [...at, String(i)]));
      return;
    }
    // The bytes of a file, with its name.
    if (s.format === "binary" && (v instanceof Uint8Array || (isObject(v) && typeof v.name === "string" && (typeof v.data === "string" || v.data instanceof Uint8Array)))) return;
    if (typeof v === "object") return void wrong();
    if (s.type === "number" || s.type === "integer") { const n = typeof v === "string" ? (v.trim() === "" ? NaN : Number(v)) : v; if (typeof n !== "number" || Number.isNaN(n) || (s.type === "integer" && !Number.isInteger(n))) return void wrong(); }
    if (s.type === "boolean" && typeof v !== "boolean" && v !== "true" && v !== "false") return void wrong();
    if (s.type === "string" && (s.format === "date" || s.format === "date-time") && !isDate(v)) out.push({ at, why: "type", says: `"${at.at(-1)}" is a date, not ${JSON.stringify(v)}` });
    if (s.choices && !s.more && !s.choices.some((c) => c === text(v))) {
      // A list in one text, as addresses often take.
      const many = text(v).split(",").map((x) => x.trim());
      const off = many.find((x) => !s.choices!.includes(x));
      if (off !== undefined) out.push({ at, why: "choice", says: `"${at.at(-1)}" cannot be ${JSON.stringify(off)}`, among: s.choices, got: off });
    }
  }
}

/** A header every call of the platform carries (a tenant, an organisation). It belongs to the connection, not to one step. */
export const isSetting = (p: Param): boolean => p.in === "header";
/** Set by the runtime itself: signing in, media types, a version there is only one of. */
export const fixed = (op: Operation, p: Param): boolean => (p.in === "header" && /^(authorization|accept|content-type|idempotency-key|user-agent|soapaction|x-request-id)$/i.test(p.name)) || (p.choices?.length === 1 && p.in !== "path") || (p.in === "query" && /^(api[-_]?version|v)$/i.test(p.name) && (p.example !== undefined || (p.choices?.length ?? 0) > 0)) || (op.call.protocol === "graphql" && p.name === "query") || (p.in !== "path" && /^(token|access_token|api_?key|auth_token)$/i.test(p.name));

/** Follows names into a shape. Undefined: no such field. */
export function shapeAt(shape: Shape | undefined, path: readonly string[]): { shape?: Shape; missing?: { name: string; among: string[]; after: number } } {
  let s: Shape | undefined = shape;
  for (let i = 0; i < path.length; i++) {
    if (!s || s.type === "any" || s.more) return {};
    const name = path[i]!;
    if (s.type === "array") {
      if (name === "*") { s = s.items; continue; }
      s = s.items;
      if (!s || s.type === "any" || s.more) return {};
    }
    if (name === "*") { if (s.type === "object" && s.other) s = s.other; continue; }
    if (s.type !== "object") return { missing: { name, among: [], after: i } };
    if (!s.fields && !s.other) return {};
    const next: Shape | undefined = s.fields?.[name] ?? s.other;
    if (!next) return { missing: { name, among: Object.keys(s.fields ?? {}), after: i } };
    s = next;
  }
  return s ? { shape: s } : {};
}

/** Where an answer keeps its list of records: ["Invoices"], ["data"], [] for a bare list. Undefined: one record or none. */
export function listAt(shape: Shape | undefined, near = ""): string[] | undefined {
  if (!shape) return undefined;
  if (shape.type === "array") return [];
  if (shape.type !== "object") return undefined;
  const found: { path: string[]; score: number }[] = [];
  const look = (s: Shape, path: string[]) => {
    for (const [name, f] of Object.entries(s.fields ?? {})) {
      if (f.type === "array" && (f.items?.type === "object" || f.items?.type === "any" || !f.items)) {
        const plain = name.toLowerCase().replace(/[^a-z]/g, ""), want = near.toLowerCase().replace(/[^a-z]/g, "");
        let score = 10 - path.length * 3;
        if (/^(value|values|data|results?|items|records|entries|list|rows|nodes|elements|members|d|objects|resources)$/i.test(name)) score += 6;
        if (want && (plain.startsWith(want.slice(0, Math.max(4, want.length - 1))) || want.startsWith(plain.replace(/s$/, "")))) score += 8;
        if (/messages?$/i.test(name) && Object.keys(f.items?.fields ?? {}).length < 5 && !plain.includes(want || "\0")) score -= 9;
        if (/error|warning|link|included|validation|param|sort|facet|aggregat|column|scope/i.test(name) && !plain.includes(want || "\0")) score -= 9;
        found.push({ path: [...path, name], score });
      } else if (f.type === "object" && path.length < 2) look(f, [...path, name]);
    }
  };
  look(shape, []);
  found.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  return found[0] && found[0].score > 2 ? found[0].path : undefined;
}
