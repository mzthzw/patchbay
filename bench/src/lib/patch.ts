const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** What an item of a list is known by. As src/blueprint/file.ts has it. */
export const keyOf = (x: unknown): string | undefined => { if (plain(x)) for (const k of ["alias", "name", "id", "agent", "base", "platform", "file"]) if (typeof x[k] === "string") return x[k] as string; return undefined; };

/** JSON merge patch (RFC 7396), where a list whose items have a name may be patched by name: { tools: { chase: { use }, old: null } }. Leaves `into` alone and keeps every untouched part as the same object. */
export function merge<T>(into: T, patch: unknown): T {
  if (!plain(patch)) return patch as T;
  if (Array.isArray(into)) { const out: unknown[] = [...into]; for (const [k, v] of Object.entries(patch)) { const i = out.findIndex((x) => keyOf(x) === k); if (v === null) { if (i >= 0) out.splice(i, 1); } else if (i >= 0) out[i] = merge(out[i], v); else out.push(merge({}, v)); } return out as T; }
  const out: Record<string, unknown> = plain(into) ? { ...into } : {};
  for (const [k, v] of Object.entries(patch)) if (v === null) delete out[k]; else out[k] = merge(out[k], v);
  return out as T;
}
/** The patch that puts back what `patch` would change. A list that gained or lost an item goes back whole, so its order does too. */
export function reverse(before: unknown, patch: unknown): unknown {
  if (!plain(patch)) return before ?? null;
  if (Array.isArray(before)) { const out: Record<string, unknown> = {}; for (const [k, v] of Object.entries(patch)) { const it = before.find((x) => keyOf(x) === k); if (!it || !plain(v)) return before; out[k] = reverse(it, v); } return out; }
  const was = plain(before) ? before : {}, out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[k] = plain(v) && (plain(was[k]) || Array.isArray(was[k])) ? reverse(was[k], v) : was[k] ?? null;
  return out;
}
/** The smallest patch that turns one thing into the other. */
export function diff(a: unknown, b: unknown): unknown {
  if (!plain(a) || !plain(b)) return b; const out: Record<string, unknown> = {};
  for (const k of Object.keys(a)) if (b[k] === undefined) out[k] = null;
  for (const [k, v] of Object.entries(b)) if (v !== undefined && JSON.stringify(a[k]) !== JSON.stringify(v)) out[k] = diff(a[k], v);
  return out;
}

/** `next`, with every part that is the same as before kept as the very same object, so nothing that reads it draws again. */
export function keepSame<T>(old: unknown, next: T): T {
  if (Object.is(old, next) || !old || !next || typeof old !== "object" || typeof next !== "object" || Array.isArray(old) !== Array.isArray(next)) return next;
  const a = old as Record<string, unknown>, b = next as Record<string, unknown>, keys = Object.keys(b); let same = keys.length === Object.keys(a).length; const out: any = Array.isArray(next) ? [] : {};
  for (const k of keys) { out[k] = keepSame(a[k], b[k]); if (!Object.is(out[k], a[k]) || !(k in a)) same = false; } return (same ? old : out) as T;
}
