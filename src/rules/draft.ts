// From a policy to rules, clause by clause. The coding agent is given one clause at a time and gives back the rules that
// clause makes, or says why it makes none. A rule is taken only if the words it quotes are in the document. Nothing is
// skipped without a reason, and at the end it can be said of every clause what became of it.
import type { Doc } from "../knowledge/read/types.ts";
import type { Rule } from "./types.ts";

export interface Clause { /** "4.2", or "p. 3, 2" where the document has no numbers. */ at: string; under?: string; text: string; page?: number }
export interface Draft { file: string; sha: string; book: string; clauses: Clause[]; done: Record<string, { rules: string[] } | { none: string }> }

const NUMBER = /^\s*(?:(?:clause|section|article|rule|§)\s*)?((?:\d{1,3}|[A-Z])(?:\.\d{1,3})+|\d{1,3}(?=[.)]\s)|\(?[a-z]\)|\([ivx]+\))[.):]?\s+(?=\S)/i;
/** What a person would point at when they say "clause 4.2". */
export function clauses(doc: Doc): Clause[] {
  const out: Clause[] = [], seen = new Map<string, number>(), heads: { level: number; text: string; at?: string }[] = [];
  let top = "", bare = 0, page: number | undefined;
  const put = (at: string, text: string) => {
    const n = (seen.get(at) ?? 0) + 1; seen.set(at, n);
    const under = heads.map((h) => h.text).join(" > ");
    out.push({ at: n > 1 ? `${at} (${n})` : at, text: text.trim(), ...(under ? { under } : {}), ...(page === undefined ? {} : { page }) });
  };
  const place = () => (top ? `${top}, para ${++bare}` : page !== undefined ? `p. ${page}, para ${++bare}` : `para ${++bare}`);
  for (const b of doc.blocks) {
    if (b.page !== undefined && b.page !== page) { page = b.page; if (!top) bare = 0; }
    if (b.is === "head") {
      while (heads.length && heads.at(-1)!.level >= b.level) heads.pop();
      const n = NUMBER.exec(b.text)?.[1]; heads.push({ level: b.level, text: b.text.trim(), ...(n ? { at: n } : {}) });
      top = n ?? b.text.trim(); bare = 0;
      continue;
    }
    if (b.is === "table") { put(place(), [b.caption, b.head.join(" | "), ...b.rows.map((r) => r.join(" | "))].filter(Boolean).join("\n")); continue; }
    // A numbered line begins a clause; what follows without a number belongs to it.
    let open: { at: string; lines: string[] } | undefined;
    const shut = () => { if (open && open.lines.join("").trim()) put(open.at, open.lines.join("\n")); open = undefined; };
    for (const line of b.text.split("\n")) {
      const plain = line.replace(/^\s*(?:[-*+]\s+)?(?:\*\*)?/, ""), n = NUMBER.exec(plain)?.[1];
      if (!line.trim()) { if (open && !/[:;,]$/.test(open.lines.at(-1)?.trim() ?? "")) shut(); continue; }
      if (n) { shut(); const sub = /^\(|\)$|^[a-z]$/i.test(n) && !/\./.test(n); open = { at: sub || !/\./.test(n) && top && !top.startsWith(n) ? `${/^\d/.test(top) || out.length ? lastNumber(out, top) : top} ${n}`.trim() : n, lines: [plain] }; }
      else if (open) open.lines.push(plain); else open = { at: place(), lines: [plain] };
    }
    shut();
  }
  return out;
}
const lastNumber = (out: Clause[], top: string): string => { const last = out.at(-1)?.at.replace(/ \(?[a-z\d]+\).*$/i, "").replace(/, para.*$/, ""); return last && last.startsWith(top) ? last : top; };

/** The same words whatever the file did to them: ligatures, curly quotes, dashes, soft hyphens and line ends. */
export function plainly(s: string): string {
  return s.normalize("NFKC").replace(/\u00ad/g, "").replace(/(\p{L})[-\u2010]\s*\n\s*(\p{Ll})/gu, "$1$2").replace(/[\u2018\u2019\u201a\u201b\u2032`]/g, "'").replace(/[\u201c\u201d\u201e\u00ab\u00bb]/g, "\"").replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[*_]{1,3}(?=\S)|(?<=\S)[*_]{1,3}/g, "").replace(/\s+/g, " ").trim().toLowerCase();
}
/** Where a quote is: its clause, some other clause, or nowhere. Dots in the middle stand for words left out, in the same order. */
export function found(quote: string, clause: Clause, all: readonly Clause[]): { is: "here" } | { is: "elsewhere"; at: string } | { is: "nowhere"; says: string } {
  const parts = plainly(quote).split(/\s*(?:\.\.\.|\u2026|\[\.\.\.\])\s*/).filter(Boolean);
  if (parts.join(" ").replace(/[^\p{L}\p{N}]/gu, "").length < 12) return { is: "nowhere", says: "the quote is too short to be told from chance: quote the words that make it a rule" };
  const holds = (c: Clause) => { const t = plainly(c.text); let from = 0; return parts.every((p) => { const i = t.indexOf(p, from); if (i < 0) return false; from = i + p.length; return true; }); };
  if (holds(clause)) return { is: "here" };
  const other = all.find(holds);
  return other ? { is: "elsewhere", at: other.at } : { is: "nowhere", says: "these words are not in the document" };
}

/** Rules for one clause, as given back. Everything wrong with them, or nothing. */
export function refuse(draft: Draft, clause: Clause, rules: Rule[], taken: ReadonlySet<string>): string[] {
  const wrong: string[] = [], ids = new Set<string>();
  for (const [i, r] of rules.entries()) {
    const name = r?.id ?? `rule ${i + 1}`;
    if (!r?.id) wrong.push(`${name} has no id`); else if (taken.has(r.id) || ids.has(r.id)) wrong.push(`${name}: there is a rule of that id already`); else ids.add(r.id);
    if (!r?.from?.quote) { wrong.push(`${name}: quote the words of the clause it comes from, in from.quote`); continue; }
    const f = found(r.from.quote, clause, draft.clauses);
    if (f.is === "elsewhere") wrong.push(`${name}: its quote is from ${f.at}, not ${clause.at}`); else if (f.is === "nowhere") wrong.push(`${name}: ${f.says}: "${r.from.quote.slice(0, 90)}"`);
  }
  return wrong;
}
export const next = (d: Draft): Clause | undefined => d.clauses.find((c) => !d.done[c.at]);
