// What can be read with no model at all. In documents: limits of money and time, who has to agree, "must", "only" and "never",
// steps in a list, questions with their answers, and what words mean. In calls: how much, how many days, and whether it was
// agreed, turned down or passed on. English only, and it says so. It misses much, and what it finds is in the words of the file.
import { approvalsIn, DEED } from "../guide/clauses.ts";
import { cap, cut, lead, slug, uniq } from "../guide/words.ts";
import type { Fact } from "../rules/types.ts";
import { actIn } from "./acts.ts";
import { numberOf } from "./judge.ts";
import type { Case, Found, Line, Opened, Passage, Sheet, Source } from "./types.ts";

/** Something found, before it is held against the cases. */
export interface Claim {
  kind: Found["kind"]; says: string; written: Passage[]; done: Passage[]; otherwise?: Passage[];
  when?: string; then?: NonNullable<Found["tells"]>["then"];
  /** What a rule does about it. `who`: whose yes is needed. */
  does?: "stop" | "allow" | "ask" | "say"; who?: string; within?: string;
  answer?: { ask: string; says: string }; platform?: string; /** Steps: where it comes in the usual order. */ place?: number;
  /** Kept word for word from what the reader proposed, for `rivals`. */ rivals?: string[]; /** It speaks of every case that no other rule does. */ rest?: true;
  /** Offered by a reader, so that it may not vanish: it ends as a finding, or is told with why not. */ offered?: true;
  /** What of it could not be read. */ wrong?: string;
  /** The reader holds to it though this speaks against it. A person is asked. */ held?: string; /** For a person to know, beside it. */ note?: string;
}
export type Text = { source: Source; opened: Opened };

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
/** What people get in touch about, in the words they use for it. The first that fits stands: somebody who wants money back for a broken parcel wants money back. */
const MATTERS: [string, RegExp][] = [["refund", /\b(refund|money back|reimburs|compensat|credit note)/i], ["claim", /\b(claim|damaged?|broken|smashed)\b/i], ["cancel", /\bcancel|\bcan'?t (?:make|come)\b|\b(?:won'?t|not) be able to (?:make|come)\b/i], ["return", /\b(return|send (it|them) back|exchange)\b/i], ["booking", /\b(book|appointment|reschedul|move my|slot|see (?:somebody|someone|a |the ))/i], ["late", /\b(late|delay|hasn'?t (arrived|come|turned up)|where is my|tracking|missing|lost)\b/i], ["payment", /\b(pay|payment|arrears|instal?ments?|direct debit|owe|balance)\b/i], ["invoice", /\b(invoice|bill|purchase order)\b/i], ["complaint", /\b(complain|complaint)/i], ["change", /\b(change|update|amend|wrong) (my|the|an?|address|name|details)\b/i], ["account", /\b(log ?in|password|account|sign in|locked)\b/i], ["order", /\b(order|buy|purchase|quote|price)\b/i]];
export const matterOf = (s: string): string | undefined => MATTERS.find(([, re]) => re.test(s))?.[0];

/** The sentences of a line, each word for word as it stands there. */
export const sentencesOf = (s: string): string[] => s.match(/[^.!?]+(?:[.!?](?=\d)[^.!?]*)*[.!?]*["”’)]*/g)?.map((x) => x.trim()).filter((x) => x.length > 1) ?? [];
const NOT_GIVEN = /\b(no|not|never|cannot|can'?t|won'?t|nothing|without|refuse|turn(ed)? down|decline)\b/i;

/** The number a clause goes by is its place, and no part of what it says. */
const NUMBERED = /^\(?(?:\d{1,3}(?:\.\d{1,3})*[.)]?|[a-z][.)])\)?\s+(?=\p{L})/iu;
/** One sentence of a document, as rules. */
function rulesIn(s: string, at: Passage, next?: string): Claim[] {
  if (/\?\s*$/.test(s)) return []; s = s.replace(NUMBERED, ""); const out: Claim[] = [], base = { kind: "rule" as const, says: s.replace(/\s+/g, " "), written: [at], done: [] }, end = (id: string) => ({ then: { end: id } });
  // Within so long: later than that is turned down. "After 30 days" the same, said the other way.
  const late = new RegExp(`\\b(?:within|up to|no (?:later|more) than|inside) (?:the first )?${SPAN}(?: (?:of|after|from|since)\\b| old\\b)`, "i").exec(s) ?? new RegExp(`\\b(?:has|have|gets?|is given|are given) ${SPAN} (?:from|after|of) (?:the |their )?(?:day|date|delivery|purchase|buying|receiving)\\b`, "i").exec(s), over = new RegExp(`\\b(?:after|more than|over|older than|later than) ${SPAN}\\b(?! late)`, "i").exec(s), delay = new RegExp(`\\b(?:more than|over|at least|)\\s*${SPAN}(?: or more)? (?:late|overdue|behind)\\b`, "i").exec(s);
  if (delay && (/\b(?:los[et]s?|forfeit\w*|charged?|fined?|refused?|kept|keep|declined?|rejected?|cancel\w*|not (?:be )?(?:paid|accepted|taken|covered|given))\b/i.test(s) || /^(?:refer|pass|escalat)/i.test(actIn(s) ?? ""))) { const more = /^(more than|over)/i.test(delay[0].trim()), act = actIn(s) ?? "turned_down"; out.push({ ...base, when: `days_late ${more ? ">" : ">="} ${days(delay[1]!, delay[3]!)}`, does: act === "passed_on" ? "ask" : "stop", ...end(act === "agreed" ? "turned_down" : act) }); }
  else if (delay) { const more = /^(more than|over)/i.test(delay[0].trim()), n = days(delay[1]!, delay[3]!) - (more ? 0 : 1); out.push({ ...base, when: `days_late <= ${n}`, does: "stop", ...end(next && /^(?:until|before|till) (?:then|that)\b/i.test(next) && /\bwait\b/i.test(next) ? "asked_to_wait" : "turned_down") }); }
  else if (late && !/\b(we|you) (aim|will|try|reply|answer|get back)\b|\b(arrive|reach|takes?|in your account|start|begin)\b/i.test(s)) out.push({ ...base, when: `days_since > ${days(late[1]!, late[3]!)}`, does: "stop", ...end("turned_down") });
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
  // "Bills without one are sent back", "No note, no payment", "Every order needs a number", "If they differ, ask the supplier".
  if (s.split(/\s+/).length > 3 && (/^no [\w -]+, no \w+/i.test(s) || /^(?:every|each|any|all)\b.*\b(?:needs? an?|(?:is|are) (?!our\b|the\b|an?\b)\w+)\b/i.test(s) || /^(?:if|when|where|unless)\b[^,]{6,},/i.test(s) || ((actIn(s) || /\b(?:more|less|fewer) than \d/i.test(s)) && /\b(?:is|are|be|gets?)\b/i.test(s) && /\b(?:who|whose|without|if|unless|less|more|under|over|longer|anybody|anyone|with no|within)\b/i.test(s)))) return [{ ...base }];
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
    for (const [k, s] of sentencesOf(l.words).entries()) {
      const m = /^(?:an? |the )?["“'‘]?([\w][\w -]{1,40}?)["”'’]? (?:means|is what we call|stands for)\s+(.{6,})$/i.exec(s); if (m) { out.push({ kind: "word", says: s, written: [at(l, s)], done: [] }); continue; }
      const got = rulesIn(s, at(l, s), sentencesOf(l.words)[k + 1]); out.push(...got);
      if (!got.length && l.kind === "item" && source.kind === "procedure" && DEED.test(s.replace(NUMBERED, ""))) out.push({ kind: "step", says: s.replace(NUMBERED, ""), written: [at(l, s)], done: [], place: ++place });
      else if (!got.length && l.kind === "item" && /^(greet|say|apologi[sz]e|thank|be |keep |use )/i.test(s)) out.push({ kind: "manner", says: s, written: [at(l, s)], done: [] });
    }
  }
  return out;
}

// ---- calls, chats and letters (what each was and how it ended: src/learn/talk.ts)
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
