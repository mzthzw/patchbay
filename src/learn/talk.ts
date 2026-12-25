// Calls, chats and letters as cases, with no model: what somebody wanted, what was known, and how it ended. How it ended is one of a
// dozen things that desks do (agree, turn down, pass on, ask for something first, ask to wait, charge, let off), told by the verbs
// used for them. What was known is read with the question it answers: "nine days" says one thing after "how late is it?" and
// another after "when did it come?". Questions staff ask in call after call become facts of their own.
import { cap, uniq } from "../guide/words.ts";
import type { Fact } from "../rules/types.ts";
import { actIn, ENDS, inDigits } from "./acts.ts";
import { FACTS, matterOf, moneyIn, sentencesOf, type Text } from "./patterns.ts";
import type { Case, Line, Passage, Sheet } from "./types.ts";

/** A question ends nothing, but for one that asks somebody to wait, to send something, or to take something else. */
const ENDS_ASKING = new Set(["asked_for_more", "asked_to_wait", "another_offered"]);
/** Said of somebody else, or of another time: nothing about this matter. */
const OTHERS = /\b(?:my|a|our|his|her) (?:\w+ )?(?:neighbours?|friends?|mates?|brother|sister|cousin|colleagues?|aunt|uncle)\b|\blast time\b|\bsomeone else\b|\bother people\b/i;

// ---- what was known
export const LEARNT: Record<string, Fact> = {
  ...FACTS, days_ahead: { type: "whole", about: "Days still to go" }, hours_ahead: { type: "whole", about: "Hours still to go" }, hours_since: { type: "whole", about: "Hours since it happened" }, months_behind: { type: "whole", about: "Months behind with payments" }, age: { type: "whole", about: "How old the person is" }, amount_each_month: { type: "money", about: "How much they can pay each month" }, months_to_clear: { type: "number", about: "Months it takes to pay it off at that rate" },
  times_before: { type: "whole", about: "How often it happened before" }, been_before: { type: "yes/no", about: "Whether they have been a customer before" }, time_of_day: { type: "choice", about: "The time of day asked for", choices: ["morning", "afternoon", "evening"] }, lost_job: { type: "yes/no", about: "Whether they have lost their job" }, bereaved: { type: "yes/no", about: "Whether somebody has died" },
  what_happened: { type: "choice", about: "What went wrong", choices: ["damaged", "late", "not arrived", "wrong thing", "does not work"] },
};
export const HAPPENED: [string, RegExp][] = [["damaged", /\b(damag\w*|broken?|smash\w*|crush\w*|crack\w*|dent(?:ed|s)?|torn|leak\w*|in (?:bits|pieces)|shattered|scratch\w*)\b/i], ["late", /\b(?:came|arrived|turned up|got here|delivered|showed up)\b[^.?!]{0,40}\blate\b|\b(?:delivery|parcel|order|it|package)\b (?:was|were|is|has been) (?:\w+ )?late\b|\blate (?:arriving|delivery|getting)\b|\btook (?:too long|ages|forever|weeks)\b/i], ["not arrived", /\bnever (?:came|arrived|turned up|got here|showed)|\b(?:has|have|did)n'?t (?:come|arrived?|turned? up|shown? up|got here|been delivered)|\bnot (?:arrived|here|come|been delivered)\b|\bstill waiting\b|\b(?:missing|lost)\b(?! (?:my|a|the|some|\d+)? ?(?:job|payment))|\bwhere(?:'s| is) my\b|\bno sign of\b/i], ["wrong thing", /\bwrong (?:item|thing|one|size|colou?r|order|product|part)\b/i], ["does not work", /\b(?:does|do|did|is|wo)n'?t (?:work|turn on|start|charge|switch on)\w*|\bstopped working\b|\bfaulty\b|\bbroke down\b/i]];
/** Names for the same thing in a question. */
const SAME: Record<string, string> = { picture: "photo", pictures: "photo", photos: "photo", photograph: "photo", image: "photo", images: "photo", snap: "photo", mum: "parent", dad: "parent", mother: "parent", father: "parent", guardian: "parent", parents: "parent", receipts: "receipt", gp: "doctor" };
/** Words of a question that name nothing. */
const EMPTY = new Set("about able again along also anything away back been before being book call can card come coming could details did does doing done else ever first from get getting give going good got had has have having help here how just kind know last left like look make many mind moment more much name need next number okay once ones only order other over please point possible problem quick quickly really right same second see send sent should show some something somebody someone sure take taken tell than thank thanks that their them then there these they thing think this time today visit want was were what when where which while who will with would yes you your yourself still any the and for are our out put its it's".split(" "));
const YES = /^(?:(?:oh|um+|er+|well|so|ah|hi|hello|sorry|ok|okay|right),? )*(?:yes|yeah|yep|yup|sure|of course|definitely|i have|i did|i do|i am|it is|i will|(?:she|he|they|we)(?:'ll| will| do| have| did)|i'll|i've got|got (?:it|one|them))\b/i, NO = /^(?:(?:oh|um+|er+|well|so|ah|hi|hello|sorry|ok|okay|right|i'm),? )*(?:no|nope|nah|not|never|none|nobody|no one|afraid not|i (?:haven't|didn't|don't|can't|couldn't|never|forgot)|(?:she|he|they|we) (?:haven't|didn't|don't|can't|won't|couldn't))\b/i;
const saidYes = (s: string): boolean | undefined => (YES.test(s) ? true : NO.test(s) ? false : /n't\b|\b(?:forgot|nobody|never)\b/i.test(s) ? false : /\b(?:i|we)(?:'ve| have)? (?:got|have|took|did|kept|sent)\b/i.test(s) ? true : undefined);
const LIMIT = /\b(within|limit|policy|allow\w*|up to|window|takes?|normally|usually|only|working days|counted as|rule)\b/i, UNIT = /(\d+(?:\.\d+)?)\s?(?:(working|business|calendar) )?-?(hours?|hrs?|days?|weeks?|months?|years?)\b/gi;

interface Asked { word: string; line: Line; answer: Line; yes: boolean }
/** One conversation, and what staff asked in it that was answered yes or no. */
function read({ source, opened }: Text): { made: Case; asked: Asked[] } {
  const turns = opened.lines.filter((l) => l.kind === "turn"), p = (l: Line, words: string): Passage => ({ source: source.id, at: l.at, words, ...(l.who === "staff" || l.who === "customer" ? { who: l.who } : {}) });
  const facts: Case["facts"] = {}, saw: Record<string, Passage> = {}, once = (k: string, v: unknown, l: Line, s: string) => { if (facts[k] !== undefined || v === undefined || (typeof v === "number" && !Number.isFinite(v))) return; facts[k] = v as string; saw[k] = p(l, s); };
  const theirs = turns.filter((l) => l.who !== "staff" && l.who !== "machine"), all = theirs.map((l) => l.words).join("\n"), wanted = matterOf(theirs.slice(0, 4).map((l) => l.words).join("\n")) ?? matterOf(all) ?? "something else", did: Case["did"] = [], asked: Asked[] = [];
  let end: string | undefined, endLine: Line | undefined, endAt: Passage | undefined, why: Passage | undefined, top = -1, last = "";
  for (const [i, l] of turns.entries()) {
    const staff = l.who === "staff";
    for (const s of sentencesOf(l.words)) {
      const t = inDigits(s.replace(/[’‘]/g, "'")), q = staff ? "" : last, both = `${q} ${t}`, limit = staff && LIMIT.test(t), asks = /\?\s*$/.test(s), act = staff ? actIn(s) : undefined;
      if (!OTHERS.test(t) && !(staff && asks)) {
        for (const m of t.matchAll(UNIT)) {
          const n = Number(m[1]), unit = m[3]!.toLowerCase()[0]!, near = t.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30); if (limit) continue;
          if (unit === "y") { if (/\bold\b/i.test(near)) once("age", n, l, s); continue; }
          if (unit === "h") { once(/\bago\b|\bsince\b/i.test(near) ? "hours_since" : "hours_ahead", n, l, s); continue; }
          if (staff && act) continue; const n30 = n * (unit === "w" ? 7 : unit === "m" ? 30 : 1);
          if (unit === "m" && /\b(behind|arrears|missed|owed|owing|outstanding|of payments|overdue)\b/i.test(t)) once("months_behind", n, l, s);
          else if (/\b(late|overdue|behind|should(?:'ve| have)|was due|supposed to|expected)\b/i.test(near) || (/\b(how late|overdue|should you have|(?:was|were) (?:it|they|you) due|on time|expecting)\b/i.test(q) && !/\bold\b/i.test(near))) once("days_late", n30, l, s);
          else if (/\b(until|from now|to go|away|notice)\b|\bin \d/i.test(near)) once("days_ahead", n30, l, s);
          else if (/\b(ago|since|after|back|old)\b|\b(?:been|had (?:it|them)|for|on day|it'?s) \d/i.test(near) || /\b(when did|what day|how long|since when|when was|which day)\b/i.test(q)) once("days_since", n30, l, s);
        }
        if (!(limit || (staff && (act === "charged" || act === "not_charged"))) && (!end || end !== "agreed")) for (const m of moneyIn(t)) {
          if (/\b(?:a|per|each|every|the) month\b|\bmonthly\b/i.test(t.slice(m.at, m.at + 40)) || (!staff && /\b(each|every|per|a) month\b/i.test(q))) once("amount_each_month", `${m.amount} ${m.currency}`, l, s); else if (m.amount > top) { top = m.amount; facts.amount = `${m.amount} ${m.currency}`; saw.amount = p(l, s); }
        }
        const age = /\b(?:he|she|who|son|daughter|child)(?:'s| is|,)? (?:only |just )?(\d{1,2})\b(?! ?(?:hours?|days?|weeks?|months?|o'clock|am|pm|minutes?|%|:))|\baged (\d{1,3})\b/i.exec(t); if (age) once("age", Number(age[1] ?? age[2]), l, s);
        if (staff) {
          const past = /\b(?:before|already|on (?:your|the) (?:notes|account|record|file))\b/i.test(t) && !asks, n = /\b(?:(\d+)|(once)|(twice)|(first)|one)\b/i.exec(t.replace(/\bone\b/gi, "1")); if (/\bfirst (?:late |missed |such )?(?:one|time|cancell?ation|claim|request)\b/i.test(t) || (past && /(?:\b(?:not|never|no)|n't)\b/i.test(t))) once("times_before", 0, l, s); else if (past && n && act !== "agreed") once("times_before", n[1] ? Number(n[1]) : n[2] ? 1 : n[3] ? 2 : 0, l, s);
        } else {
          const yes = saidYes(t);
          if (/\b(never been|first (?:time|visit|order)|i'm new|new (?:customer|patient|client|here))\b/i.test(t)) once("been_before", false, l, s); else if (/\b(?:been|used you|bought|ordered)\b[^.?!]{0,20}\bbefore\b|\b(?:existing|regular)\b|\balready (?:a|your)\b/i.test(t)) once("been_before", true, l, s); else if (yes !== undefined && /\bfirst (?:time|visit|order)\b/i.test(q)) once("been_before", !yes, l, s); else if (yes !== undefined && /\b(?:been|used us|ordered)\b[^?]*\bbefore\b|\bexisting\b/i.test(q)) once("been_before", yes, l, s);
          const day = t.replace(/^(?:hi|hello|good)?,? ?(?:good )?(?:morning|afternoon|evening)\b[,!. ]*/i, ""), part = /\b(?:evening|tonight)\b|\bafter (?:work|[5-9])\b(?! days)|\b(?:[5-9]|1[01])(?::\d\d)? ?pm\b/i.test(day) ? "evening" : /\bafternoon\b|\bafter lunch\b|\b(?:12|[1-4])(?::\d\d)? ?pm\b/i.test(day) ? "afternoon" : /\bmorning\b|\bbefore (?:lunch|noon|work)\b|\b\d{1,2}(?::\d\d)? ?am\b/i.test(day) ? "morning" : undefined; if (part) once("time_of_day", part, l, s);
          if (/\b(?:lost (?:my|his|her|our) (?:job|work)|made redundant|laid off|out of work|unemployed|let me go|lost the job|no job)\b/i.test(t)) once("lost_job", true, l, s); if (/\b(?:passed away|died|funeral|bereave\w*)\b/i.test(t)) once("bereaved", true, l, s);
          const what = i < 6 ? HAPPENED.find(([, re]) => re.test(t))?.[0] : undefined; if (what) once("what_happened", what, l, s);
        }
      }
      if (staff && asks && /^(?:(?:and|so|ok|okay|right|oh|hi|hello|thanks|sorry),? )*(?:have|has|is|are|did|do|does|will|would|was|were|can|could)\b/i.test(t)) {
        const a = turns.slice(i + 1).find((x) => x.who !== "staff"), first = a && inDigits((sentencesOf(a.words)[0] ?? a.words).replace(/[’‘]/g, "'")), yes = first && turns[i + 1] === a ? saidYes(first) : undefined;
        if (a && yes !== undefined) for (const w of uniq((t.toLowerCase().match(/[a-z]{2,}/g) ?? []).map((w) => SAME[w] ?? w).filter((w) => w.length > 3 && !EMPTY.has(w)))) asked.push({ word: w, line: l, answer: a, yes });
      }
      if (!staff || !act || (asks && !ENDS_ASKING.has(act))) continue;
      if (end && end !== act) {
        // "I've sent the postage back. We don't pay the value": the second says how far the first goes.
        if (endLine === l && act === "turned_down" && (end === "part_agreed" || end === "another_offered" || end === "asked_for_more")) continue;
        // A refusal is not undone by "I'll send you the policy", but by the thing itself; and what is said of a fee, or in good-bye, takes nothing back.
        if (act === "agreed" && end !== "asked_to_wait" && !/\b(refund|credit|approv|cancel|book|replac|waiv|as a one-?off|exception)/i.test(s)) continue; if (act === "agreed" && ["passed_on", "not_charged", "charged", "part_agreed", "paused"].includes(end) && !/\b(I'?ve|have|they'?ve)\b.*\b(refund|credit|approv|book|replac)/i.test(s)) continue;
        if ((act === "not_charged" || act === "charged") && (end !== "agreed" || !/cancel|book|return|chang/i.test(`${endAt?.words} ${wanted}`))) { did.push({ step: act, at: p(l, s) }); continue; } if (act === "asked_to_wait" && end !== "agreed") continue;
      }
      end = act; endLine = l; endAt = p(l, s); if (/\b(because|since|as it'?s|policy|rule|over|within|too (?:long|late|low|high))\b/i.test(s)) why = p(l, s);
    }
    if (staff) last = inDigits(sentencesOf(l.words).filter((s) => /\?\s*$/.test(s)).at(-1)?.replace(/[’‘]/g, "'") ?? "");
  }
  const owed = /^([\d.]+) (\w+)$/.exec(String(facts.amount ?? "")), rate = /^([\d.]+) (\w+)$/.exec(String(facts.amount_each_month ?? "")); if (owed && rate && owed[2] === rate[2] && Number(rate[1]) > 0) once("months_to_clear", Math.round((Number(owed[1]) / Number(rate[1])) * 10) / 10, turns.find((l) => l.at === saw.amount_each_month!.at)!, saw.amount_each_month!.words);
  if (endAt && end) did.unshift({ step: end, at: endAt });
  return { asked, made: { id: `case-${source.id}`, source: source.id, ...(source.on ? { on: source.on } : {}), wanted, facts, saw, did, end: end ?? "not_settled", ...(endAt ? { endAt } : {}), ...(why ? { why } : {}), held: !!source.held, ...(end ? {} : { aside: "Plain patterns could not see how it ended" }) } };
}
export const caseOf = (t: Text): Case => read(t).made;

/** All conversations together. What staff ask in a good part of them, and is answered yes or no, is a fact; so is what is seldom said, as a job lost: where nobody says so, it is not so. */
export function talksOf(texts: Text[]): { cases: Case[]; sheet: Sheet } {
  const got = texts.map(read), cases = got.map((g) => g.made), n = new Map<string, number>(), least = Math.max(4, texts.length * 0.08), names: string[] = [];
  for (const g of got) for (const w of new Set(g.asked.map((a) => a.word))) n.set(w, (n.get(w) ?? 0) + 1);
  // Of the words of one question the one asked about most often names it: "photo", and not "damage".
  const often = [...n].filter(([, k]) => k >= least).sort((a, b) => b[1] - a[1]).map(([w]) => w), taken = new Set<string>();
  for (const w of often) { const at = got.flatMap((g, i) => g.asked.filter((a) => a.word === w && !taken.has(`${i} ${a.line.at}`)).slice(0, 1).map((a) => ({ i, a }))); if (at.length < least || LEARNT[w]) continue; names.push(w); for (const { i, a } of at) { taken.add(`${i} ${a.line.at}`); const c = cases[i]!; c.facts[w] = a.yes; c.saw![w] = { source: c.source, at: a.answer.at, words: sentencesOf(a.answer.words)[0] ?? a.answer.words, ...(a.answer.who === "customer" ? { who: "customer" as const } : {}) }; } }
  for (const k of ["lost_job", "bereaved"]) if (cases.filter((c) => c.facts[k] === true).length >= 2) for (const [i, c] of cases.entries()) if (c.facts[k] === undefined) { const l = texts[i]!.opened.lines.find((l) => l.kind === "turn" && l.who === "customer"); if (l) { c.facts[k] = false; c.saw![k] = { source: c.source, at: l.at, words: l.words, who: "customer" }; } }
  const money = uniq(cases.flatMap((c) => (typeof c.facts.amount === "string" ? [c.facts.amount.split(" ")[1]!] : []))), used = new Set(cases.flatMap((c) => Object.keys(c.facts))), ends = new Set(cases.map((c) => c.end));
  const facts = Object.fromEntries([...Object.entries(LEARNT).filter(([k]) => k in FACTS || used.has(k)).map(([k, f]) => [k, f.type === "money" ? { ...f, currency: money[0] ?? "GBP" } : f] as const), ...names.map((w) => [w, { type: "yes/no" as const, about: `Whether there is a ${w}` }] as const)]);
  return { cases, sheet: { wanted: uniq(cases.map((c) => c.wanted)).map((id) => ({ id, says: cap(id) })), steps: [], ends: ENDS.filter((e, i) => ends.has(e.id) || [0, 2, 5, 11].includes(i)), facts } };
}
