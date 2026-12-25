// What each finding becomes when a person keeps it: a rule of a rule book, an answer in a base, a test, words the agent is told, a
// platform. And, once enough is kept, an agent begun from it. What nobody kept goes nowhere.
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { cap, cut, lead, slug, uniq } from "../guide/words.ts";
import { bookPath, readBook, save } from "../rules/file.ts";
import { check } from "../rules/check.ts";
import type { Act, Fact, Rule, RuleBook } from "../rules/types.ts";
import type { Test } from "../blueprint/types.ts";
import { asFact, count, factsOf, lineOf, names, shown, tidy, turns } from "./judge.ts";
import { keyOfClaim, matterOf, type Claim } from "./patterns.ts";
import { askOf, type Stood } from "./prove.ts";
import type { Case, Found, Open, Opened, Reading, Sheet, Source, Untaken } from "./types.ts";

const MONEY = /\b(refund|pay|paid|money|credit|compensat|price|charge|amount|invoice|bill|fee|discount|postage)/i, NO = /\b(turn(s|ed)?[ _]down|refus|reject|declin|denied|no[ _]|not[ _]|nothing)/i, UP = /\b(manager|leader|supervisor|escalat|passed|sent[ _]to|handed|director|somebody else)/i;
/** The letters its rules are numbered with: "Refund desk" gives REF. */
export const letters = (title: string): string => (/[a-z]{3,}/i.exec(title.replace(/^(the|our|a|new) /i, ""))?.[0] ?? "RUL").slice(0, 3).toUpperCase();
/** What to do about it, where the reader did not say, from how the cases end. */
const doesOf = (c: Claim, sheet: Sheet): NonNullable<Claim["does"]> => { if (c.does) return c.does; const e = [c.then?.end].flat()[0], w = e ? `${e} ${sheet.ends.find((x) => x.id === e)?.says ?? ""}` : ""; return c.then?.not ? "say" : NO.test(w) ? "stop" : UP.test(w) ? "ask" : "say"; };
export function ruleOf(c: Claim, id: string, sheet: Sheet, from: Rule["from"], when = c.when, says = c.says): Rule {
  const does = doesOf(c, sheet), who = c.who?.replace(/^(the|a|an) /i, "").trim() || "managers";
  // What is only agreed to is said and not let through: that an agent may pay by itself is for a person to settle.
  const then: Act = does === "stop" ? { do: "stop", tell: cut(says, 300) } : does === "ask" ? { do: "ask", who: { group: who }, ...(c.within && /^\d+ (working )?(minutes?|hours?|days?)$/.test(c.within) ? { within: c.within } : {}) } : { do: "say", text: cut(says, 300) };
  const on = MONEY.test(`${says} ${when ?? ""} ${[c.then?.end].flat().join(" ")}`) ? "money" : c.kind === "manner" || (does === "stop" && !when) ? "answer" : "write";
  return { id, says, ...(from ? { from } : {}), on, ...(when ? { when: tidy(when) } : {}), then, ...(!when && does === "stop" ? { held: "read" as const } : {}) };
}

/** What was found, as a page shows it. `had`: what was found before, whose names and numbers stand. */
export function givenOf(all: Stood[], o: { sheet: Sheet; title: string; sources: Source[]; had: Found[]; asked?: string | undefined; /** Numbers of rules that others have already. */ above?: number }): Found[] {
  const out: Found[] = [], ids = new Map<Stood, string>(), taken = new Set<string>(), pre = letters(o.title), title = (id: string) => o.sources.find((s) => s.id === id)?.title ?? id, left = [...o.had];
  let n = o.had.reduce((m, f) => Math.max(m, Number(/-(\d+)$/.exec(f.gives.rule?.id ?? "")?.[1] ?? 0)), o.above ?? 0);
  for (const s of all) {
    const c = s.claim, was = left.findIndex((f) => f.kind === c.kind && same(f, s)), old = was < 0 ? undefined : left.splice(was, 1)[0];
    let id = old?.id; if (!id) { const base = idOf(c, s); id = base; for (let i = 2; taken.has(id) || o.had.some((f) => f.id === id); i++) id = `${base}-${i}`; } taken.add(id); ids.set(s, id);
    const q = s.written[0], from = q ? { file: title(q.source), at: q.at, quote: cut(q.words, 400) } : undefined, number = old?.gives.rule?.id ?? `${pre}-${String(c.kind === "rule" || c.kind === "person" ? ++n : n).padStart(2, "0")}`;
    const f: Found = { id, kind: c.kind, says: c.says, written: s.written, done: s.done, otherwise: s.otherwise, stands: s.stands, gives: givesOf(c, number, o.sheet, from), ...(s.count ? { count: s.count } : {}), ...(s.tested ? { tested: s.tested } : {}), ...(s.tells ? { tells: s.tells } : {}), ...(s.rivals ? { rivals: s.rivals } : {}), ...(s.room ? { room: s.room } : {}), ...(s.notes.length ? { notes: s.notes } : {}),
      ...(s.also?.length ? { also: uniq(s.also.filter((a) => plainWords(a.claim.says) !== plainWords(c.says)), (a) => plainWords(a.claim.says)).map((a) => ({ says: a.claim.says, ...(a.tells?.when ? { when: a.tells.when } : {}), ...(a.count ? { count: a.count } : {}) })) } : {}) };
    if (f.also && !f.also.length) delete f.also;
    if (s.stands === "not followed" && s.count) {
      const held = { label: s.practice ? `${s.practice.from}, as “${title(q!.source)}” says` : `Yes, as “${title(q!.source)}” says`, gives: f.gives };
      f.ask = { says: askOf(s, title), choices: s.practice ? [{ label: `${s.practice.to}, as people do`, gives: givesOf({ ...c, says: said(c.says, s.practice, c.when!, o.sheet), when: s.practice.when }, number, o.sheet, undefined) }, held] : [held, { label: "No, do as people do", gives: {} }] };
    }
    if (c.held && s.count) f.ask = { says: askOf(s, title), choices: [{ label: "Yes, go by it", gives: f.gives }, { label: "No", gives: {} }] };
    if (s.other) { const b = s.other.written[0]!; f.ask = { says: `Two documents say different things. ${cap(title(q!.source))}: “${cut(q!.words, 160)}” ${cap(title(b.source))}: “${cut(b.words, 160)}” Which holds?`, choices: [{ label: cut(c.says, 120), gives: f.gives }, { label: cut(s.other.says, 120), gives: givesOf(s.other, number, o.sheet, { file: title(b.source), at: b.at, quote: cut(b.words, 400) }) }] }; }
    out.push(f);
  }
  for (const [i, s] of all.entries()) if (s.after?.length) out[i]!.after = s.after.flatMap((x) => { const id = ids.get(x.by); return id ? [{ id, says: x.by.claim.says, kept: x.kept, of: x.of }] : []; });
  // Left out by a person, or kept, and not found this time: it stays, so that a decision never vanishes.
  return [...out, ...left.filter((f) => f.decided)];
}
const numberIn = (g: Found["gives"] | undefined): number => Number(/-(\d+)$/.exec(g?.rule?.id ?? "")?.[1] ?? 0);
/** The highest number any rule of these has. */
export const highest = (l: { gives?: Found["gives"] }[]): number => l.reduce((m, x) => Math.max(m, numberIn(x.gives)), 0);
/** What was offered and is no finding, as a page shows it: with its cases, and what it would give the agent if a person takes it in all the same. */
export function untakenOf(all: { claim: Claim; why: string; by: Untaken["by"] }[], o: { sheet: Sheet; title: string; cases: Case[]; had: Untaken[]; above: number }): Untaken[] {
  const left = [...o.had], taken = new Set<string>(), out: Untaken[] = []; let n = Math.max(o.above, highest(o.had));
  for (const { claim: c, why, by } of all) {
    const at = left.findIndex((u) => plainWords(u.says) === plainWords(c.says)), old = at < 0 ? undefined : left.splice(at, 1)[0]; let id = old?.id;
    if (!id) { const base = `untaken-${slug(c.says)}`.slice(0, 48).replace(/-+$/, ""); id = base; for (let i = 2; taken.has(id) || o.had.some((u) => u.id === id); i++) id = `${base}-${i}`; } taken.add(id);
    // With no condition that can be read it is told as a sentence: as a rule it would hold always, which nobody said.
    const decides = c.kind === "rule" || c.kind === "person", rule = decides && !!c.when, kind = decides && !rule ? "manner" : c.kind, t = c.then && c.when ? count(c.when, c.then, o.cases, o.sheet) : undefined, lines = (l: Case[]) => l.flatMap((x) => lineOf(c.then!, x) ?? []).slice(0, 60);
    out.push({ says: c.says, ...(c.when ? { when: tidy(c.when) } : {}), why, by, id, kind, done: t ? lines(t.yes) : [], otherwise: t ? lines(t.no) : [], ...(t && t.yes.length + t.no.length ? { count: { kept: t.yes.length, of: t.yes.length + t.no.length } } : {}), gives: givesOf({ ...c, kind }, rule ? old?.gives?.rule?.id ?? `${letters(o.title)}-${String(++n).padStart(2, "0")}` : "", o.sheet, undefined) });
  }
  return [...out, ...left.filter((u) => u.decided)];
}
const plainWords = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function same(f: Found, s: Stood): boolean {
  if (plainWords(f.says) === plainWords(s.claim.says)) return true; if (f.gives.answer && s.claim.answer) return plainWords(f.gives.answer.ask) === plainWords(s.claim.answer.ask);
  const quote = f.written.some((a) => s.written.some((b) => a.source === b.source && a.at === b.at && plainWords(a.words) === plainWords(b.words))), then = JSON.stringify(f.tells?.then) === JSON.stringify(s.tells?.then), facts = names(f.tells?.when ?? "").sort().join() === names(s.tells?.when ?? "").sort().join();
  return quote ? then && facts : !f.written.length && !s.written.length && !!f.tells && !!s.tells && then && facts;
}
const idOf = (c: Claim, s: Stood) => (c.kind === "job" ? "job" : !s.written.length && s.tells ? slug(`seen ${[s.tells.then.end ?? s.tells.then.step].flat().join(" ")} ${names(s.tells.when ?? "").join(" ")}`).slice(0, 48).replace(/-+$/, "") : keyOfClaim(c)) || c.kind;
/** "Within 14 days" with the number people go by in its place. */
function said(says: string, p: NonNullable<Stood["practice"]>, when: string, sheet: Sheet): string {
  const [a] = p.from.split(" "), [b] = p.to.split(" "), out = says.replace(new RegExp(`(?<![\\d.,])${Number(a).toLocaleString("en-GB").replace(/[.,]/g, "[.,]?")}(?![\\d]|[.,]\\d)`), Number(b).toLocaleString("en-GB")); if (out !== says) return out;
  const t = turns(when, sheet)[0]; return `${says.replace(/[.\s]+$/, "")} (${t ? sheet.facts[t.fact]?.about.toLowerCase() : "the limit"}: ${p.to}).`;
}
function givesOf(c: Claim, id: string, sheet: Sheet, from: Rule["from"]): Found["gives"] {
  switch (c.kind) {
    case "rule": case "person": return { rule: ruleOf(c, id, sheet, from) };
    case "answer": return c.answer ? { base: "answers.md", answer: c.answer } : {};
    case "never": return { patch: { rules: { never: [c.says] } } };
    case "platform": return c.platform ? { patch: { platforms: { [c.platform]: { as: "service" } } } } : {};
    case "job": return { patch: { job: c.says } };
    default: return {};
  }
}

/** Marks in a customer's own words, so that a test can be played: nobody's name, plainly invented. */
const NAMES = ["Alma Reyes", "Tobin Vale", "Ines Marlow", "Casper Lind"], INSTEAD: Record<string, string> = { phone: "a number I gave you", email: "my email", card: "my card", account: "my account", address: "my address", "id number": "a number I gave you", "date of birth": "my date of birth", health: "a health matter" };
const played = (s: string) => s.replace(/\[(person|staff|address|phone|email|card|account|id number|date of birth|health)(?: (\d+))?\]/g, (_, k: string, n?: string) => (k === "person" ? NAMES[(Number(n ?? 1) - 1) % NAMES.length]! : k === "staff" ? "your colleague" : INSTEAD[k]!));
/** One clear call for each way things end, as a test: what the customer said, and what must come of it. */
export function testsOf(r: { cases: Case[]; sheet: Sheet; sources: Source[] }, texts: Map<string, Opened>, most = 8): Found[] {
  const out: Found[] = [], had = new Set<string>();
  for (const c of [...r.cases].filter((c) => !c.aside && c.endAt).sort((a, b) => Object.keys(b.facts).length - Object.keys(a.facts).length)) {
    const key = `${c.wanted} ${c.end}`; if (had.has(key) || out.length >= most) continue; const lines = texts.get(c.source)?.lines.filter((l) => l.kind === "turn" && l.who === "customer" && l.words.split(/\s+/).length > 3) ?? []; if (!lines.length) continue; had.add(key);
    const facts = Object.entries(c.facts).slice(0, 4).map(([k, v]) => { const x = asFact(r.sheet.facts[k]!, v); return x === false ? undefined : x === true ? k.replace(/_/g, " ") : `${k.replace(/_/g, " ")} ${shown(x)}`; }).filter(Boolean), ends = r.sheet.ends.find((e) => e.id === c.end)?.says ?? c.end.replace(/_/g, " "), name = cut(cap([(r.sheet.wanted.find((w) => w.id === c.wanted)?.says ?? c.wanted).replace(/_/g, " "), ...facts].join(", ")), 110);
    const test: Test = { name, say: lines.slice(0, 4).map((l) => played(cut(l.words, 600))), then: UP.test(`${c.end} ${ends}`) ? [{ asks: true }] : [{ asks: false }, { answer: figure(c) ?? words(`${ends} ${c.wanted}`) }] };
    out.push({ id: `test-${slug(key).slice(0, 40)}`, kind: "test", says: `${name}: ${lead(ends.replace(/[.\s]+$/, ""))}.`, written: [], done: [c.endAt!], otherwise: [], stands: "agreed", gives: { test } });
  }
  return out;
}
/** A number staff said when they settled it is the surest thing to look for in an answer. */
const figure = (c: Case) => /[£$€]\s?\d[\d,.]*\d|\b\d+ (?:working )?(?:days|weeks)\b/.exec(c.endAt!.words)?.[0];
const words = (s: string) => /\b(refund|credit|book|cancel|replac|approv|arrang)/i.exec(s)?.[1]!.toLowerCase() ?? matterOf(s) ?? s.split(" ").at(-1)!.toLowerCase().replace(/_/g, " ");

/** What the files never settle and an agent will need. */
export function openOf(r: { found: Found[]; sources: Source[]; sheet?: Sheet | undefined }, texts: Map<string, Opened>, more: { says: string; why: string; choices: string[] }[] = []): Open[] {
  const out: Open[] = [], put = (id: string, says: string, why: string, choices?: string[]) => { if (!out.some((o) => o.id === id)) out.push({ id, says, why, ...(choices?.length ? { choices } : {}) }); };
  const groups = uniq(r.found.flatMap((f) => { const t = f.gives.rule?.then; return t?.do === "ask" && typeof t.who === "object" && "group" in t.who ? [t.who.group] : []; }));
  for (const g of groups.slice(0, 3)) put(`who-${slug(g)}`, `Who ${/(?:[^s]s|people|staff)$/i.test(g) ? "are" : "is"} the ${g} it asks?`, "A rule waits for their yes. No names or channel are given.");
  for (const { lines } of texts.values()) for (const l of lines) if (l.kind !== "turn") for (const m of l.words.matchAll(/\b(?:in|on|from|into|using) (?:the|our) ((?:[a-z-]+ )?(?:tracker|system|portal|database|register|tool|spreadsheet|dashboard|log|diary))\b/g)) if (out.length < 6) put(`which-${slug(m[1]!)}`, `Which product is “the ${m[1]!.trim()}”?`, `It is spoken of (${l.at}) and never named. The agent can work only in what it can reach.`);
  const pays = r.found.some((f) => f.gives.rule?.on === "money"); if (pays) put("alone", "May the agent pay money by itself where the rules allow it?", "The files say what staff may do. They do not say whether an agent counts as one.", ["No, a person agrees each one", "Yes, within the rules"]);
  const kinds = new Set(r.sources.filter((s) => s.speakers).map((s) => s.kind)); put("where", "Where will people reach it?", kinds.size === 1 && kinds.has("call") ? "All the conversations brought are phone calls." : "The files do not say.", ["Phone", "Chat on the website", "Email", "All three"]);
  for (const m of more) put(slug(m.says).slice(0, 48).replace(/-+$/, ""), m.says, m.why, m.choices.slice(0, 4));
  return out.slice(0, 8);
}

// ---- an agent of it
/** With what a person took in although it was no finding, unless they decided on a finding that says the same. */
export function keptOf(r: Reading): Found[] {
  const said = new Set(r.found.filter((f) => f.decided).map((f) => plainWords(f.says)));
  return [...r.found.filter((f) => f.decided && f.decided.is !== "left out"), ...(r.untaken ?? []).flatMap((u): Found[] => (u.id && u.decided?.is === "kept" && !said.has(plainWords(u.says)) ? [{ id: u.id, kind: u.kind ?? "manner", says: u.says, written: [], done: u.done ?? [], otherwise: u.otherwise ?? [], stands: "unwritten", gives: u.gives ?? {}, ...(u.count ? { count: u.count } : {}), decided: { by: "person", is: "kept" } }] : []))];
}
/** The book of the rules a person kept. A condition the agent has no way to look up stays in words, and a second reader holds to it. */
export function bookOf(r: Reading, name: string, known: Parameters<typeof check>[1]): { book: RuleBook; loose: string[] } | undefined {
  const kept = keptOf(r).filter((f) => f.gives.rule), sheet = r.sheet; if (!kept.length || !sheet) return undefined;
  // Where a person kept both, what comes first is taken out of the other, so that one case is never told two things.
  const rules = uniq(kept.map((f): Rule => {
    const x = f.gives.rule!, first = (f.after ?? []).flatMap((a) => { const w = kept.find((k) => k.id === a.id)?.gives.rule; return w?.when ? [w] : []; }); if (!x.when || !first.length) return x;
    return { ...x, when: tidy(`(${x.when}) and ${first.map((w) => `not (${w.when})`).join(" and ")}`), says: `${x.says.replace(/[.\s]+$/, "")}, unless another rule comes first: ${first.map((w) => w.says).join(" ")}` };
  }), (x) => x.id), all = factsOf(sheet), facts: Record<string, Fact> = {}; for (const x of rules) for (const n of names(x.when ?? "")) if (all[n]) facts[n] = all[n]!;
  const groups = uniq(rules.flatMap((x) => (x.then.do === "ask" && typeof x.then.who === "object" && "group" in x.then.who ? [x.then.who.group] : []))), money = Object.values(facts).find((f) => f.type === "money")?.currency;
  const make = (rs: Rule[]): RuleBook => { const used = new Set(rs.flatMap((x) => names(x.when ?? ""))), f = Object.fromEntries(Object.entries(facts).filter(([k]) => used.has(k))); return { patchbay: 1, name, title: r.title, about: `Read from the files brought for ${r.title}, and kept by a person.`, ...(money ? { currency: money } : {}), ...(Object.keys(f).length ? { facts: f } : {}), ...(groups.length ? { groups: Object.fromEntries(groups.map((g) => [g, { about: `Whoever acts as ${g}. Name them here.` }])) } : {}), rules: rs }; };
  const loose: string[] = [], inWords = (x: Rule): Rule => { const { when: _, tests: __, ...rest } = x; loose.push(x.id); return { ...rest, held: "read" }; };
  const bad = new Set(check([make(rules)], known).findings.filter((f) => f.level === "stop" || f.kind === "unknown").flatMap((f) => f.rules?.length ? f.rules : f.at?.[0] === "rules" ? [f.at[1]!] : f.at?.[0] === "facts" ? rules.filter((x) => names(x.when ?? "").includes(f.at[1]!)).map((x) => x.id) : []));
  return { book: make(rules.map((x) => (x.when && names(x.when).some((n) => !all[n]?.at && !all[n]?.read) && (bad.has(x.id) || !known.calls?.some((c) => names(x.when!).every((n) => c.fields?.[n]))) ? inWords(x) : x))), loose };
}
export function writeBook(root: string, book: RuleBook): string {
  const text = stringify(book, { lineWidth: 0 }), { faults } = readBook(text, book.name); if (faults.length) throw new Error(`the rule book would not hold: ${faults[0]!.says}`);
  mkdirSync(join(root, "rules"), { recursive: true }); save(bookPath(root, book.name), text); return book.name;
}
/** The answers a person kept, as a base that gives them word for word. */
export function writeBase(root: string, r: Reading, name: string): string | undefined {
  const kept = uniq(keptOf(r).flatMap((f) => (f.gives.answer ? [f.gives.answer] : [])), (a) => plainWords(a.ask)); if (!kept.length) return undefined;
  const dir = join(root, "knowledge", name); mkdirSync(dir, { recursive: true });
  save(join(dir, "answers.md"), `# ${r.title}\n\n${kept.map((a) => `## ${a.ask.replace(/\s+/g, " ").trim()}\n\n${a.says.trim()}\n`).join("\n")}`);
  save(join(dir, "base.yaml"), stringify({ patchbay: 1, name, title: `${r.title}: answers`, about: `Questions people ask about ${lead(r.title)}, with the answers staff give.`, sources: [{ id: "answers", from: "answers", path: "answers.md" }], tests: kept.slice(0, 5).map((a) => ({ ask: a.ask, finds: [cut(a.says, 60).replace(/…$/, "").trim()] })) }, { lineWidth: 0 }));
  return name;
}
export const freeName = (root: string, base: string, taken: (n: string) => boolean): string => { let n = base; for (let i = 2; taken(n) || existsSync(join(root, "agents", n)) || existsSync(bookPath(root, n)) || existsSync(join(root, "knowledge", n)); i++) n = `${base}-${i}`; return n; };
