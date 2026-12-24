// The language of `when` and `that`: "amount > 5000 GBP and supplier.country not in ["GB", "IE"]". It reads and compares,
// and can do nothing else. It has no loops of its own: `any`, `count` and the rest go once through a list that is there.
import { isDay, type Unit } from "./days.ts";

export interface At { at: number; to: number }
export type Node = At & (
  | { k: "lit"; v: number | string | boolean | null; /** A share, as 5% is of one. */ percent?: true }
  | { k: "date"; v: string }
  | { k: "money"; amount: number; currency: string }
  | { k: "span"; n: number; unit: Unit }
  | { k: "name"; name: string }
  | { k: "word"; word: string }
  | { k: "get"; of: Node; name: string }
  | { k: "index"; of: Node; i: Node }
  | { k: "filter"; of: Node; test: Node }
  | { k: "list"; items: Node[] }
  | { k: "call"; fn: string; args: Node[]; named: Record<string, Node> }
  | { k: "not"; of: Node }
  | { k: "neg"; of: Node }
  | { k: "empty"; of: Node; no: boolean }
  | { k: "works"; of: Node; no: boolean }
  | { k: "clock"; of: Node; time: string }
  | { k: "and" | "or"; a: Node; b: Node }
  | { k: "cmp"; op: Compare; a: Node; b: Node }
  | { k: "sum"; op: "+" | "-" | "*" | "/"; a: Node; b: Node }
);
export type Compare = "==" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "not in" | "contains" | "starts with" | "ends with" | "like";

/** What may be called, how many values it takes, and what it gives. */
export const FUNCTIONS: Record<string, { args: [number, number]; about: string; /** The second value is a test, tried on each of the list. */ each?: true }> = {
  count: { args: [1, 2], about: "how many are in a list, or how many pass a test: count(lines, amount > 500)", each: true },
  sum: { args: [1, 2], about: "the total of a list, or of something for each of it: sum(lines, quantity * price)", each: true },
  any: { args: [2, 2], about: "whether one or more pass a test: any(lines, amount < 0)", each: true },
  every: { args: [2, 2], about: "whether all pass a test; yes for an empty list", each: true },
  largest: { args: [1, 9], about: "the largest of a list, or of several values" },
  smallest: { args: [1, 9], about: "the smallest of a list, or of several values" },
  first: { args: [1, 1], about: "the first of a list" },
  last: { args: [1, 1], about: "the last of a list" },
  unique: { args: [1, 1], about: "a list without repeats" },
  abs: { args: [1, 1], about: "a number without its minus" },
  round: { args: [1, 2], about: "a number to so many places" },
  lower: { args: [1, 1], about: "text in small letters" },
  upper: { args: [1, 1], about: "text in capitals" },
  length: { args: [1, 1], about: "how many characters a text has" },
  or: { args: [2, 2], about: "the first, unless there is nothing there" },
  money: { args: [2, 2], about: "an amount and its currency as money: money(Total, CurrencyCode)" },
  amount: { args: [1, 1], about: "the number in some money" },
  currency: { args: [1, 1], about: "the currency of some money" },
  convert: { args: [2, 2], about: "money in another currency, at the book's rates: convert(total, \"EUR\")" },
  date: { args: [1, 1], about: "the day of a date and time" },
  days: { args: [2, 2], about: "days from one date to another" },
  working_days: { args: [2, 2], about: "working days after one date, up to and with another" },
  weekday: { args: [1, 1], about: "\"Monday\" and so on" },
  day: { args: [1, 1], about: "day of the month" },
  month: { args: [1, 1], about: "month, 1 to 12" },
  year: { args: [1, 1], about: "year" },
  month_end: { args: [1, 1], about: "the last day of a date's month" },
  look: { args: [1, 1], about: "the row a table gives: look(\"approvals\").level. Its inputs are the facts of the same name, or given: look(\"rates\", country: \"IE\")" },
  earlier: { args: [1, 1], about: "the last answer of an earlier call: earlier(\"xero.accounting.contacts.get\").Contacts" },
  done: { args: [1, 1], about: "whether a call was made earlier: done(\"xero.accounting.invoices.get\")" },
};

export class LanguageError extends Error {
  override name = "LanguageError";
  source: string; at: number; to: number; says: string;
  constructor(source: string, at: number, to: number, says: string) {
    super(`${says}\n${pointed(source, at, to)}`);
    this.source = source; this.at = at; this.to = Math.max(to, at + 1); this.says = says;
  }
}
/** The line it is on, with a mark under the place. */
export function pointed(source: string, at: number, to = at + 1): string {
  const from = source.lastIndexOf("\n", at - 1) + 1, end = source.indexOf("\n", at) < 0 ? source.length : source.indexOf("\n", at);
  const start = Math.max(from, at - 60), line = source.slice(start, Math.min(end, start + 110));
  return `  ${line}\n  ${" ".repeat(at - start)}${"^".repeat(Math.max(1, Math.min(to, end, start + 110) - at))}`;
}

// ---- words

type Token = { t: "num" | "str" | "name" | "word" | "date" | "time" | "money" | "sym" | "end"; v: string; at: number; to: number };
const SYMBOL: Record<string, string> = { "£": "GBP", "€": "EUR", "¥": "JPY", "₹": "INR" };
let codes: Set<string> | undefined;
export const isCurrency = (code: string): boolean => (codes ??= new Set(Intl.supportedValuesOf("currency"))).has(code);
const KEPT = new Set(["and", "or", "not", "in", "is", "contains", "between", "like", "true", "false", "yes", "no", "none", "null"]);
const MOST = 10000, DEEP = 80;

function tokens(source: string, words: readonly string[]): Token[] {
  if (source.length > MOST) throw new LanguageError(source, MOST, MOST + 1, `a condition is at most ${MOST} characters`);
  const out: Token[] = [];
  const low = words.length ? source.toLowerCase() : "";
  const re = /\s+|(\d{4}-\d\d-\d\d(?![\w-]))|(\d\d:\d\d(?!\d))|(\d+(?:\.\d+)?)|"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|([£€¥₹])\s*(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)|([\p{L}_$@][\p{L}\p{N}_$@-]*)|(==|!=|<>|>=|<=|[-+*/%<>=()[\]{}.,:])/uy;
  let at = 0;
  next: while (at < source.length) {
    if (words.length && (at === 0 || !/[\p{L}\p{N}_.]/u.test(source[at - 1]!))) {
      for (const w of words) if (low.startsWith(w, at) && !/[\p{L}\p{N}_-]/u.test(source[at + w.length] ?? " ") && !/^\s*\(/.test(source.slice(at + w.length))) { out.push({ t: "word", v: w, at, to: at + w.length }); at += w.length; continue next; }
    }
    re.lastIndex = at;
    const m = re.exec(source);
    if (!m) {
      const c = source.slice(at, at + 2);
      const hint = c === "&&" ? "write \"and\"" : c === "||" ? "write \"or\"" : c[0] === "!" ? "write \"not\"" : c[0] === "$" ? "say which dollars, such as 5000 USD" : c[0] === "\"" || c[0] === "'" ? "this text has no closing quote" : `there is no "${c[0]}" in conditions`;
      throw new LanguageError(source, at, at + (/^(&&|\|\|)$/.test(c) ? 2 : 1), hint);
    }
    const to = re.lastIndex, push = (t: Token["t"], v: string) => out.push({ t, v, at, to });
    if (m[1] !== undefined) { if (!isDay(m[1])) throw new LanguageError(source, at, to, `there is no day ${m[1]}`); push("date", m[1]); }
    else if (m[2] !== undefined) push("time", m[2]);
    else if (m[3] !== undefined) {
      const comma = /^,\d{3}(?!\d)/.exec(source.slice(to));
      if (comma) throw new LanguageError(source, at, to + 4, `write ${m[3]}${comma[0].slice(1)} with no comma, or put a space after the comma if these are two numbers`);
      push("num", m[3]);
    } else if (m[4] !== undefined || m[5] !== undefined) push("str", (m[4] ?? m[5])!.replace(/\\(.)/g, "$1"));
    else if (m[6] !== undefined) push("money", `${m[7]!.replace(/,/g, "")} ${SYMBOL[m[6]]}`);
    else if (m[8] !== undefined) {
      const name = m[8].replace(/-+$/, "");
      if (name === "$") throw new LanguageError(source, at, at + 1, "say which dollars, such as 5000 USD");
      out.push({ t: "name", v: name, at, to: at + name.length });
      at += name.length;
      continue;
    } else if (m[9] !== undefined) push("sym", m[9] === "<>" ? "!=" : m[9] === "=" ? "==" : m[9]);
    at = to;
  }
  out.push({ t: "end", v: "", at: source.length, to: source.length });
  return out;
}

// ---- reading

/** Reads a condition. `words`: names with a fixed meaning, which may be of several words. */
export function parse(source: string, words: Iterable<string> = []): Node {
  const all = tokens(source, [...words].map((w) => w.toLowerCase()).sort((a, b) => b.length - a.length));
  let i = 0, deep = 0;
  const now = () => all[i]!;
  const is = (v: string) => now().v === v && (now().t === "sym" || now().t === "name");
  const take = (v: string) => (is(v) ? (i++, true) : false);
  const seen = (t: Token) => (t.t === "end" ? "the end" : t.t === "str" ? "this text" : `"${t.v}"`);
  const fail = (says: string, t: Token = now()): never => { throw new LanguageError(source, t.at, t.to, says); };
  const need = (v: string, why: string) => { if (!take(v)) fail(`expected "${v}" ${why}, not ${seen(now())}`); };
  const last = () => all[i - 1]!.to;
  const within = <T>(read: () => T): T => { if (++deep > DEEP) fail("too many brackets inside brackets"); const out = read(); deep--; return out; };

  const either = (): Node => within(() => { let a = both(); while (take("or")) { const b = both(); a = { k: "or", a, b, at: a.at, to: b.to }; } return a; });
  const both = (): Node => { let a = not(); while (take("and")) { const b = not(); a = { k: "and", a, b, at: a.at, to: b.to }; } return a; };
  const not = (): Node => { const from = now().at; if (take("not")) { const of = within(not); return { k: "not", of, at: from, to: of.to }; } return test(); };

  const ORDER = ["<", "<=", ">", ">=", "==", "!="];
  const test = (): Node => {
    const a = sum();
    let out: Node | undefined, left = a;
    while (now().t === "sym" && ORDER.includes(now().v)) {
      const op = all[i++]!.v as Compare, b = sum();
      const one: Node = { k: "cmp", op, a: left, b, at: left.at, to: b.to };
      // "1000 < amount <= 5000" is both at once.
      out = out ? { k: "and", a: out, b: one, at: out.at, to: one.to } : one;
      left = b;
    }
    if (out) return out;
    const cmp = (op: Compare): Node => { const b = sum(); return { k: "cmp", op, a, b, at: a.at, to: b.to }; };
    if (take("in")) return cmp("in");
    if (take("contains")) return cmp("contains");
    if (take("like")) return cmp("like");
    if ((is("starts") || is("ends")) && all[i + 1]?.v === "with") { const op = `${all[i]!.v} with` as Compare; i += 2; return cmp(op); }
    if (is("not") && ["in", "contains", "like", "starts", "ends", "between"].includes(all[i + 1]?.v ?? "")) {
      i++;
      if (take("in")) return cmp("not in");
      const of = tail(a);
      return { k: "not", of, at: a.at, to: of.to };
    }
    if (is("between")) return tail(a);
    if (take("is")) {
      const no = take("not");
      if (take("empty")) return { k: "empty", of: a, no, at: a.at, to: last() };
      if (is("a") && all[i + 1]?.v === "working" && all[i + 2]?.v === "day") { i += 3; return { k: "works", of: a, no, at: a.at, to: last() }; }
      if (take("in")) return cmp(no ? "not in" : "in");
      const words = { over: ">", above: ">", under: "<", below: "<" } as Record<string, Compare>;
      const word = now().t === "name" ? words[now().v] : undefined;
      if (word) { i++; const c = cmp(word); return no ? { k: "not", of: c, at: c.at, to: c.to } : c; }
      return cmp(no ? "!=" : "==");
    }
    return a;
  };
  const tail = (a: Node): Node => {
    if (take("between")) {
      const low = sum(); need("and", "between the two ends"); const high = sum();
      const at = { at: a.at, to: high.to };
      return { k: "and", a: { k: "cmp", op: ">=", a, b: low, ...at }, b: { k: "cmp", op: "<=", a, b: high, ...at }, ...at };
    }
    const op = (is("starts") || is("ends") ? `${now().v} with` : now().v) as Compare;
    i += op.endsWith("with") ? 2 : 1;
    const b = sum();
    return { k: "cmp", op, a, b, at: a.at, to: b.to };
  };
  const sum = (): Node => {
    let a = product();
    while ((is("+") || is("-")) && now().t === "sym") { const op = all[i++]!.v as "+" | "-"; const b = product(); a = { k: "sum", op, a, b, at: a.at, to: b.to }; }
    if (is("at") && (all[i + 1]?.t === "time" || all[i + 1]?.t === "str")) {
      i++;
      const t = all[i++]!;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.v)) fail(`"${t.v}" is not a time; write 09:00`, t);
      return { k: "clock", of: a, time: t.v, at: a.at, to: t.to };
    }
    return a;
  };
  const product = (): Node => { let a = unary(); while (is("*") || is("/")) { const op = all[i++]!.v as "*" | "/"; const b = unary(); a = op === "*" && b.k === "span" && a.k !== "span" ? { k: "sum", op, a: b, b: a, at: a.at, to: b.to } : { k: "sum", op, a, b, at: a.at, to: b.to }; } return a; };
  const unary = (): Node => { const from = now().at; if (now().t === "sym" && take("-")) { const of = within(unary); return of.k === "lit" && typeof of.v === "number" ? { ...of, v: -of.v, at: from } : of.k === "money" ? { ...of, amount: -of.amount, at: from } : { k: "neg", of, at: from, to: of.to }; } return path(); };

  const path = (): Node => {
    let a = atom();
    for (;;) {
      if (is(".") && now().t === "sym") {
        i++;
        const w = now();
        if (w.t !== "name" && w.t !== "str" && w.t !== "word") fail(`expected a field's name after the dot, not ${seen(w)}`);
        i++;
        a = { k: "get", of: a, name: w.t === "word" ? source.slice(w.at, w.to) : w.v, at: a.at, to: w.to };
      } else if (is("[")) {
        i++;
        const inside = either();
        need("]", "to close this");
        const at = { at: a.at, to: last() };
        a = inside.k === "lit" && typeof inside.v === "string" ? { k: "get", of: a, name: inside.v, ...at } : inside.k === "lit" && typeof inside.v === "number" ? { k: "index", of: a, i: inside, ...at } : { k: "filter", of: a, test: inside, ...at };
      } else return a;
    }
  };

  const UNIT = /^(minute|hour|day|week|month|year)s?$/;
  const atom = (): Node => {
    const w = all[i++]!, at = { at: w.at, to: w.to };
    if (w.t === "num") {
      const n = Number(w.v), then = now();
      if (then.v === "%" && then.t === "sym") { i++; return { k: "lit", v: Number(`${n}e-2`), percent: true, at: w.at, to: then.to }; }
      if (then.t === "name" && then.v === "working" && /^(day|hour)s?$/.test(all[i + 1]?.v ?? "")) { i += 2; return { k: "span", n, unit: `working ${all[i - 1]!.v.replace(/s$/, "")}` as Unit, at: w.at, to: last() }; }
      if (then.t === "name" && UNIT.test(then.v)) { i++; return { k: "span", n, unit: UNIT.exec(then.v)![1] as Unit, at: w.at, to: then.to }; }
      if (then.t === "name" && /^[A-Z]{3}$/.test(then.v)) { if (!isCurrency(then.v)) fail(`there is no currency ${then.v}`, then); i++; return { k: "money", amount: n, currency: then.v, at: w.at, to: then.to }; }
      if (then.t === "name" && !KEPT.has(then.v) && then.v !== "at") fail(`did not expect "${then.v}" after a number; a length of time is in minutes, hours, days, working days, weeks, months or years, and a currency is three capitals`, then);
      return { k: "lit", v: n, ...at };
    }
    if (w.t === "money") { const [n, c] = w.v.split(" "); return { k: "money", amount: Number(n), currency: c!, ...at }; }
    if (w.t === "str") return isDay(w.v) ? { k: "date", v: w.v, ...at } : { k: "lit", v: w.v, ...at };
    if (w.t === "date") return { k: "date", v: w.v, ...at };
    if (w.t === "word") return { k: "word", word: w.v, ...at };
    if (w.t === "time") fail("a time goes after a day: today at 09:00", w);
    if (w.t === "name") {
      if (w.v === "true" || w.v === "yes") return { k: "lit", v: true, ...at };
      if (w.v === "false" || w.v === "no") return { k: "lit", v: false, ...at };
      if (w.v === "null" || w.v === "none") return { k: "lit", v: null, ...at };
      if (/^[A-Z]{3}$/.test(w.v) && now().t === "num" && isCurrency(w.v)) { const n = all[i++]!; return { k: "money", amount: Number(n.v), currency: w.v, at: w.at, to: n.to }; }
      if (is("(")) {
        i++;
        const f = Object.hasOwn(FUNCTIONS, w.v) ? FUNCTIONS[w.v]! : fail(`there is no "${w.v}(...)"; there is ${Object.keys(FUNCTIONS).join(", ")}`, w);
        const args: Node[] = [], named: Record<string, Node> = {};
        while (!is(")")) {
          if (now().t === "end") fail(`expected ")" to close ${w.v}(`);
          if (now().t === "name" && all[i + 1]?.v === ":" && w.v === "look") { const n = all[i]!.v; i += 2; named[n] = either(); } else args.push(either());
          if (!take(",") && !is(")")) fail(`expected "," or ")" in ${w.v}(...), not ${seen(now())}`);
        }
        i++;
        const [least, most] = f.args;
        if (args.length < least || args.length > most) throw new LanguageError(source, w.at, last(), `${w.v}(...) takes ${least === most ? least : `${least} to ${most}`} value${most === 1 ? "" : "s"}, not ${args.length}`);
        const top = args[0]!;
        if (["look", "earlier", "done"].includes(w.v) && !(top.k === "lit" && typeof top.v === "string")) throw new LanguageError(source, top.at, top.to, `${w.v}(...) takes a name in quotes, so that it can be checked`);
        return { k: "call", fn: w.v, args, named, at: w.at, to: last() };
      }
      if (KEPT.has(w.v)) fail(w.v === "or" || w.v === "and" ? `expected something before "${w.v}"` : `did not expect "${w.v}" here`, w);
      return { k: "name", name: w.v, ...at };
    }
    if (w.v === "(") {
      const a = either();
      // ("GB", "IE") is a list, as people used to writing it so expect.
      if (is(",")) { const items = [a]; while (take(",")) items.push(either()); need(")", "to close the list"); return { k: "list", items, at: w.at, to: last() }; }
      need(")", "to close the bracket");
      return { ...a, at: w.at, to: last() };
    }
    if (w.v === "[") {
      const items: Node[] = [];
      while (!is("]")) { if (now().t === "end") fail("expected \"]\" to close the list"); items.push(either()); if (!take(",") && !is("]")) fail(`expected "," or "]" in the list, not ${seen(now())}`); }
      i++;
      return { k: "list", items, at: w.at, to: last() };
    }
    if (w.t === "end") return fail(all.length === 1 ? "there is nothing here" : "this stops too soon", w);
    return fail(`did not expect "${w.v}" here`, w);
  };

  const node = either();
  if (now().t !== "end") {
    const t = now(), was = all[i - 1];
    fail(t.t === "name" && was?.t === "name" ? `did not expect "${t.v}" after "${was.v}"; put text in quotes, and "and" or "or" between two tests` : `did not expect ${seen(t)} here`);
  }
  return node;
}

// ---- looking at what was read

export function children(n: Node): Node[] {
  switch (n.k) {
    case "get": case "not": case "neg": case "empty": case "works": case "clock": return [n.of];
    case "index": return [n.of, n.i];
    case "filter": return [n.of, n.test];
    case "list": return n.items;
    case "call": return [...n.args, ...Object.values(n.named)];
    case "and": case "or": case "cmp": case "sum": return [n.a, n.b];
    default: return [];
  }
}
export function walk(n: Node, see: (n: Node) => void): void { see(n); for (const c of children(n)) walk(c, see); }

/** A name and the fields after it: supplier.address.country. Undefined for anything else. */
export function dotted(n: Node): string[] | undefined {
  if (n.k === "name") return [n.name];
  if (n.k === "get") { const of = dotted(n.of); return of && [...of, n.name]; }
  return undefined;
}

/** The same meaning gives the same text, whatever the spacing and brackets. */
export function print(n: Node, inside = 0): string {
  const wrap = (level: number, s: string) => (level < inside ? `(${s})` : s);
  const text = (s: string) => JSON.stringify(s);
  switch (n.k) {
    case "lit": return n.v === null ? "none" : n.v === true ? "yes" : n.v === false ? "no" : typeof n.v === "string" ? text(n.v) : n.percent ? `${Number(`${n.v}e2`)}%` : String(n.v);
    case "date": return n.v;
    case "money": return `${n.amount} ${n.currency}`;
    case "span": return `${n.n} ${n.unit}${n.n === 1 ? "" : "s"}`;
    case "name": return n.name;
    case "word": return n.word;
    case "get": return /^[\p{L}_$@][\p{L}\p{N}_$@-]*$/u.test(n.name) ? `${print(n.of, 9)}.${n.name}` : `${print(n.of, 9)}[${text(n.name)}]`;
    case "index": return `${print(n.of, 9)}[${print(n.i)}]`;
    case "filter": return `${print(n.of, 9)}[${print(n.test)}]`;
    case "list": return `[${n.items.map((x) => print(x)).join(", ")}]`;
    case "call": return `${n.fn}(${[...n.args.map((x) => print(x)), ...Object.entries(n.named).map(([k, v]) => `${k}: ${print(v)}`)].join(", ")})`;
    case "or": return wrap(1, `${print(n.a, 1)} or ${print(n.b, 1)}`);
    case "and": return wrap(2, `${print(n.a, 2)} and ${print(n.b, 2)}`);
    case "not": return wrap(3, `not ${print(n.of, 3)}`);
    case "empty": return wrap(4, `${print(n.of, 5)} is ${n.no ? "not " : ""}empty`);
    case "works": return wrap(4, `${print(n.of, 5)} is ${n.no ? "not " : ""}a working day`);
    case "cmp": return wrap(4, `${print(n.a, 5)} ${n.op} ${print(n.b, 5)}`);
    case "clock": return wrap(5, `${print(n.of, 5)} at ${n.time}`);
    case "sum": return n.op === "+" || n.op === "-" ? wrap(5, `${print(n.a, 5)} ${n.op} ${print(n.b, 6)}`) : wrap(6, `${print(n.a, 6)} ${n.op} ${print(n.b, 7)}`);
    case "neg": return `-${print(n.of, 7)}`;
  }
}
