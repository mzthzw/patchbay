// How a compiled platform is kept on disk, and how a stored shape is laid out again. Shapes are kept once each and
// pointed at by number, so nothing is cut in the file; it is cut when it is read.
import { gunzipSync, gzipSync } from "node:zlib";
import type { Operation, PlatformEvent, Shape } from "./types.ts";

export interface Kept extends Omit<Shape, "fields" | "items" | "other"> { ref?: number; fields?: Record<string, Kept>; items?: Kept; other?: Kept }
export interface KeptOperation extends Omit<Operation, "body" | "result"> { body?: Kept; result?: Kept }
export interface PlatformFile {
  format: 1;
  platform: string;
  shapes: Kept[];
  operations: KeptOperation[];
  /** Left out where none is known. */
  events?: PlatformEvent[];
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

/** The names a record is pointed at by. */
const POINTER = /^(id|_id|uuid|guid|gid|sys_?id|key|href|@odata\.id)$/i;
/** Said about a record rather than of it: what is left of a pointer once its id is taken away. */
const ABOUT = /^(@?type|object|kind|resource_?type|@odata\..*)$/i;

/** What of these fields can be sent. The platform sets a record's own id, so descriptions mark it read only, but the same
 *  shape then stands inside other calls, where the id says which record is meant: PagerDuty's `service: { id, type }`. */
function sendable(fields: Record<string, Kept>, shapes: Kept[], required: string[] | undefined, top: boolean): { fields: [string, Kept][]; required?: string[] } {
  const all = Object.entries(fields).map(([k, f]) => ({ k, f, own: !open(f, shapes).readOnly }));
  const free = all.filter((x) => x.own);
  const points = free.every((x) => ABOUT.test(x.k)), some = all.some((x) => POINTER.test(x.k));
  if (top && !(points && some)) return { fields: free.map((x) => [x.k, x.f]), ...(required ? { required } : {}) };
  // Nothing left to send and no id either: the object is asked for, so what is in it is too.
  const kept = all.filter((x) => x.own || POINTER.test(x.k) || (points && (!some ? !free.length : ABOUT.test(x.k))));
  // A line of an invoice has an id once it is made; only what does nothing but point needs one.
  const need = required?.filter((r) => points || all.some((x) => x.k === r && x.own));
  return { fields: kept.map((x) => { if (x.own) return [x.k, x.f]; const { readOnly: _, ...f } = open(x.f, shapes); return [x.k, f]; }), ...(need ? { required: need } : {}) };
}

/** The shape with its pointers followed, `deep` levels down. Where it stops, `more` is set. `sending`: what the platform sets
 *  itself is left out; "inside" once below the record that is sent. */
export function lay(shape: Kept, shapes: Kept[], deep: number, sending: boolean | "inside" = false): Shape {
  const { fields, items, other, ref: _, ...rest } = open(shape, shapes);
  const out: Shape = rest;
  if (!fields && !items && !other) return out;
  if (deep <= 0) { out.more = true; return out; }
  if (fields) {
    const take = sending ? sendable(fields, shapes, out.required, sending === true) : { fields: Object.entries(fields), required: out.required };
    if (take.required) out.required = take.required;
    // { incident: { ... } }: the record is still the one that is sent.
    const wrap = take.fields.length === 1, below = sending && (sending === true && wrap ? true : "inside");
    out.fields = Object.fromEntries(take.fields.map(([k, f]) => [k, lay(f, shapes, deep - 1, below)]));
    if (out.required) { const need = out.required.filter((r) => Object.hasOwn(out.fields!, r)); if (need.length) out.required = need; else delete out.required; }
  }
  // A list is not a level of its own: what matters is how many names deep one must go. A list of lists is, for some hold themselves.
  if (items) out.items = lay(items, shapes, open(items, shapes).items ? deep - 1 : deep, sending);
  if (other) out.other = lay(other, shapes, deep - 1, sending && "inside");
  return out;
}
