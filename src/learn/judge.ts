// A rule held against cases by code. Facts are read as their kind, the condition is worked out by the rules helper's own
// language, and how often it went the way it says is counted here, never by a model.
import { ready } from "../rules/book.ts";
import { tryOn } from "../rules/check.ts";
import { parse, print, walk, type Node } from "../rules/language.ts";
import type { Fact, RuleBook } from "../rules/types.ts";
import type { Case, Found, Passage, Sheet } from "./types.ts";

type Value = number | string | boolean | { amount: number; currency: string };
const SIGN: Record<string, string> = { "£": "GBP", "$": "USD", "€": "EUR", kr: "SEK", "zł": "PLN", "₹": "INR", "R$": "BRL" };
const NUMBER = /^-?\d+(?:[.,\s]\d{3})*(?:[.,]\d+)?$/;
/** "1,250.00", "1.250,00", "80" as a number. */
export function numberOf(s: string): number | undefined {
  const t = s.trim(); if (!NUMBER.test(t)) return undefined; const tail = /[.,](\d+)$/.exec(t), whole = tail && tail[1]!.length !== 3 ? t.slice(0, tail.index) : t;
  const n = Number(whole.replace(/[.,\s]/g, "") + (whole !== t ? `.${tail![1]}` : "")); return Number.isFinite(n) ? n : undefined;
}
/** What was read, as its kind; undefined where it is not of that kind. */
export function asFact(f: Fact, v: unknown): Value | undefined {
  if (v === null || v === undefined || v === "") return undefined; const s = String(typeof v === "object" ? (v as { amount?: unknown }).amount : v).trim();
  if (f.type === "number" || f.type === "whole") { const n = numberOf(s.replace(/\s*(?:days?|working days?|weeks?|months?|hours?|%|percent)$/i, "")); return n === undefined || (f.type === "whole" && !Number.isInteger(n)) ? undefined : n; }
  if (f.type === "money") {
    const m = /^(?:([A-Z]{3})|(R\$|[£$€₹])|(kr|zł))?\s*(-?[\d.,\s]*\d)\s*(?:([A-Z]{3})|(kr|zł|€|£))?$/.exec(s); const n = m && numberOf(m[4]!); if (!m || n === undefined || n === null) return undefined;
    return { amount: n, currency: typeof v === "object" ? String((v as { currency?: string }).currency ?? f.currency ?? "GBP") : m[1] ?? m[5] ?? SIGN[(m[2] ?? m[3] ?? m[6] ?? "")] ?? f.currency ?? "GBP" };
  }
  if (f.type === "yes/no") return /^(yes|true|y|1|ja|oui|sí|si)$/i.test(s) ? true : /^(no|false|n|0|nein|non)$/i.test(s) ? false : undefined;
  if (f.type === "date") return /^\d{4}-\d\d-\d\d/.test(s) ? s.slice(0, 10) : undefined;
  if (f.type === "choice") return f.choices?.find((c) => c.toLowerCase() === s.toLowerCase());
  return s;
}
export const shown = (v: Value | undefined): string => (v === undefined ? "" : typeof v === "object" ? `${v.amount} ${v.currency}` : typeof v === "boolean" ? (v ? "yes" : "no") : String(v));
/** For putting in order. */
export const sized = (v: Value | undefined): number | undefined => (typeof v === "number" ? v : typeof v === "object" ? v.amount : undefined);

/** The facts a rule may speak of: those of the sheet, and what was wanted. */
export const factsOf = (sheet: Sheet): Record<string, Fact> => ({ ...sheet.facts, ...(sheet.wanted.length ? { wanted: { type: "choice" as const, about: "What was asked for", choices: sheet.wanted.map((w) => w.id) } } : {}) });
const PLACE = { call: "x.x", platform: "x", record: "x", effect: "change" as const };

export interface Judge { /** Whether it applies to a case: null where the case does not say enough. */ on(c: Case): boolean | null }
/** What is wrong with a condition, or a judge of it. */
export function judge(when: string | undefined, sheet: Sheet): Judge | string {
  if (!when) return { on: () => true };
  const facts = factsOf(sheet), book: RuleBook = { patchbay: 1, name: "read", title: "Read", about: "", facts, rules: [{ id: "R-1", says: "", on: "*", when, then: { do: "stop", tell: "no" } }] };
  const { ready: b, faults } = ready(book); if (faults.length) return faults[0]!.says; const r = b.rules[0]!;
  const loose = names(when).filter((n) => !facts[n]); if (loose.length) return `there is nothing called ${loose[0]} in what was read`;
  return { on(c) {
    const known: Record<string, unknown> = {}; for (const [k, f] of Object.entries(facts)) { const v = k === "wanted" ? c.wanted : asFact(f, c.facts[k]); if (v !== undefined) known[k] = v; }
    const got = tryOn(r, { facts: known, fields: {}, roots: {}, today: c.on ?? "2026-06-15" }, PLACE); return got.is === "unclear" ? null : got.is;
  } };
}
/** The names a condition speaks of. */
export function names(when: string): string[] { const out = new Set<string>(); try { walk(parse(when), (n) => { if (n.k === "name") out.add(n.name); }); } catch { /* It says so itself. */ } return [...out].filter((n) => !["today", "now"].includes(n)); }

/** A condition with the names that are used, where the reader wrote one of its own for what a column says already. */
export function renamed(when: string, sheet: Sheet): string {
  if (!sheet.same || !names(when).some((n) => sheet.same![n])) return when; const tree = parse(when); walk(tree, (n) => { if (n.k === "name" && sheet.same![n.name]) n.name = sheet.same![n.name]!; }); return print(tree);
}

type Then = NonNullable<Found["tells"]>["then"];
/** Whether a case went the way a rule says. */
export function went(then: Then, c: Case): boolean {
  const hit = then.end !== undefined ? [then.end].flat().includes(c.end) : then.step !== undefined ? c.did.some((d) => d.step === then.step) : true;
  return then.not ? !hit : hit;
}
/** Why a case is set aside whose reader found that nothing was settled. What staff did in it still counts. */
export const UNSETTLED = "Nothing was settled";
/** Whether a case can show anything about a rule at all. */
export const shows = (then: Then, c: Case): boolean => !c.aside || (c.aside === UNSETTLED && then.end === undefined && then.step !== undefined);
export interface Told { yes: Case[]; no: Case[]; unsure: Case[] }
export function count(when: string | undefined, then: Then, cases: Case[], sheet: Sheet): Told {
  const j = judge(when, sheet), out: Told = { yes: [], no: [], unsure: [] }; if (typeof j === "string") return out;
  for (const c of cases) { if (!shows(then, c)) continue; const is = j.on(c); if (is === null || (is && c.row && then.end === undefined && then.step !== undefined)) out.unsure.push(c); else if (is) (went(then, c) ? out.yes : out.no).push(c); }
  return out;
}
/** Where a case shows which way it went. */
export const lineOf = (then: Then, c: Case): Passage | undefined => then.step !== undefined ? c.did.find((d) => d.step === then.step)?.at ?? c.endAt : c.endAt ?? c.did.at(-1)?.at;

// ---- the numbers in a condition
export interface Turn { fact: string; op: string; value: number; unit: string; from: number; to: number }
/** Each place where a fact is held against a number: "days_since > 14". */
export function turns(when: string, sheet: Sheet): Turn[] {
  const out: Turn[] = []; let tree: Node; try { tree = parse(when); } catch { return out; }
  walk(tree, (n) => {
    if (n.k !== "cmp" || n.a.k !== "name" || !["<", "<=", ">", ">=", "=="].includes(n.op) || !sheet.facts[n.a.name]) return;
    const v = n.b.k === "lit" && typeof n.b.v === "number" ? { value: n.b.v, unit: "" } : n.b.k === "money" ? { value: n.b.amount, unit: n.b.currency } : undefined;
    if (v) out.push({ fact: n.a.name, op: n.op, ...v, from: n.b.at, to: n.b.to });
  });
  return out;
}
export const withNumber = (when: string, t: Turn, n: number) => `${when.slice(0, t.from)}${n}${t.unit ? ` ${t.unit}` : ""}${when.slice(t.to)}`;
/** What a number of this fact counts, for a reader: "14 days". */
export const unitOf = (fact: string, f?: Fact): string => (f?.type === "money" ? "" : /(?:^|_)(day|week|month|hour|minute|year|mile|night)s?(?:_|$)/.exec(fact)?.[1] ?? /\b(day|week|month|hour|minute|year|mile|night)s\b/i.exec(f?.about ?? "")?.[1]?.toLowerCase() ?? "");
export const withUnit = (n: number, t: Pick<Turn, "fact" | "unit">, sheet: Sheet): string => { const u = t.unit || unitOf(t.fact, sheet.facts[t.fact]); return `${n}${u ? ` ${u}${t.unit || n === 1 ? "" : "s"}` : ""}`; };
export const tidy = (when: string): string => { try { return print(parse(when)); } catch { return when; } };
