/** Plain letters, without accents or case. */
export const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** How well a name fits what was typed: 0 not at all, 4 the best. Every word typed has to be found somewhere. */
export function fits(q: string, says: string, more = ""): number {
  const want = fold(q).trim(); if (!want) return 1; const name = fold(says); if (name.startsWith(want)) return 4; if (name.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(want))) return 3; if (name.includes(want)) return 2;
  const all = `${name} ${fold(more)}`; return want.split(/\s+/).every((w) => all.includes(w)) ? 1 : 0;
}
/** The ones that fit, best first, each kind in the order it had. */
export function sift<T extends { says: string; words?: string | undefined; note?: string | undefined; group?: string | undefined }>(all: T[], q: string): T[] {
  if (!q.trim()) return all; const got = all.map((x, i) => ({ x, i, n: fits(q, x.says, `${x.words ?? ""} ${x.group ?? ""} ${x.note ?? ""}`) })).filter((r) => r.n);
  if (!all.some((x) => x.group)) return got.sort((a, b) => b.n - a.n || a.i - b.i).map((r) => r.x);
  const best = new Map<string, number>(); for (const r of got) best.set(r.x.group ?? "", Math.max(best.get(r.x.group ?? "") ?? 0, r.n)); const order = [...best.keys()];
  return got.sort((a, b) => { const g = a.x.group ?? "", h = b.x.group ?? ""; return g === h ? b.n - a.n || a.i - b.i : best.get(h)! - best.get(g)! || order.indexOf(g) - order.indexOf(h); }).map((r) => r.x);
}
/** The part of a name that was typed, for showing it. */
export function hit(says: string, q: string): [string, string, string] | null { const want = fold(q).trim(); if (!want) return null; const plain = [...says].map((c) => fold(c) || c), i = plain.join("").indexOf(want); if (i < 0 || plain.some((c) => c.length !== 1)) return null; const c = [...says]; return [c.slice(0, i).join(""), c.slice(i, i + want.length).join(""), c.slice(i + want.length).join("")]; }
