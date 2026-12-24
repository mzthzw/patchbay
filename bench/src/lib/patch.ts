const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** JSON merge patch (RFC 7396). Leaves `into` alone and keeps every untouched part as the same object. */
export function merge<T>(into: T, patch: unknown): T {
  if (!plain(patch)) return patch as T;
  const out: Record<string, unknown> = plain(into) ? { ...into } : {};
  for (const [k, v] of Object.entries(patch)) if (v === null) delete out[k]; else out[k] = merge(out[k], v);
  return out as T;
}
/** The patch that puts back what `patch` would change. */
export function reverse(before: unknown, patch: unknown): unknown {
  if (!plain(patch)) return before ?? null;
  const was = plain(before) ? before : {}, out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[k] = plain(v) && plain(was[k]) ? reverse(was[k], v) : was[k] ?? null;
  return out;
}

/** `next`, with every part that is the same as before kept as the very same object, so nothing that reads it draws again. */
export function keepSame<T>(old: unknown, next: T): T {
  if (Object.is(old, next) || !old || !next || typeof old !== "object" || typeof next !== "object" || Array.isArray(old) !== Array.isArray(next)) return next;
  const a = old as Record<string, unknown>, b = next as Record<string, unknown>, keys = Object.keys(b); let same = keys.length === Object.keys(a).length; const out: any = Array.isArray(next) ? [] : {};
  for (const k of keys) { out[k] = keepSame(a[k], b[k]); if (!Object.is(out[k], a[k]) || !(k in a)) same = false; } return (same ? old : out) as T;
}
