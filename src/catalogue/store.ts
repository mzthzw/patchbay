// How a compiled platform is kept on disk, and how a stored shape is laid out again. Shapes are kept once each and
// pointed at by number, so nothing is cut in the file; it is cut when it is read.
import { gunzipSync, gzipSync } from "node:zlib";
import type { Operation, Shape } from "./types.ts";

export interface Kept extends Omit<Shape, "fields" | "items" | "other"> { ref?: number; fields?: Record<string, Kept>; items?: Kept; other?: Kept }
export interface KeptOperation extends Omit<Operation, "body" | "result"> { body?: Kept; result?: Kept }
export interface PlatformFile {
  format: 1;
  platform: string;
  shapes: Kept[];
  operations: KeptOperation[];
  /** Local files only: hash of the shared file this was made beside. */
  beside?: string;
}

/** The same bytes for the same content on every machine: no time and no system name in the header. */
export function pack(value: unknown): Buffer {
  const out = gzipSync(JSON.stringify(value), { level: 9 });
  out[9] = 255;
  return out;
}
export const unpack = <T>(bytes: Uint8Array): T => JSON.parse(gunzipSync(bytes).toString("utf8")) as T;

/** Follows pointers. What is said where the pointer stands (a note, read only) wins over what the shared shape says. */
export function open(shape: Kept, shapes: Kept[]): Kept {
  let out = shape;
  for (let i = 0; out.ref !== undefined && i < 20; i++) {
    const { ref, type: _, ...here } = out;
    const shared = shapes[ref!];
    if (!shared) return { type: "any" };
    out = { ...shared, ...here } as Kept;
  }
  return out;
}

/** The shape with its pointers followed, `deep` levels down. Where it stops, `more` is set. */
export function lay(shape: Kept, shapes: Kept[], deep: number, sending = false): Shape {
  const { fields, items, other, ref: _, ...rest } = open(shape, shapes);
  const out: Shape = rest;
  if (!fields && !items && !other) return out;
  if (deep <= 0) { out.more = true; return out; }
  if (fields) {
    const kept = Object.entries(fields).filter(([, f]) => !(sending && open(f, shapes).readOnly));
    out.fields = Object.fromEntries(kept.map(([k, f]) => [k, lay(f, shapes, deep - 1, sending)]));
    if (out.required) { const need = out.required.filter((r) => Object.hasOwn(out.fields!, r)); if (need.length) out.required = need; else delete out.required; }
  }
  // A list is not a level of its own: what matters is how many names deep one must go. A list of lists is, for some hold themselves.
  if (items) out.items = lay(items, shapes, open(items, shapes).items ? deep - 1 : deep, sending);
  if (other) out.other = lay(other, shapes, deep - 1, sending);
  return out;
}
