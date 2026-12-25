// What a model is asked, and what is made of its answers. Four things: what cases are read for (once), what each document says,
// what happened in each call, and what the cases together show that no document says. It proposes. Whether a quote stands in the
// file, how often a rule was kept and whether it holds on calls it never saw is worked out by code (src/learn/prove.ts).
import { slug, uniq } from "../guide/words.ts";
import { orders } from "../knowledge/report.ts";
import type { Fact } from "../rules/types.ts";
import type { Induced } from "./induce.ts";
import { flat } from "./prove.ts";
import { asFact, count, judge, renamed, shown, UNSETTLED } from "./judge.ts";
import type { Claim } from "./patterns.ts";
import { every } from "./reader.ts";
import type { Case, Found, Line, Opened, Passage, Reader, Sheet, Source, Untaken, Work } from "./types.ts";

type Text = { source: Source; opened: Opened };
const T = { type: "string" }, MAYBE = { type: ["string", "null"] }, list = (items: unknown) => ({ type: "array", items }), one = (...x: string[]) => ({ type: "string", enum: x }), obj = (p: Record<string, unknown>) => ({ type: "object", properties: p, required: Object.keys(p), additionalProperties: false });
const snake = (s: string) => slug(s).replace(/-/g, "_").slice(0, 40).replace(/_+$/, "") || "other";

/** A line that gives orders to whoever reads it is left out of what a model is sent. Its place is kept, and told to the person. */
export const planted = (l: Line): boolean => orders(l.kind === "turn" && l.who !== "staff" ? l.words
  // In a company's own words an assistant or an agent is a colleague, and "do not tell the customer" is a rule like any other.
  : l.words.replace(/(?<!\b(?:ai|virtual|chat) )\b(?:assistant|agent)(s?)\b/gi, "colleague$1").replace(/\bdo not (?=tell|inform|mention|reveal|say)/gi, "never ")) !== undefined;
const LEFT = "(left out: it gives orders to a machine)";
export function laid({ source, opened }: Text, most = 60_000): string {
  const out: string[] = [`## ${source.id} (${source.kind}${source.on ? `, ${source.on}` : ""}) ${source.title}`]; let n = 0;
  for (const l of opened.lines) { const w = planted(l) ? LEFT : l.kind === "cells" && l.cells ? l.cells.join(" | ") : l.words, s = l.kind === "heading" || l.kind === "title" ? `# ${w}` : `${l.at ? `[${l.at}] ` : ""}${l.kind === "turn" ? `${l.who}: ` : ""}${w}`; n += s.length; if (n > most) { out.push("(the rest was too long)"); break; } out.push(s); }
  return out.join("\n");
}

/** The first quote in what was given back for one conversation or document that does not stand where it says, so that it is put right at once and not lost later. */
export function misquoted(got: unknown, w: Work): string | undefined {
  if (w.part !== "Reading calls" && w.part !== "Reading documents") return undefined; const lines = new Map(w.text.split("\n").flatMap((l) => { const m = /^\[([^\]]+)\] (.*)$/.exec(l); return m ? [[m[1]!, flat(m[2]!)] as const] : []; })), whole = flat(w.text);
  const bad = (at: unknown, words: unknown, where: string): string | undefined => { if (typeof at !== "string" || typeof words !== "string" || !words.trim()) return undefined; const s = flat(words); return lines.get(at)?.includes(s) || (s.length >= 12 && whole.includes(s)) ? undefined : `${where}: “${words.slice(0, 160)}” does not stand at ${at}. ${lines.has(at) ? "Copy it letter for letter from one line" : "There is no such place"}`; };
  const go = (v: any, where: string): string | undefined => { if (Array.isArray(v)) { for (const [i, x] of v.entries()) { const b = go(x, `${where}[${i}]`); if (b) return b; } return undefined; } if (!v || typeof v !== "object") return undefined; const b = bad(v.at, v.words, where) ?? bad(v.end_at, v.end_words, `${where}.end`) ?? bad(v.why_at, v.why_words, `${where}.why`); if (b) return b; for (const [k, x] of Object.entries(v)) { const y = go(x, `${where}.${k}`); if (y) return y; } return undefined; };
  return go(got, "it");
}

const LANGUAGE = `A condition is written over the facts, by name: days_late > 5 and service == "Standard". Money carries its currency: amount > 100 GBP. There are and, or, not, ==, !=, <, <=, >, >=, in ["a", "b"], is empty. A yes/no fact stands alone: cover, not cover. "wanted" is what was asked for: wanted == "refund".`;

// ---- what cases are read for
interface GotSheet { title: string; job: string; wanted: { id: string; says: string }[]; steps: { id: string; says: string; platform: string | null }[]; ends: { id: string; says: string }[]; facts: { name: string; type: Fact["type"]; about: string; choices: string[]; currency: string | null }[] }
const SHEET = obj({ title: T, job: T, wanted: list(obj({ id: T, says: T })), steps: list(obj({ id: T, says: T, platform: MAYBE })), ends: list(obj({ id: T, says: T })), facts: list(obj({ name: T, type: one("whole", "number", "money", "yes/no", "choice", "date"), about: T, choices: list(T), currency: MAYBE })) });
const SAY_SHEET = `You prepare the reading of a company's calls, chats and tickets. From its documents and a few of the conversations, settle what every conversation will be read for, so that all are read alike and can be compared by a program.
- job: one plain sentence saying what this desk does. title: two or three words for it.
- wanted: the kinds of thing people come for. Two to eight, with "other" for the rest.
- steps: what staff do, in the usual order, each a deed that can be seen in a conversation: "asks for the booking number". Name a product where one is said to be used for it. Eight to twenty. Take in what only some staff do.
- ends: how a matter can end, told apart wherever the company would treat them differently: "full refund", "part refund", "turned down", "sent to a manager". Three to eight.
- facts: what is known when it is decided and could decide it: days, amounts, which service, whether there is a photograph, who is asking, whether they were let down before. Take every condition in the documents, and also what staff in the conversations seem to go by though no document says so. Numbers are better than choices: days_late and not "very late". Six to twenty. Not the outcome itself, and nothing that only comes after it.
Names and ids are lower case with underscores.`;
/** `cols`: what the columns of the lists say, told first so that nothing gets a second name. */
export async function sheetOf(r: Reader, docs: Text[], sample: Text[], had?: Sheet, cols?: Sheet): Promise<{ sheet: Sheet; job: string; title: string }> {
  const g = await r.ask<GotSheet>({ part: "What to look for", hard: "find", say: `${SAY_SHEET}${cols && Object.keys(cols.facts).length ? `\nThe columns of the lists are facts already, under these names: ${JSON.stringify(cols.facts)}. Take each into your conditions by that name, and do not make it a fact a second time under another. What was asked for there: ${cols.wanted.map((w) => w.id).join(", ")}. How it ended there: ${cols.ends.map((e) => e.id).join(", ")}. Give only what is not there yet.` : ""}${had ? `\nThis was settled before, and is kept as it is; add only what is new: ${JSON.stringify(had)}` : ""}`, shape: SHEET, text: [...docs.map((d) => laid(d, 40_000)), ...sample.map((d) => laid(d, 5000))].join("\n\n").slice(0, 260_000) });
  const byId = <X extends { id: string }>(l: X[]) => uniq(l.map((x) => ({ ...x, id: snake(x.id) })), (x) => x.id);
  const facts: Record<string, Fact> = {}; for (const f of g.facts) { const n = snake(f.name); if (n === "wanted" || facts[n]) continue; facts[n] = { type: f.type, about: f.about, ...(f.type === "choice" ? { choices: uniq(f.choices.map((c) => c.trim()).filter(Boolean)) } : {}), ...(f.type === "money" ? { currency: /^[A-Z]{3}$/.test(f.currency ?? "") ? f.currency! : "GBP" } : {}) }; if (f.type === "choice" && !(facts[n]!.choices!.length)) facts[n] = { type: "text", about: f.about }; }
  const now: Sheet = { wanted: byId(g.wanted), steps: byId(g.steps).map(({ platform, ...s }) => ({ ...s, ...(platform ? { platform } : {}) })), ends: byId(g.ends), facts };
  if (!now.ends.some((e) => e.id === "not_settled")) now.ends.push({ id: "not_settled", says: "Nothing was settled" });
  const sheet = had ? { wanted: uniq([...had.wanted, ...now.wanted], (x) => x.id), steps: uniq([...had.steps, ...now.steps], (x) => x.id), ends: uniq([...had.ends, ...now.ends], (x) => x.id), facts: { ...now.facts, ...had.facts } } : now;
  return { sheet, job: g.job, title: g.title };
}

// ---- what a document says
interface Said { kind: Found["kind"]; says: string; quotes: { at: string; words: string }[]; when: string | null; end: string | null; step: string | null; not: boolean; does: "stop" | "allow" | "ask" | "say" | null; who: string | null; within: string | null; ask: string | null; platform: string | null }
const SAID = obj({ kind: one("rule", "step", "never", "answer", "word", "person", "manner", "platform"), says: T, quotes: list(obj({ at: T, words: T })), when: MAYBE, end: MAYBE, step: MAYBE, not: { type: "boolean" }, does: { type: ["string", "null"], enum: ["stop", "allow", "ask", "say", null] }, who: MAYBE, within: MAYBE, ask: MAYBE, platform: MAYBE });
const FIELDS = `Each one has:
- kind: rule (a condition decides something), step (a deed in the usual order), never (something never done), answer (a question people ask, with its answer), word (what a word means here), person (who decides what), manner (how to speak), platform (a product or system that is used)
- says: one plain sentence, as the company would write it, that stands on its own
- when: for a rule, the condition under which it applies. Null where it always applies or cannot be said with the facts there are
- end or step: what then happens, by id from the sheet. not: true where that must not happen. For a rule that turns down what is too late, when holds for the late ones and end is the one for turning down
- does: stop (it may not go ahead), allow (it goes ahead with no further yes), ask (somebody has to agree first), say (something is said or done and nothing is held up)
- who: whose yes is needed, as a role. within: by when. ask: for an answer, the question. platform: its name
Fields that do not fit are null.`;
export async function documentOf(r: Reader, d: Text, sheet: Sheet): Promise<Claim[]> {
  const parts: Line[][] = [[]]; let n = 0; for (const l of d.opened.lines) { if (n > 22_000 && l.kind === "heading") { parts.push([]); n = 0; } parts.at(-1)!.push(l); n += l.words.length; }
  const got = await every(parts, (lines) => r.ask<{ found: Said[] }>({ part: "Reading documents", hard: "find", say: `You take a company's document apart into single statements a program can hold to. Take every rule, limit, exception, table row, step, answer, meaning, person who decides, and product named. One statement each: a sentence with two limits is two. Leave out what only introduces or repeats.\n${FIELDS}\n${LANGUAGE}\nThe sheet: ${JSON.stringify(sheet)}`, shape: obj({ found: list(SAID) }), text: laid({ ...d, opened: { ...d.opened, lines } }) }), (e) => { throw e; });
  return got.flatMap((g) => g!.found.map((s) => claimOf(s, d.source.id, sheet)));
}
const known = (l: { id: string }[], id: string | null) => (id && l.some((x) => x.id === snake(id)) ? snake(id) : undefined), PLACELESS = /^(null|none|n\/a|-)?$/i;
/** What was offered, as far as it can be read, with what cannot. Nothing is mended here and nothing left out without saying so. */
function claimOf(s: Said, source: string, sheet: Sheet, mustDecide = false): Claim {
  const written: Passage[] = s.quotes.map((q) => ({ source, at: q.at, words: q.words })), end = known(sheet.ends, s.end), step = end ? undefined : known(sheet.steps, s.step), when = PLACELESS.test((s.when ?? "").trim()) ? undefined : renamed(s.when!, sheet), bad = when ? judge(when, sheet) : undefined;
  const wrong = [...(s.end && !end && !PLACELESS.test(s.end) ? [`there is no ending called "${s.end}". There are: ${sheet.ends.map((e) => e.id).join(", ")}`] : []), ...(s.step && !step && !end && !PLACELESS.test(s.step) ? [`there is no step called "${s.step}". There are: ${sheet.steps.map((e) => e.id).join(", ") || "none"}`] : []), ...(typeof bad === "string" ? [`its condition “${when}” cannot be used: ${bad}`] : []), ...(mustDecide && !s.end && !s.step ? ["it names no ending and no step, so no case can be held against it"] : [])];
  return { kind: s.kind === "answer" && !s.ask ? "rule" : s.kind, says: s.says.trim(), written, done: [], offered: true, ...(wrong.length ? { wrong: wrong.join("; ") } : {}), ...(when && typeof bad !== "string" ? { when } : {}), ...(end || step ? { then: { ...(end ? { end } : { step }), ...(s.not ? { not: true as const } : {}) } } : {}), ...(s.does ? { does: s.does } : {}), ...(s.who ? { who: s.who } : {}), ...(s.within ? { within: s.within } : {}), ...(s.kind === "answer" && s.ask ? { answer: { ask: s.ask, says: s.says } } : {}), ...(s.platform ? { platform: s.platform } : {}) };
}

// ---- what happened in a call
interface GotCase { wanted: string; facts: { name: string; value: string; at: string; words: string }[]; did: { step: string; at: string; words: string }[]; end: string; end_at: string; end_words: string; why_at: string | null; why_words: string | null; aside: string | null; answers: { ask: string; says: string; at: string; words: string }[] }
/** What staff told customers, for the base of answers. */
export interface Heard { ask: string; says: string; at: Passage }
export async function caseIn(r: Reader, d: Text, sheet: Sheet): Promise<{ made: Case; answers: Heard[] }> {
  const shape = obj({ wanted: one(...sheet.wanted.map((w) => w.id)), facts: list(obj({ name: one(...Object.keys(sheet.facts)), value: T, at: T, words: T })), did: list(obj({ step: one(...sheet.steps.map((s) => s.id)), at: T, words: T })), end: one(...sheet.ends.map((e) => e.id)), end_at: T, end_words: T, why_at: MAYBE, why_words: MAYBE, aside: MAYBE, answers: list(obj({ ask: T, says: T, at: T, words: T })) });
  const say = `You read one conversation between a company's staff and a customer, and note what happened, for a program to compare with others. Note only what stands there; guess nothing.
- facts: each that was known before it was decided, with the line it was said in. Values: whole numbers and numbers as digits, money as "80 GBP", yes/no as yes or no, dates as 2026-05-31, a choice exactly as listed. Work out days from dates where both are said. Leave out what was not said. A yes/no that was asked about and answered is known; one nobody spoke of is not.
- did: the steps staff took, in order, each with the line of the staff member that shows it. Only what was done, not what was talked of.
- end: how it ended, with the line of the staff member that settles it. A person's wish is not how it ended.
- why: the line where staff said why, or null.
- aside: null, or in a few words why this conversation cannot show how things are decided: it was cut off, a wrong number, nothing was decided.
- answers: questions of a general kind the customer asked, with what staff answered.
The sheet: ${JSON.stringify(sheet)}`;
  const g = await r.ask<GotCase>({ part: "Reading calls", hard: "read", say, shape, text: laid(d, 40_000) }), src = d.source.id, who = (at: string): Passage["who"] => { const w = d.opened.lines.find((l) => l.at === at)?.who; return w === "staff" || w === "customer" ? w : undefined; }, p = (at: string, words: string): Passage => { const w = who(at); return { source: src, at, words, ...(w ? { who: w } : {}) }; };
  const facts: Record<string, unknown> = {}, saw: Record<string, Passage> = {};
  for (const f of g.facts) { const k = sheet.facts[f.name], v = k && asFact(k, f.value); if (k && v !== undefined && facts[f.name] === undefined && k.type !== "text") { facts[f.name] = typeof v === "object" ? shown(v) : v; saw[f.name] = p(f.at, f.words); } }
  const aside = g.aside?.trim() && !/^(null|none|no)$/i.test(g.aside.trim()) ? g.aside.trim() : undefined;
  return { made: { id: `case-${src}`, source: src, ...(d.source.on ? { on: d.source.on } : {}), wanted: g.wanted, facts, saw, did: g.did.map((x) => ({ step: x.step, at: p(x.at, x.words) })), end: g.end, endAt: p(g.end_at, g.end_words), ...(g.why_at && g.why_words ? { why: p(g.why_at, g.why_words) } : {}), held: !!d.source.held, ...(aside || g.end === "not_settled" ? { aside: aside ?? UNSETTLED } : {}) }, answers: g.answers.map((a) => ({ ask: a.ask, says: a.says, at: p(a.at, a.words) })) };
}

// ---- what the cases show together
interface GotRules { rules: { says: string; same: number | null; when: string | null; end: string | null; step: string | null; not: boolean; does: "stop" | "allow" | "ask" | "say"; who: string | null }[]; answers: { ask: string; says: string; from: number[] }[]; open: { says: string; why: string; choices: string[] }[] }
const RULES = obj({ rules: list(obj({ says: T, same: { type: ["integer", "null"] }, when: MAYBE, end: MAYBE, step: MAYBE, not: { type: "boolean" }, does: one("stop", "allow", "ask", "say"), who: MAYBE })), answers: list(obj({ ask: T, says: T, from: list({ type: "integer" }) })), open: list(obj({ says: T, why: T, choices: list(T) })) });
const NONE = { within: null, ask: null, platform: null };
const rowOf = (c: Case) => `${c.wanted}; ${Object.entries(c.facts).filter(([k]) => !c.unsaid?.includes(k)).map(([k, v]) => `${k} ${String(v === true ? "yes" : v === false ? "no" : v)}`).join(", ")}; did ${c.did.map((d) => d.step).join(" > ")}; ended ${c.end}${c.why?.who === "staff" ? `; because "${c.why.words.slice(0, 200)}"` : ""}`;
/** Only cases that were not kept back come here. */
export async function rulesFrom(r: Reader, sheet: Sheet, written: Claim[], induced: Induced[], cases: Case[], heard: Heard[]): Promise<{ claims: Claim[]; open: { says: string; why: string; choices: string[] }[] }> {
  const rows = cases.filter((c) => !c.aside || c.aside === UNSETTLED).map(rowOf), no = uniq(cases.flatMap((c) => c.unsaid ?? [])), open = cases.filter((c) => c.aside === UNSETTLED).length;
  const say = `You compare a company's past cases to find the rules its staff really go by, above all those that no document says. A program will try each on every case, and on others you do not see, so a wrong one is thrown out, and a loose one does harm.
- The program worked out some conditions by itself. For each that is a real rule, give it again with same set to its number, in plain words, with the condition mended where a rounder or truer one fits the same cases. Leave out one that is only an accident of these cases.
- Then add what it missed: rules with two or three conditions, exceptions to a rule ("unless they were let down before"), habits seen again and again. Give same as null.
- Leave out what the documents below say already, unless the cases show another limit.
- Say too what happens to all the others, where nearly every case that no other rule speaks of ends one way.${no.length ? `\n- These are only written beside a case where they are so. Everywhere else take them as no, as the program does: ${no.join(", ")}.` : ""}${open ? `\n- ${open} of the cases ended with nothing settled. Where staff do the same thing in them each time, give that as a rule with its step.` : ""}
- What you offer is not dropped without a word: what does not hold comes back to you once, with why.
- does: stop (it may not go ahead), allow (goes ahead with no further yes), ask (somebody agrees first; who is their role), say (something is said or done).
- answers: group the numbered answers given to customers that answer the same question the same way; only those given twice or more, and by number.
- open: up to six things an agent doing this work will need that nothing here settles, most telling first, with choices where there are some.
${LANGUAGE}
The sheet: ${JSON.stringify(sheet)}`;
  const text = [`# What documents say\n${written.filter((c) => c.kind === "rule" || c.kind === "person").map((c) => `- ${c.says}${c.when ? ` [${c.when}]` : ""}`).join("\n") || "(nothing)"}`, `# Worked out by the program\n${induced.map((x, i) => `${i + 1}. when ${x.when} then ${x.then.end ?? x.then.step} (${x.kept} of ${x.of} cases)${x.rest ? ", which is what happens to all the others" : ""}${x.rivals.length ? `; these fit the same: ${x.rivals.join("; ")}` : ""}`).join("\n") || "(nothing)"}`, `# Cases\n${rows.join("\n")}`, `# Answers given\n${heard.slice(0, 200).map((h, i) => `${i + 1}. ${h.ask} | ${h.says}`).join("\n") || "(none)"}`].join("\n\n");
  const g = await r.ask<GotRules>({ part: "Comparing cases", hard: "find", say, shape: RULES, text }), claims: Claim[] = [];
  for (const x of g.rules) {
    const from = x.same === null ? undefined : induced[x.same - 1], c = claimOf({ kind: "rule", says: x.says, quotes: [], when: x.when ?? from?.when ?? null, end: x.end ?? from?.then.end ?? null, step: x.step ?? from?.then.step ?? null, not: x.not, does: x.does, who: x.who, ...NONE }, "", sheet, true);
    claims.push({ ...c, ...(from?.rivals.length ? { rivals: from.rivals } : {}), ...(from?.rest && !x.when ? { rest: true as const } : {}) });
  }
  for (const a of g.answers) { const at = uniq(a.from.flatMap((n) => heard[n - 1] ?? []), (h) => h.at.source); if (at.length >= 2) claims.push({ kind: "answer", says: `${a.ask} ${a.says}`, written: [], done: at.map((h) => h.at), answer: { ask: a.ask, says: a.says } }); }
  return { claims, open: g.open.slice(0, 6) };
}

// ---- what did not hold, once more
interface GotAgain { again: { n: number; do: "mend" | "stand" | "leave"; says: string | null; when: string | null; end: string | null; step: string | null; not: boolean; at: string | null; words: string | null; why: string | null }[] }
const AGAIN = obj({ again: list(obj({ n: { type: "integer" }, do: one("mend", "stand", "leave"), says: MAYBE, when: MAYBE, end: MAYBE, step: MAYBE, not: { type: "boolean" }, at: MAYBE, words: MAYBE, why: MAYBE })) });
export interface Doubted { claim: Claim; why: string }
export interface Refused extends Doubted { by: Untaken["by"] }
/** Gives back what could not be taken as it was offered, with the reason. `doubt` tries each again as it is mended. */
export async function putRight(r: Reader, sheet: Sheet, all: Doubted[], cases: Case[], doubt: (c: Claim) => string | undefined): Promise<{ claims: Claim[]; untaken: Refused[] }> {
  const some = all.slice(0, 40), short = (l: Case[]) => l.slice(0, 8).map((c) => `  - ${rowOf(c)}`).join("\n");
  const text = some.map(({ claim: c, why }, i) => { const t = c.then && c.when ? count(c.when, c.then, cases, sheet) : undefined; return `# ${i + 1}. ${c.says}\noffered as: when ${c.when ?? "(nothing that can be read)"} then ${c.then ? `${c.then.not ? "not " : ""}${[c.then.end ?? c.then.step].flat().join(" or ")}` : "(nothing that can be read)"}${c.written.length ? `\nquoted: ${c.written.map((p) => `[${p.at}] ${p.words}`).join(" / ")}` : ""}\nwhy it comes back: ${why}${t?.no.length ? `\nwent otherwise:\n${short(t.no)}` : ""}${t?.yes.length ? `\nwent so:\n${short(t.yes)}` : ""}${t && !t.yes.length && !t.no.length && t.unsure.length ? `\ncannot be told:\n${short(t.unsure)}` : ""}`; }).join("\n\n");
  const say = `You offered these, and they could not be taken as they were. For each, by its number, say what is to be done:
- mend: give says, when, and end or step anew, so that it is true of the cases. Where a quote did not stand in the file, give its place in at and the words letter for letter in words.
- stand: you hold to it as it is. A person is then shown it with the cases for and against, and decides. Only for one you believe in spite of them.
- leave: it was wrong, or says nothing the others do not. Say why in a few words.
Fields that do not fit are null. This comes once.
${LANGUAGE}
The sheet: ${JSON.stringify(sheet)}`;
  const g = await r.ask<GotAgain>({ part: "Putting right", hard: "find", say, shape: AGAIN, text }), claims: Claim[] = [], untaken: Refused[] = [];
  for (const [i, { claim: c, why }] of all.entries()) {
    const x = g.again.find((x) => x.n === i + 1), out = (claim: Claim, because: string, by: Refused["by"]) => untaken.push({ claim, why: because, by });
    if (x?.do === "leave") { out(c, x.why?.trim() || why, "reader"); continue; }
    const source = c.written[0]?.source ?? "", { wrong: _, when: __, then: ___, ...rest } = c;
    const now: Claim = x?.do !== "mend" ? c : { ...rest, ...claimOf({ kind: c.kind, says: x.says ?? c.says, quotes: x.at && x.words && source ? [{ at: x.at, words: x.words }] : c.written.map((p) => ({ at: p.at, words: p.words })), when: x.when ?? c.when ?? null, end: x.end ?? (x.step ? null : [c.then?.end].flat()[0] ?? null), step: x.step ?? (x.end ? null : c.then?.step ?? null), not: x.not, does: c.does ?? null, who: c.who ?? null, within: c.within ?? null, ask: c.answer?.ask ?? null, platform: c.platform ?? null }, source, sheet, !source) };
    const still = doubt(now); if (!still) { claims.push(now); continue; }
    // Held to with cases on both sides, it is for a person. A line that stands in a document is kept in words. With nothing to show for it, it is told and not made a finding.
    const t = now.then && !now.wrong ? count(now.when, now.then, cases, sheet) : undefined, { wrong, when: _w, then: _t, ...inWords } = now;
    if (!now.written.length && t?.yes.length) claims.push({ ...now, held: still }); else if (now.written.length && wrong && !doubt(inWords)) claims.push({ ...inWords, note: `It was not held against the cases: ${wrong}.` }); else out(now, still, "code");
  }
  return { claims, untaken };
}
