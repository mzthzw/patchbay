// What can be read with no model at all. In documents: limits of money and time, who has to agree, "must", "only" and "never",
// steps in a list, questions with their answers, and what words mean. In calls: how much, how many days, and whether it was
// agreed, turned down or passed on. English only, and it says so. It misses much, and what it finds is in the words of the file.
import { approvalsIn, DEED } from "../guide/clauses.ts";
import { cap, cut, lead, slug, uniq } from "../guide/words.ts";
import type { Fact } from "../rules/types.ts";
import { numberOf } from "./judge.ts";
import type { Case, Found, Line, Opened, Passage, Sheet, Source } from "./types.ts";

/** Something found, before it is held against the cases. */
export interface Claim {
  kind: Found["kind"]; says: string; written: Passage[]; done: Passage[]; otherwise?: Passage[];
  when?: string; then?: NonNullable<Found["tells"]>["then"];
  /** What a rule does about it. `who`: whose yes is needed. */
  does?: "stop" | "allow" | "ask" | "say"; who?: string; within?: string;
  answer?: { ask: string; says: string }; platform?: string; /** Steps: where it comes in the usual order. */ place?: number;
  /** Kept word for word from what the reader proposed, for `rivals`. */ rivals?: string[];
}
type Text = { source: Source; opened: Opened };

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, forty: 40, sixty: 60, ninety: 90 };
const N = `\\d[\\d,]*(?:\\.\\d+)?|${Object.keys(WORDS).join("|")}`, SPAN = `(${N}|a couple of) (?:(working|business|calendar) )?(days?|weeks?|months?)`;
const num = (s: string) => (/^a couple/i.test(s) ? 2 : WORDS[s.toLowerCase()] ?? numberOf(s) ?? NaN), days = (n: string, unit: string) => num(n) * (/^week/i.test(unit) ? 7 : /^month/i.test(unit) ? 30 : 1);
const MONEY = /(?:([£$€])\s?(\d[\d,]*(?:\.\d+)?)(k)?|\b(\d[\d,]*(?:\.\d+)?) ?(pounds|quid|dollars|euros?|GBP|USD|EUR)\b)/gi, CURRENCY: Record<string, string> = { "£": "GBP", pounds: "GBP", quid: "GBP", gbp: "GBP", $: "USD", dollars: "USD", usd: "USD", "€": "EUR", euro: "EUR", euros: "EUR", eur: "EUR" };
export function moneyIn(s: string): { amount: number; currency: string; at: number }[] {
  return [...s.matchAll(MONEY)].flatMap((m) => { const n = numberOf(m[2] ?? m[4]!); return n === undefined ? [] : [{ amount: n * (m[3] ? 1000 : 1), currency: CURRENCY[(m[1] ?? m[5]!).toLowerCase()]!, at: m.index }]; });
}

export const FACTS: Record<string, Fact> = {
  amount: { type: "money", about: "How much it is about" }, days_since: { type: "whole", about: "Days since it happened, or since it was bought or delivered" }, days_late: { type: "whole", about: "Days late" },
};
export const ENDS = [{ id: "agreed", says: "What was asked for was agreed" }, { id: "turned_down", says: "It was turned down" }, { id: "passed_on", says: "It was passed to somebody else" }, { id: "not_settled", says: "Nothing was settled" }];
/** What people get in touch about, in the words they use for it. The first that fits stands: somebody who wants money back for a broken parcel wants money back. */
const MATTERS: [string, RegExp][] = [["refund", /\b(refund|money back|reimburs|compensat|credit note)/i], ["claim", /\b(claim|damaged?|broken|smashed)\b/i], ["cancel", /\bcancel/i], ["return", /\b(return|send (it|them) back|exchange)\b/i], ["booking", /\b(book|appointment|reschedul|move my|slot)/i], ["late", /\b(late|delay|hasn'?t (arrived|come|turned up)|where is my|tracking|missing|lost)\b/i], ["payment", /\b(pay|payment|arrears|instal?ments?|direct debit|owe|balance)\b/i], ["invoice", /\b(invoice|bill|purchase order)\b/i], ["complaint", /\b(complain|complaint)/i], ["change", /\b(change|update|amend|wrong) (my|the|an?|address|name|details)\b/i], ["account", /\b(log ?in|password|account|sign in|locked)\b/i], ["order", /\b(order|buy|purchase|quote|price)\b/i]];
export const matterOf = (s: string): string | undefined => MATTERS.find(([, re]) => re.test(s))?.[0];

/** The sentences of a line, each word for word as it stands there. */
export const sentencesOf = (s: string): string[] => s.match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]*["”’)]*/g)?.map((x) => x.trim()).filter((x) => x.length > 1) ?? [];
const NOT_GIVEN = /\b(no|not|never|cannot|can'?t|won'?t|nothing|without|refuse|turn(ed)? down|decline)\b/i;

/** The number a clause goes by is its place, and no part of what it says. */
const NUMBERED = /^\(?(?:\d{1,3}(?:\.\d{1,3})*[.)]?|[a-z][.)])\)?\s+(?=\p{L})/iu;
/** One sentence of a document, as rules. */
function rulesIn(s: string, at: Passage): Claim[] {
  s = s.replace(NUMBERED, ""); const out: Claim[] = [], base = { kind: "rule" as const, says: s.replace(/\s+/g, " "), written: [at], done: [] }, end = (id: string) => ({ then: { end: id } });
  // Within so long: later than that is turned down. "After 30 days" the same, said the other way.
  const late = new RegExp(`\\b(?:within|up to|no (?:later|more) than|inside) (?:the first )?${SPAN}(?: (?:of|after|from|since)\\b| old\\b)`, "i").exec(s), over = new RegExp(`\\b(?:after|more than|over|older than|later than) ${SPAN}\\b(?! late)`, "i").exec(s), delay = new RegExp(`\\b(?:more than|over|at least|)\\s*${SPAN}(?: or more)? (?:late|overdue|behind)\\b`, "i").exec(s);
  if (delay) { const more = /^(more than|over)/i.test(delay[0].trim()), n = days(delay[1]!, delay[3]!) - (more ? 0 : 1); out.push({ ...base, when: `days_late <= ${n}`, does: "stop", ...end("turned_down") }); }
  else if (late && !/\b(we|you) (aim|will|try|reply|answer|get back)\b|\b(arrive|reach|takes?|in your account)\b/i.test(s)) out.push({ ...base, when: `days_since > ${days(late[1]!, late[3]!)}`, does: "stop", ...end("turned_down") });
  else if (over && NOT_GIVEN.test(s)) out.push({ ...base, when: `days_since > ${days(over[1]!, over[3]!)}`, does: "stop", ...end("turned_down") });
  const yes = approvalsIn(s)[0], who = yes?.who ?? /\b((?:team |shift |line |duty |claims |branch |office )?(?:leader|manager|supervisor|director|head of [\w ]{3,20}))\b/i.exec(s)?.[1];
  for (const m of s.matchAll(/\b(over|above|more than|up to|under|below|no more than|at most|exceed\w*)\s+(?=[£$€]\s?\d)/gi)) {
    const got = moneyIn(s.slice(m.index)).at(0); if (!got) continue; const up = /^(over|above|more|exceed)/i.test(m[1]!), most = /^(no more|at most)/i.test(m[1]!), n = `${got.amount} ${got.currency}`;
    if (who && up) out.push({ ...base, when: `amount > ${n}`, does: "ask", who: plainWho(who), ...end("passed_on") });
    else if (most || (up && NOT_GIVEN.test(s))) out.push({ ...base, when: `amount > ${n}`, does: "stop", ...end("turned_down") });
  }
  if (out.length) return out;
  if (yes && yes.who !== "you") return [{ ...base, kind: "person", does: "ask", who: plainWho(yes.who) }];
  if (/^(please )?(never|do not|don'?t)\b/i.test(s) || /\b(must not|may not|must never|are never|is never|not allowed)\b/i.test(s)) return [{ ...base, kind: "never", does: "stop" }];
  if (/\b(must|only|always|has to|have to|needs? to|is not|are not|no refund|not (?:be )?(?:given|paid|covered))\b/i.test(s) && s.split(/\s+/).length > 4) return [{ ...base }];
  return [];
}
const plainWho = (s: string) => { const w = lead(s.trim().replace(/^(the|a|an|our|your|their) /i, "")).toLowerCase(); return /s$/.test(w) || /\b(of|board|finance|legal)\b/.test(w) ? w : `${w}s`; };

export function document({ source, opened }: Text): Claim[] {
  const out: Claim[] = [], lines = opened.lines, at = (l: Line, words: string): Passage => ({ source: source.id, at: l.at, words }); let head: Line | undefined, place = 0;
  for (const [i, l] of lines.entries()) {
    if (l.kind === "heading" || l.kind === "title") { head = l; continue; } if (!l.at || l.kind === "columns") continue;
    if (l.kind === "cells") { const c = l.cells ?? []; if (c.length >= 2 && /\?\s*$/.test(c[0]!) && c[1]) out.push({ kind: "answer", says: `${c[0]} ${c[1]}`, written: [at(l, c[1])], done: [], answer: { ask: c[0]!, says: c[1]! } }); continue; }
    const ask = head && lines[i - 1] === head && /\?\s*$/.test(head.words) ? head.words : undefined, q = /^(?:Q[:.]\s*)?([^?]{8,140}\?)\s+(?:A[:.]\s*)?(.{8,})$/.exec(l.words);
    if (ask ?? q) { const a = { ask: ask ?? q![1]!, says: ask ? l.words : q![2]! }; out.push({ kind: "answer", says: `${a.ask} ${a.says}`, written: [at(l, a.says)], done: [], answer: a }); }
    if (!out.some((c) => c.kind === "job")) { const m = /^(?:this (?:policy|procedure|document|page|guide|sheet)|we|the (?:desk|team))\s+(?:covers?|sets? out|is about|is for|explains?|says how|answers?|handles?|looks? after)\b.*/i.exec(sentencesOf(l.words)[0] ?? ""); if (m) out.push({ kind: "job", says: m[0], written: [at(l, sentencesOf(l.words)[0]!)], done: [] }); }
    for (const s of sentencesOf(l.words)) {
      const m = /^(?:an? |the )?["“'‘]?([\w][\w -]{1,40}?)["”'’]? (?:means|is what we call|stands for)\s+(.{6,})$/i.exec(s); if (m) { out.push({ kind: "word", says: s, written: [at(l, s)], done: [] }); continue; }
      const got = rulesIn(s, at(l, s)); out.push(...got);
      if (!got.length && l.kind === "item" && source.kind === "procedure" && DEED.test(s.replace(NUMBERED, ""))) out.push({ kind: "step", says: s.replace(NUMBERED, ""), written: [at(l, s)], done: [], place: ++place });
      else if (!got.length && l.kind === "item" && /^(greet|say|apologi[sz]e|thank|be |keep |use )/i.test(s)) out.push({ kind: "manner", says: s, written: [at(l, s)], done: [] });
    }
  }
  return out;
}

// ---- calls, chats and letters
const NO = /\b(can'?t|cannot|can not|unable to|not able to|won'?t be able|isn'?t possible|not possible|not something we|outside (?:of )?(?:the|our)|too late|don'?t (?:cover|refund|offer|pay)|have to say no|not eligible|isn'?t covered|not covered|have to (?:turn|decline))\b/i;
const ON = /\b(?:(?:pass|transfer|put|hand|send|refer|escalat)\w*[^.?!]{0,40}\b(?:to|through|over)\b|(?:ask|check with|speak to|run (?:it|this) (?:by|past)|need(?:s)?)[^.?!]{0,30})\b[^.?!]{0,30}\b(manager|supervisor|team leader|leader|team|department|specialist|colleague)\b/i;
const YES = /\b(?:I'?ve|I have|we'?ve|we have|I'?ll|I will|we'?ll|I can|we can|I'?m|I am|we'?re|let me|I'?ve just|that'?s(?: all)?)\b[^.?!]{0,30}\b(refund|credit|approv|book|cancel|process|arrang|issu|pay|paid|send|sent|rais|open|chang|updat|chang|mov|waiv|replac|order|sort|go(?:ing)? through|done|put (?:that|it) through|set (?:that|it|you) up|agree|accept)\w*/i;
/** A call as a case, as far as plain patterns go. */
export function caseOf({ source, opened }: Text): Case {
  const turns = opened.lines.filter((l) => l.kind === "turn"), p = (l: Line, words: string): Passage => ({ source: source.id, at: l.at, words, ...(l.who === "staff" || l.who === "customer" ? { who: l.who } : {}) });
  const facts: Record<string, unknown> = {}, saw: Record<string, Passage> = {}, fact = (k: string, v: unknown, l: Line, words: string) => { facts[k] = v; saw[k] = p(l, words); };
  const theirs = turns.filter((l) => l.who !== "staff" && l.who !== "machine"), all = theirs.map((l) => l.words).join("\n"), did: Case["did"] = [];
  let end: string | undefined, endAt: Passage | undefined, why: Passage | undefined, top = -1;
  for (const l of turns) for (const s of sentencesOf(l.words)) {
    const ago = new RegExp(`\\b${SPAN} (?:ago|since|after|back)\\b`, "i").exec(s) ?? new RegExp(`\\b(?:been|had (?:it|them)|for|on day|it'?s) ${SPAN}(?! late| to| before| for)`, "i").exec(s), late = new RegExp(`\\b${SPAN} (?:late|overdue|behind|over)\\b`, "i").exec(s), limit = /\b(within|limit|policy|allow|up to|window|takes?|normally|usually|only)\b/i.test(s) && l.who === "staff";
    if (late && facts.days_late === undefined && !limit) fact("days_late", days(late[1]!, late[3]!), l, s); else if (ago && facts.days_since === undefined && !limit) fact("days_since", days(ago[1]!, ago[3]!), l, s);
    if (!end || end !== "agreed") for (const m of moneyIn(s)) if (m.amount > top && !limit) { top = m.amount; fact("amount", `${m.amount} ${m.currency}`, l, s); }
    if (l.who !== "staff" || /\?\s*$/.test(s)) continue;
    const is = ON.test(s) ? "passed_on" : NO.test(s) ? "turned_down" : YES.test(s) ? "agreed" : undefined; if (!is) continue;
    // A refusal is not undone by "I'll send you the policy", but by the thing itself.
    if (end === "turned_down" && is === "agreed" && !/\b(refund|credit|approv|cancel|book|replac|waiv|as a one-?off|exception)/i.test(s)) continue;
    if (end === "passed_on" && is === "agreed" && !/\b(I'?ve|have|they'?ve)\b.*\b(refund|credit|approv|cancel|book|replac)/i.test(s)) continue;
    end = is; endAt = p(l, s); if (/\b(because|since|as it'?s|policy|rule|over|within)\b/i.test(s)) why = p(l, s);
  }
  const wanted = matterOf(theirs.slice(0, 4).map((l) => l.words).join("\n")) ?? matterOf(all) ?? "something else";
  if (endAt && end) did.push({ step: end, at: endAt });
  return { id: `case-${source.id}`, source: source.id, ...(source.on ? { on: source.on } : {}), wanted, facts, saw, did, end: end ?? "not_settled", ...(endAt ? { endAt } : {}), ...(why ? { why } : {}), held: !!source.held, ...(end ? {} : { aside: "Plain patterns could not see how it ended" }) };
}
/** The sheet such cases are read by. */
export function plainSheet(cases: Case[]): Sheet {
  const money = uniq(cases.flatMap((c) => (typeof c.facts.amount === "string" ? [c.facts.amount.split(" ")[1]!] : [])));
  return { wanted: uniq(cases.map((c) => c.wanted)).map((id) => ({ id, says: cap(id) })), steps: [], ends: ENDS, facts: { ...FACTS, amount: { ...FACTS.amount!, currency: money[0] ?? "GBP" } } };
}

/** Numbers staff named for a limit: "we can only go back 30 days". */
export function limitsSaid(texts: Text[]): Record<string, { n: number; at: Passage }[]> {
  const out: Record<string, { n: number; at: Passage }[]> = {}, put = (k: string, n: number, at: Passage) => { if (Number.isFinite(n)) (out[k] ??= []).push({ n, at }); };
  for (const { source, opened } of texts) for (const l of opened.lines) if (l.who === "staff") for (const s of sentencesOf(l.words)) if (/\b(within|limit|policy|allow|up to|window|only|rule|over|anything|more than|less than|under)\b/i.test(s)) {
    const at: Passage = { source: source.id, at: l.at, words: s, who: "staff" };
    for (const m of s.matchAll(new RegExp(`\\b${SPAN}(?! ago)( late)?`, "gi"))) put(m[4] ? "days_late" : "days_since", days(m[1]!, m[3]!), at); for (const m of moneyIn(s)) put("amount", m.amount, at);
  }
  return out;
}

/** A question customers ask, and what staff answered, where the same is said in two calls or more. */
export function answersIn(texts: Text[]): Claim[] {
  const all: { ask: string; says: string; at: Passage; words: Set<string> }[] = [], stem = (s: string) => new Set((s.toLowerCase().match(/[\p{L}]{4,}/gu) ?? []).map((w) => w.replace(/(ing|ed|es|s)$/, "")).filter((w) => !/^(that|this|have|what|when|with|your|will|would|could|they|there|about|just|like|does|take|long)$/.test(w)));
  for (const { source, opened } of texts) { const ts = opened.lines.filter((l) => l.kind === "turn"); ts.forEach((l, i) => { const q = l.who === "customer" ? sentencesOf(l.words).find((s) => /\?\s*$/.test(s) && /^(how|when|where|what|do|does|can|is|are|will|which|who)\b/i.test(s.replace(/^(and|so|ok|okay|but|right|oh),? /i, "")) && s.split(" ").length > 3) : undefined, a = ts[i + 1]; if (!q || a?.who !== "staff") return; const says = sentencesOf(a.words).find((s) => !/\?\s*$/.test(s) && s.split(" ").length > 3); if (says) all.push({ ask: q, says, at: { source: source.id, at: a.at, words: says, who: "staff" }, words: stem(q) }); }); }
  const out: Claim[] = [], used = new Set<number>();
  all.forEach((x, i) => { if (used.has(i) || x.words.size < 1) return; const like = all.map((y, j) => ({ y, j })).filter(({ y, j }) => !used.has(j) && y.at.source !== x.at.source && [...x.words].filter((w) => y.words.has(w)).length >= Math.max(1, Math.min(x.words.size, y.words.size) * 0.7)); const say = stem(x.says), agree = like.filter(({ y }) => { const s = stem(y.says); return [...say].filter((w) => s.has(w)).length >= Math.max(1, Math.min(say.size, s.size) * 0.5); }); if (!agree.length) return; for (const { j } of agree) used.add(j); used.add(i); out.push({ kind: "answer", says: `${cap(cut(x.ask, 140))} ${x.says}`, written: [], done: [x.at, ...agree.map(({ y }) => y.at)], answer: { ask: cap(x.ask), says: x.says } }); });
  return out;
}
export const keyOfClaim = (c: Claim): string => slug(`${c.kind} ${c.answer?.ask ?? c.platform ?? c.says}`).slice(0, 48).replace(/-+$/, "");
