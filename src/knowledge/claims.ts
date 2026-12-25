// What a sentence claims: the figures in it, each with what it counts, and what it lets people do. Told by patterns alone, so
// that every page of a large base can be gone through without a model.
import type { Language } from "./stem.ts";
import { numberIn, sentencesOf, wordsOf } from "./words.ts";

export type Stand = "must" | "never" | "free" | "";
/** What a sentence lets people do. */
export function stand(s: string): Stand {
  if (/\b(?:must|may|can|shall|should|is|are|will)(?: not|n[’']t)\b(?!\s+(?:required|needed|obliged|expected|have to))|\bcannot\b|\bprohibited\b|\bforbidden\b|\bnot (?:be )?(?:allowed|permitted|reimbursed?|covered|accepted|claimable)\b|\bnever\b/i.test(s)) return "never";
  if (/\b(?:need not|not required|not needed|do(?:es)? not (?:have|need) to|don[’']t (?:have|need) to|optional|no need to)\b/i.test(s)) return "free";
  if (/\b(?:must|have to|has to|required to|is required|are required|mandatory|obliged)\b/i.test(s)) return "must";
  if (/\b(?:may|can|are allowed|is allowed|are permitted|is permitted|free to)\b/i.test(s)) return "free";
  return "";
}
export const opposed = (a: Stand, b: Stand) => !!a && !!b && a !== b && (a === "never" || b === "never");
export const optional = (s: string) => /\b(?:need not|not required|not needed|do(?:es)? not (?:have|need) to|don[’']t (?:have|need) to|optional|no need to)\b/i.test(s);

const UNITS: [RegExp, string][] = [[/^(?:working|business) days?$/i, "working days"], [/^(?:calendar )?days?[’']?$/i, "days"], [/^weeks?[’']?$/i, "weeks"], [/^months?[’']?$/i, "months"], [/^years?[’']?$/i, "years"], [/^(?:hours?|hrs?)$/i, "hours"], [/^(?:minutes?|mins?)$/i, "minutes"], [/^seconds?$/i, "seconds"], [/^(?:%|per ?cent|percent)$/i, "%"], [/^(?:miles?)$/i, "miles"], [/^(?:km|kilomet(?:re|er)s?)$/i, "km"], [/^(?:met(?:re|er)s?|m)$/i, "metres"], [/^(?:mb|gb|kb|tb)$/i, "size"], [/^(?:people|persons?|employees|users|devices|times|nights?|characters|instal+ments|payments|pence|p|kg|watts?|w|volts?|mm|cm)$/i, "same"]];
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** The figures in a sentence, each with what it counts. A figure that counts nothing says nothing. */
export function factsIn(s: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>(), put = (unit: string, v: string) => (out.get(unit) ?? out.set(unit, new Set()).get(unit)!).add(v);
  let rest = s;
  const take = (r: RegExp, f: (m: RegExpExecArray) => void) => { rest = rest.replace(r, (...a) => { f(a as unknown as RegExpExecArray); return " ; "; }); };
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b(?:,? \\d{4})?`, "gi"), (m) => put("date", `${+m[1]!} ${m[2]!.slice(0, 3).toLowerCase()}`));
  take(new RegExp(`\\b(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? \\d{4})?`, "gi"), (m) => put("date", `${+m[2]!} ${m[1]!.slice(0, 3).toLowerCase()}`));
  take(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b/gi, (m) => put("time", `${(+m[1]! % 12) + (m[3]!.toLowerCase() === "pm" ? 12 : 0)}:${m[2] ?? "00"}`));
  take(/\b(\d{1,2}):(\d{2})\b/g, (m) => put("time", `${+m[1]!}:${m[2]}`));
  take(/([£$€])\s?(\d[\d,]*(?:\.\d+)?)(k\b)?|\b(\d[\d,]*(?:\.\d+)?)\s?(?:(GBP|EUR|USD|pounds|euros?|dollars)\b|(£|€))/gi, (m) => { const v = m[2] ?? m[4]!; put(({ "$": "$", "€": "€", "£": "£" } as Record<string, string>)[m[1] ?? m[6] ?? ""] ?? (/usd|dollar/i.test(m[5] ?? "") ? "$" : /eur/i.test(m[5] ?? "") ? "€" : "£"), String(Number(v.replace(/,/g, "")) * (m[3] ? 1000 : 1))); });
  const words = rest.match(/\d[\d,]*(?:\.\d+)?|%|[\p{L}'’-]+/gu) ?? [];
  words.forEach((w, i) => {
    const n = numberIn(w);
    if (n === undefined) return;
    // "Two (2) weeks", "10 full days".
    let j = i + 1;
    if (numberIn(words[j] ?? "") === n) j++;
    const pair = `${words[j] ?? ""} ${words[j + 1] ?? ""}`;
    const unit = UNITS.find(([r]) => r.test(pair)) ?? UNITS.find(([r]) => r.test(words[j] ?? "")) ?? (/^(?:full|consecutive|whole|more|further|calendar|clear|or|to)$/i.test(words[j] ?? "") ? UNITS.find(([r]) => r.test(words[j + 1] ?? "")) ?? UNITS.find(([r]) => r.test(words[j + 2] ?? "")) : undefined);
    if (unit) put(unit[1] === "same" || unit[1] === "size" ? (words[j] ?? "").toLowerCase().replace(/s$/, "") : unit[1], String(n));
  });
  return out;
}


export interface Claim { says: string; facts: Map<string, Set<string>>; stand: Stand }
/** Every sentence and table row of a text that claims something. */
export function claimsOf(text: string, language: Language): Claim[] {
  const out: Claim[] = [], lines = text.split("\n");
  let head: string[] | undefined;
  const cells = (l: string) => l.replace(/^\s*\||\|\s*$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
  lines.forEach((l, n) => {
    if (/^\s*\|/.test(l)) {
      if (/^\s*\|[\s|:-]+\|\s*$/.test(l)) return;
      if (/^\s*\|[\s|:-]+\|\s*$/.test(lines[n + 1] ?? "")) { head = cells(l); return; }
      if (!head) return;
      const row = cells(l);
      // Each figure in a row is told by its row's name and its column's.
      row.slice(1).forEach((c, k) => { if (/\d/.test(c) && c.length < 40 && row[0]) { const facts = factsIn(c); const all = facts.size ? facts : new Map([[`in ${wordsOf(head![k + 1] ?? "", language).map((w) => w.word).join(" ")}`, new Set([c.replace(/\s/g, "")])]]); out.push({ says: `${row[0]}, ${head![k + 1]}: ${c}`, facts: all, stand: "" }); } });
      return;
    }
    head = undefined;
    for (const s of sentencesOf(l)) { if (s.length > 600 || s.length < 12) continue; const facts = factsIn(s), st = stand(s); if (facts.size || st) out.push({ says: s.replace(/^[-*\s]+/, ""), facts, stand: st }); }
  });
  return out;
}
