// The kinds of record a platform keeps, worked out from its calls: which call is about which kind, where the record sits in
// what is sent and what comes back, and all the fields any call knows it by.
import type { Operation, Shape } from "../catalogue/types.ts";
import { isObject, listAt } from "../runtime/calls.ts";
import { notesFor } from "./notes.ts";

/** Letters and digits only, lowercase: "Purchase_Order" and "purchaseOrder" are one. */
export const loose = (s: string): string => { let v = LOOSE.get(s); if (v === undefined) { v = s.toLowerCase().replace(/[^a-z0-9]/g, ""); if (LOOSE.size < 20_000) LOOSE.set(s, v); } return v; };
const LOOSE = new Map<string, string>();
export const singular = (s: string) => (/(ss|us|is|news|series)$/i.test(s) ? s : /ies$/i.test(s) ? s.slice(0, -3) + "y" : /(ch|sh|x|ss|z|[tnprl]us)es$/i.test(s) ? s.slice(0, -2) : /s$/i.test(s) ? s.slice(0, -1) : s);
export const one = (s: string) => singular(loose(s));
const pascal = (s: string) => s.replace(/(^|[^A-Za-z0-9]+)([A-Za-z0-9])/g, (_, __, c: string) => c.toUpperCase());

/** Where records sit in a body or an answer. */
export interface Spot { path: string[]; many: boolean; shape: Shape }
export interface Kind { key: string; name: string; fields: Record<string, Shape>; /** The field that tells one from another. */ id: string; /** Field names are the customer's own, so any will do. */ open: boolean; people: boolean; company: boolean; source: string }
export interface Use { kind: Kind; sends?: Spot; gives?: Spot }

const PLAIN = /^(data|results?|items?|records?|values?|entries|entry|list|rows?|objects?|elements?|members?|resources?|response|payload|body|content|d|nodes?|edges|entity|entities|collection|output|input|page|response_?data)$/i;
/** Names that stand for a person who uses the platform. */
export const PEOPLE = /^(user|users|person|people|worker|employee|member|owner|assignee|assignedto|requester|submitter|creator|author|manager|createdby|openedby|updatedby|modifiedby|lastmodifiedby|caller|callerid|agent|approver|reviewer|reporter|contactperson|profile|candidate|applicant|sender|recipient|hostuser|me|student|staff|supervisor|attendee|organizer|participant|lead)$/;
export const COMPANIES = /^(company|companies|account|organization|organisation|customer|client|supplier|vendor|merchant|partner|business|billto|shipto|payee|payer|legalentity|tenant)$/;

/** Path parameters whose value says which kind of record is meant: /table/{tableName}. */
export const NAMES_KIND = /^(table(_?name|_?id_?or_?name)?|s?object(_?name|_?type|_?api_?name)?|record_?type|entity(_?name|_?set|_?type)?|resource_?type|module(_?name|_?api_?name)?|collection(_?name)?)$/i;

/** A reference to a record: its ids and no more, whatever else the description lets it carry. */
const refs = (s: Shape): Shape | undefined => { const ids = Object.entries(s.fields ?? {}).filter(([f]) => /^@?(internal)?id$/i.test(f)); return ids.length ? { type: "object", fields: Object.fromEntries(ids) } : undefined; };

function spot(op: Operation, shape: Shape | undefined, side: "sends" | "gives", want: string): Spot | undefined {
  if (!shape) return undefined;
  if (shape.type === "array") return { path: [], many: true, shape: shape.items ?? { type: "any" } };
  if (shape.type !== "object") return undefined;
  let best: { path: string[]; score: number; shape: Shape } | undefined;
  const look = (s: Shape, path: string[]) => {
    for (const [name, f] of Object.entries(s.fields ?? {})) {
      const inner = f.type === "array" ? f.items : f;
      if (f.type !== "object" && f.type !== "array") continue;
      const n = one(name);
      if (/^(request|warning|error|link|meta|paging|pagination|included)/.test(n) && n !== want) continue;
      const holds = inner?.type === "object" || (inner?.type === "any" && f.type === "array");
      const score = (n === want ? 20 : want.length > 3 && (want.endsWith(n) || n.endsWith(want)) && n.length > 3 ? 10 : 0) - path.length * 2 - (f.type === "array" ? 0 : 1);
      // Deeper down it counts only inside a wrapper: a credit note's own payments are not the payment being made.
      if (path.length && !PLAIN.test(path[0]!) && Object.keys(shape.fields ?? {}).length > 3) continue;
      if (score > 5 && holds && (!best || score > best.score)) best = { path: [...path, name], score, shape: f };
      if (f.type === "object" && path.length < 1) look(f, [...path, name]);
    }
  };
  look(shape, []);
  const fields = Object.keys(shape.fields ?? {});
  // A record may hold a field of its own name (an account's parent account). Then the record is the whole.
  const own = fields.some((f) => /^id$/i.test(f) || one(f) === want + "id");
  // A name that only ends the same way (a payment's BatchPayment) is the record only where there is little else beside it.
  if (best && best.score < 15 && fields.length > 3) best = undefined;
  if (best && !(own && best.path.length === 1 && best.shape.type === "object")) return done(best.path, best.shape);
  if (side === "gives" && !own) {
    const action = op.id.split(".").at(-1)!;
    const list = listAt(shape, want);
    if (list && list.length && (/^(list|search|find|query|history|replies)/.test(action) || op.pages || fields.length <= 6)) return done(list, at(shape, list)!);
    const wrapped = fields.filter((f) => shape.fields![f]!.type === "object" && (PLAIN.test(f) || (fields.length <= 6 && !/error|meta|link|paging/i.test(f))));
    if (wrapped.length === 1 && Object.keys(shape.fields![wrapped[0]!]!.fields ?? {}).length > 1) return done(wrapped, shape.fields![wrapped[0]!]!);
  }
  if (side === "sends" && fields.length === 1 && ["object", "array"].includes(shape.fields![fields[0]!]!.type) && (shape.fields![fields[0]!]!.items ?? shape.fields![fields[0]!]!).fields) return done(fields, shape.fields![fields[0]!]!);
  return { path: [], many: false, shape };
  function done(path: string[], s: Shape): Spot { return { path, many: s.type === "array", shape: s.type === "array" ? s.items ?? { type: "any" } : s }; }
}
const at = (s: Shape, path: string[]) => path.reduce<Shape | undefined>((x, k) => x?.fields?.[k], s);

/** Fields of the first and any new ones of the second. */
export function union(a: Record<string, Shape>, b: Record<string, Shape>): Record<string, Shape> {
  const out = { ...a };
  for (const [k, s] of Object.entries(b)) {
    const had = out[k];
    if (!had) out[k] = s;
    else if (had.type === "any" && s.type !== "any") out[k] = s;
    else if (had.fields && s.fields) out[k] = { ...had, fields: union(had.fields, s.fields) };
    else if (had.items?.fields && s.items?.fields) out[k] = { ...had, items: { ...had.items, fields: union(had.items.fields, s.items.fields) } };
    else if (!had.fields && s.fields && had.type === "object") out[k] = s;
  }
  return out;
}

/** Notes say more about a plain field than "text" does. */
function sharper(a: Record<string, Shape>, notes: Record<string, Shape>): Record<string, Shape> {
  const out = { ...a };
  for (const [k, n] of Object.entries(notes)) { const had = out[k]!; if (n.fields && had.fields) out[k] = { ...had, fields: sharper(had.fields, n.fields) }; else if (had.type === n.type && !had.choices && !had.format && (n.choices || n.format)) out[k] = { ...had, ...n }; }
  return out;
}

export class Kinds {
  readonly uses = new Map<string, Use>();
  readonly all = new Map<string, Kind>();
  #platform: string;

  constructor(platform: string, operations: Operation[]) {
    this.#platform = platform;
    const notes = notesFor(platform);
    for (const op of operations) {
      const want = one(notes.same?.[one(op.record)] ?? op.record);
      let gives = spot(op, op.result, "gives", want), sends = spot(op, op.body, "sends", want);
      const told = notes.gives?.[op.id.split(".").slice(-3).join(".")] ?? notes.gives?.[op.id.split(".").at(-1)!], there: Shape | undefined = told && op.result && (at(op.result, told) ?? (op.result.fields || (notes.shared && op.call.protocol !== "soap") ? undefined : { type: "array" }));
      if (told && there) gives = { path: told, many: there.type === "array", shape: (there.type === "array" ? undefined : refs(there)) ?? { type: "any" } };
      // Only the outcome comes back from some creates ({ id, success }); that is not the record's shape.
      if (gives && op.effect !== "read" && !gives.path.length && !gives.many && Object.keys(gives.shape.fields ?? {}).length <= 4 && sends && Object.keys(sends.shape.fields ?? {}).length !== 0 && Object.keys(gives.shape.fields ?? {}).some((f) => /^(success|ok|errors?|status|result|message)$/i.test(f))) gives = undefined;
      const said = told && there ? undefined : gives?.path.at(-1);
      const word = said && !PLAIN.test(said) ? singular(said) : op.record;
      const kind = this.#kind(notes.same?.[one(word)] ?? word, op.source, [gives?.shape.fields, op.effect === "read" ? undefined : sends?.shape.fields]);
      this.uses.set(op.id, { kind, ...(sends ? { sends } : {}), ...(gives ? { gives } : {}) });
      if (gives?.shape.type === "any" || (gives && gives.shape.type === "object" && !gives.shape.fields)) kind.open ||= !Object.keys(kind.fields).length;
    }
    this.#plain();
    if (notes.shared) this.#joined();
    // What only a query reaches is there as soon as the query is, and apart: a field of a record that is called the same does not point at it.
    if (notes.tables && operations.some((op) => op.id.endsWith(notes.tables!.by))) for (const t of notes.tables.of) if (!this.all.has(t)) { this.#tables.set(t, this.add(t)); this.all.delete(t); }
    for (const kind of this.all.values()) this.#settle(kind);
  }

  /** Where one word is several records, the plain name goes to the one our notes describe, or else the one most calls work on. */
  #plain() {
    const used = new Map<Kind, number>(); for (const u of this.uses.values()) used.set(u.kind, (used.get(u.kind) ?? 0) + 1);
    for (const key of [...this.all.keys()].filter((k) => k.includes("@"))) {
      const base = key.split("@")[0]!, now = this.all.get(base), it = this.all.get(key); if (!now || !it) continue;
      const known = notesFor(this.#platform).kinds?.[base]?.fields, like = (k: Kind) => (known ? Object.keys(known).filter((f) => Object.hasOwn(k.fields, f)).length * 1000 : 0) + (used.get(k) ?? 0);
      if (like(it) <= like(now)) continue;
      now.key = `${base}@${now.source}`; it.key = base; this.all.delete(key); this.all.set(base, it); this.all.set(now.key, now);
    }
  }
  /** One record described by several services, and by some of them hardly at all, is one here. */
  #joined() {
    for (const [key, k] of [...this.all]) {
      const into = key.includes("@") && this.all.get(key.split("@")[0]!); if (!into) continue;
      into.fields = union(into.fields, k.fields); into.open ||= k.open; this.all.delete(key);
      for (const u of this.uses.values()) if (u.kind === k) u.kind = into;
    }
  }
  /** The other records that go by the same word. */
  twins(kind: Kind): Kind[] { const base = kind.key.split("@")[0]!; return [...this.all.values()].filter((k) => k !== kind && k.key.split("@")[0] === base); }

  #settle(kind: Kind) {
    const known = notesFor(this.#platform).kinds?.[kind.key];
    if (known) { kind.fields = sharper(union(kind.fields, known.fields), known.fields); kind.id = known.id ?? kind.id; }
    // "State of the issue; either 'open' or 'closed'": what it may be, said in words only.
    for (const [k, s] of Object.entries(kind.fields)) if (s.type === "string" && !s.choices && /^(status|state)$/i.test(k)) { const said = [...(s.note ?? "").matchAll(/['"`]([a-z][\w -]{1,30})['"`]/gi)].map((m) => m[1]!); if (said.length > 1 && /either|one of|can be|may be|possible|allowed/i.test(s.note!)) kind.fields[k] = { ...s, choices: [...new Set(said)] }; }
    const names = Object.keys(kind.fields);
    const rank = (n: string) => { const l = loose(n); return l === "internalid" ? 101 : l === "id" ? 100 : l === kind.key + "id" ? 95 : l === "sid" || l === "sysid" || l === "uuid" || l === "gid" || l === "guid" ? 85 : l === kind.key + "reference" ? 82 : l === "ts" ? 75 : l === "key" ? 60 : l === kind.key + "number" || l === "number" ? 50 : l === "name" || l === "code" ? 30 : /^[a-z]+id$/.test(l) && kind.key.endsWith(l.slice(0, -2)) ? 80 : 0; };
    if (!known?.id) kind.id = names.filter((n) => rank(n) > 0).sort((a, b) => rank(b) - rank(a))[0] ?? "id";
  }

  #kind(word: string, source: string, shapes: (Record<string, Shape> | undefined)[]): Kind {
    const base = one(word);
    let fields: Record<string, Shape> = {};
    for (const s of shapes) if (s) fields = union(fields, s);
    // The same word in another of the vendor's APIs is the same record only if it looks like it.
    let key = base;
    const there = this.all.get(base);
    if (there && there.source !== source && !alike(there.fields, fields)) key = `${base}@${source}`;
    let kind = this.all.get(key);
    if (!kind) this.all.set(key, (kind = { key, name: pascal(word), fields: {}, id: "id", open: false, people: PEOPLE.test(base), company: COMPANIES.test(base), source }));
    kind.fields = union(kind.fields, fields);
    return kind;
  }

  #tables = new Map<string, Kind>();

  /** A kind by any way of writing it: "PurchaseOrder", "purchase order", "purchase_orders". */
  get(name: string): Kind | undefined {
    const key = one(name), same = notesFor(this.#platform).same?.[key];
    // One of two of a name goes by its own key: "downtime@datadog-v2".
    return this.all.get(name) ?? this.all.get(key) ?? (same ? this.all.get(one(same)) : undefined) ?? (/[a-z]\d$/.test(key) ? this.all.get(key.replace(/\d+$/, "")) : undefined);
  }
  names(): string[] { return [...this.all.values()].map((k) => k.name); }

  /** A kind that calls name in a parameter ({tableName} = "incident"), or that only links speak of. */
  add(name: string, shape: Record<string, Shape> = {}, open = true): Kind {
    const key = one(name), had = this.get(name) ?? this.#tables.get(key);
    if (had) return had;
    const kind: Kind = { key, name: /[a-z][A-Z]|_/.test(name) ? name : pascal(name), fields: shape, id: "id", open, people: PEOPLE.test(key), company: COMPANIES.test(key), source: "" };
    this.all.set(key, kind);
    this.#settle(kind);
    return kind;
  }
}

function alike(a: Record<string, Shape>, b: Record<string, Shape>): boolean {
  const x = Object.keys(a).map(loose), y = new Set(Object.keys(b).map(loose));
  if (!x.length || !y.size) return true;
  const both = x.filter((k) => y.has(k) && k !== "id").length;
  return both / Math.min(x.length, y.size) >= 0.2;
}

export const kindsOf = (platform: string, operations: Operation[]) => new Kinds(platform, operations);
export const isRecord = isObject;
