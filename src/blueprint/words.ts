// Nearest right answers for a name that does not exist.
const parts = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z\d]+/).filter(Boolean);
const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(sses|shes|ches|xes)$/, (m) => m.slice(0, -2)).replace(/([^s])s$/, "$1").replace(/(ing|ed)$/, "");

export function distance(a: string, b: string): number {
  if (a === b) return 0;
  let before: number[] = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      row[j] = Math.min(row[j - 1]! + 1, last[j]! + 1, last[j - 1]! + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j]!, before[j - 2]! + 1);
    }
    before = last; last = row;
  }
  return last[b.length]!;
}

/** 1 is the same, 0 is nothing alike. Counts letters and whole words, so "supplierInvoice" finds "supplier_invoices". */
export function likeness(a: string, b: string): number {
  const x = a.toLowerCase(), y = b.toLowerCase();
  if (x === y) return 1;
  const letters = 1 - distance(x, y) / Math.max(x.length, y.length, 1);
  const p = parts(a).map(stem), q = parts(b).map(stem);
  if (!p.length || !q.length) return letters;
  const joined = p.join("") === q.join("") ? 0.95 : 0;
  const shared = p.filter((w) => q.includes(w)).length;
  const words = (2 * shared) / (p.length + q.length);
  return Math.max(joined, 0.55 * letters + 0.45 * words);
}

export function nearest(name: string, among: Iterable<string>, most = 3, least = 0.45): string[] {
  const all: [number, string][] = [];
  if (typeof name !== "string") return [];
  for (const one of among) { if (typeof one !== "string") continue; const l = likeness(name, one); if (l >= least) all.push([l, one]); }
  return all.sort((a, b) => b[0] - a[0] || a[1].localeCompare(b[1])).slice(0, most).map(([, n]) => n);
}

export const either = (names: string[]) => (names.length < 2 ? names.map((n) => `"${n}"`).join("") : `${names.slice(0, -1).map((n) => `"${n}"`).join(", ")} or "${names.at(-1)}"`);
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;
