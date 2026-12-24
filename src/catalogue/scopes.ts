// How the rights of a call are read. Operation.scopes holds alternatives, any one of which is enough, the least first.
// Where one alternative needs several rights at once they are joined: "read:packages + write:packages".
export const BOTH = " + ";
export const partsOfScope = (alternative: string): string[] => alternative.split(BOTH);

/** Whether what has been granted is enough for a call. A call that states nothing is not held back. */
export const enough = (scopes: readonly string[] | undefined, granted: { has(scope: string): boolean }): boolean =>
  !scopes?.length || scopes.some((s) => partsOfScope(s).every((p) => granted.has(p)));

/** The fewest rights that cover these calls, reads by rights that only read where the vendor has them. */
export function scopesFor(calls: readonly { scopes?: readonly string[] }[]): string[] {
  const out = new Set<string>();
  const need = calls.filter((c) => c.scopes?.length).sort((a, b) => a.scopes!.length - b.scopes!.length);
  for (const c of need) if (!enough(c.scopes, out)) for (const p of partsOfScope(c.scopes![0]!)) out.add(p);
  // A right asked for early may no longer be needed once a wider one is there for another call.
  for (const s of [...out]) { out.delete(s); if (!need.every((c) => enough(c.scopes, out))) out.add(s); }
  return [...out].sort();
}
