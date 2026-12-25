// Where a document meets the cases. A policy says "a bill without one is sent back" and the list says "Sent back" beside an empty
// order number: the same rule in two dresses. Here a sentence is given the facts and the endings the cases are kept in, so that it
// can be counted. Only facts that are there are used; a sentence that speaks of anything else stays in words.
import { actIn, inDigits } from "./acts.ts";
import { stem as plain } from "./stem.ts";
import { names, turns } from "./judge.ts";
import { sentencesOf, type Claim, type Text } from "./patterns.ts";
import { HAPPENED, LEARNT } from "./talk.ts";
import type { Case, Sheet } from "./types.ts";

const stems = (s: string): Set<string> => new Set((s.toLowerCase().match(/[\p{L}]{3,}/gu) ?? []).map(plain)), SMALL = new Set(["the", "and", "for", "not", "given", "total", "date", "number", "whether"]);
/** What the name of an ending in a list comes to, where the list has words of its own. */
const LABEL: [string, RegExp][] = [["passed_on", /\b(?:pass|refer|escalat|director|manager|supervisor|leader|approval|head office)/i], ["asked_to_wait", /\b(?:hold|held|wait|pending|park)/i], ["asked_for_more", /\b(?:quer|ask|request|chas)/i], ["turned_down", /\b(?:refus|reject|declin|turned|denied|not (?:paid|agreed|approved)|sent back|return|no\b)/i], ["agreed", /\b(?:paid|pay|approv|accept|refund|agreed|granted|yes|allow)/i]];
/** The endings of the cases that a claim's ending stands for. */
function endsOf(end: string, words: string, who: string | undefined, sheet: Sheet, used: Set<string>): string | undefined {
  if (used.has(end)) return end; const l = sheet.ends.filter((e) => used.has(e.id) && LABEL.find(([, re]) => re.test(e.says))?.[0] === end), said = stems(`${words} ${who ?? ""}`); return (l.find((e) => [...stems(e.says)].some((w) => !SMALL.has(w) && said.has(w))) ?? (l.length === 1 ? l[0] : undefined))?.id;
}
const LESS = /\b(?:less than|under|fewer than|below|younger than|shorter than)\b/i, MORE = /\b(?:more than|over|above|longer than|older than|exceed\w*|greater than)\b/i;
/** The column of a list that counts this: "waiting for more than 9 weeks" is "Weeks waiting". */
function columnOf(unit: string, s: string, sheet: Sheet): string | undefined {
  const u = plain(unit.toLowerCase()), said = stems(s); return Object.entries(sheet.facts).filter(([k, f]) => !Object.hasOwn(LEARNT, k) && (f.type === "whole" || f.type === "number")).map(([k]) => ({ k, w: [...stems(k.replace(/_/g, " "))] })).find(({ w }) => w.includes(u) && w.length > 1 && w.every((x) => said.has(x)))?.k;
}
/** What a list has a word for: "a garden flat" where a column holds garden and roof, "refund" where that is what was asked for. */
function chosen(s: string, sheet: Sheet, cases: Case[]): string[] {
  const said = stems(s), out: string[] = []; for (const [k, f] of Object.entries({ ...sheet.facts, wanted: { type: "choice" as const, about: "", choices: sheet.wanted.map((w) => w.id) } })) { if (f.type !== "choice" || k === "what_happened" || k === "time_of_day" || (f.choices?.length ?? 0) < 2 || (f.choices?.length ?? 0) > 6) continue; const hit = f.choices!.filter((c) => { const w = [...stems(c.replace(/_/g, " "))]; return w.length > 0 && w.every((x) => said.has(x)); }); if (hit.length === 1 && cases.some((c) => (k === "wanted" ? c.wanted : c.facts[k]) !== undefined)) out.push(`${k} == ${JSON.stringify(hit[0])}`); } return out;
}
/** What a sentence makes hang on a number or on something being so, in the facts that are there. */
function whenOf(s: string, sheet: Sheet): string | undefined {
  const t = inDigits(s.replace(/[’‘]/g, "'")), has = (k: string) => !!sheet.facts[k], out: string[] = [], put = (fact: string, op: string, n: number) => { if (has(fact)) out.push(`${fact} ${op} ${n}`); };
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)( or (?:more|over|less|fewer|under))? ?(?:full |working )?(hours?|days?|weeks?|months?)\b('? notice)?/gi)) {
    const n = Number(m[1]), before = t.slice(Math.max(0, m.index - 14), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 40), op = /more|over/i.test(m[2] ?? "") || /\bat least $/i.test(before) ? ">=" : m[2] ? "<=" : LESS.test(before) ? "<" : MORE.test(before) ? ">" : /\b(?:within|up to|no more than|at most) $/i.test(before) ? "<=" : undefined; if (!op) continue; const u = m[3]![0]!.toLowerCase(), own = columnOf(m[3]!, t, sheet); if (own) { out.push(`${own} ${op} ${n}`); continue; } const all = n * (u === "w" ? 7 : u === "m" ? 30 : 1);
    if (u === "h") put("hours_ahead", op, n); else if (u === "m" && /\b(?:behind|arrears|missed|overdue|owed)\b/i.test(after)) put("months_behind", op, n); else if (u === "m" && /\b(?:clear\w*|repa\w*|pay\w* (?:it )?(?:off|back))\b/i.test(t)) put("months_to_clear", op, n); else if (/\b(?:late|overdue|behind)\b/i.test(after)) put("days_late", op, all); else if (/\bnotice\b|\bbefore\b|\bahead\b|\bin advance\b/i.test(`${m[4] ?? ""}${after}`)) put(has("days_ahead") ? "days_ahead" : "hours_ahead", op, has("days_ahead") ? all : all * 24);
  }
  const age = /\b(under|over|below|younger than|older than) (?:the age of )?(\d{1,2})\b(?! ?(?:hours?|days?|weeks?|months?|miles?|pounds?|%|per))/i.exec(t); if (age && /\b(?:any(?:body|one)|child\w*|people|person|patients?|customers?|someone|somebody|age|parent|guardian|adult)\b/i.test(t)) put("age", /^(?:under|below|younger)/i.test(age[1]!) ? "<" : ">", Number(age[2]));
  if (/\b(?:lost (?:their|his|her|your|a) job|redundan\w*|unemployed|out of work)\b/i.test(t) && has("lost_job")) out.push("lost_job"); if (/\b(?:bereave\w*|has died|passed away)\b/i.test(t) && has("bereaved")) out.push("bereaved");
  return out.length ? out.join(" and ") : undefined;
}
/** The fact a sentence says is missing: "No delivery note, no payment", "a bill without one", where the line names it. */
function lacking(s: string, line: string, sheet: Sheet): string | undefined {
  const own = stems(s), all = stems(line), yes = Object.entries(sheet.facts).filter(([, f]) => f.type === "yes/no").map(([k]) => ({ k, w: [...stems(k.replace(/_given$/, "").replace(/_/g, " "))].filter((w) => !SMALL.has(w)) })).filter((x) => x.w.length);
  const named = (l: Set<string>) => yes.filter((x) => x.w.every((w) => l.has(w))).sort((a, b) => b.w.length - a.w.length || Number(/_total/.test(a.k)) - Number(/_total/.test(b.k)))[0]?.k;
  if (/\b(?:no|without|missing|lacks?|lacking)\b/i.test(s)) return named(own) ?? (/\b(?:without|has no|with no) (?:one|it|them|this|that)\b/i.test(s) ? named(all) : undefined);
  return /\b(?:must|needs?|has to|have to)\b/i.test(s) ? named(own) : undefined;
}

export function meet(claims: Claim[], docs: Text[], sheet: Sheet, cases: Case[]): Claim[] {
  const open = cases.filter((c) => !c.aside); if (!open.length) return claims; const used = new Set(open.map((c) => c.end)), filled = new Set(open.flatMap((c) => Object.keys(c.facts))), nums = Object.entries(sheet.facts).filter(([k, f]) => filled.has(k) && (f.type === "money" || (f.type === "number" && !/_over_/.test(k))));
  const lineOf = (c: Claim) => { const w = c.written[0]; return w && docs.find((d) => d.source.id === w.source)?.opened.lines.find((l) => l.at === w.at)?.words; };
  let before: Claim | undefined;
  // A sentence that names what went wrong is about those cases, where there are others that its limit would take in.
  const fromRows = open.some((c) => /^row /.test(c.endAt?.at ?? "")), kinds = new Set(open.map((c) => c.facts.what_happened)), about = (c: Claim): Claim => { const w = c.when && !names(c.when).includes("what_happened") && c.written.length ? HAPPENED.filter(([, re]) => re.test(c.written[0]!.words)).map(([k]) => k).filter((k) => kinds.has(k)) : []; return w.length === 1 && kinds.size > 1 ? { ...c, when: `what_happened == ${JSON.stringify(w[0])} and ${c.when}` } : fromRows && c.when && c.written.length ? { ...c, when: [...chosen(c.written[0]!.words, sheet, open).filter((x) => !c.when!.includes(x)), c.when].join(" and ") } : c; };
  return claims.map((c0): Claim => { const c = one(c0); if (c.written.length) before = c; return about(c); });
  function one(c: Claim): Claim {
    if ((c.kind !== "rule" && c.kind !== "never" && c.kind !== "person") || !c.written.length) return c; const s = c.written[0]!.words, line = lineOf(c) ?? s, l = sentencesOf(line), at = l.findIndex((x) => x === s || x.includes(s) || s.includes(x)), next = at >= 0 ? l[at + 1] : undefined;
    const to = (when: string | undefined, act: string | undefined): Claim | undefined => { const end = act && endsOf(act, `${s} ${next ?? ""}`, c.who, sheet, used); return end ? { ...c, kind: "rule", ...(when ? { when } : {}), then: { end }, does: c.does ?? (act === "passed_on" ? "ask" : act === "turned_down" || act === "asked_for_more" || act === "asked_to_wait" ? "stop" : "say") } : undefined; };
    if (c.when && c.then?.end) {
      // A limit of money, in the column the sentence speaks of.
      let when = c.when; const t = turns(when, { ...sheet, facts: { ...sheet.facts, amount: { type: "money", about: "" } } }).find((x) => x.fact === "amount");
      if (t && !filled.has("amount") && nums.length) { const w = stems(s), k = nums.find(([k]) => [...stems(k.replace(/_/g, " "))].some((x) => !SMALL.has(x) && w.has(x))) ?? nums.at(-1)!; when = `${k[0]} ${t.op} ${t.value}${k[1].type === "money" ? ` ${t.unit}` : ""}`; }
      const end = endsOf([c.then.end].flat()[0]!, s, c.who, sheet, used); return { ...c, when, then: end ? { end } : c.then };
    }
    // A pair of amounts that are to be the same.
    const gap = Object.keys(sheet.facts).find((k) => /_over_/.test(k) && k.split("_over_").every((p) => [...stems(p.replace(/_/g, " "))].some((w) => !SMALL.has(w) && stems(s).has(w)))), apart = /\b(?:differ\w*|not match|do(?:es)?n'?t match|more than|higher|above|over)\b/i.test(s);
    // An ending in the words the list has for it stands before one of the dozen.
    const words = stems(`${s} ${next ?? ""}`), label = sheet.ends.filter((e) => used.has(e.id)).find((e) => { const w = [...stems(e.says)].filter((x) => !SMALL.has(x)); return cases.some((x) => x.end === e.id && x.saw && /^row /.test(x.endAt?.at ?? "")) && w.length > 0 && w.every((x) => words.has(x)); })?.id, act = actIn(s) ?? (next ? actIn(next) : undefined);
    const give = (when: string): Claim | undefined => (label ? { ...c, kind: "rule", when, then: { end: label }, does: c.does ?? "stop" } : to(when, act));
    if (gap && apart) { const pc = /(\d+(?:\.\d+)?) ?(?:%|per ?cent)/i.exec(s), got = give(`${gap} > ${pc ? Number(pc[1]) : 0}`); if (got) return got; }
    const no = lacking(s, line, sheet), when = whenOf(s, sheet) ?? turned(s, before, c, sheet), down = act === "turned_down" || act === "asked_for_more" || act === "asked_to_wait";
    if (no && filled.has(no) && (label || down)) { const got = give([when, `not ${no}`].filter(Boolean).join(" and ")); if (got) return got; }
    if (when && names(when).every((k) => filled.has(k)) && act) { const got = give(when); if (got) return got; }
    return c;
  }
}
/** "If it would take longer", "after that", "otherwise": the other side of the limit the line before it set. */
function turned(s: string, before: Claim | undefined, c: Claim, sheet: Sheet): string | undefined {
  if (!before?.when || before.written[0]?.source !== c.written[0]?.source || !/\b(?:longer|later|more|less|sooner|older) than that\b|\b(?:take|takes|be|is|lasts?) (?:any )?(?:longer|later|more|less|older)\b|^(?:otherwise|if not|after that|beyond that)\b/i.test(s)) return undefined;
  const t = turns(before.when, sheet), op = ({ "<=": ">", "<": ">=", ">": "<=", ">=": "<" } as Record<string, string>)[t[0]?.op ?? ""]; return t.length === 1 && op && /^\w+ (?:<=|<|>=|>) [\d.]+(?: [A-Z]{3})?$/.test(before.when) ? `${t[0]!.fact} ${op} ${t[0]!.value}${t[0]!.unit ? ` ${t[0]!.unit}` : ""}` : undefined;
}
/** Numbers the documents name, by fact: a limit is likelier to be one of these. */
export const limitsOf = (claims: Claim[], sheet: Sheet): Record<string, number[]> => { const out: Record<string, number[]> = {}; for (const c of claims) if (c.when) for (const t of turns(c.when, sheet)) (out[t.fact] ??= []).push(t.value); return out; };
