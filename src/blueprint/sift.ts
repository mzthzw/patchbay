// A half-written file, so that it can be read on without falling over: whatever is of another type than the schema says is left
// out, and what stands beside it keeps its place. It has been said by then what is wrong with it.
import { isObject } from "../runtime/calls.ts";
import type { Schema } from "./schema.ts";
import type { Path } from "./shape.ts";

const typed = (v: unknown, s: Schema): boolean => !s.type || (s.type === "object" ? isObject(v) : s.type === "array" ? Array.isArray(v) : s.type === "integer" ? Number.isInteger(v) : typeof v === s.type);
/** What keeps the place of something left out of a list, so that nothing after it moves up. */
const blank = (s: Schema): unknown => { const t = s.type ?? s.oneOf?.[0]?.type; return t === "object" ? {} : t === "array" ? [] : t === "string" ? "" : undefined; };

/** The same value where all of it is of the right type. `out` hears every place that was left out. */
export function sift(value: unknown, schema: Schema, out: (path: Path) => void, path: Path = []): unknown {
  if (schema.oneOf) {
    const fits = schema.oneOf.filter((s) => typed(value, s));
    if (!fits.length) { out(path); return undefined; }
    if (!isObject(value) || fits.length === 1) return sift(value, fits[0]!, out, path);
    const told = fits.find((s) => (s.properties?.on ? s.properties.on.enum?.includes(value.on as string) : (s.required ?? []).some((r) => (schema.tell ? schema.tell.includes(r) : !["id", "when", "do", "with"].includes(r)) && Object.hasOwn(value, r))));
    return told ? sift(value, told, out, path) : value;
  }
  if (!typed(value, schema)) { out(path); return undefined; }
  if (Array.isArray(value) && schema.items) {
    const items = schema.items, next = value.map((v, i) => sift(v, items, out, [...path, i]) ?? blank(items));
    return next.every((v, i) => v === value[i]) ? value : next;
  }
  if (isObject(value) && (schema.properties || typeof schema.additionalProperties === "object")) {
    let next: Record<string, unknown> | undefined;
    for (const [k, v] of Object.entries(value)) {
      const s = schema.properties?.[k] ?? (typeof schema.additionalProperties === "object" ? schema.additionalProperties : undefined), kept = s ? sift(v, s, out, [...path, k]) : v;
      if (kept === v) continue;
      next ??= { ...value };
      if (kept === undefined) delete next[k]; else next[k] = kept;
    }
    return next ?? value;
  }
  return value;
}
