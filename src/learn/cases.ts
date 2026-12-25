// Lists of past decisions, as cases. Each row is one matter: which column holds how it ended, and what each other column is, is
// worked out from its heading and from what stands in it.
import { createHash } from "node:crypto";
import { slug, uniq } from "../guide/words.ts";
import type { Fact } from "../rules/types.ts";
import { ENOUGH, SHARE, type Settled } from "./bring.ts";
import { asFact, shown, sized } from "./judge.ts";
import type { Case, Passage, Sheet } from "./types.ts";

const END = /^(outcome|decision|result|resolution|verdict|status|ended|what (we did|happened)|action( taken)?|approved\??|paid\??)\b/i, WHY = /\b(reason|why|notes?|comments?|remarks?)\b/i, WANTED = /^(type|request|category|topic|subject|matter|wanted|asked for|kind|query)\b/i, DAY = /\b(date|day|opened|closed|created|received|when)\b$|\bon$/i, MARK = /\[(?:person|staff|address|phone|email|card|account|id number|date of birth|health)\b/;
/** Headings of things that have a number, such as an order or a note. */
const NUMBER_OF = /\b(no|number|ref|reference|id)\b\.?$|#/i;
/** Headings of amounts, where the cells show no currency. */
const MONEYISH = /\b(amount|total|price|cost|value|sum|invoiced?|billed?|quoted?|charged?|paid)\b/i;
/** What another amount is held against: what was ordered, quoted or allowed. */
const BASE = /\b(order\w*|quot\w*|estimat\w*|agreed|expected|budget\w*|limit|list|allow\w*|contract\w*|planned|original)\b/i, DATED = /(\d{4})-(\d\d)-(\d\d)|\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/;
const dayOf = (c: string): number | undefined => { const m = DATED.exec(c); if (!m) return undefined; const t = m[1] ? Date.UTC(+m[1], +m[2]! - 1, +m[3]!) : Date.UTC(+m[6]!, +m[5]! - 1, +m[4]!); return Number.isFinite(t) ? t / 864e5 : undefined; };
/** What a row says without a column for it: that a cell was left empty, how far one amount is from another, how many days lie between two dates. */
interface Worked { name: string; f: Fact; of(cells: string[]): number | boolean | undefined }
function worked(heads: string[], rows: string[][], skip: number[], money: { i: number; h: string; f: Fact }[]): Worked[] {
  const out: Worked[] = [], used = (i: number) => !skip.includes(i);
  for (const [i, h] of heads.entries()) { const there = rows.filter((r) => (r[i] ?? "").trim()).length; if (h.trim() && used(i) && there >= 3 && rows.length - there >= Math.max(2, rows.length * 0.04)) out.push({ name: `${snake(h)}_given`, f: { type: "yes/no", about: `Whether ${h.trim()} is filled in` }, of: (r) => !!(r[i] ?? "").trim() }); }
  for (const [n, x] of money.entries()) for (const y of money.slice(n + 1).slice(0, 2)) { const [base, other] = BASE.test(y.h) && !BASE.test(x.h) ? [y, x] : [x, y]; out.push({ name: `${snake(other.h)}_over_${snake(base.h)}`.slice(0, 60), f: { type: "number", about: `How far ${other.h.trim()} is above ${base.h.trim()}, in per cent` }, of: (r) => { const a = asFact(base.f, (r[base.i] ?? "").trim()), b = asFact(other.f, (r[other.i] ?? "").trim()), x = sized(a), z = sized(b); return x && x > 0 && z !== undefined && (typeof a !== "object" || typeof b !== "object" || a.currency === b.currency) ? Math.round(((z - x) / x) * 1000) / 10 : undefined; } }); }
  const dates = heads.flatMap((h, i) => (rows.filter((r) => dayOf(r[i] ?? "") !== undefined).length >= Math.max(3, rows.length * 0.5) ? [{ h, i }] : [])).slice(0, 3);
  for (const [n, x] of dates.entries()) for (const y of dates.slice(n + 1)) { const gaps = rows.map((r) => (dayOf(r[y.i] ?? "") ?? NaN) - (dayOf(r[x.i] ?? "") ?? NaN)).filter(Number.isFinite), [from, to] = gaps.filter((g) => g < 0).length > gaps.length / 2 ? [y, x] : [x, y]; out.push({ name: `days_from_${snake(from.h)}_to_${snake(to.h)}`.slice(0, 60), f: { type: "whole", about: `Days from ${from.h.trim()} to ${to.h.trim()}` }, of: (r) => { const a = dayOf(r[from.i] ?? ""), b = dayOf(r[to.i] ?? ""); return a === undefined || b === undefined ? undefined : b - a; } }); }
  return out;
}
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
/** The rows of a table as cases, or nothing where no column says how a matter ended. `plain`: for plain patterns, which know an amount and days by one name wherever they find them; anybody else is told the headings. */
export function rowsOf(s: Settled, plain = true): { cases: Case[]; sheet: Sheet } | undefined {
  const heads = s.columns, rows = s.opened.lines.filter((l) => l.kind === "cells" && l.cells && l.at); if (!heads || rows.length < 3) return undefined;
  const col = (i: number) => rows.map((r) => (r.cells![i] ?? "").trim()), at = (re: RegExp, not = -1) => heads.findIndex((h, i) => i !== not && re.test(h.trim()));
  const end = heads.findIndex((h, i) => END.test(h.trim()) && uniq(col(i).filter(Boolean)).length <= Math.max(4, rows.length / 3)); if (end < 0) return undefined;
  const wanted = at(WANTED, end), why = heads.findIndex((h, i) => i !== end && WHY.test(h.trim()) && typeOf(h, col(i))?.type !== "yes/no" && !NUMBER_OF.test(h)), day = heads.findIndex((h, i) => i !== end && DAY.test(h.trim()) && col(i).some((c) => /\d/.test(c)));
  const facts = heads.flatMap((h, i) => { if ([end, wanted, why, day].includes(i) || DAY.test(h.trim()) || col(i).some((c) => MARK.test(c))) return []; const f = typeOf(h, col(i)); return f ? [{ i, h, f }] : []; }), lone = facts.filter((x) => x.f.type === "money").length === 1, cols = uniq(facts.map((x) => ({ ...x, name: plain ? nameOf(x.h, x.f.type, lone) : snake(x.h) })).filter((x) => x.name && x.name !== "wanted"), (x) => x.name);
  const more = worked(heads, rows.map((r) => r.cells!), [end, wanted, why].filter((i) => i >= 0), facts.filter((x) => x.f.type === "money" || (x.f.type !== "yes/no" && x.f.type !== "choice" && MONEYISH.test(x.h))).slice(0, 3)).filter((w) => !cols.some((c) => c.name === w.name));
  const kind = (c: string) => snake(c) || "not_settled", asked = wanted < 0 ? [snake(s.source.title) || "matter"] : uniq(col(wanted).map((c) => snake(c) || "other"));
  const back = new Set(rows.length < ENOUGH ? [] : rows.map((r, i) => ({ i, n: createHash("sha256").update(`${s.source.file} ${r.cells!.join("|")}`).digest().readUInt32BE(0) })).sort((a, b) => a.n - b.n).slice(0, Math.round(rows.length * SHARE)).map((x) => x.i));
  const cases = rows.map((r, n): Case => {
    const cell = (i: number) => (r.cells![i] ?? "").trim(), p = (i: number): Passage => ({ source: s.source.id, at: r.at, words: cell(i) }), had: Case["facts"] = {}, saw: NonNullable<Case["saw"]> = {};
    for (const c of cols) { const v = cell(c.i) ? asFact(c.f, cell(c.i)) : undefined; if (v !== undefined) { had[c.name] = typeof v === "object" ? shown(v) : v; saw[c.name] = p(c.i); } }
    for (const w of more) { const v = w.of(r.cells!); if (v !== undefined) { had[w.name] = v; saw[w.name] = { source: s.source.id, at: r.at, words: r.cells!.join(" | ") }; } }
    const on = day < 0 ? undefined : /\d{4}-\d\d-\d\d/.exec(cell(day))?.[0], ended = cell(end);
    return { id: `case-${s.source.id}-${slug(r.at)}`, source: s.source.id, ...(on ? { on } : {}), wanted: wanted < 0 ? asked[0]! : snake(cell(wanted)) || "other", facts: had, saw, did: [], end: kind(ended), ...(ended ? { endAt: p(end) } : {}), ...(why >= 0 && cell(why) ? { why: p(why) } : {}), held: back.has(n), row: true, ...(ended ? {} : { aside: "The row does not say how it ended" }) };
  });
  return { cases, sheet: { wanted: asked.map((id) => ({ id, says: id.replace(/_/g, " ") })), steps: [], ends: uniq(col(end).filter(Boolean).map((c) => ({ id: kind(c), says: c })), (x) => x.id), facts: Object.fromEntries([...cols.map((c) => [c.name, c.f] as const), ...more.map((w) => [w.name, w.f] as const)]) } };
}
/** What the reader settled, without what the columns of the lists say already under a name of their own: the same choices, the same words, or what was asked for. */
export function undoubled(read: Sheet, cols: Sheet): Sheet {
  const bag = (s: string) => slug(s).split("-").filter((w) => !/^(the|of|a|an|is|was|for|has|been|to)$/.test(w)).sort().join(" "), set = (l?: string[]) => (l ?? []).map((c) => snake(c)).sort().join(), there = Object.entries(cols.facts), wants = set(cols.wanted.map((w) => w.id));
  const twin = (k: string, f: Fact) => (cols.facts[k] ? undefined : f.type === "choice" && set(f.choices) === wants ? "wanted" : there.find(([c, g]) => g.type === f.type && (bag(k) === bag(c) || bag(f.about) === bag(g.about) || (f.type === "choice" && (f.choices?.length ?? 0) > 1 && set(f.choices) === set(g.choices))))?.[0]);
  const same = Object.fromEntries(Object.entries(read.facts).flatMap(([k, f]) => { const t = twin(k, f); return t ? [[k, t]] : []; }));
  return { ...read, facts: Object.fromEntries(Object.entries(read.facts).filter(([k]) => !same[k])), ...(Object.keys(same).length ? { same } : {}) };
}
/** A yes/no that is only ever said where it is so, as a burnt-out motor, is taken as no where nobody spoke of it, and the case says that it was taken. One that staff ask about and hear no to stays unknown. */
export function unsaid(cases: Case[], sheet: Sheet): Case[] {
  const talks = cases.filter((c) => !c.row && !c.held), names = Object.entries(sheet.facts).flatMap(([k, f]) => { if (f.type !== "yes/no") return []; const v = talks.map((c) => asFact(f, c.facts[k])), yes = v.filter((x) => x === true).length, no = v.filter((x) => x === false).length; return yes && no <= yes * 0.25 ? [k] : []; });
  return !names.length ? cases : cases.map((c) => { const k = c.row ? [] : names.filter((n) => c.facts[n] === undefined); return k.length ? { ...c, facts: { ...c.facts, ...Object.fromEntries(k.map((n) => [n, false])) }, unsaid: k } : c; });
}
/** Several sheets as one. The first one's word stands where two say something of the same name. */
export function sheets(...all: (Sheet | undefined)[]): Sheet {
  const l = all.filter((s): s is Sheet => !!s), facts: Record<string, Fact> = {};
  for (const s of l) for (const [k, f] of Object.entries(s.facts)) { const had = facts[k]; if (!had) facts[k] = f; else if (had.type === "choice" && f.type === "choice") facts[k] = { ...had, choices: uniq([...had.choices!, ...f.choices!]) }; }
  return { wanted: uniq(l.flatMap((s) => s.wanted), (x) => x.id), steps: uniq(l.flatMap((s) => s.steps), (x) => x.id), ends: uniq(l.flatMap((s) => s.ends), (x) => x.id), facts, ...(l.some((s) => s.same) ? { same: Object.assign({}, ...l.map((s) => s.same)) } : {}) };
}
