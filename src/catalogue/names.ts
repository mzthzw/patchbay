// Small helpers for names: the blanks in an address, and the nearest names to one that is not there.
import { stem, words } from "./words.ts";

export const hasBlank = (s: string): string[] => [...s.matchAll(/\{\+?([^{}]+)\}/g)].map((m) => m[1]!);
const key = (s: string) => words(s).map(stem).join(" ");

/** The names most like one that is not there: by shared words first, then by shared letters. */
export function near(name: string, list: string[], limit = 3): string[] {
  const want = new Set(key(name).split(" ")), pairs = (s: string) => { const t = s.toLowerCase().replace(/[^a-z\d]/g, ""); return new Set(Array.from({ length: Math.max(0, t.length - 1) }, (_, i) => t.slice(i, i + 2))); };
  const mine = pairs(name);
  const score = (s: string) => { const k = key(s).split(" "), both = k.filter((w) => want.has(w)).length, p = pairs(s); return (2 * both) / (k.length + want.size) + (2 * [...p].filter((x) => mine.has(x)).length) / (p.size + mine.size || 1); };
  return list.map((s) => ({ s, n: score(s) })).filter((x) => x.n > 0.5).sort((a, b) => b.n - a.n || (a.s < b.s ? -1 : 1)).slice(0, limit).map((x) => x.s);
}
