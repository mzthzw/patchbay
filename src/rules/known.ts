// What the catalogue knows of the calls a rule book speaks of, for the checker.
import type { Catalogue } from "../catalogue/index.ts";
import type { Operation, Shape } from "../catalogue/types.ts";
import type { KnownCall } from "./check.ts";
import type { Kind } from "./kinds.ts";
import type { RuleBook } from "./types.ts";

const kind = (s: Shape): Kind => s.choices?.length ? { type: "choice", choices: s.choices } : s.type === "array" ? { type: "list" } : s.type === "object" ? { type: "record" } : s.type === "integer" ? { type: "whole" } : s.type === "number" ? { type: "number" } : s.type === "boolean" ? { type: "yes/no" }
  : s.type === "string" ? { type: s.format === "date" ? "date" : s.format === "date-time" ? "moment" : /decimal|money|number|double/.test(s.format ?? "") ? "unknown" : "text" } : { type: "unknown" };
/** Every field by its path; what is in a list goes by the list's own name: "LineItems.UnitAmount". Undefined where any name may be given at the top. */
export function pathsOf(shape: Shape | undefined, first: Record<string, Kind> = {}): Record<string, Kind> | undefined {
  const out = { ...first }, loose = (s: Shape): boolean => s.type === "any" || !!s.other || !!s.more || (s.type === "array" && (!s.items || loose(s.items))) || (s.type === "object" && !s.fields);
  if (shape && loose(shape)) return undefined;
  const walk = (s: Shape, at: string, deep: number) => {
    const inner = s.type === "array" ? s.items : s;
    for (const [k, v] of Object.entries(inner?.fields ?? {})) { const p = at ? `${at}.${k}` : k; out[p] ??= loose(v) || deep >= 6 ? { ...kind(v), open: true } : kind(v); if (deep < 6) walk(v, p, deep + 1); }
  };
  if (shape) walk(shape, "", 0);
  return Object.keys(out).length ? out : undefined;
}
/** The fields that have to be there, by path; one within a record or a list only where that has to be there too. */
function needed(shape: Shape | undefined, at = ""): string[] {
  const inner = shape?.type === "array" ? shape.items : shape;
  return (inner?.required ?? []).flatMap((k) => { const p = at ? `${at}.${k}` : k, s = inner!.fields?.[k]; return [p, ...(s && p.split(".").length < 7 ? needed(s, p) : [])]; });
}
export function knownCall(o: Operation): KnownCall {
  const params = Object.fromEntries(o.params.map((p): [string, Kind] => [p.name, kind({ type: p.type.endsWith("[]") ? "array" : (["string", "number", "integer", "boolean"].includes(p.type) ? p.type : "any") as Shape["type"], ...(p.choices ? { choices: p.choices } : {}) })]));
  const fields = pathsOf(o.body, params), gives = pathsOf(o.result), needs = [...o.params.filter((p) => p.required).map((p) => p.name), ...needed(o.body)];
  return { call: o.id, platform: o.id.split(".")[0]!, record: o.record, effect: o.effect, ...(fields ? { fields } : {}), ...(gives ? { gives } : {}), ...(needs.length ? { needs } : {}) };
}

/** Every call id written in the books, and the platforms they are on. */
export function spokenOf(books: readonly RuleBook[]): { ids: string[]; platforms: string[] } {
  const ids = new Set<string>(), add = (s: unknown) => { if (typeof s === "string" && /^[\w-]+(\.[\w*-]+)+$/.test(s)) ids.add(s); };
  const walk = (v: unknown, key = ""): void => { if (typeof v === "string") { if (key === "call" || key === "on") add(v); } else if (Array.isArray(v)) v.forEach((x) => walk(x, key)); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { if (key === "at" || key === "read") add(k); walk(x, k); } };
  for (const b of books) { walk(b.facts); walk(b.rules); walk(b.tables); }
  return { ids: [...ids].sort(), platforms: [...new Set([...ids].map((i) => i.split(".")[0]!))].sort() };
}
/** Platforms the books speak of that the catalogue names but has no calls of. */
export const blankFor = (books: readonly RuleBook[], catalogue: Catalogue): string[] => spokenOf(books).platforms.filter((p) => catalogue.platform(p) && !catalogue.operations(p).length);
/** The calls on the platforms the books speak of; those written out in full with their fields. */
export function callsFor(books: readonly RuleBook[], catalogue: Catalogue): KnownCall[] | undefined {
  const { ids, platforms } = spokenOf(books), there = platforms.filter((p) => catalogue.platform(p)), full = new Set(ids);
  if (!there.some((p) => catalogue.operations(p).length)) return undefined;
  return there.flatMap((p) => catalogue.operations(p).map((o): KnownCall => (full.has(o.id) ? knownCall(catalogue.get(o.id)!) : { call: o.id, platform: p, record: o.record, effect: o.effect })));
}
