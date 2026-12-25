// Looks a set of rule books over before they are used. Whether two rules disagree, whether one can ever apply and whether
// a table has holes is worked out over the whole range of every fact, and each finding comes with a case that was then put
// to the rules themselves. Where that could not be worked out it says so; nothing is called fine that was not shown to be.
import { finder, formula, look, pieces, ready, sources, written, type Fault, type ReadyBook, type ReadyRule } from "./book.ts";
import { weigh } from "./judge.ts";
import { dayNumber, dayText } from "./days.ts";
import { Kinds, nearest, type Fields, type Kind } from "./kinds.ts";
import { dotted, parse, walk, type Node } from "./language.ts";
import { EFFECTS, fits, readOn, together, watches, type Place } from "./place.ts";
import { Reasoner, type Example, type F, type Found, type Var } from "./reason.ts";
import { survey, whoIn } from "./tables.ts";
import { expressions, paths, reading } from "../runtime/values.ts";
import type { Act, FactRead, Rule, RuleBook, Who } from "./types.ts";
import { context, say, unclear, type Case } from "./work.ts";

export interface Finding {
  kind: "unread" | "disagree" | "gap" | "overlap" | "never" | "unknown" | "kind" | "sentence" | "test" | "stuck" | "settled" | "cannot tell" | "way round";
  /** stop: put it right before the book is used. note: worth a look. */
  level: "stop" | "note";
  book: string;
  /** Where in the book: ["rules", "PAY-04", "when"]. */
  at: string[]; line?: number;
  says: string;
  /** The place within a condition, drawn under it. */
  pointed?: string;
  rules?: string[];
  /** A case that shows it, by fact. */
  example?: Record<string, unknown>;
  /** What to write instead, best first. */
  fixes?: string[];
}
/** What the checker may know of the world. Without it, places and fields of calls are taken on trust. */
export interface Known {
  today: string;
  calls?: KnownCall[];
  /** Platforms that are there but whose calls are not listed. Names on them are taken on trust, and a note says so. */
  blank?: string[];
  /** `calls` is all there is on those platforms, not what one agent uses. A rule on "money" is then not held to every call that moves some. */
  whole?: boolean;
  /** Names of the agent's own tools, where the books are checked for one agent. */
  tools?: string[];
  /** Books of the lead, which the others may add to and never loosen. */
  lead?: string[];
}
export interface KnownCall { call: string; platform: string; record: string; effect: Exclude<Place, { tool: string } | { answer: true } | { start: true }>["effect"]; /** Everything it can be given, by path. */ fields?: Record<string, Kind>; /** Everything it can give back, by path. */ gives?: Record<string, Kind>; /** What it cannot be sent without. Absent: the platform does not say. */ needs?: string[] }

export interface Checked { findings: Finding[]; rules: number; tables: number; pairs: { looked: number; disagree: number; settled: number; unsure: number } }

interface One { r: ReadyRule; f?: F; act: Act | { do: "nothing" }; row?: number; vars: Set<string>; box: Map<string, Set<string>> }

export function check(books: RuleBook[], known: Known): Checked {
  if (!books.length) return { findings: [], rules: 0, tables: 0, pairs: { looked: 0, disagree: 0, settled: 0, unsure: 0 } };
  const findings: Finding[] = [], made = books.map((b) => ready(b, known.lead && !known.lead.includes(b.name) ? 1 : 0));
  const add = (b: ReadyBook, f: Omit<Finding, "book">) => findings.push({ book: b.book.name, ...f });
  for (const { ready: b, faults } of made) {
    for (const f of faults) add(b, { kind: "unread", level: "stop", at: f.at, says: f.says, ...(f.pointed ? { pointed: f.pointed } : {}) });
    kindsOf(b, known, add);
    placesOf(b, known, add);
    tablesOf(b, faults, add);
    testsOf(b, known, add);
  }
  const pairs = reasoned(made.map((m) => m.ready), known, add);
  const order = { stop: 0, note: 1 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  return { findings, rules: books.reduce((n, b) => n + (b.rules?.length ?? 0), 0), tables: books.reduce((n, b) => n + (b.tables?.length ?? 0), 0), pairs };
}
type Add = (b: ReadyBook, f: Omit<Finding, "book">) => void;

// ---- names and kinds

const UNKNOWN: Kind = { type: "unknown" };
/** The fields of what a call gives back. */
function answerOf(call: string, known: Known): Fields {
  const gives = known.calls?.find((c) => c.call === call)?.gives;
  return { field: (path) => (gives ? (gives[path.join(".")] ?? (within(path, gives) ? UNKNOWN : undefined)) : "unknown"), names: () => Object.keys(gives ?? {}) };
}
/** Inside something the platform describes no further. */
const within = (path: string[], fields: Record<string, Kind>) => path.some((_, i) => i > 0 && ((k) => k?.type === "unknown" || k?.open)(fields[path.slice(0, i).join(".")]));
/** The fields of the calls these places watch. `some`: also where a few of them are not described. */
function fieldsOf(b: ReadyBook, on: ReadyRule["on"], known: Known, some = false): Fields {
  // An answer is its words and nothing else.
  if (on.length && on.every((o) => o.kind === "answer")) return { field: (path) => (path.join(".") === "text" ? { type: "text" } : "unknown"), names: () => ["text"] };
  const calls = known.calls?.filter((c) => on.some((o) => watches(o, c as Place)) && (c.fields || !some)), all = calls?.length && calls.every((c) => c.fields) ? calls : undefined;
  return {
    field(path) {
      const name = path.join(".");
      if (!all) return "unknown";
      const has = all.map((c) => c.fields![name]).filter((x) => x !== undefined);
      if (has.length) return has[0];
      if (all.some((c) => within(path, c.fields!))) return UNKNOWN;
      return undefined;
    },
    names: () => (all ? [...new Set(all.slice(0, 20).flatMap((c) => Object.keys(c.fields!)))] : []),
  };
}
function kindsOf(b: ReadyBook, known: Known, add: Add): void {
  const { book } = b;
  const look = (at: string[], n: Node | undefined, source: string, fields: Fields, want: "yes/no" | "any" = "yes/no") => {
    if (!n) return;
    for (const w of new Kinds(book, b.words, fields).check(n, want)) add(b, { kind: w.says.startsWith("nothing ") || w.says.startsWith("there is no") ? "unknown" : "kind", level: w.note ? "note" : "stop", at, says: w.says, pointed: `${source.trim()}\n${" ".repeat(Math.max(0, w.at - (source.length - source.trimStart().length)))}${"^".repeat(Math.max(1, Math.min(source.length, w.to) - w.at))}`, ...(w.fix ? { fixes: [source.slice(0, w.at) + w.fix + source.slice(w.to)] } : {}) });
  };
  for (const [w, n] of b.words) look(["words", w], n, book.words![Object.keys(book.words!).find((k) => k.toLowerCase() === w)!]!, fieldsOf(b, b.rules.flatMap((r) => r.on), known, true), "any");
  // Where a fact is found sees only what is sent, and what a read gives sees only its answer. Neither sees another fact.
  const alone: RuleBook = { ...book, facts: {}, words: {} }, facts = new Set(Object.keys(book.facts ?? {}));
  const only = (at: string[], source: string, fields: Fields) => {
    let n: Node; try { n = parse(source); } catch { return; }
    for (const w of new Kinds(alone, new Map(), fields).check(n, "any")) {
      const name = source.slice(w.at, w.to), other = facts.has(name);
      if (w.note && !other) continue;
      add(b, { kind: w.says.startsWith("nothing ") || w.says.startsWith("there is no") ? "unknown" : "kind", level: "stop", at, says: other ? `${at.includes("give") ? "this sees only the answer of the read" : "this sees only what is sent"}, and "${name}" is another fact; work it out in \`words\`, or in a table's column with \`is\`` : w.says, pointed: `${source.trim()}\n${" ".repeat(Math.max(0, w.at - (source.length - source.trimStart().length)))}${"^".repeat(Math.max(1, Math.min(source.length, w.to) - w.at))}`, ...(w.fix ? { fixes: [source.slice(0, w.at) + w.fix + source.slice(w.to)] } : {}) });
    }
  };
  const used = b.rules.flatMap((r) => r.on);
  // What goes into the fields of a read, or of a call that is looked for: worked out from the facts and what is sent.
  const filled = (at: string[], v: unknown, fields: Fields) => {
    for (const x of sources(v, at)) {
      let n: Node; try { n = parse(x.source, b.words.keys()); } catch { continue; }
      look(x.at, n, x.source, fields, "any");
      const k = new Kinds(book, b.words, fields).of(n).type;
      if (x.inside && ["money", "list", "record", "span"].includes(k)) add(b, { kind: "kind", level: "stop", at: x.at, says: `{${x.source}} is ${k === "money" ? "money" : k === "list" ? "a list" : k === "span" ? "a length of time" : "a set of fields"}, and only a text or a number can stand inside a text`, ...(k === "money" ? { fixes: [`{amount(${x.source.trim()})}`] } : {}) });
    }
  };
  for (const [name, f] of Object.entries(book.facts ?? {})) {
    for (const [on, source] of typeof f.at === "string" ? [["", f.at] as const] : Object.entries(f.at ?? {})) only(["facts", name, "at", ...(on ? [on] : [])], source, fieldsOf(b, on ? on.split(/\s*,\s*/).map(readOn) : used, known, true));
    for (const [on, read] of !f.read ? [] : typeof f.read.call === "string" ? [["", f.read as FactRead] as const] : Object.entries(f.read as Record<string, FactRead>)) if (typeof read?.give === "string") {
      only(["facts", name, "read", ...(on ? [on] : []), "give"], read.give, answerOf(read.call, known));
      filled(["facts", name, "read", ...(on ? [on] : []), "with"], read.with, fieldsOf(b, on ? on.split(/\s*,\s*/).map(readOn) : used, known, true));
    }
  }
  for (const r of b.rules) {
    const fields = fieldsOf(b, r.on, known);
    look(["rules", r.rule.id, "when"], r.tree, r.rule.when ?? "", fields);
    const t = r.rule.then;
    if (t?.do === "need") filled(["rules", r.rule.id, "then", "with"], t.with, fields);
    if (t?.do === "set" && !r.alsoTree) filled(["rules", r.rule.id, "then", "to"], t.to, fields);
    if (t?.do === "need" && r.alsoTree) look(["rules", r.rule.id, "then", "that"], r.alsoTree, t.that!, answerOf(t.call, known));
    else if (t?.do === "only" && r.alsoTree) { const gives = known.calls?.find((c) => c.gives && r.on.some((o) => watches(o, c as Place)))?.gives, at = `${t.list}.`; look(["rules", r.rule.id, "then", "where"], r.alsoTree, t.where, { field: (path) => (gives ? gives[`${at}${path.join(".")}`] ?? "unknown" : "unknown"), names: () => (gives ? Object.keys(gives).filter((k) => k.startsWith(at)).map((k) => k.slice(at.length)) : []) }); }
    else if (r.alsoTree) look(["rules", r.rule.id, "then", t.do === "limit" ? "of" : t.do === "set" ? "to" : "not"], r.alsoTree, t.do === "limit" ? t.of : t.do === "set" ? formula(t.to)! : (t as { not: string }).not, fields, "any");
  }
}

// ---- what a rule points at

function placesOf(b: ReadyBook, known: Known, add: Add): void {
  const { book } = b, ids = new Set<string>(), all = known.calls;
  const near = (id: string, among: Iterable<string>) => { const n = nearest(id, among); return n.length ? { says: `; did you mean "${n[0]}"?`, fixes: n } : { says: "", fixes: [] as string[] }; };
  const trusted = (id: string) => known.blank?.includes(id.split(".")[0]!) ?? false;
  for (const p of known.blank ?? []) if (b.rules.some((r) => r.on.some((o) => o.kind === "call" && o.pattern.startsWith(`${p}.`)))) add(b, { kind: "cannot tell", level: "note", at: ["rules"], says: `the calls of ${p} are not listed here, so whether the names of its calls are right was not checked` });
  const call = (at: string[], id: string) => { if (!all || trusted(id) || all.some((c) => fits(id, c.call))) return; const n = near(id, all.filter((c) => c.platform === id.split(".")[0]).map((c) => c.call)); add(b, { kind: "unknown", level: "stop", at, says: `there is no call "${id}"${n.says}`, ...(n.fixes.length ? { fixes: n.fixes } : {}) }); };
  const who = (at: string[], w: Who): void => {
    if (Array.isArray(w)) return w.forEach((x) => who(at, x));
    if (typeof w !== "object") return;
    if ("group" in w && !book.groups?.[w.group]) { const n = near(w.group, Object.keys(book.groups ?? {})); add(b, { kind: "unknown", level: "stop", at, says: `the book names no group "${w.group}"${n.says}`, ...(n.fixes.length ? { fixes: n.fixes } : {}) }); }
    if ("call" in w) {
      call(at, w.call);
      // Asked before anything is worked out for the call, so it knows who asks, the settings and the day, and no fact.
      const stands = "a look-up of who has to agree knows only person, setting and today", bad = (says: string) => add(b, { kind: "unknown", level: "stop", at: [...at, "with"], says });
      for (const x of expressions(w.with ?? {})) try { for (const p of paths(x.source)) if (!["person", "setting", "today"].includes(p[0]!)) bad(`${p.join(".")} would not be filled in: ${stands}`); } catch (e) { bad(`${x.source}: ${(e as Error).message}`); }
      for (const t of texts(w.with)) { const r = reading(t); for (const m of (r.kind === "text" ? r.text : r.kind === "mix" ? r.parts.filter((p) => typeof p === "string").join("") : "").matchAll(/\{([^{}]*)\}/g)) bad(`{${m[1]}} would not be filled in: ${stands}`); }
    }
    if ("table" in w) { const [id, col = "who"] = w.table.split("."), t = book.tables?.find((x) => x.id === id); if (!t) add(b, { kind: "unknown", level: "stop", at, says: `there is no table "${id}"${near(id!, (book.tables ?? []).map((x) => x.id)).says}` }); else if (!t.out.some((o) => o.name === col)) add(b, { kind: "unknown", level: "stop", at, says: `the table "${id}" gives no "${col}"${near(col, t.out.map((o) => o.name)).says}` }); }
  };
  // Another call that does the same to the same kind of thing: an agent that may use it has a way round the rule.
  if (all) {
    const watched = (c: KnownCall) => b.rules.some((r) => r.on.some((o) => watches(o, c as Place))), told = new Set<string>();
    for (const r of b.rules) for (const o of r.on) {
      const c = o.kind === "call" && r.rule.then?.do !== "say" ? all.find((x) => x.call === o.pattern) : undefined, home = c?.call.replace(/\.[^.]*$/, "");
      if (!c || c.effect === "read") continue;
      for (const x of all) if (x !== c && !told.has(x.call) && x.record === c.record && x.call.replace(/\.[^.]*$/, "") === home && (x.effect === c.effect || (/upsert$/.test(x.call) && ["create", "change"].includes(c.effect ?? ""))) && !watched(x)) { told.add(x.call); add(b, { kind: "way round", level: "note", at: ["rules", r.rule.id, "on"], rules: [r.rule.id], says: `${x.call} does the same as ${c.call}, and no rule here watches it`, fixes: [`on: [${[...r.on.map((y) => y.text), x.call].join(", ")}]`] }); }
    }
  }
  // What people are told goes out as it stands.
  const still = (at: string[], v: unknown) => { const x = typeof v === "string" && pieces(v)?.find((p) => typeof p !== "string"); if (x) add(b, { kind: "unknown", level: "stop", at, says: `this is told as it stands, so {${(x as { source: string }).source}} would reach people like that; say it without` }); };
  for (const t of book.tables ?? []) for (const [i, row] of t.rows.entries()) for (const k of ["stop", "say"]) still(["tables", t.id, "rows", String(i + 1), k], row.then?.[k]);
  for (const r of b.rules) {
    const { rule } = r, at = ["rules", rule.id], t = rule.then;
    if (!rule.id) add(b, { kind: "unread", level: "stop", at, says: "a rule has no id" });
    if (ids.has(rule.id)) add(b, { kind: "disagree", level: "stop", at, says: `two rules have the id ${rule.id}`, rules: [rule.id] });
    ids.add(rule.id);
    if (!t?.do) { add(b, { kind: "unread", level: "stop", at: [...at, "then"], says: "it does not say what happens" }); continue; }
    if ("tell" in t) still([...at, "then", "tell"], t.tell); else if (t.do === "say") still([...at, "then", "text"], t.text);
    if (r.on.some((o) => o.kind === "start") && [r.tree, r.alsoTree].some((n) => n && names(b, n).has("event"))) add(b, { kind: "never", level: "note", at: [...at, "on"], rules: [rule.id], says: `it speaks of \`event\`, so at the start it holds only where a platform reports something; where a person writes, or a timetable begins the work, it says nothing${r.on.length === 1 ? ". A rule on who may use the agent speaks of `person`" : ""}` });
    if (!r.on.length) add(b, { kind: "unread", level: "stop", at: [...at, "on"], says: "it does not say what it watches" });
    for (const o of r.on) {
      if (o.kind === "call" && all && !trusted(o.pattern) && !all.some((c) => watches(o, c as Place))) { const p = o.pattern.split(".")[0]!, own = all.filter((c) => c.platform === p); const n = near(o.pattern, own.length ? [...own.map((c) => c.call), ...new Set(own.map((c) => `${p}.${c.record}`))] : new Set(all.map((c) => c.platform))); add(b, { kind: "unknown", level: "stop", at: [...at, "on"], says: `nothing is called "${o.text}"${n.says}`, ...(n.fixes.length ? { fixes: n.fixes } : {}) }); }
      if (o.kind === "tool" && known.tools && !known.tools.some((x) => fits(o.name, x))) { const n = near(o.name, [...known.tools, ...EFFECTS, "write", "answer", "start"]); add(b, { kind: "unknown", level: "stop", at: [...at, "on"], says: `the agent has no tool "${o.name}"${n.says}`, ...(n.fixes.length ? { fixes: n.fixes } : {}) }); }
      else if (o.kind === "tool" && !known.tools && nearest(o.name, [...EFFECTS, "write", "answer", "start"], 1).length) add(b, { kind: "unknown", level: "note", at: [...at, "on"], says: `"${o.text}" is taken for a tool of that name${near(o.name, [...EFFECTS, "write", "answer", "start"]).says}` });
    }
    if (t.do === "need") call([...at, "then", "call"], t.call);
    if (t.do === "ask") { who([...at, "then", "who"], t.who); if (t.late?.do === "ask") who([...at, "then", "late"], t.late.who); }
    if (t.do === "look") { const table = book.tables?.find((x) => x.id === t.table); if (!table) add(b, { kind: "unknown", level: "stop", at: [...at, "then", "table"], says: `there is no table "${t.table}"${near(t.table, (book.tables ?? []).map((x) => x.id)).says}` }); else { if (!table.out.some((o) => ["stop", "ask", "say", "allow"].includes(o.name))) add(b, { kind: "never", level: "stop", at: [...at, "then", "table"], says: `the table "${t.table}" has no column called stop, ask, say or allow, so nothing would come of it` }); for (const [i, row] of table.rows.entries()) { const w = whoIn(row.then.ask); if (w && table.out.find((o) => o.name === "ask")) who(["tables", table.id, "rows", String(i + 1), "ask"], w); } } }
    if (t.do === "only") for (const c of (all ?? []).filter((x) => r.on.some((o) => watches(o, x as Place)))) {
      if (c.effect !== "read") { add(b, { kind: "never", level: "note", at: [...at, "on"], says: `it also watches ${c.call}, which is not a read and gives no list` }); break; }
      if (!c.gives || t.list === "answer" || t.list === "") continue;
      if (c.gives[t.list]?.type !== "list") { const lists = Object.entries(c.gives).filter(([, k]) => k.type === "list").map(([k]) => k), n = near(t.list, lists); add(b, { kind: "unknown", level: "stop", at: [...at, "then", "list"], says: `${c.call} gives no list called "${t.list}"${n.says || (lists.length ? `; it gives ${lists.slice(0, 5).join(", ")}` : "")}; all of its answers would be held back`, ...(n.fixes.length || lists.length ? { fixes: n.fixes.length ? n.fixes : lists.slice(0, 3) } : {}) }); break; }
    }
    if (t.do === "set" && all) {
      const calls = all.filter((c) => c.fields && r.on.some((o) => watches(o, c as Place))), without = calls.filter((c) => !Object.hasOwn(c.fields!, t.field));
      if (calls.length && without.length === calls.length) { const n = near(t.field, Object.keys(calls[0]!.fields!)); add(b, { kind: "unknown", level: "stop", at: [...at, "then", "field"], says: `${calls[0]!.call} takes no field "${t.field}"${n.says}`, ...(n.fixes.length ? { fixes: n.fixes } : {}) }); }
    }
    for (const id of [...(rule.beats ?? []), ...(rule.also ?? [])]) if (!book.rules.some((x) => x.id === id) && !id.includes("/")) add(b, { kind: "unknown", level: "stop", at: [...at, rule.beats?.includes(id) ? "beats" : "also"], says: `there is no rule "${id}"${near(id, book.rules.map((x) => x.id)).says}` });
    if (rule.starts && rule.ends && rule.ends < rule.starts) add(b, { kind: "never", level: "stop", at: [...at, "ends"], says: `it ends on ${rule.ends}, before it starts on ${rule.starts}`, rules: [rule.id] });
    else if (rule.ends && rule.ends < known.today && !book.day) add(b, { kind: "never", level: "note", at: [...at, "ends"], says: `it ended on ${rule.ends}`, rules: [rule.id] });
    if (r.held === "read" && !rule.when) { const hint = couldBe(rule, book); if (hint) add(b, { kind: "sentence", level: "note", at, says: `this is only read, by a model, and "${hint.why}" could be worked out by code`, rules: [rule.id], ...(hint.when ? { fixes: [`when: ${hint.when}`] } : {}) }); }
    stuckOf(b, r, known, add);
  }
  missable(b, known, add);
  for (const r of b.rules) if (ringed(r.rule, book)) add(b, { kind: "disagree", level: "stop", at: ["rules", r.rule.id, "beats"], says: `${r.rule.id} beats a rule that in the end beats it, so neither does`, rules: [r.rule.id] });
}
const ringed = (rule: Rule, book: RuleBook): boolean => { const been = new Set<string>(), go = (id: string): boolean => (book.rules.find((x) => x.id === id)?.beats ?? []).some((x) => x === rule.id || (!been.has(x) && (been.add(x), go(x)))); return go(rule.id); };

/** A fact that some call it is needed on does not carry, and no read finds: there, the rule would stop everything. */
function stuckOf(b: ReadyBook, r: ReadyRule, known: Known, add: Add): void {
  if (!r.tree && !r.alsoTree) return;
  const names = new Set<string>(), sure = new Set<string>();
  const see = (n: Node, into: Set<string>) => walk(n, (x) => { if (x.k === "word") { const w = b.words.get(x.word); if (w) see(w, into); } const p = dotted(x)?.join("."); if (p && b.env.facts[p]) into.add(p); if (x.k === "empty" || (x.k === "call" && x.fn === "or")) { const q = dotted(x.k === "empty" ? x.of : x.args[0]!)?.join("."); if (q) sure.add(q); } });
  if (r.tree) see(r.tree, names);
  if (r.alsoTree && r.rule.then.do !== "need") see(r.alsoTree, names);
  const calls = (known.calls ?? []).filter((c) => c.fields && r.on.some((o) => (!known.whole || (o.kind === "call" && !o.pattern.includes("*"))) && watches(o, c as Place)));
  for (const n of names) {
    const f = b.env.facts[n]!;
    if (f.else !== undefined || sure.has(n)) continue;
    const bad = calls.filter((c) => !b.at.get(n)?.some((x) => x.on.some((o) => o.kind === "any" || watches(o, c as Place))) && !Object.hasOwn(c.fields!, n) && !b.reads.get(n)?.some((x) => x.on.some((o) => o.kind === "any" || watches(o, c as Place))));
    if (bad.length) add(b, { kind: "stuck", level: "stop", at: ["facts", n], says: `${r.rule.id} needs ${n}, which ${bad.length === 1 ? bad[0]!.call : `${bad[0]!.call} and ${bad.length - 1} more calls it watches`} ${bad.length === 1 ? "does" : "do"} not carry; every such call would be stopped. Say where it is in \`at\`, how to look it up in \`read\`, or what stands without it in \`else\``, rules: [r.rule.id] });
  }
}

const texts = (v: unknown): string[] => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(texts) : []);
/** Every name a condition comes to in the end, through the words and through where its facts are found. */
function names(b: ReadyBook, n: Node, out = new Set<string>()): Set<string> {
  walk(n, (x) => {
    if (x.k === "word" && !out.has(`word ${x.word}`)) { out.add(`word ${x.word}`); const w = b.words.get(x.word); if (w) names(b, w, out); }
    const p = dotted(x)?.join("."); if (!p || out.has(p)) return;
    out.add(p); for (const f of b.at.get(p) ?? []) names(b, f.tree, out);
  });
  return out;
}

/** A field that a call may be sent without, and that a rule cannot do without: each such call is stopped. That may be meant, so it is a remark. */
function missable(b: ReadyBook, known: Known, add: Add): void {
  const seen = new Map<string, { rules: Set<string>; calls: Set<string>; field: string }>();
  for (const r of b.rules) {
    if (!r.tree) continue;
    const sure = new Set<string>(), all = new Set<string>();
    const see = (n: Node) => walk(n, (x) => {
      if (x.k === "word") { const w = b.words.get(x.word); if (w) see(w); }
      if (x.k === "empty" || (x.k === "call" && x.fn === "or")) { const q = dotted(x.k === "empty" ? x.of : x.args[0]!)?.join("."); if (q) sure.add(q); }
      const p = dotted(x)?.join("."); if (p) all.add(p);
    });
    see(r.tree);
    const calls = (known.calls ?? []).filter((c) => c.fields && c.needs && r.on.some((o) => (!known.whole || (o.kind === "call" && !o.pattern.includes("*"))) && watches(o, c as Place)));
    for (const c of calls) for (const n of all) {
      const f = b.env.facts[n], has = (p: string) => Object.hasOwn(c.fields!, p);
      if (sure.has(n) || f?.else !== undefined || [...all].some((x) => x.startsWith(`${n}.`))) continue;
      const at = b.at.get(n)?.find((x) => x.on.some((o) => o.kind === "any" || watches(o, c as Place))), looked = b.reads.get(n)?.some((x) => x.on.some((o) => o.kind === "any" || watches(o, c as Place)));
      if (looked) continue;
      const own = at ? dotted(at.tree)?.join(".") : n;
      if (own === undefined || !has(own) || c.needs!.includes(own)) continue;
      const one = seen.get(n) ?? { rules: new Set(), calls: new Set(), field: own }; one.rules.add(r.rule.id); one.calls.add(c.call); seen.set(n, one);
    }
  }
  const some = (s: Set<string>, what: string) => { const [first, ...more] = [...s]; return `${first}${more.length ? ` and ${more.length} more ${what}${more.length > 1 ? "s" : ""}` : ""}`; }, place = (n: string, rules: Set<string>) => (b.env.facts[n] ? ["facts", n] : ["rules", [...rules][0]!, "when"]);
  if (seen.size > 2) {
    const [n, x] = [...seen][0]!;
    return add(b, { kind: "stuck", level: "note", at: place(n, x.rules), rules: [...new Set([...seen.values()].flatMap((y) => [...y.rules]))], says: `these may be left out of a call, and the rule then stops it: ${[...seen.values()].map((y) => `${y.field} (${some(y.rules, "rule")})`).join(", ")}. Where that is not meant, give the fact an \`else\`, or begin the condition with "… is not empty and"` });
  }
  for (const [n, x] of seen) add(b, { kind: "stuck", level: "note", at: place(n, x.rules), rules: [...x.rules], says: `${some(x.calls, "call")} may be sent without ${x.field}, and ${some(x.rules, "rule")} then stops it. Where that is not meant, say what stands without it`, fixes: b.env.facts[n] ? ["else: <what stands without it>"] : [`when: ${n} is not empty and …`] });
}

/** A sentence with an amount, a number of days or a share in it is most often one that code could hold to. */
function couldBe(rule: Rule, book: RuleBook): { why: string; when?: string } | undefined {
  const s = rule.says, facts = Object.entries(book.facts ?? {});
  const m = /\b(over|above|more than|under|below|less than|at least|at most|up to|exceeds?|before|after|within)\s+((?:[£$€]|[A-Z]{3}\s?)?\d[\d,.]*\s?(?:%|k|m|percent|[A-Z]{3}\b|(?:working )?(?:days?|weeks?|months?|hours?))?)/i.exec(s);
  if (!m) return undefined;
  const op = /over|above|more|exceed|after/i.test(m[1]!) ? ">" : /at least/i.test(m[1]!) ? ">=" : /under|below|less|before/i.test(m[1]!) ? "<" : "<=";
  const money = /[£$€]|[A-Z]{3}/.exec(m[2]!), n = m[2]!.replace(/[^\d.]/g, "").replace(/\.$/, "");
  const f = facts.find(([k, x]) => (money ? x.type === "money" : x.type === "number" || x.type === "whole") && s.toLowerCase().includes(k.split(".").at(-1)!.replace(/_/g, " "))) ?? (money ? facts.find(([, x]) => x.type === "money") : undefined);
  const code = money ? ({ "£": "GBP", $: "USD", "€": "EUR" } as Record<string, string>)[money[0]] ?? money[0] : undefined;
  return { why: m[0].trim(), ...(f ? { when: `${f[0]} ${op} ${n}${code ? ` ${code}` : m[2]!.includes("%") ? "%" : ""}` } : {}) };
}

// ---- tables and tests

function tablesOf(b: ReadyBook, faults: Fault[], add: Add): void {
  for (const [id, all] of b.versions) {
    const by = [...all].sort((x, y) => (x.table.starts ?? "").localeCompare(y.table.starts ?? ""));
    for (const [i, t] of by.entries()) {
      const next = by[i + 1];
      if (!next) break;
      if (!t.table.ends || !next.table.starts || next.table.starts <= t.table.ends) add(b, { kind: "overlap", level: "stop", at: ["tables", id], says: `two versions of the table "${id}" hold on ${next.table.starts ?? "the same day"}; give the older one a last day` });
      else if (dayNumber(next.table.starts) > dayNumber(t.table.ends) + 1) add(b, { kind: "gap", level: "stop", at: ["tables", id], says: `no version of the table "${id}" holds from ${dayText(dayNumber(t.table.ends) + 1)} to ${dayText(dayNumber(next.table.starts) - 1)}` });
    }
  }
  for (const [id, all] of b.versions) for (const t of all) {
    // A cell that cannot be read fits nothing, and would show as a gap that is not one.
    if (faults.some((f) => f.at[0] === "tables" && f.at[1] === id && f.at[2] === "rows")) { add(b, { kind: "cannot tell", level: "note", at: ["tables", id], says: "gaps and overlaps are looked for once every cell can be read" }); continue; }
    const { found, sure } = survey(t), gaps = found.filter((f) => f.kind === "gap"), most = 6;
    for (const f of [...found.filter((x) => x.kind !== "gap"), ...gaps.slice(0, most)]) add(b, { kind: f.kind, level: f.kind === "never" ? "note" : "stop", at: ["tables", id, "rows", ...(f.rows.length ? [String(f.rows[0]! + 1)] : [])], says: f.says + (f.kind === "gap" ? "; a call like this would be stopped" : ""), ...(f.example ? { example: f.example } : {}) });
    if (gaps.length > most) add(b, { kind: "gap", level: "stop", at: ["tables", id, "rows"], says: `and ${gaps.length - most} more gaps` });
    if (!sure) add(b, { kind: "cannot tell", level: "note", at: ["tables", id], says: "it is too large to follow to the end, so there may be more gaps than these" });
  }
}
const placeFor = (r: ReadyRule, known: Known): Place => {
  const o = r.on[0]!, c = known.calls?.find((x) => r.on.some((y) => watches(y, x as Place)));
  if (c) return { call: c.call, platform: c.platform, record: c.record, effect: c.effect };
  if (!o || o.kind === "answer") return { answer: true };
  if (o.kind === "start") return { start: true };
  if (o.kind === "tool") return { tool: o.name.replaceAll("*", "x") };
  const id = o.kind === "call" ? o.pattern.replaceAll("*", "x") : "x.x";
  return { call: id, platform: id.split(".")[0]!, record: id.split(".")[1] ?? "", effect: o.kind === "effect" ? o.effects[0]! : "change" };
};
const PERSON = { id: "p-1", name: "Someone", email: "someone@example.com", groups: [] };
/** One rule put to one case, just as it would be on a call. */
export function tryOn(r: ReadyRule, e: Pick<Example, "facts" | "fields" | "roots" | "today" | "now">, place: Place, row?: number): { is: boolean | "unclear"; why?: string; also?: unknown } {
  const b = r.book, fields = { ...e.fields }, known = new Map<string, unknown>();
  for (const [k, v] of Object.entries(e.facts)) if (b.env.facts[k]) known.set(k, v); else put(fields, k, v);
  const roots = { person: PERSON, ...e.roots }, scene: Case = { fields, roots, as: r.rule.starts && r.rule.starts > e.today ? r.rule.starts : r.rule.ends && r.rule.ends < e.today ? r.rule.ends : e.today, now: e.now ?? Date.parse(`${e.today}T12:00:00Z`), today: e.today, before: [], known };
  const cxs = new Map([[b, context(b.env, scene, finder(b, place))]]);
  const got = weigh([r], { place, moment: {} as never, now: scene.now, fields, known: new Map(), got: new Map() }, new Map(), cxs)[0];
  if (!got) return { is: false };
  if (unclear(got.state)) return { is: "unclear", why: got.state.why };
  if (row !== undefined) { const l = look(b, (r.rule.then as { table: string }).table, {}, cxs.get(b)!); return "why" in l ? { is: "unclear", why: l.why.why } : { is: l.rows.includes(row) }; }
  return { is: true, ...(r.also ? { also: r.also(cxs.get(b)!) } : {}) };
}
const put = (o: Record<string, unknown>, path: string, v: unknown) => { let at = o; const parts = path.split("."); for (const p of parts.slice(0, -1)) at = (at[p] = typeof at[p] === "object" && at[p] !== null ? { ...(at[p] as object) } : {}) as Record<string, unknown>; at[parts.at(-1)!] = v; };

function testsOf(b: ReadyBook, known: Known, add: Add): void {
  for (const r of b.rules) for (const [i, t] of (r.rule.tests ?? []).entries()) {
    const { today, ...said } = t.given, given = written(b.book, said), day = typeof today === "string" ? today : r.rule.starts && r.rule.starts > known.today ? r.rule.starts : known.today;
    const roots: Record<string, unknown> = {}, facts: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(given)) { const root = k.split(".")[0]!; if (!b.env.facts[k] && ["person", "setting", "steps", "input", "event"].includes(root)) k.includes(".") ? put(roots, k, v) : (roots[k] = v); else facts[k] = v; }
    const got = tryOn(r, { facts, fields: {}, roots, today: day }, placeFor(r, known));
    const want = t.is === "applies";
    if (got.is === want) continue;
    add(b, { kind: "test", level: "stop", at: ["rules", r.rule.id, "tests", String(i + 1)], says: got.is === "unclear" ? `it could not be worked out: ${got.why}` : `it ${got.is ? "applies" : "does not apply"}, and the test says it ${want ? "does" : "does not"}`, rules: [r.rule.id], example: t.given });
  }
}

// ---- rules against each other

function reasoned(books: ReadyBook[], known: Known, add: Add): Checked["pairs"] {
  const count = { looked: 0, disagree: 0, settled: 0, unsure: 0 }, vars = new Map<string, Var>();
  // Facts of the same name are one fact, unless two books say they are different things.
  const facts: ReadyBook["env"]["facts"] = Object.create(null), split = new Set<string>();
  for (const b of books) for (const [k, f] of Object.entries(b.env.facts)) {
    const had = facts[k], same = (x: typeof f) => JSON.stringify([x.type, x.choices, x.range, x.currency, x.of]);
    if (had && same(had) !== same(f)) { split.add(k); add(b, { kind: "disagree", level: "note", at: ["facts", k], says: `another book says something else about what ${k} is; the rules of the two cannot be held against each other on it` }); }
    facts[k] ??= f;
  }
  const by = new Map(books.map((b) => [b, new Reasoner(b.env, b.tables, known.today, 6000, vars)]));
  const main = new Reasoner({ ...books[0]!.env, facts }, new Map(), known.today, 6000, vars);
  const ones: One[] = [];
  // A table that changed is held against the rules as it stands now.
  for (const b of books) for (const [id, all] of b.versions) { const now = all.find((t) => (!t.table.starts || t.table.starts <= known.today) && (!t.table.ends || t.table.ends >= known.today)); if (now) b.tables.set(id, now); }
  for (const b of books) for (const r of b.rules) {
    if (!r.rule.then?.do || (r.rule.when !== undefined && !r.tree)) continue;
    const q = by.get(b)!, f: F = r.tree ? q.read(r.tree, true) : { k: "yes" }, t = r.rule.then;
    if (t.do === "look") {
      const rows = q.rows(t.table), table = b.tables.get(t.table);
      if (table && rows) rows.forEach((w, i) => { const then = table.table.rows[i]!.then, who = whoIn(then.ask); const act: One["act"] = then.stop ? { do: "stop", tell: String(then.stop) } : who ? { do: "ask", who } : then.allow === true ? { do: "allow" } : { do: "nothing" }; ones.push(one(r, { k: "and", of: [f, w] }, act, i)); });
      continue;
    }
    ones.push(one(r, f, t));
  }
  const put2 = (list: One[], more: F[] = []): Found & { place?: Place } => {
    main.left = 6000; main.today = known.today;
    main.coin = coinOf(list);
    const got = main.solve([...list.map((o) => o.f!), ...more]);
    if (got.answer !== "yes") return { answer: got.answer };
    const example = main.example(got.model), beyond = [...got.model.maybes.keys()], places = placesFor(list, known);
    for (const o of list) { const t = tryOn(o.r, example, places, o.row); if (t.is !== true) return { answer: "may", beyond, example }; }
    return { answer: "yes", example, place: places };
  };

  // Rules that can never apply.
  const dead = new Set<ReadyRule>();
  for (const o of ones) {
    if (o.row !== undefined || !o.r.tree) continue;
    main.left = 6000;
    const got = main.solve([o.f!]);
    if (got.answer === "no") { dead.add(o.r); add(o.r.book, { kind: "never", level: "stop", at: ["rules", o.r.rule.id, "when"], says: `${o.r.rule.id} can never apply: no case fits "${o.r.rule.when}"`, rules: [o.r.rule.id] }); }
  }
  for (const o of ones) {
    if (o.row !== undefined || dead.has(o.r)) continue;
    const over = ones.filter((x) => x.row === undefined && x !== o && x.r.rule.beats?.includes(o.r.rule.id) && x.r.layer <= o.r.layer && (x.r.book === o.r.book) && covers(x.r, o.r, known));
    if (!over.length) continue;
    main.left = 6000;
    const not = over.map((x): F => (x.r.tree ? by.get(x.r.book)!.read(x.r.tree, false) : { k: "no" }));
    if (main.solve([o.f!, ...not]).answer === "no") add(o.r.book, { kind: "never", level: "note", at: ["rules", o.r.rule.id], says: `${o.r.rule.id} never decides anything: whenever it applies, so does ${over.map((x) => x.r.rule.id).join(" or ")}, which beats it`, rules: [o.r.rule.id, ...over.map((x) => x.r.rule.id)] });
  }

  const told = new Set<string>(), settled = new Set<string>(), unsure: { a: One; b: One; beyond: string[] }[] = [];
  for (let i = 0; i < ones.length; i++) for (let j = i + 1; j < ones.length; j++) {
    const a = ones[i]!, b = ones[j]!;
    if (a.r === b.r || dead.has(a.r) || dead.has(b.r)) continue;
    const how = clash(a, b);
    if (!how || ordered(a.r, b.r) || a.r.held !== b.r.held || (a.r.held === "read")) continue;
    if ((a.r.rule.ends && b.r.rule.starts && a.r.rule.ends < b.r.rule.starts) || (b.r.rule.ends && a.r.rule.starts && b.r.rule.ends < a.r.rule.starts)) continue;
    if (apart(a.box, b.box)) continue;
    const key = [a.r.book.book.name, a.r.rule.id, b.r.book.book.name, b.r.rule.id].join("|");
    if (told.has(key)) continue;
    const where = together(a.r.on, b.r.on, known.calls as never);
    if (!where) continue;
    count.looked++;
    if (a.r.book !== b.r.book && [...a.vars].some((v) => split.has(v) && b.vars.has(v))) { unsure.push({ a, b, beyond: [...split] }); continue; }
    const got = put2([a, b]);
    if (got.answer === "no") continue;
    // A stop and an ask over different things are settled by the stricter holding. Over the same thing, one of them is likely a mistake.
    if (how === "strict" && ![...a.vars].some((v) => b.vars.has(v))) { settled.add(key); continue; }
    if (got.answer === "may" || !where.sure) { unsure.push({ a, b, beyond: got.beyond ?? [] }); told.add(key); continue; }
    const text = valueClash(a, b, got.example!, got.place!);
    if (text === false) continue;
    told.add(key); count.disagree++;
    const [x, y] = [a.r.rule, b.r.rule], stricter = how === "strict" ? (a.act.do === "stop" ? x : y) : undefined, other = stricter === x ? y : x;
    add(b.r.book, {
      kind: "disagree", level: "stop", at: ["rules", y.id], rules: [x.id, y.id], example: flat(got.example!),
      says: `${x.id} and ${y.id} can both apply on ${where.at}: ${x.id} ${actText(a)}${text ? ` (${text[0]})` : ""}, ${y.id} ${actText(b)}${text ? ` (${text[1]})` : ""}`,
      fixes: stricter ? [`on ${stricter.id}, beats: [${other.id}]`, `narrow one of the two conditions so that they cannot meet`] : a.act.do === "ask" && b.act.do === "ask" ? [`on ${y.id}, also: [${x.id}], if both should say yes`, `on ${y.id}, beats: [${x.id}], if only ${y.id} should ask`] : [`on ${x.id}, beats: [${y.id}], or the other way round`, `narrow one of the two conditions so that they cannot meet`],
    });
  }
  count.settled = settled.size; count.unsure = unsure.length;
  // Where one stops and the other asks the stop holds whether they meet or not, so all of those are one line.
  const quiet = unsure.filter((u) => clash(u.a, u.b) === "strict"), loud = unsure.filter((u) => !quiet.includes(u)), pairs = (list: typeof unsure) => { const t = [...new Set(list.map((u) => `${u.a.r.rule.id} and ${u.b.r.rule.id}`))]; return t.length > 6 ? `${t.slice(0, 6).join(", ")} and ${t.length - 6} more` : t.join(", "); };
  if (quiet.length) add(books[0]!, { kind: "cannot tell", level: "note", at: ["rules"], rules: [...new Set(quiet.flatMap((u) => [u.a.r.rule.id, u.b.r.rule.id]))], says: `whether these can apply at once could not be worked out; if they do, the one that stops holds over the one that asks: ${pairs(quiet)}` });
  for (const { a, b, beyond } of loud.slice(0, 20)) add(b.r.book, { kind: "cannot tell", level: "note", at: ["rules", b.r.rule.id], rules: [a.r.rule.id, b.r.rule.id], says: `whether ${a.r.rule.id} and ${b.r.rule.id} can disagree could not be worked out${beyond.length ? `, for ${beyond.slice(0, 2).map((x) => `"${x}"`).join(" and ")}` : ""}` });
  if (loud.length > 20) add(loud[20]!.b.r.book, { kind: "cannot tell", level: "note", at: ["rules"], says: `and ${loud.length - 20} more pairs that could not be worked out` });
  if (settled.size) add(books[0]!, { kind: "settled", level: "note", at: ["rules"], says: `${settled.size} ${settled.size === 1 ? "pair" : "pairs"} of rules can apply at once over different things, one stopping and the other asking; the stop holds` });
  return count;
}
const flat = (e: Example): Record<string, unknown> => { const out: Record<string, unknown> = { ...e.facts }; const go = (o: Record<string, unknown>, at: string) => { for (const [k, v] of Object.entries(o)) { const p = at ? `${at}.${k}` : k; if (v && typeof v === "object" && !Array.isArray(v) && !("amount" in v && "currency" in v)) go(v as Record<string, unknown>, p); else out[p] = v; } }; go(e.fields, ""); go(e.roots, ""); return out; };
export const exampleText = (e: Record<string, unknown>): string => Object.entries(e).map(([k, v]) => `${k} ${say(v)}`).join(", ") || "any call";

function one(r: ReadyRule, f: F, act: One["act"], row?: number): One {
  const vars = new Set<string>(), box = new Map<string, Set<string>>();
  const go = (x: F, top: boolean): void => {
    if (x.k === "and" || x.k === "or") for (const y of x.of) go(y, top && x.k === "and");
    else if (x.k === "lin") Object.keys(x.t).forEach((k) => vars.add(k));
    else if (x.k === "word") { vars.add(x.v); if (top && !x.part.not) { const had = box.get(x.v); box.set(x.v, new Set(had ? x.part.words.filter((w) => had.has(w)) : x.part.words)); } }
    else if (x.k === "has" || x.k === "list") vars.add(x.v);
    else if (x.k === "maybe") walk(x.node, (n) => { const p = dotted(n); if (p) vars.add(p.join(".")); });
  };
  go(f, true);
  return { r, f, act, vars, box, ...(row !== undefined ? { row } : {}) };
}
const apart = (a: Map<string, Set<string>>, b: Map<string, Set<string>>): boolean => { for (const [k, x] of a) { const y = b.get(k); if (y && ![...x].some((w) => y.has(w))) return true; } return false; };
const ordered = (a: ReadyRule, b: ReadyRule) => [a, b].some((x, i) => { const y = i ? a : b; return [...(x.rule.beats ?? []), ...(x.rule.also ?? [])].some((id) => id === y.rule.id || id === `${y.book.book.name}/${y.rule.id}`); });
/** "strict": one stops where the other asks. "both": two that cannot be done at once. */
function clash(a: One, b: One): "strict" | "both" | undefined {
  const [x, y] = [a.act, b.act], kinds = new Set([x.do, y.do]);
  if (kinds.has("allow") && (kinds.has("stop") || kinds.has("ask"))) return "both";
  if (x.do === "set" && y.do === "set") return x.field === y.field && JSON.stringify(x.to) !== JSON.stringify(y.to) ? "both" : undefined;
  if (x.do === "ask" && y.do === "ask") return JSON.stringify(x.who) !== JSON.stringify(y.who) ? "both" : undefined;
  return kinds.has("stop") && kinds.has("ask") ? "strict" : undefined;
}
/** Two that set one field may still come to the same value on the case at hand; then that case shows nothing. */
function valueClash(a: One, b: One, e: Example, place: Place): [string, string] | undefined | false {
  if (a.act.do !== "set" || b.act.do !== "set") return undefined;
  const v = [a, b].map((o) => { const t = tryOn(o.r, e, place); return o.r.also ? t.also : (o.act as { to: unknown }).to; });
  return v.some(unclear) ? undefined : JSON.stringify(v[0]) === JSON.stringify(v[1]) ? false : [say(v[0]), say(v[1])];
}
const whoText = (w: Who): string => (Array.isArray(w) ? w.map(whoText).join(" and then ") : w === "person" ? "the person" : "group" in w ? w.group : "table" in w ? `whoever the table ${w.table.split(".")[0]} names` : `whoever ${w.call} gives`);
const actText = (o: One): string => { const t = o.act; return `${t.do === "stop" ? "stops it" : t.do === "ask" ? `asks ${whoText(t.who)}` : t.do === "allow" ? "lets it go with no yes" : t.do === "set" ? `sets ${t.field}` : t.do}${o.row !== undefined ? ` by row ${o.row + 1} of its table` : ""}`; };
const coinOf = (list: One[]): string | undefined => { let c: string | undefined; for (const o of list) if (o.r.tree) walk(o.r.tree, (n) => { if (n.k === "money") c ??= n.currency; }); return c ?? list[0]?.r.book.book.currency; };
function placesFor(list: One[], known: Known): Place {
  const c = known.calls?.find((x) => list.every((o) => o.r.on.some((y) => watches(y, x as Place))));
  return c ? { call: c.call, platform: c.platform, record: c.record, effect: c.effect } : placeFor(list.find((o) => o.r.on[0]?.kind === "call")?.r ?? list[0]!.r, known);
}
/** Everywhere `b` looks, `a` looks as well. */
const covers = (a: ReadyRule, b: ReadyRule, known: Known): boolean => b.on.every((o) => a.on.some((p) => p.text === o.text || (p.kind === "any" && o.kind !== "answer" && o.kind !== "start" && o.kind !== "tool") || (p.kind === "call" && o.kind === "call" && fits(p.pattern, o.pattern)) || (p.kind === "effect" && o.kind === "effect" && o.effects.every((e) => p.effects.includes(e))) || (known.calls !== undefined && o.kind === "call" && known.calls.some((c) => watches(o, c as Place)) && known.calls.filter((c) => watches(o, c as Place)).every((c) => watches(p, c as Place)))));
