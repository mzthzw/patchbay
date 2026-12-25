// Lists of past decisions, as cases. Each row is one matter: which column holds how it ended, and what each other column is, is
// worked out from its heading and from what stands in it.
import { createHash } from "node:crypto";
import { slug, uniq } from "../guide/words.ts";
import type { Fact } from "../rules/types.ts";
import { ENOUGH, SHARE, type Settled } from "./bring.ts";
import { asFact, shown } from "./judge.ts";
import type { Case, Passage, Sheet } from "./types.ts";

const END = /^(outcome|decision|result|resolution|verdict|status|ended|what (we did|happened)|action( taken)?|approved\??|paid\??)\b/i, WHY = /\b(reason|why|notes?|comments?|remarks?)\b/i, WANTED = /^(type|request|category|topic|subject|matter|wanted|asked for|kind|query)\b/i, DAY = /\b(date|day|opened|closed|created|received|when)\b$|\bon$/i, MARK = /\[(?:person|staff|address|phone|email|card|account|id number|date of birth|health)\b/;
const snake = (s: string) => slug(s).replace(/-/g, "_").slice(0, 40).replace(/_+$/, "");
/** Headings that mean what plain patterns look for in calls and documents too. */
const nameOf = (head: string, type: Fact["type"], lone: boolean) => (type === "money" && lone ? "amount" : /\bdays? (late|overdue)|\blate by\b/i.test(head) ? "days_late" : /\bdays? (since|after|ago|old|from)|\bage\b/i.test(head) ? "days_since" : snake(head));
function typeOf(head: string, cells: string[]): Fact | undefined {
  const all = cells.filter(Boolean), kinds = uniq(all.map((c) => c.toLowerCase())), about = head.trim(); if (all.length < 3) return undefined;
  if (kinds.every((c) => /^(yes|no|y|n|true|false)$/.test(c))) return { type: "yes/no", about };
  const money = all.map((c) => /^\s*([£$€])|\b(GBP|USD|EUR)\b/.exec(c)?.slice(1).find(Boolean)), code = money.find(Boolean) ?? /\b(GBP|USD|EUR)\b|[£$€]/.exec(head)?.[0], currency = code ? ({ "£": "GBP", $: "USD", "€": "EUR" } as Record<string, string>)[code] ?? code : undefined, number = all.every((c) => /^\s*(?:[£$€]\s?|(?:GBP|USD|EUR) )?-?\d[\d,]*(?:\.\d+)?(?: ?(?:GBP|USD|EUR))?\s*$/.test(c));
  if (number && currency) return { type: "money", about, currency }; if (number) return kinds.length > all.length * 0.9 && /\b(id|ref|reference|no|number|order|ticket|case)\b\.?$/i.test(head) ? undefined : all.every((c) => /^\s*-?\d[\d,]*\s*$/.test(c)) ? { type: "whole", about } : { type: "number", about };
  if (kinds.length <= 12 && kinds.length <= Math.max(2, all.length / 2)) return { type: "choice", about, choices: uniq(all, (c) => c.toLowerCase()) }; return undefined;
}
/** The rows of a table as cases, or nothing where no column says how a matter ended. */
export function rowsOf(s: Settled): { cases: Case[]; sheet: Sheet } | undefined {
  const heads = s.columns, rows = s.opened.lines.filter((l) => l.kind === "cells" && l.cells && l.at); if (!heads || rows.length < 3) return undefined;
  const col = (i: number) => rows.map((r) => (r.cells![i] ?? "").trim()), at = (re: RegExp, not = -1) => heads.findIndex((h, i) => i !== not && re.test(h.trim()));
  const end = heads.findIndex((h, i) => END.test(h.trim()) && uniq(col(i).filter(Boolean)).length <= Math.max(4, rows.length / 3)); if (end < 0) return undefined;
  const wanted = at(WANTED, end), why = at(WHY, end), day = heads.findIndex((h, i) => i !== end && DAY.test(h.trim()) && col(i).some((c) => /\d/.test(c)));
  const facts = heads.flatMap((h, i) => { if ([end, wanted, why, day].includes(i) || DAY.test(h.trim()) || col(i).some((c) => MARK.test(c))) return []; const f = typeOf(h, col(i)); return f ? [{ i, h, f }] : []; }), lone = facts.filter((x) => x.f.type === "money").length === 1, cols = uniq(facts.map((x) => ({ ...x, name: nameOf(x.h, x.f.type, lone) })).filter((x) => x.name && x.name !== "wanted"), (x) => x.name);
  const kind = (c: string) => snake(c) || "not_settled", asked = wanted < 0 ? [snake(s.source.title) || "matter"] : uniq(col(wanted).map((c) => snake(c) || "other"));
  const back = new Set(rows.length < ENOUGH ? [] : rows.map((r, i) => ({ i, n: createHash("sha256").update(`${s.source.file} ${r.cells!.join("|")}`).digest().readUInt32BE(0) })).sort((a, b) => a.n - b.n).slice(0, Math.round(rows.length * SHARE)).map((x) => x.i));
  const cases = rows.map((r, n): Case => {
    const cell = (i: number) => (r.cells![i] ?? "").trim(), p = (i: number): Passage => ({ source: s.source.id, at: r.at, words: cell(i) }), had: Case["facts"] = {}, saw: NonNullable<Case["saw"]> = {};
    for (const c of cols) { const v = cell(c.i) ? asFact(c.f, cell(c.i)) : undefined; if (v !== undefined) { had[c.name] = typeof v === "object" ? shown(v) : v; saw[c.name] = p(c.i); } }
    const on = day < 0 ? undefined : /\d{4}-\d\d-\d\d/.exec(cell(day))?.[0], ended = cell(end);
    return { id: `case-${s.source.id}-${slug(r.at)}`, source: s.source.id, ...(on ? { on } : {}), wanted: wanted < 0 ? asked[0]! : snake(cell(wanted)) || "other", facts: had, saw, did: [], end: kind(ended), ...(ended ? { endAt: p(end) } : {}), ...(why >= 0 && cell(why) ? { why: p(why) } : {}), held: back.has(n), ...(ended ? {} : { aside: "The row does not say how it ended" }) };
  });
  return { cases, sheet: { wanted: asked.map((id) => ({ id, says: id.replace(/_/g, " ") })), steps: [], ends: uniq(col(end).filter(Boolean).map((c) => ({ id: kind(c), says: c })), (x) => x.id), facts: Object.fromEntries(cols.map((c) => [c.name, c.f])) } };
}
/** Several sheets as one. The first one's word stands where two say something of the same name. */
export function sheets(...all: (Sheet | undefined)[]): Sheet {
  const l = all.filter((s): s is Sheet => !!s), facts: Record<string, Fact> = {};
  for (const s of l) for (const [k, f] of Object.entries(s.facts)) { const had = facts[k]; if (!had) facts[k] = f; else if (had.type === "choice" && f.type === "choice") facts[k] = { ...had, choices: uniq([...had.choices!, ...f.choices!]) }; }
  return { wanted: uniq(l.flatMap((s) => s.wanted), (x) => x.id), steps: uniq(l.flatMap((s) => s.steps), (x) => x.id), ends: uniq(l.flatMap((s) => s.ends), (x) => x.id), facts };
}
