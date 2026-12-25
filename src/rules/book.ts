// Rule books made ready to use: every condition read and compiled once, so that hundreds of them take no time per call.
import { CalendarError, dayOf, isDate, working } from "./days.ts";
import { dotted, LanguageError, parse, print, walk, type Node } from "./language.ts";
import { readOn, watches, type On, type Place } from "./place.ts";
import { asCell, lookUp, ready as readyTable, type CellFault, type ReadyTable } from "./tables.ts";
import type { Fact, FactRead, Rule, RuleBook, Table } from "./types.ts";
import { compile, compileDay, inCurrency, joined, say, toNumber, Unclear, unclear, type Cx, type Env, type Fn } from "./work.ts";
import { isMoney } from "./numbers.ts";

export interface ReadyRule {
  rule: Rule; book: ReadyBook;
  /** Lower comes first and cannot be loosened by what comes after: 0 for the lead's own books. */
  layer: number;
  on: On[];
  when?: Fn; tree?: Node;
  held: "code" | "read";
  /** The value worked out for `need.that`, `limit.of`, `set.to` or `ask.not`. */
  also?: Fn; alsoTree?: Node;
}
export interface ReadyBook { book: RuleBook; env: Env; /** By id: the version that holds now, or the last there is. */ tables: Map<string, ReadyTable>; /** Every version of each. */ versions: Map<string, ReadyTable[]>; /** Whose day the rules are taken as of. */ day?: Fn; rules: ReadyRule[]; words: Map<string, Node>; at: Map<string, { on: On[]; run: Fn; tree: Node }[]>; reads: Map<string, { on: On[]; read: FactRead }[]> }
/** Something in a book that cannot be read. `at` is its place: ["rules", "PAY-04", "when"]. */
export interface Fault { at: string[]; says: string; pointed?: string }

export const heldBy = (r: Rule): "code" | "read" => r.held ?? (!r.when && r.on !== undefined && [r.on].flat().every((o) => o === "answer") && (r.then?.do === "stop" || r.then?.do === "ask") ? "read" : "code");
export const formula = (v: unknown): string | undefined => (typeof v === "string" && /^\s*=(?!=)/.test(v) ? v.replace(/^\s*=/, "") : undefined);

/** A text with values to put into it, as in a tool: "email = '{client}'". Each piece is text or what stands in braces. Text that has braces of its own is written after "=", in quotes. */
export function pieces(v: unknown): (string | { source: string })[] | undefined {
  if (typeof v !== "string" || formula(v) !== undefined) return undefined;
  const out: (string | { source: string })[] = [];
  let from = 0;
  for (const m of v.matchAll(/\{([^{}]*)\}/g)) { if (m.index > from) out.push(v.slice(from, m.index)); out.push({ source: m[1]! }); from = m.index + m[0].length; }
  if (!out.length) return undefined;
  if (from < v.length) out.push(v.slice(from));
  return out;
}
/** Everything to be worked out in a value of any shape, and where it stands. `inside`: within a text. */
export function sources(v: unknown, at: string[] = []): { at: string[]; source: string; inside?: true }[] {
  const f = formula(v), p = pieces(v);
  if (f !== undefined) return [{ at, source: f }];
  if (p) return p.flatMap((x) => (typeof x === "string" ? [] : [{ at, source: x.source, inside: true as const }]));
  return v && typeof v === "object" ? Object.entries(v).flatMap(([k, x]) => sources(x, [...at, k])) : [];
}
/** Fills in what is written after "=" and what stands in braces, at any depth. Where one of them is not known, nothing is given. */
export function filler(v: unknown, env: Env): Fn {
  const f = formula(v), p = pieces(v), names = [...env.words.keys()];
  if (f !== undefined) return compile(parse(f, names), env);
  if (p) { const all = p.map((x) => (typeof x === "string" ? x : ([x.source.trim(), compile(parse(x.source, names), env)] as const))); return (cx) => joined(all.map((x) => (typeof x === "string" ? x : [x[0], x[1](cx)] as const))); }
  if (Array.isArray(v)) { const all = v.map((x) => filler(x, env)); return (cx) => { const out = all.map((x) => x(cx)); return out.find(unclear) ?? out; }; }
  if (v && typeof v === "object" && !isMoney(v)) { const all = Object.entries(v).map(([k, x]) => [k, filler(x, env)] as const); return (cx) => { const out = all.map(([k, x]) => [k, x(cx)] as const); return out.find(([, x]) => unclear(x))?.[1] ?? Object.fromEntries(out); }; }
  return () => v;
}

/** Facts as a person writes them down, in a test or in a try: "25 GBP", or 25 in a book with one currency. */
export function written(book: RuleBook, facts: Record<string, unknown>): Record<string, unknown> {
  const coin = (v: unknown, f: { type: string; currency?: string } | undefined): unknown => {
    if (f?.type !== "money") return v;
    const m = typeof v === "string" ? /^\s*(-?\d[\d,]*(?:\.\d+)?|-?\.\d+)\s*([A-Z]{3})\s*$/.exec(v) : null, bare = f.currency ?? book.currency;
    return m ? { amount: Number(m[1]!.replaceAll(",", "")), currency: m[2]! } : typeof v === "number" && bare ? { amount: v, currency: bare } : v;
  };
  return Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, coin(v, book.facts?.[k])]));
}

/** Reads a whole book. What cannot be read is told in `faults`, and at run time stops any call it is about. */
export function ready(book: RuleBook, layer = 0): { ready: ReadyBook; faults: Fault[] } {
  const faults: Fault[] = [];
  const fault = (at: string[], e: unknown) => { faults.push(e instanceof LanguageError ? { at, says: e.says, pointed: e.message.slice(e.says.length + 1) } : { at, says: (e as Error).message }); };
  const names = Object.keys(book.words ?? {}).map((w) => w.toLowerCase());
  /** What is put into the fields of a call, or into one field, has to be readable as well. */
  const fits = (at: string[], v: unknown): boolean => { let good = true; for (const x of sources(v, at)) try { parse(x.source, names); } catch (e) { good = false; fault(x.at, x.inside && e instanceof LanguageError ? new Error(`{${x.source}} cannot be filled in: ${e.says}. If the braces belong to the text, write it in quotes after "=": '= "…"'`) : e); } return good; };
  const read = (at: string[], source: unknown): Node | undefined => {
    if (typeof source !== "string") { fault(at, new Error(`expected a condition in text, not ${JSON.stringify(source)}`)); return undefined; }
    try { return parse(source, names); } catch (e) { fault(at, e); return undefined; }
  };

  const words = new Map<string, Node>();
  for (const [w, source] of Object.entries(book.words ?? {})) { const n = read(["words", w], source); if (n) words.set(w.toLowerCase(), n); }
  for (const w of words.keys()) {
    const trail: string[] = [];
    const round = (x: string): boolean => { if (trail.includes(x)) return true; trail.push(x); let hit = false; const n = words.get(x); if (n) walk(n, (y) => { if (y.k === "word" && !hit) hit = round(y.word); }); trail.pop(); return hit; };
    if (round(w)) { fault(["words", w], new Error(`"${w}" is explained by itself`)); }
  }

  let days = working();
  try { days = working(book.calendar); } catch (e) { fault(["calendar"], e instanceof CalendarError ? e : (e as Error)); }

  const tables = new Map<string, ReadyTable>(), versions = new Map<string, ReadyTable[]>(), columns = new Map<Table, Fn[]>();
  for (const t of book.tables ?? []) {
    try {
      const r = readyTable(t);
      tables.set(t.id, r.ready);
      versions.set(t.id, [...(versions.get(t.id) ?? []), r.ready]);
      for (const f of r.faults) faults.push(cellFault(t.id, f));
    } catch (e) { fault(["tables", t.id], e); }
  }
  const env: Env = {
    facts: Object.assign(Object.create(null) as Record<string, Fact>, book.facts), words, currency: book.currency, rates: book.rates, days,
    look(id, given, cx) { const v = look(out, id, given, cx); return "rows" in v ? v.got : v.why; },
  };
  const at: ReadyBook["at"] = new Map(), reads: ReadyBook["reads"] = new Map();
  const out: ReadyBook = { book, env, tables, versions, rules: [], words, at, reads };
  if (book.day !== undefined) { const n = read(["day"], book.day); out.day = n ? compile(n, env) : () => new Unclear("unknown", "the day whose rules hold cannot be read"); }
  for (const t of book.tables ?? []) columns.set(t, t.in.map((c) => { const n = read(["tables", t.id, "in", c.name], c.is ?? pathText(c.name)); return n ? compileDay(n, env) : () => new Unclear("unknown", `the column ${c.name} cannot be read`); }));
  columnsOf.set(out, columns);

  // Facts found in the call's own fields. Their expressions see the call and not the other facts, so none can go round in a ring.
  const bare: Env = { ...env, facts: Object.create(null) as Record<string, Fact>, words: new Map() };
  for (const [name, f] of Object.entries(book.facts ?? {})) {
    if (f.at !== undefined) at.set(name, Object.entries(typeof f.at === "string" ? { "*": f.at } : f.at).flatMap(([on, source]) => { try { const tree = parse(source); return [{ on: on.split(/\s*,\s*/).map(readOn), run: compile(tree, bare), tree }]; } catch (e) { fault(["facts", name, "at", ...(typeof f.at === "string" ? [] : [on])], e); return []; } }));
    if (f.read) reads.set(name, (typeof f.read.call === "string" ? [["*", f.read as FactRead] as const] : Object.entries(f.read as Record<string, FactRead>)).map(([on, r]) => { fits(["facts", name, "read", ...(on === "*" && typeof f.read!.call === "string" ? [] : [on]), "with"], r?.with); return { on: on.split(/\s*,\s*/).map(readOn), read: r }; }));
  }

  for (const rule of book.rules ?? []) {
    const one: ReadyRule = { rule, book: out, layer, on: [rule.on].flat().filter((o) => typeof o === "string").map(readOn), held: heldBy(rule) };
    const stuck = (why: string): Fn => () => new Unclear("unknown", why);
    if (rule.when !== undefined) { const n = read(["rules", rule.id, "when"], rule.when); if (n) { one.tree = n; one.when = compile(n, env); } else one.when = stuck("its condition cannot be read"); }
    const t = rule.then, part = t?.do === "need" ? ["that", t.that] : t?.do === "limit" && t.of !== "calls" ? ["of", t.of] : t?.do === "set" ? ["to", formula(t.to)] : t?.do === "ask" ? ["not", t.not] : t?.do === "only" ? ["where", t.where] : undefined;
    if (part && part[1] !== undefined) { const n = read(["rules", rule.id, "then", part[0] as string], part[1]); if (n) { one.alsoTree = n; one.also = compile(n, env); } else one.also = stuck(`its "${part[0]}" cannot be read`); }
    if (t?.do === "need") fits(["rules", rule.id, "then", "with"], t.with);
    // A value of its own shape, or a text with blanks. One formula by itself is read above.
    if (t?.do === "set" && formula(t.to) === undefined && sources(t.to).length) one.also = fits(["rules", rule.id, "then", "to"], t.to) ? filler(t.to, env) : stuck(`its "to" cannot be read`);
    out.rules.push(one);
  }
  return { ready: out, faults };
}
const cellFault = (table: string, f: CellFault): Fault => { const [says, ...rest] = f.says.split("\n"); return { at: ["tables", table, "rows", String(f.row + 1), f.column], says: says!, ...(rest.length ? { pointed: rest.join("\n") } : {}) }; };
/** A fact's name as an expression: "supplier.new" and "po number" alike. */
const pathText = (name: string) => (/^[\p{L}_$][\p{L}\p{N}_$.-]*$/u.test(name) ? name : `sent[${JSON.stringify(name)}]`);

const columnsOf = new WeakMap<ReadyBook, Map<Table, Fn[]>>();
/** The day whose rules hold for this case, worked out once. */
export function asOf(b: ReadyBook, cx: Cx): string | Unclear {
  if (!b.day) return cx.case.today;
  if (cx.case.as === undefined || (unclear(cx.case.as) && cx.case.as.kind === "unread")) {
    const saw = cx.saw, v = b.day(cx);
    cx.saw = saw;
    cx.case.as = unclear(v) ? new Unclear(v.kind, `the day whose rules hold is not known: ${v.why}`, v.name) : isDate(v) ? dayOf(v, b.env.days.zone) : new Unclear("kind", `the day whose rules hold comes to ${say(v)}, which is not a date`);
  }
  return cx.case.as;
}
/** Finds the rows for this case. */
export function look(b: ReadyBook, id: string, given: Record<string, unknown>, cx: Cx): { rows: number[]; got: unknown } | { why: Unclear } {
  const all = b.versions.get(id);
  let t = all?.[0];
  if (all && (all.length > 1 || t!.table.starts || t!.table.ends)) {
    const day = asOf(b, cx);
    if (unclear(day)) return { why: day };
    t = all.find((x) => (!x.table.starts || day >= x.table.starts) && (!x.table.ends || day <= x.table.ends));
    if (!t) return { why: new Unclear("unknown", `no version of the table "${id}" holds on ${day}`, id) };
  }
  const columns = t && columnsOf.get(b)!.get(t.table);
  if (!t || !columns) return { why: new Unclear("unknown", `there is no table "${id}"`, id) };
  const values: (number | string)[] = [];
  for (const [i, c] of t.table.in.entries()) {
    let v = Object.hasOwn(given, c.name) ? given[c.name] : columns[i]!(cx);
    // A column that is one of the call's own numbers, with no fact between.
    if (c.type === "money" && !Object.hasOwn(given, c.name) && typeof v === "number") { const n = parse(c.is ?? pathText(c.name)), p = dotted(n)?.join("."); if (p && !b.env.facts[p]) v = coined(v, n, cx, c as { type: "money"; currency?: string }, c.name); }
    if (c.type === "money" && c.currency && isMoney(v) && v.currency !== c.currency && b.env.rates) v = inCurrency(v, c.currency, b.env);
    if (unclear(v)) return { why: v };
    const cell = asCell(c, v, b.env.days.zone);
    if (unclear(cell)) return { why: cell };
    values.push(cell);
  }
  return lookUp(t, values);
}

/**
 * A bare amount of the call, as money in whole pounds. Some platforms count in pence, and then 5000 is 50. "amount / 100",
 * which says the same by hand, is taken for the amount itself, since the yen has no hundredths. Other sums stay as written.
 */
export function coined(v: unknown, at: Node | readonly string[] | undefined, cx: Cx, f: Pick<Fact, "type" | "currency"> | undefined, name: string, from?: { call: string; answer: unknown }): unknown {
  const coin = cx.case.coin;
  if (!coin || !at || f?.type !== "money" || unclear(v)) return v;
  let path: readonly string[] | undefined, by = 1;
  if (Array.isArray(at)) path = at;
  else { const n = at as Node; path = dotted(n); if (!path && n.k === "sum" && n.op === "/" && n.b.k === "lit" && n.b.v === 100) { path = dotted(n.a); by = 100; } }
  if (!path || (!from && path[0] !== "sent" && Object.hasOwn(cx.case.roots, path[0]!) && cx.case.roots[path[0]!] !== undefined)) return v;
  if (!from && path[0] === "sent") path = path.slice(1);
  const money = isMoney(v), n = money ? v.amount : toNumber(v);
  if (typeof n !== "number") return v;
  const usual = money ? v.currency.toUpperCase() : f.currency ?? cx.env.currency, a = coin(money ? [...path, "amount"] : path, Number((n * by).toPrecision(15)), usual, from);
  if (!a) return v;
  // Divided by hand though the platform does not count in pence: that is what the book says, and it stays.
  if (by !== 1 && (a.unsure || a.amount === n * by)) return a.amount === n * by && a.currency && !a.unsure && usual !== a.currency ? { amount: n, currency: a.currency } : v;
  if (a.unsure) return new Unclear("kind", `${name} is ${say(v)}, and ${a.unsure}`, name);
  const currency = a.currency ?? usual;
  return currency ? { amount: a.amount, currency } : a.amount;
}

/** How a fact is found for one call: its `at` for that call, else a field of its own name; else the read that gives it. */
export function finder(b: ReadyBook, place: Place): (name: string, cx: Cx) => unknown {
  const chosen = new Map<string, { run: Fn; tree: Node } | undefined>();
  return (name, cx) => {
    if (!chosen.has(name)) chosen.set(name, b.at.get(name)?.find((x) => x.on.some((o) => (o.kind === "any" ? true : watches(o, place)))));
    const at = chosen.get(name), f = b.env.facts[name];
    if (at) {
      const frame = cx.frame, saw = cx.saw;
      cx.frame = undefined; cx.saw = undefined;
      const v = at.run(cx);
      cx.frame = frame; cx.saw = saw;
      if (!(unclear(v) && v.kind === "missing")) return coined(v, at.tree, cx, f, name);
    }
    let v: unknown = cx.case.fields;
    if (Object.hasOwn(cx.case.fields, name)) v = cx.case.fields[name];
    else for (const p of name.split(".")) { v = typeof v === "object" && v !== null && !Array.isArray(v) && Object.hasOwn(v, p) ? (v as Record<string, unknown>)[p] : undefined; if (v === undefined) break; }
    if (v !== undefined && v !== null && v !== "") return coined(v, Object.hasOwn(cx.case.fields, name) ? [name] : name.split("."), cx, f, name);
    if (readFor(b, name, place)) return new Unclear("unread", `${name} has not been read yet`, name);
    return new Unclear("missing", `${name} is not there`, name);
  };
}
export const readFor = (b: ReadyBook, name: string, place: Place): FactRead | undefined => b.reads.get(name)?.find((x) => x.on.some((o) => o.kind === "any" || watches(o, place)))?.read;
export { print };
