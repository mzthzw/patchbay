// Small things with words, shared by the guide's parts.
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Xero, Slack and Teams". */
export const all = (names: string[], join = "and") => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${join} ${names.at(-1)}`);
export const lead = (s: string) => (/^[A-Z][a-z]*\b/.test(s) && !/^I\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const cut = (s: string, most: number) => { if (s.length <= most) return s; const at = s.lastIndexOf(" ", most - 1); return s.slice(0, at > most / 2 ? at : most - 1).replace(/[\s,;:.]+$/, "") + "…"; };
export const slug = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").replace(/-{2,}/g, "-");
export const snake = (s: string) => slug(s.replace(/([a-z\d])([A-Z])/g, "$1 $2")).replace(/-/g, "_");
/** "SalesInvoice" and "sales_invoice" to "sales invoice". */
export const spaced = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/[_\-.]+/g, " ").trim().toLowerCase();
export const sentences = (s: string) => s.replace(/\s+/g, " ").split(/(?<=[.?!;:])\s+(?=[\p{Lu}\p{N}"'])|\n+/u).map((x) => x.trim()).filter(Boolean);
export const uniq = <T>(list: T[], by: (x: T) => unknown = (x) => x) => list.filter((x, i) => list.findIndex((y) => by(y) === by(x)) === i);
export const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Two merge patches as one. Later wins. */
export function join(a: unknown, b: unknown): unknown {
  if (!isObject(a) || !isObject(b)) return b;
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? join(out[k], v) : v;
  return out;
}
export const at = (value: unknown, path: string[]): unknown => path.reduce<any>((v, k) => (v === null || v === undefined ? undefined : v[k]), value);
/** { a: { b: value } } from ["a", "b"]. */
export const under = (path: string[], value: unknown): Record<string, unknown> => path.reduceRight<unknown>((v, k) => ({ [k]: v }), value) as Record<string, unknown>;
const SMALL = new Set("a an the and or of to for in on at by with from our my your their its is are be we i it that this who which when then so but if as into out up off all each every any us me them please want need needs like would could should can will some someone something anything".split(" "));
/** Words that say something, in order. */
export const telling = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu)?.filter((w) => !SMALL.has(w)) ?? [];

/** What a call would send, for a person to read: names and values, and no brackets where there is no need. */
export function sent(v: unknown, most = 400, deep = 0): string {
  const flat = (x: unknown): string => {
    if (x === null || x === undefined) return "nothing"; if (typeof x !== "object") return String(x); if (Array.isArray(x)) return x.map(flat).join(", ");
    const all = Object.entries(x).filter(([, y]) => y !== undefined); return all.length === 1 ? flat(all[0]![1]) : all.map(([k, y]) => `${lead(spaced(k))}: ${flat(y)}`).join(", ");
  };
  const text = deep && v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k, y]) => `  ${lead(spaced(k))}: ${flat(y)}`).join("\n") : flat(v);
  return text.length > most ? `${text.slice(0, most - 1)}…` : text;
}
/** What of a wish came to nothing, in one line. */
export const notPlaced = (p: { unplaced?: { words: string }[] }) => (p.unplaced?.length ? `Not laid out: ${p.unplaced.map((u) => `“${u.words}”`).join(", ")}. The model is told of it in your words. Say more about any of it, and it is laid out.` : undefined);
