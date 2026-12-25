// What was proposed, held against the files. A quote that is not there word for word is thrown away, whoever gave it. How often a
// rule was kept is counted by code over the cases, and then again over those kept back while it was being found. What documents
// say and what people do are set side by side, and where they differ a person is asked.
import { cap } from "../guide/words.ts";
import { plainly } from "../rules/draft.ts";
import { inDigits } from "./acts.ts";
import { round } from "./induce.ts";
import { asFact, count, judge, lineOf, names, sized, tidy, turns, withNumber, withUnit } from "./judge.ts";
import { keyOfClaim, type Claim } from "./patterns.ts";
import type { Case, Found, Line, Opened, Passage, Sheet, Source } from "./types.ts";

export type Texts = Map<string, Opened>;
const flat = (s: string) => plainly(s).toLowerCase().replace(/\s+/g, " ").trim();
/** The quote where it stands, or nothing. One given the wrong place is put right where its words are in one line of that source. */
export function quoted(p: Passage, texts: Texts): Passage | undefined {
  const lines = texts.get(p.source)?.lines, w = flat(p.words); if (!lines) return undefined;
  const cell = lines.find((l) => l.at === p.at && l.cells?.some((c) => flat(c) === w)); if (cell) { const { who: _, ...rest } = p; return rest; } if (w.replace(/[^\p{L}\p{N}]/gu, "").length < 2) return undefined;
  const holds = (l: Line) => flat(l.words).includes(w) || (!!l.cells && flat(l.cells.join(" | ")).includes(w)), at = lines.find((l) => l.at && l.at === p.at && holds(l)) ?? (w.length >= 12 ? lines.find((l) => l.at && holds(l)) : undefined); if (!at) return undefined;
  const { who: _, ...rest } = p; return { ...rest, words: at.cells && p.words.includes(" | ") ? at.words : p.words, at: at.at, ...(at.who === "staff" || at.who === "customer" ? { who: at.who } : {}) };
}
/** A case as far as the call itself bears it out. What staff did is only what staff said or wrote. */
export function borne(c: Case, texts: Texts): Case {
  const facts: Case["facts"] = {}, saw: NonNullable<Case["saw"]> = {}, talk = texts.get(c.source)?.lines.some((l) => l.kind === "turn");
  for (const [k, v] of Object.entries(c.facts)) { const p = c.saw?.[k] && quoted(c.saw[k]!, texts); if (p) { facts[k] = v; saw[k] = p; } }
  const mine = (p: Passage | undefined) => { const q = p && quoted(p, texts); return q && (!talk || q.who !== "customer") ? q : undefined; };
  const did = c.did.flatMap((d) => { const at = mine(d.at); return at ? [{ ...d, at }] : []; }), endAt = mine(c.endAt), why = c.why && quoted(c.why, texts), { endAt: _, why: __, ...rest } = c;
  return { ...rest, facts, saw, did, ...(endAt ? { endAt } : {}), ...(why ? { why } : {}), ...(c.aside || endAt || !talk ? {} : { aside: "No line of the call shows how it ended" }) };
}

const TOO_FEW = 2, MOST = 60;
export interface Proof { sheet: Sheet; cases: Case[]; texts: Texts; sources: Source[]; /** Numbers staff named, by fact. */ said: Record<string, { n: number; at: Passage }[]> }
/** How far each number in a condition could move before any case read it another way. */
export function room(when: string, cases: Case[], sheet: Sheet): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {};
  for (const t of turns(when, sheet)) {
    if (t.op === "==") continue; const f = sheet.facts[t.fact]!, all = [...new Set(cases.map((c) => sized(asFact(f, c.facts[t.fact]))).filter((n): n is number => n !== undefined))].sort((a, b) => a - b); if (all.length < 3) continue;
    // "> 14" splits between 14 and the next above it; ">= 14" between the one below and 14.
    const up = t.op === ">" || t.op === "<=", low = [...all].reverse().find((n) => (up ? n <= t.value : n < t.value)), high = all.find((n) => (up ? n > t.value : n >= t.value)), w = (n: number) => withUnit(n, t, sheet), whole = f.type === "whole" || (Number.isInteger(t.value) && (high === undefined || Number.isInteger(high)));
    out[w(t.value)] = [low === undefined ? "no lower limit seen" : w(up ? low : whole ? low + 1 : low), high === undefined ? "no upper limit seen" : w(up ? (whole ? high - 1 : high) : high)];
  }
  return out;
}
/** The same rule with the number that people go by, where another number fits what they did far better. */
export function moved(when: string, then: NonNullable<Claim["then"]>, p: Proof): { when: string; from: string; to: string; gain: number; at: Passage[] } | undefined {
  const cases = p.cases.filter((c) => !c.aside && !c.held); let best: ReturnType<typeof moved>;
  // It fits a case where it applies and went so, or does not apply and went another way.
  const fits = (w: string) => { const j = judge(w, p.sheet); if (typeof j === "string") return -1; let n = 0; for (const c of cases) { const is = j.on(c); if (is === null) continue; if (is === (count(undefined, then, [c], p.sheet).yes.length === 1)) n++; } return n; }, was = fits(when);
  for (const t of turns(when, p.sheet)) {
    if (t.op === "==") continue; const f = p.sheet.facts[t.fact]!, all = [...new Set(cases.map((c) => sized(asFact(f, c.facts[t.fact]))).filter((n): n is number => n !== undefined))].sort((a, b) => a - b), said = p.said[t.fact] ?? [], nums = said.map((s) => s.n);
    for (const n of new Set([...nums, ...all.map((a, i) => round(a, all[i + 1] ?? a + 1, nums))])) {
      if (n === t.value) continue; const w = withNumber(when, t, n), gain = fits(w) - was, named = (x: number) => nums.filter((y) => y === x).length; if (gain < 2) continue;
      if (!best || gain > best.gain || (gain === best.gain && named(n) > named(Number(best.to.split(" ")[0])))) best = { when: w, from: withUnit(t.value, t, p.sheet), to: withUnit(n, t, p.sheet), gain, at: said.filter((s) => s.n === n).map((s) => s.at) };
    }
  }
  return best;
}

const GIVEN = /([£$€])\s?(\d[\d,]*(?:\.\d+)?)|\b(\d+(?:\.\d+)?) ?(pounds?|quid|euros?|dollars?|%|hours?|days?|weeks?|months?|minutes?)(?![a-z])/gi;
const numbersIn = (s: string) => [...inDigits(s).matchAll(GIVEN)].map((m) => ({ n: Number((m[2] ?? m[3]!).replace(/,/g, "")), unit: m[1] || /^(?:pound|quid|euro|dollar)/i.test(m[4]!) ? "money" : m[4]!.toLowerCase().replace(/s$/, ""), says: m[1] ? `${m[1]}${m[2]}` : `${m[3]} ${m[4]}` }));
/** The policy gives 30 days, and what staff say as they give it is 60: the condition is kept to, and what is given is not what is written. */
function givenElse(c: Claim, words: string, kept: Case[], sheet: Sheet): { from: string; to: string; at: Passage[] } | undefined {
  const limits = turns(c.when!, sheet).map((t) => t.value), own = numbersIn(words).filter((x) => !limits.includes(x.n) && !limits.includes(x.n * 7) && !limits.includes(x.n * 30) && !limits.includes(x.n * 24));
  for (const x of own) {
    const said = kept.flatMap((k) => (k.endAt ? numbersIn(k.endAt.words).filter((y) => y.unit === x.unit).slice(0, 1).map((y) => ({ y, at: k.endAt! })) : [])), other = said.filter((s) => s.y.n !== x.n), n = other.filter((s) => s.y.n === other[0]!.y.n);
    if (n.length >= 3 && n.length >= said.length * 0.75) return { from: x.says, to: `${n[0]!.y.n}${x.unit === "money" ? "" : ` ${x.unit}s`}`, at: n.map((s) => s.at) };
  }
  return undefined;
}

/** What is known of a claim once it was held against everything. Undefined: nothing bears it out. */
export interface Stood { claim: Claim; written: Passage[]; done: Passage[]; otherwise: Passage[]; count?: Found["count"]; tested?: Found["tested"]; stands: Found["stands"]; room?: Found["room"]; practice?: { when: string; from: string; to: string }; rivals?: string[]; tells?: Found["tells"]; /** Another document says otherwise. */ other?: Claim }
export function stood(c: Claim, p: Proof): Stood | undefined {
  const written = c.written.flatMap((x) => quoted(x, p.texts) ?? []), seen = c.done.flatMap((x) => { const q = quoted(x, p.texts); return q && q.who !== "customer" ? [q] : []; });
  let done = seen, otherwise = (c.otherwise ?? []).flatMap((x) => quoted(x, p.texts) ?? []), kept: Found["count"], tested: Found["tested"], tells: Found["tells"], practice: Stood["practice"], space: Found["room"];
  if (c.then) tells = { ...(c.when ? { when: tidy(c.when) } : {}), then: c.then };
  if (c.then && p.cases.length) {
    const open = p.cases.filter((x) => !x.held), a = count(c.when, c.then, open, p.sheet), b = count(c.when, c.then, p.cases.filter((x) => x.held), p.sheet), lines = (l: Case[]) => l.flatMap((x) => lineOf(c.then!, x) ?? []);
    if (a.yes.length + a.no.length) kept = { kept: a.yes.length, of: a.yes.length + a.no.length }; if (b.yes.length + b.no.length >= TOO_FEW) tested = { kept: b.yes.length, of: b.yes.length + b.no.length };
    done = uniqAt([...lines(a.yes), ...lines(b.yes), ...seen]).slice(0, MOST); otherwise = uniqAt([...lines(a.no), ...lines(b.no), ...otherwise]).slice(0, MOST);
    if (c.when) { const r = room(c.when, open.filter((x) => !x.aside), p.sheet); if (Object.keys(r).length) space = r; }
    if (c.when && written.length && kept && kept.of >= 3 && kept.kept / kept.of < 0.75) { const m = moved(c.when, c.then, p); if (m) { practice = m; otherwise = uniqAt([...m.at, ...otherwise]).slice(0, MOST); } }
    if (!practice && c.when && written.length) { const g = givenElse(c, written[0]!.words, [...a.yes, ...b.yes], p.sheet); if (g) { practice = { when: c.when, from: g.from, to: g.to }; otherwise = uniqAt([...g.at, ...otherwise]).slice(0, MOST); } }
  }
  if (!written.length && !done.length) return undefined;
  const of = kept?.of ?? done.length, share = kept ? kept.kept / kept.of : 1;
  // Something no document says has to be borne out by what people did, and more than once.
  if (!written.length && c.then && kept && (share < 0.7 || !kept.kept)) return undefined;
  if (!written.length && c.then && tested && tested.of >= 3 && tested.kept / tested.of < 0.5) return undefined;
  const stands: Found["stands"] = !written.length ? (of <= 1 || done.length <= 1 ? "once" : "unwritten") : kept && of < 3 && !kept.kept ? "written only" : !of && !otherwise.length ? "written only" : practice || (kept && share < 0.5) ? "not followed" : "agreed";
  return { claim: c, written, done, otherwise, stands, ...(kept ? { count: kept } : {}), ...(tested ? { tested } : {}), ...(space ? { room: space } : {}), ...(practice ? { practice } : {}), ...(c.rivals?.length ? { rivals: c.rivals } : {}), ...(tells ? { tells } : {}) };
}
/** A rule is not broken where another came before it: a bill with no order number goes back, however large it is. Those cases are taken out of the count, where the other rule turns on something else and holds. */
export function ordered(all: Stood[], p: Proof): Stood[] {
  // One rule seen to hold may be what another gave way to, so it is gone over until nothing changes.
  let now = all; for (let i = 0; i < 4; i++) { const next = once(now, p), same = next.every((s, k) => s.count?.of === now[k]!.count?.of); now = next; if (same) break; }
  return now.filter((s) => !now.some((o) => o !== s && o.stands === "agreed" && !!o.tells?.when && !!s.tells?.when && !s.claim.rest && JSON.stringify(o.tells.then) === JSON.stringify(s.tells.then) && adds(o, s, which(o, p), which(s, p))));
}
/** The cases a rule speaks of, as a row of ones and noughts. */
const which = (s: Stood, p: Proof): string => { if (!s.tells?.when) return ""; const j = judge(s.tells.when, p.sheet); return typeof j === "string" ? "" : p.cases.map((c) => (j.on(c) === true ? "1" : "0")).join(""); };
function once(all: Stood[], p: Proof): Stood[] {
  const firm = all.filter((s) => s.tells?.when && !s.claim.rest && s.count && s.count.of >= 3 && s.count.kept / s.count.of >= 0.8).map((s) => ({ s, on: judge(s.tells!.when, p.sheet), about: names(s.tells!.when!) }));
  return all.map((s) => {
    if (!s.written.length || !s.tells?.when || !s.count || s.count.kept === s.count.of) return s; const mine = names(s.tells.when), others = firm.filter((f) => f.s !== s && !f.about.some((n) => mine.includes(n))), first = (c: Case) => others.some((f) => typeof f.on !== "string" && f.on.on(c) === true && count(undefined, f.s.tells!.then, [c], p.sheet).yes.length === 1);
    const open = count(s.tells.when, s.tells.then, p.cases.filter((c) => !c.held), p.sheet), back = count(s.tells.when, s.tells.then, p.cases.filter((c) => c.held), p.sheet), no = open.no.filter((c) => !first(c)), late = back.no.filter((c) => !first(c)); if (no.length === open.no.length && late.length === back.no.length) return s;
    const of = open.yes.length + no.length, share = of ? open.yes.length / of : 0, { practice, tested: _, ...rest } = s, better = practice && practice.when !== s.tells.when ? (share < 0.75 && of >= 3 ? moved(s.tells.when, s.tells.then, { ...p, cases: p.cases.filter((c) => !first(c)) }) : undefined) : practice, still = better ? { practice: { when: better.when, from: better.from, to: better.to } } : {}, tried = back.yes.length + late.length, gone = new Set([...open.no, ...back.no].filter(first).map((c) => c.source + (c.endAt?.at ?? "")));
    return { ...rest, ...still, count: { kept: open.yes.length, of }, ...(tried >= TOO_FEW ? { tested: { kept: back.yes.length, of: tried } } : {}), otherwise: s.otherwise.filter((x) => !gone.has(x.source + x.at)), stands: s.stands !== "not followed" ? s.stands : "practice" in still || share < 0.5 ? "not followed" : "agreed" };
  });
}
/** Two documents that give two numbers for the same thing become one finding, and a person says which holds. */
export function against(all: Stood[], p: Proof): Stood[] {
  const out: Stood[] = [], day = (s: Stood) => p.sources.find((x) => x.id === s.written[0]?.source)?.on ?? "";
  for (const s of all) {
    const t = s.tells?.when ? turns(s.tells.when, p.sheet) : [], i = t.length !== 1 || !s.written.length ? -1 : out.findIndex((o) => {
      if (!o.tells?.when || !o.written.length || JSON.stringify(o.tells.then) !== JSON.stringify(s.tells!.then) || o.written.some((w) => s.written.some((x) => x.source === w.source))) return false;
      const u = turns(o.tells.when, p.sheet); return u.length === 1 && u[0]!.fact === t[0]!.fact && u[0]!.op[0] === t[0]!.op[0] && u[0]!.value !== t[0]!.value && sameFacts(o, s);
    });
    if (i < 0) { out.push(s); continue; } const o = out[i]!, [first, other] = day(s) > day(o) ? [s, o] : [o, s];
    out[i] = { ...first, written: uniqAt([...first.written, ...other.written]), stands: "disagrees", other: other.claim };
  }
  return out;
}
const uniqAt = (l: Passage[]) => { const had = new Set<string>(); return l.filter((p) => { const k = `${p.source} ${p.at}`; if (had.has(k)) return false; had.add(k); return true; }); };

/** One that was only seen, whose cases a written rule that is kept to already speaks of, tells nobody anything. */
const adds = (o: Stood, s: Stood, all: string, mine: string) => !!o.written.length && !s.written.length && !!o.count && o.count.kept / o.count.of >= 0.7 && mine.includes("1") && [...mine].filter((x, i) => x === "1" && all[i] !== "1").length <= [...mine].filter((x) => x === "1").length * 0.1;
/** The same thing said twice becomes one, with the lines of both. A written rule takes in the one that was only seen. */
export function joined(all: Stood[], p: Proof): Stood[] {
  const out: Stood[] = [];
  const near = (a: string, b: string) => { let both = 0, any = 0; for (let i = 0; i < a.length; i++) { if (a[i] === "1" || b[i] === "1") any++; if (a[i] === "1" && b[i] === "1") both++; } return any ? both / any : 0; }, picks = new Map<Stood, string>();
  for (const s of [...all].sort((a, b) => Number(!!b.written.length) - Number(!!a.written.length))) {
    const mine = which(s, p); picks.set(s, mine);
    const twin = out.find((o) => o.claim.kind === s.claim.kind && (keyOfClaim(o.claim) === keyOfClaim(s.claim) || (o.claim.platform && o.claim.platform === s.claim.platform)
      || (!!o.tells && !!s.tells && JSON.stringify(o.tells.then) === JSON.stringify(s.tells.then) && !!mine && mine.includes("1") && (sameFacts(o, s) && near(picks.get(o)!, mine) >= 0.8 || o.practice && s.tells.when && near(which({ ...o, tells: { ...o.tells, when: o.practice.when } }, p), mine) >= 0.8 || near(picks.get(o)!, mine) >= 0.95 || adds(o, s, picks.get(o)!, mine)))));
    if (!twin) { out.push(s); continue; }
    twin.written = uniqAt([...twin.written, ...s.written]); if (!twin.tells) { twin.done = uniqAt([...twin.done, ...s.done]); if (twin.written.length && twin.done.length && twin.stands === "written only") twin.stands = "agreed"; if (!twin.written.length && twin.done.length > 1) twin.stands = "unwritten"; }
  }
  return out;
}
const sameFacts = (a: Stood, b: Stood) => names(a.tells?.when ?? "").sort().join() === names(b.tells?.when ?? "").sort().join();
export const askOf = (s: Stood, title: (id: string) => string): string => {
  const t = s.written[0], from = t ? cap(title(t.source)) : "The document"; if (s.practice && s.practice.when === s.tells?.when) return `${from} says ${s.practice.from}. What is given is ${s.practice.to}, in ${s.otherwise.length} of the cases. Which should the agent go by?`; if (s.practice) return `${from} says ${s.practice.from}. In ${s.count!.of - s.count!.kept} of ${s.count!.of} cases it was not held to, and ${s.practice.to} fits what was done. Which should the agent hold to?`;
  return `${from} says so, and in ${s.count!.of - s.count!.kept} of ${s.count!.of} cases it went another way. Should the agent hold to it?`;
};
