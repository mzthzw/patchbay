// Whether a write may be sent a second time. Only where the call itself takes a key that makes the service know it again, by
// the call's own description or by what the vendor says of it (catalogue/facts). Everything else is sent once.
import type { Facts } from "../catalogue/facts.ts";
import type { Effect, Operation, Shape } from "../catalogue/types.ts";
import { isObject } from "./calls.ts";

/** `repeat` of a platform's facts, with what narrows it. */
export interface RepeatRule {
  header?: string;
  /** A parameter, or a field of the body: "requestId", "input.id". */
  field?: string;
  /** GraphQL: a directive that takes the key as `key`: "idempotent". */
  directive?: string;
  /** The calls it holds for. Absent: only those whose own description has the header, or a field that can be nothing but a key. */
  on?: { effects?: Effect[]; methods?: string[]; /** Ids; one may end in "*". */ calls?: string[] };
  /** Not a key: it names the field to match an existing record on. */
  names?: true;
  /** What a key may look like. Absent: a UUID. */
  key?: { like?: "uuid" | "hex"; starts?: string; most?: number };
  /** Minutes the service knows it again for. */
  lasts?: number;
}
export type Repeat = { in: "header"; name: string; key(of: string): string; lasts: number } | { in: "given"; at: string[]; key(of: string): string; lasts: number } | { in: "directive"; name: string; key(of: string): string; lasts: number };

/** What vendors call a key whose only use is this. */
const KEY = /^(x-)?idempotency[-_]?(key|id)$/i;
/** Without word of how long: a wait for a person or a night is longer than anybody can count on. */
const MINUTES = 5;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
function covers(on: RepeatRule["on"], op: Operation): boolean {
  if (!on) return false;
  return (!on.effects || on.effects.includes(op.effect)) && (!on.methods || on.methods.includes(op.call.method.toUpperCase())) && (!on.calls || on.calls.some((c) => (c.endsWith("*") ? op.id.startsWith(c.slice(0, -1)) : c === op.id)));
}
/** The field in the body, at its top or one level down. */
function placeOf(op: Operation, is: (name: string) => boolean): string[] | undefined {
  const top = op.body?.fields ?? {}, own = Object.keys(top).find((n) => is(n) && !top[n]!.readOnly); if (own) return [own];
  for (const [n, s] of Object.entries(top)) { if (s.type !== "object" || s.readOnly) continue; const k = Object.keys(s.fields ?? {}).find((x) => is(x) && !s.fields![x]!.readOnly); if (k) return [n, k]; }
  return undefined;
}
const has = (body: Shape | undefined, at: string[]) => { let s = body; for (const n of at) s = s?.fields?.[n]; return !!s; };

export function repeatOf(op: Operation, facts: Pick<Facts, "repeat"> | undefined): Repeat | undefined {
  if (op.effect === "read") return undefined;
  const r = facts?.repeat as RepeatRule | undefined, key = (of: string) => keyFor(of, r?.key), lasts = r?.lasts ?? MINUTES, held = covers(r?.on, op);
  if (r && !r.names) {
    if (r.directive && held && op.call.protocol === "graphql") return { in: "directive", name: r.directive, key, lasts };
    const head = r.header && op.params.find((p) => p.in === "header" && same(p.name, r.header!)); if (head || (r.header && held)) return { in: "header", name: head ? head.name : r.header!, key, lasts };
    // "id" may be the record to change, and "messageId" the one to answer. Only the facts can say that it is the caller's to make up.
    if (r.field && (held || (!r.on && KEY.test(r.field.split(".").at(-1)!)))) {
      const at = r.field.split("."), one = at.length > 1 ? (has(op.body, at) ? at : undefined) : placeOf(op, (n) => n === r.field) ?? (op.params.some((p) => p.in !== "path" && p.name === r.field) ? at : undefined);
      if (one) return { in: "given", at: one, key, lasts };
    }
  }
  const own = op.params.find((p) => p.in !== "path" && KEY.test(p.name)); if (own) return own.in === "header" ? { in: "header", name: own.name, key, lasts } : { in: "given", at: [own.name], key, lasts };
  const field = placeOf(op, (n) => KEY.test(n)); return field && { in: "given", at: field, key, lasts };
}

/** `of` is a UUID already, the same for the same piece of work. */
function keyFor(of: string, how: RepeatRule["key"]): string {
  const one = how?.like === "hex" ? of.replace(/-/g, "") : of; return `${how?.starts ?? ""}${one}`.slice(0, how?.most);
}

/** What is sent, with the key where it goes. One that was given by the blueprint stays. */
export function keyed(op: Operation, given: Record<string, unknown>, r: Repeat | undefined, of: string): Record<string, unknown> {
  if (r?.in !== "given") return given;
  const [head, ...rest] = r.at as [string, ...string[]];
  // A step may give the whole body under one name.
  if (isObject(given.body) && !op.body?.fields?.body && op.body?.fields?.[head]) return { ...given, body: put(given.body, [head, ...rest], r.key(of)) };
  return put(given, [head, ...rest], r.key(of));
}
function put(v: Record<string, unknown>, [head, ...rest]: string[], key: string): Record<string, unknown> {
  if (!rest.length) return v[head!] === undefined ? { ...v, [head!]: key } : v;
  const in_ = v[head!]; if (in_ !== undefined && !isObject(in_)) return v; return { ...v, [head!]: put(in_ ?? {}, rest, key) };
}
/** The key a call carries, as the service finds it. */
export function keyIn(r: Repeat | undefined, wire: { headers: Record<string, string>; body?: unknown }, given: { query: Record<string, unknown>; body?: unknown }): string | undefined {
  if (!r) return undefined;
  const v = r.in === "header" ? Object.entries(wire.headers).find(([k]) => same(k, r.name))?.[1] : r.in === "directive" ? new RegExp(`@${r.name}\\(key: \\\\?"([^"\\\\]+)`).exec(String(wire.body ?? ""))?.[1] : r.at.reduce<unknown>((x, k) => (isObject(x) ? x[k] : undefined), given.body) ?? given.query[r.at[0]!];
  return typeof v === "string" || typeof v === "number" ? String(v) : undefined;
}
