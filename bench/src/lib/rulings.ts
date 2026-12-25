// What the page works out about a rule by itself: where a mistake in a condition is, what may be written at the caret, and
// how a book judges one case. The same reading and judging the agent is held to, from src/rules, run here.
import type { Operation } from "../../../src/catalogue/types.ts";
import { ready, type ReadyBook, type ReadyRule } from "../../../src/rules/book.ts";
import { tryOn, type KnownCall } from "../../../src/rules/check.ts";
import { openKeeper } from "../../../src/rules/judge.ts";
import { Kinds, type Fields, type Kind } from "../../../src/rules/kinds.ts";
import { knownCall } from "../../../src/rules/known.ts";
import { dotted, FUNCTIONS, LanguageError, parse, walk, type Node } from "../../../src/rules/language.ts";
import { memory } from "../../../src/rules/memory.ts";
import { fits, readOn, watches, type Place } from "../../../src/rules/place.ts";
import type { Column, Fact, Rule, RuleBook, Ruling } from "../../../src/rules/types.ts";
import { readCell, ready as readyTable, survey, type TableFinding } from "../../../src/rules/tables.ts";

export type { Place };
export interface Mistake { at: number; to: number; says: string; note?: true; fix?: string }

const known = new WeakMap<Operation, KnownCall>(), of = (op: Operation) => { let k = known.get(op); if (!k) known.set(op, k = knownCall(op)); return k; };
/** The fields of the calls a rule watches. Where one is not a call by its full name, nobody can say. */
export function fieldsFor(on: string | string[], ops: (id: string) => Operation | null | undefined): Fields {
  const all = [on].flat().map((o) => { const x = readOn(o); return x.kind === "call" && !x.pattern.includes("*") ? ops(x.pattern) ?? null : null; }), calls = all.length && all.every((o) => o) ? all.map((o) => of(o!)) : null, sure = calls?.every((c) => c.fields) ? calls : null;
  const open = (path: string[], f: Record<string, Kind>) => path.some((_, i) => i > 0 && ((k) => k?.type === "unknown" || k?.open)(f[path.slice(0, i).join(".")]));
  return { field(path) { if (!sure) return "unknown"; const name = path.join("."); for (const c of sure) if (c.fields![name]) return c.fields![name]; return sure.some((c) => open(path, c.fields!)) ? { type: "unknown" } : undefined; }, names: () => sure ? [...new Set(sure.flatMap((c) => Object.keys(c.fields!)))] : [] };
}
export const NOTHING: Fields = { field: () => "unknown", names: () => [] };

const wordy = new WeakMap<RuleBook["words"] & object, Map<string, Node>>();
function wordsOf(b: Pick<RuleBook, "words">): Map<string, Node> {
  if (!b.words) return new Map(); let m = wordy.get(b.words); if (m) return m; wordy.set(b.words, m = new Map()); const names = Object.keys(b.words); for (const [w, s] of Object.entries(b.words)) try { m.set(w.toLowerCase(), parse(s, names)); } catch { /* the book says so itself */ } return m;
}
/** Everything wrong with a condition, each at its own place. Nothing wrong with an empty one: it always holds. */
export function mistakes(source: string, b: RuleBook, fields: Fields, want: "yes/no" | "any" = "yes/no"): Mistake[] {
  if (!source.trim()) return []; let n: Node; try { n = parse(source, Object.keys(b.words ?? {})); } catch (e) { if (e instanceof LanguageError) return [{ at: Math.min(e.at, source.length), to: Math.max(e.at + 1, Math.min(e.to, source.length)), says: e.says }]; throw e; }
  return new Kinds(b, wordsOf(b), fields).check(n, want).map((w) => ({ at: w.at, to: w.to, says: w.says, ...(w.note ? { note: true as const } : {}), ...(w.fix ? { fix: w.fix } : {}) })).toSorted((x, y) => Number(!!x.note) - Number(!!y.note) || x.at - y.at);
}

export interface Offer { id: string; says: string; note?: string; group: string; /** Where the caret goes, back from the end. */ back?: number }
const JOINS: Offer[] = [["and", "both must hold"], ["or", "either will do"]].map(([id, note]) => ({ id: `${id} `, says: id!, note: note!, group: "Then" }));
const how = (id: string, says: string): Offer => ({ id: `${id} `, says: id, note: says, group: "Compare" });
const TESTS: Record<string, Offer[]> = { num: [how(">", "more than"), how("<", "less than"), how(">=", "at least"), how("<=", "at most"), how("==", "is"), how("!=", "is not")], day: [how(">", "after"), how("<", "before"), how(">=", "on or after"), how("<=", "on or before")], text: [how("==", "is"), how("!=", "is not"), how("in [", "one of these"), how("contains", "has it somewhere"), how("starts with", "begins with")], list: [how("contains", "has this in it")], all: [how("is empty", "there is none"), how("is not empty", "there is one")] };
const testsFor = (t: Kind["type"] | undefined) => [...(t === "money" || t === "number" || t === "whole" || t === "span" ? TESTS.num! : t === "date" || t === "moment" ? TESTS.day! : t === "list" ? TESTS.list! : t === "yes/no" ? [] : TESTS.text!), ...TESTS.all!];
const CALLED: Record<string, string> = { text: "text", number: "number", whole: "whole number", money: "money", date: "date", moment: "time", "yes/no": "yes or no", choice: "choice", list: "list", record: "group", unknown: "" };

/** What may stand at the caret, and the piece of the text it would take the place of. */
export function offers(source: string, caret: number, b: RuleBook, fields: Fields): { from: number; to: number; list: Offer[] } {
  const before = source.slice(0, caret), quotes = before.replace(/\\./g, "").split('"').length - 1, facts = b.facts ?? {};
  const typed = quotes % 2 ? /"[^"]*$/.exec(before)?.[0] ?? "" : /[\p{L}_][\p{L}\p{N}_.-]*$/u.exec(before)?.[0] ?? "", rest = before.slice(0, before.length - typed.length), prior = rest.trimEnd(), after = /^[\p{L}\p{N}_.-]*/u.exec(source.slice(caret))![0];
  const kindOf = (name: string): Kind | Fact | undefined => { const f = facts[name] ?? fields.field(name.split(".")); return f && f !== "unknown" ? f : undefined; };
  // A choice is offered where one is wanted: after "status ==", or inside "status in [".
  const asked = /([\p{L}_][\p{L}\p{N}_.-]*)\s*(?:==|!=|(?:not\s+)?in\s*\[(?:[^\]]*,)?)\s*$/u.exec(rest), choices = asked && kindOf(asked[1]!)?.choices, low = typed.toLowerCase().replace(/^"/, "");
  if (choices) return { from: caret - typed.length, to: caret + after.length, list: choices.filter((c) => c.toLowerCase().startsWith(low)).map((c) => ({ id: JSON.stringify(c), says: c, group: "Choices" })) };
  if (quotes % 2) return { from: caret, to: caret, list: [] };
  const valued = !typed && /[\p{L}\p{N}_"\])%]$/u.test(prior) && !/(?:^|[\s(])(?:and|or|not|in|contains|with|like|between|is)$/i.test(prior);
  if (valued) { const name = /([\p{L}_][\p{L}\p{N}_.-]*)$/u.exec(prior)?.[1], compared = /(?:==|!=|<=?|>=?|contains|with|in)\s*(?:\S+|\[[^\]]*\]|"[^"]*")(?:\s+[A-Z]{3})?$/.test(prior) || /empty$/.test(prior) || /\]$/.test(prior); return { from: caret, to: caret, list: compared || !name ? JOINS : kindOf(name)?.type === "yes/no" || b.words && Object.keys(b.words).some((w) => prior.toLowerCase().endsWith(w.toLowerCase())) ? [...JOINS, ...(b.words ? [] : TESTS.all!)] : testsFor(kindOf(name)?.type) }; }
  const list: Offer[] = [], add = (group: string, name: string, note: string, back = 0, put = name) => { if (!low || name.toLowerCase().split(/[._\s]/).some((p, i, a) => a.slice(i).join(".").startsWith(low.replace(/[_\s]/g, "."))) || name.toLowerCase().startsWith(low)) list.push({ id: put, says: name, note, group, ...(back ? { back } : {}) }); };
  for (const [w, s] of Object.entries(b.words ?? {})) add("Words of this book", w, s);
  for (const [n, f] of Object.entries(facts)) add("Facts", n, f.about || CALLED[f.type]!);
  for (const n of fields.names()) if (!facts[n]) add("In the call", n, CALLED[(fields.field(n.split(".")) as Kind | undefined)?.type ?? "unknown"] ?? "");
  add("Always there", "today", "the day it is"); add("Always there", "person.email", "who is asking"); add("Always there", "person.groups", "the groups they are in"); add("Always there", "not", "the other way round", 0, "not ");
  if (low) for (const [n, f] of Object.entries(FUNCTIONS)) add("Worked out", n, f.about, 1, `${n}()`);
  return { from: caret - typed.length, to: caret + after.length, list: low ? list.toSorted((x, y) => Number(!x.says.toLowerCase().startsWith(low)) - Number(!y.says.toLowerCase().startsWith(low))).slice(0, 60) : list.slice(0, 60) };
}

const made = new WeakMap<RuleBook, ReadyBook>();
export const readyOf = (b: RuleBook): ReadyBook => { let r = made.get(b); if (!r) made.set(b, r = ready(b).ready); return r; };
const same = (r: ReadyRule, rule: Rule) => r.rule === rule || r.rule.id === rule.id && r.rule.starts === rule.starts;

/** The facts a condition turns on, words opened out, in the order they are written. */
function factsIn(b: ReadyBook, trees: (Node | undefined)[]): string[] {
  const out = new Set<string>(), been = new Set<string>(), see = (n: Node | undefined): void => { if (n) walk(n, (x) => { if (x.k === "word" && !been.has(x.word)) { been.add(x.word); see(b.words.get(x.word)); } const p = dotted(x)?.join("."); if (p && (b.env.facts[p] || p === "today")) out.add(p); else if (x.k === "name" && x.name === "today") out.add("today"); }); };
  trees.forEach(see); return [...out];
}
export const holdsOn = (r: Pick<Rule, "starts" | "ends">, day: string) => (!r.starts || r.starts <= day) && (!r.ends || r.ends >= day);
/** What must be known to judge a case here: the facts of every rule that watches this place, and the columns of its tables. */
export function needed(b: RuleBook, place: Place, today: string): string[] {
  const r = readyOf(b), on = r.rules.filter((x) => holdsOn(x.rule, today) && x.on.some((o) => watches(o, place))), out = new Set(factsIn(r, on.flatMap((x) => [x.tree, x.rule.then.do === "need" ? undefined : x.alsoTree])));
  for (const x of on) if (x.rule.then.do === "look") for (const c of r.tables.get(x.rule.then.table)?.table.in ?? []) { if (!c.is) out.add(c.name); else try { for (const n of factsIn(r, [parse(c.is)])) out.add(n); } catch { /* said where it is written */ } }
  return [...out].filter((n) => n !== "today");
}
export const factsOf = (b: RuleBook, rule: Rule): string[] => { const r = readyOf(b), x = r.rules.find((y) => same(y, rule)); return x ? factsIn(r, [x.tree]).filter((n) => n !== "today") : []; };

export interface Tried { go: "yes" | "ask" | "stop"; tell?: string; rulings: Ruling[] }
/** The book with nothing to look up: a fact is what is given, or what stands when there is none. */
const asGiven = (b: RuleBook): RuleBook => { let g = plain.get(b); if (!g) plain.set(b, g = { ...b, facts: Object.fromEntries(Object.entries(b.facts ?? {}).map(([k, { read: _, at: __, ...f }]) => [k, f])) }); return g; }, plain = new WeakMap<RuleBook, RuleBook>();
/** One case, judged by the whole book. A fact that is not given is not looked up: its rule says it cannot tell. */
export async function judged(b: RuleBook, place: Place, given: Record<string, unknown>, today: string, email = ""): Promise<Tried> {
  const keeper = openKeeper([asGiven(b)], { store: memory(), read: () => Promise.reject(new Error("it is not given here")) });
  const v = await keeper.judge({ on: "answer" in place ? { answer: String(given.answer ?? "") } : place as never, fields: "answer" in place ? { text: String(given.answer ?? "") } : {}, agent: "try", conversation: "try", person: { id: email || "p-1", name: email.split("@")[0] || "Someone", email, groups: [] }, today, now: Date.parse(`${today}T12:00:00Z`), before: [], known: given });
  return { go: v.go, ...(v.tell ? { tell: v.tell } : {}), rulings: v.rulings };
}
/** Whether a rule comes out as its own test says it should. */
export function tested(b: RuleBook, rule: Rule, t: NonNullable<Rule["tests"]>[number], today: string): { is: boolean; got: boolean | "unclear"; why?: string } {
  const r = readyOf(b).rules.find((x) => same(x, rule)); if (!r) return { is: false, got: "unclear" }; const { today: day, ...given } = t.given, on = readOn([rule.on].flat()[0] ?? "answer"), id = on.kind === "call" ? on.pattern.replaceAll("*", "x") : "x.x.x";
  const place = (on.kind === "answer" ? { answer: true } : on.kind === "start" ? { start: true } : on.kind === "tool" ? { tool: on.name.replaceAll("*", "x") } : { call: id, platform: id.split(".")[0]!, record: "", effect: on.kind === "effect" ? on.effects[0]! : "change" }) as Place;
  const roots: Record<string, unknown> = {}, facts: Record<string, unknown> = {}; for (const [k, v] of Object.entries(given)) { const [root, ...rest] = k.split("."); if (!b.facts?.[k] && ["person", "setting", "steps", "input", "event"].includes(root!)) { if (!rest.length) roots[root!] = v; else { let o = (roots[root!] ??= {}) as Record<string, unknown>; for (const p of rest.slice(0, -1)) o = (o[p] ??= {}) as Record<string, unknown>; o[rest.at(-1)!] = v; } } else facts[k] = v; }
  const got = tryOn(r, { facts, fields: {}, roots, today: typeof day === "string" ? day : today }, place); return { is: got.is !== "unclear" && got.is === (t.is === "applies"), got: got.is, ...(got.why ? { why: got.why } : {}) };
}

// ---- tables

export interface TableLook { cells: Map<string, string>; found: (TableFinding & { /** The row that would fill the gap. */ row?: Record<string, string> })[]; sure: boolean }
/** A table's own mistakes, by "row column", and its gaps and overlaps. Those are only looked for once every cell can be read. */
export function lookAt(t: NonNullable<RuleBook["tables"]>[number]): TableLook {
  let r; try { r = readyTable(t); } catch (e) { return { cells: new Map([["", (e as Error).message]]), found: [], sure: true }; }
  const cells = new Map(r.faults.map((f) => [`${f.row} ${f.column}`, f.says.split("\n")[0]!])); if (r.faults.some((f) => t.in.some((c) => c.name === f.column))) return { cells, found: [], sure: true };
  const { found, sure } = survey(r.ready); return { cells, sure, found: found.map((f) => { const row = f.kind === "gap" ? fills(f.says, t.in) : undefined; return row ? { ...f, row } : f; }) };
}
/** The cells of a gap, taken from the sentence that tells of it, where each reads back as a cell. */
export function fills(says: string, columns: Column[]): Record<string, string> | undefined {
  const all = says.replace(/^no row for /, ""), at = columns.map((c) => ({ c, i: all.startsWith(`${c.name} `) ? 0 : all.indexOf(`, ${c.name} `) })).filter((x) => x.i >= 0).toSorted((x, y) => x.i - y.i), out: Record<string, string> = {};
  for (const [k, { c, i }] of at.entries()) { const from = i + (i ? 2 : 0) + c.name.length + 1, cell = all.slice(from, at[k + 1]?.i).trim(); try { readCell(cell, c); } catch { return undefined; } if (cell !== "any") out[c.name] = cell; } return Object.keys(out).length ? out : undefined;
}
export { fits, FUNCTIONS, readCell };
