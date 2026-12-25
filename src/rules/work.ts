// Works a condition out over one case. There are three answers: yes, no, and "cannot be worked out", which carries its
// reason all the way up and stops whatever was waiting on it. A part that cannot be worked out only matters where it
// would change the answer: "blocked or amount > 5000" is yes for a blocked supplier whatever the amount.
import { addDays, addTo, dayNumber, dayOf, dayText, isDate, isDay, isSpan, momentAt, spanText, stamp, workingBetween, type Span, type Working } from "./days.ts";
import { dotted, parse, print, type Compare, type Node } from "./language.ts";
import { isMoney, minus, moneyText, over, plus, round, times, type Money } from "./numbers.ts";
import type { Coins, Fact, SoFar } from "./types.ts";

/** Why something could not be worked out. */
export class Unclear {
  why: string; kind: "missing" | "broken" | "unread" | "kind" | "unknown"; name: string | undefined;
  constructor(kind: Unclear["kind"], why: string, name?: string) { this.kind = kind; this.why = why; this.name = name; }
}
export const unclear = (v: unknown): v is Unclear => v instanceof Unclear;
const missing = (name: string) => new Unclear("missing", `${name} is not there`, name);
const wrong = (why: string) => new Unclear("kind", why);

/** What stays the same from call to call. */
export interface Env {
  facts: Record<string, Fact>;
  words: Map<string, Node>;
  /** The row that fits, or why there is none. */
  look(table: string, given: Record<string, unknown>, cx: Cx): unknown;
  currency?: string | undefined;
  rates?: { to: string; each: Record<string, number> } | undefined;
  days: Working;
}
/** One call, answer or start, and all that is known about it. */
export interface Case {
  fields: Record<string, unknown>;
  /** Roots other than the call's own fields: person, setting, call, steps and so on. */
  roots: Record<string, unknown>;
  now: number; today: string;
  /** The day whose rules and tables hold, once worked out; a reason where it cannot be. */
  as?: string | Unclear;
  /** What is not here is only not known yet: for working out beforehand which rules can hold. */
  open?: true;
  before: readonly { call: string; given: Record<string, unknown>; got: unknown; at: string }[];
  /** Reads an amount as the platform counts it. */
  coin?: Coins;
  /** What went to the same place earlier today, where money moves. */
  sofar?: SoFar;
  /** Facts already known or read, before their kind is checked. An `Unclear` here is a read that failed. */
  known: Map<string, unknown>;
}
interface Frame { item: unknown; list: readonly unknown[]; of: Record<string, unknown> | undefined; has: Map<string, boolean>; up: Frame | undefined }
export interface Cx { env: Env; case: Case; /** Facts once their kind is checked. */ facts: Map<string, unknown>; saw: Record<string, unknown> | undefined; /** Facts that must be read first. */ want: Set<string>; frame: Frame | undefined; steps: number; /** The call's amount is taken with what went to the same place today. */ day?: boolean; /** How a fact is found, compiled per call. */ find: ((name: string, cx: Cx) => unknown) | undefined }
export type Fn = (cx: Cx) => unknown;

export const context = (env: Env, one: Case, find?: Cx["find"]): Cx => ({ env, case: one, facts: new Map(), saw: undefined, want: new Set(), frame: undefined, steps: 0, find });

const MOST = 400000;
export const nothing = (v: unknown): boolean => v === undefined || v === null || v === "";
const own = (o: unknown, k: string): boolean => typeof o === "object" && o !== null && Object.hasOwn(o, k);
export const say = (v: unknown): string => {
  if (nothing(v)) return "nothing";
  if (v === true) return "yes";
  if (v === false) return "no";
  if (isMoney(v)) return moneyText(v);
  if (isSpan(v)) return spanText(v);
  if (Array.isArray(v)) return v.length > 5 || v.some((x) => typeof x === "object" && !isMoney(x)) ? `a list of ${v.length}` : v.map(say).join(", ") || "an empty list";
  if (typeof v === "object") return "a set of fields";
  const s = String(v);
  return s.length > 80 ? s.slice(0, 77) + "..." : s;
};

// ---- kinds of value

export function toNumber(v: unknown): number | Unclear {
  if (typeof v === "number") return Number.isFinite(v) ? v : wrong("this comes to no number");
  if (typeof v === "string" && /^\s*[-+]?\d+(\.\d+)?([eE][-+]?\d+)?\s*$/.test(v)) {
    if (v.replace(/\D/g, "").replace(/^0+/, "").length > 16) return wrong(`${v.trim()} has more figures than can be worked with exactly`);
    return Number(v);
  }
  if (unclear(v)) return v;
  return wrong(isMoney(v) ? `${say(v)} is money, and a plain number was needed` : `${show(v)} is not a number`);
}
const show = (v: unknown) => (typeof v === "string" ? JSON.stringify(v.length > 60 ? v.slice(0, 57) + "..." : v) : say(v));

/** Holds a fact to its kind. What is outside its kind, choices or range is not guessed at. */
export function asKind(name: string, f: Omit<Fact, "of" | "at" | "read">, v: unknown, zone = "UTC"): unknown {
  if (unclear(v)) return v;
  if (nothing(v)) return f.else !== undefined ? f.else : missing(name);
  const bad = (what: string) => new Unclear("kind", `${name} is ${show(v)}, which is not ${what}`, name);
  const inRange = (n: number) => { const [low, high] = f.range ?? [null, null]; return (low === null || n >= low) && (high === null || n <= high) ? undefined : new Unclear("kind", `${name} is ${show(v)}, outside ${low ?? "any"} to ${high ?? "any"}`, name); };
  switch (f.type) {
    case "number": case "whole": {
      const n = toNumber(v);
      if (unclear(n)) return bad("a number");
      if (f.type === "whole" && !Number.isInteger(n)) return bad("a whole number");
      return inRange(n) ?? n;
    }
    case "money": {
      const m = isMoney(v) ? v : undefined;
      if (m) return inRange(m.amount) ?? m;
      const n = toNumber(v);
      if (unclear(n)) return bad("an amount");
      if (!f.currency) return new Unclear("kind", `${name} is ${show(v)} with no currency`, name);
      return inRange(n) ?? { amount: n, currency: f.currency };
    }
    // A date is a day: the one it falls on by the clock of the book's calendar.
    case "date": return isDate(v) ? dayOf(v, zone) : bad("a date");
    case "moment": return isDate(v) ? new Date(stamp(v, zone)).toISOString() : bad("a time");
    case "yes/no": return typeof v === "boolean" ? v : v === "true" || v === "yes" || v === "Yes" ? true : v === "false" || v === "no" || v === "No" ? false : bad("yes or no");
    case "choice": {
      if (typeof v !== "string" && typeof v !== "number") return bad(`one of ${f.choices?.join(", ")}`);
      if (!f.choices) return String(v);
      const s = String(v);
      return f.choices.includes(s) ? s : (f.choices.find((c) => c.toLowerCase() === s.trim().toLowerCase()) ?? bad(`one of ${f.choices.join(", ")}`));
    }
    case "text": return typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : bad("text");
    case "list": return Array.isArray(v) ? v : [v];
  }
}

const order = (n: number, op: Compare): boolean => (op === "<" ? n < 0 : op === "<=" ? n <= 0 : op === ">" ? n > 0 : op === ">=" ? n >= 0 : op === "==" ? n === 0 : n !== 0);

export function inCurrency(m: Money, currency: string, env: Env): Money | Unclear {
  if (m.currency === currency) return m;
  if (m.amount === 0) return { amount: 0, currency };
  const r = env.rates, rate = (c: string) => (c === r?.to ? 1 : r && Object.hasOwn(r.each, c) ? r.each[c] : undefined);
  const from = rate(m.currency), to = rate(currency);
  if (!from || !to) return wrong(`${say(m)} cannot be put beside ${currency}: the book has no rate for ${from ? currency : m.currency}`);
  return { amount: over(times(m.amount, from), to), currency };
}

const minutes = (s: Span): number | undefined => (s.unit === "minute" ? s.n : s.unit === "hour" ? s.n * 60 : s.unit === "day" ? s.n * 1440 : s.unit === "week" ? s.n * 10080 : undefined);
const textual = (v: unknown) => typeof v === "string" || typeof v === "number" || typeof v === "boolean";

/** Below nought, nought or above; or the reason two things have no order. */
function measure(a: unknown, b: unknown, cx: Cx, bare: 0 | 1 | 2): number | Unclear {
  if (isMoney(a) || isMoney(b)) {
    const beside = (v: unknown, other: Money, plain: boolean): Money | Unclear => {
      if (isMoney(v)) return v;
      const n = toNumber(v);
      if (unclear(n)) return wrong(`${say(other)} cannot be put beside ${show(v)}`);
      if (n === 0) return { amount: 0, currency: other.currency };
      if (plain && cx.env.currency) return { amount: n, currency: cx.env.currency };
      return wrong(`${say(other)} cannot be put beside ${n}, which has no currency`);
    };
    const x = beside(a, b as Money, bare === 1), y = beside(b, a as Money, bare === 2);
    if (unclear(x)) return x;
    if (unclear(y)) return y;
    const z = inCurrency(x, y.currency, cx.env);
    return unclear(z) ? z : z.amount - y.amount;
  }
  if (isSpan(a) || isSpan(b)) {
    if (!isSpan(a) || !isSpan(b)) return wrong(`${show(a)} cannot be put beside ${show(b)}; say of what, such as 30 days`);
    const x = minutes(a), y = minutes(b);
    if (x !== undefined && y !== undefined) return x - y;
    if (a.unit === b.unit) return a.n - b.n;
    return wrong(`${say(a)} cannot be put beside ${say(b)}`);
  }
  if (typeof a === "number" || typeof b === "number") {
    const x = toNumber(a), y = toNumber(b);
    return unclear(x) ? x : unclear(y) ? y : x - y;
  }
  if (isDay(a) && isDay(b)) return a < b ? -1 : a > b ? 1 : 0;
  if (isDate(a) && isDate(b)) {
    const zone = cx.env.days.zone;
    if (a.length === 10 || b.length === 10) return dayNumber(dayOf(a, zone)) - dayNumber(dayOf(b, zone));
    return stamp(a, zone) - stamp(b, zone);
  }
  const x = toNumber(a), y = toNumber(b);
  if (!unclear(x) && !unclear(y)) return x - y;
  return wrong(`${show(a)} and ${show(b)} have no order`);
}

export function equal(a: unknown, b: unknown, cx: Cx, bare: 0 | 1 | 2 = 0): boolean | Unclear {
  if (unclear(a)) return a;
  if (unclear(b)) return b;
  if (typeof a === "boolean" || typeof b === "boolean") {
    const yes = (v: unknown) => (typeof v === "boolean" ? v : v === "true" || v === "yes" ? true : v === "false" || v === "no" ? false : undefined);
    const x = yes(a), y = yes(b);
    return x === undefined || y === undefined ? wrong(`${show(x === undefined ? a : b)} is neither yes nor no`) : x === y;
  }
  if (isMoney(a) || isMoney(b) || isSpan(a) || isSpan(b)) { const n = measure(a, b, cx, bare); return unclear(n) ? n : n === 0; }
  if (typeof a === "number" || typeof b === "number") { const x = toNumber(a), y = toNumber(b); return unclear(x) || unclear(y) ? (textual(a) && textual(b) ? false : wrong(`${show(a)} cannot be put beside ${show(b)}`)) : x === y; }
  if (typeof a === "string" && typeof b === "string") {
    if (a === b) return true;
    if (isDate(a) && isDate(b)) { const n = measure(a, b, cx, 0); return unclear(n) ? n : n === 0; }
    return a.normalize("NFC").trim() === b.normalize("NFC").trim();
  }
  return wrong(`${show(a)} cannot be put beside ${show(b)}`);
}

/** "INV-*" against a text, once along it: no pattern can make it slow. */
export function like(text: string, pattern: string): boolean {
  const t = text.toLowerCase(), p = pattern.toLowerCase();
  let i = 0, j = 0, star = -1, from = 0;
  while (i < t.length) {
    if (p[j] === "*") { star = j++; from = i; }
    else if (j < p.length && p[j] === t[i]) { i++; j++; }
    else if (star >= 0) { j = star + 1; i = ++from; }
    else return false;
  }
  while (p[j] === "*") j++;
  return j === p.length;
}

// ---- finding what a name stands for

/** Fields of a value. Each of a list has it looked for, and one that lacks it is not passed over. */
export function field(of: unknown, name: string, path: string): unknown {
  if (unclear(of)) return of;
  if (Array.isArray(of)) {
    const out: unknown[] = [];
    let without = 0;
    for (const x of of) {
      const v = own(x, name) ? (x as Record<string, unknown>)[name] : undefined;
      if (nothing(v)) without++; else if (Array.isArray(v)) out.push(...v); else out.push(v);
    }
    return without ? new Unclear("missing", `${path} is not there for ${without} of ${of.length}`, path) : out;
  }
  if (own(of, name)) { const v = (of as Record<string, unknown>)[name]; return nothing(v) ? missing(path) : v; }
  return missing(path);
}

/** The same out of the items of a fact's list, with what the fact says stands for a field that an item lacks. */
function orElse(of: unknown, path: readonly string[], other: unknown): unknown {
  if (Array.isArray(of)) return of.flatMap((x) => orElse(x, path, other));
  if (!path.length) return nothing(of) ? other : of;
  return own(of, path[0]!) ? orElse((of as Record<string, unknown>)[path[0]!], path.slice(1), other) : other;
}

export const ROOTS = ["person", "today", "now", "setting", "call", "sent", "steps", "input", "event", "item", "answer"] as const;

const later0 = (u: Unclear) => new Unclear("broken", u.why, u.name);
function known(name: string, cx: Cx): unknown {
  let v = cx.facts.get(name);
  if (v === undefined) {
    const f = cx.env.facts[name]!;
    const raw = cx.case.known.has(name) ? cx.case.known.get(name) : cx.find ? cx.find(name, cx) : plainField(name.split("."), cx);
    v = unclear(raw) && raw.kind === "missing" && cx.case.open ? later0(raw) : unclear(raw) && raw.kind === "missing" && f.else !== undefined ? f.else : asKind(name, f, raw, cx.env.days.zone);
    if (unclear(v) && v.kind === "unread") cx.want.add(name); else cx.facts.set(name, v);
  }
  if (cx.saw) cx.saw[name] = unclear(v) ? null : v;
  return v;
}
/** A path straight into the call's own fields. */
export function plainField(path: string[], cx: Cx): unknown {
  let v: unknown = cx.case.fields, at = "";
  for (const p of path) { at = at ? `${at}.${p}` : p; v = field(v, p, at); if (unclear(v)) return v; }
  return v;
}
function rooted(path: string[], cx: Cx): unknown {
  const [root] = path;
  let v: unknown;
  if (root === "today") v = cx.case.today;
  else if (root === "now") v = Number.isNaN(cx.case.now) ? undefined : new Date(cx.case.now).toISOString();
  else if (root === "sent") v = cx.case.fields;
  else if (Object.hasOwn(cx.case.roots, root!)) v = cx.case.roots[root!];
  else return plainField(path, cx);
  let at = root!;
  if (nothing(v)) return missing(at);
  for (const p of path.slice(1)) { at += `.${p}`; v = field(v, p, at); if (unclear(v)) break; }
  return v;
}

const each = (list: readonly unknown[], of: Record<string, unknown> | undefined, cx: Cx, run: (item: unknown) => boolean | void): Unclear | undefined => {
  const frame: Frame = { item: undefined, list, of, has: new Map(), up: cx.frame }, was = cx.frame;
  cx.frame = frame;
  try {
    for (const item of list) { if (++cx.steps > MOST) return new Unclear("unknown", "there is too much here to work through"); frame.item = item; if (run(item) === false) break; }
  } finally { cx.frame = was; }
  return undefined;
};
/** Whether a name inside a list's test means a field of its items. One that any item has, or that the fact says they have, does. */
function inItem(name: string, f: Frame): boolean {
  let yes = f.has.get(name);
  if (yes === undefined) f.has.set(name, (yes = (f.of !== undefined && Object.keys(f.of).some((k) => k === name || k.startsWith(`${name}.`))) || f.list.some((x) => own(x, name))));
  return yes;
}

// ---- compiling

export const truth = (v: unknown): boolean | Unclear => (typeof v === "boolean" ? v : unclear(v) ? v : v === "true" ? true : v === "false" ? false : wrong(`${show(v)} is neither yes nor no`));

const list = (v: unknown): readonly unknown[] | Unclear => (Array.isArray(v) ? v : unclear(v) ? v : [v]);
/** A field out of each of a fact's list, held to the kind the fact says it is. */
const eachKind = (v: unknown, kind: Omit<Fact, "of"> | undefined, at: string, zone: string): unknown => { if (!kind || !Array.isArray(v)) return v; const out = v.map((x) => (kind.else !== undefined && x === kind.else ? x : asKind(at, kind, x, zone))); return out.find(unclear) ?? out; };
/** Fields the items of a list are said to have, when it is a fact. */
const itemsOf = (n: Node, env: Env): Record<string, unknown> | undefined => { const path = dotted(n.k === "filter" ? n.of : n); return path && env.facts[path.join(".")]?.of; };
/** A plain number written in the rule itself, not one that was sent. */
const bareNumber = (n: Node): boolean => (n.k === "lit" ? typeof n.v === "number" && !n.percent : n.k === "neg" ? bareNumber(n.of) : n.k === "sum" ? bareNumber(n.a) && bareNumber(n.b) : false);

export function compile(n: Node, env: Env, inWord: readonly string[] = []): Fn {
  const go = (x: Node) => compile(x, env, inWord);
  switch (n.k) {
    case "lit": { const v = n.v; return v === null ? () => missing("none") : () => v; }
    case "date": return () => n.v;
    case "money": { const v: Money = { amount: n.amount, currency: n.currency }; return () => v; }
    case "span": { const v: Span = { n: n.n, unit: n.unit }; return () => v; }
    case "word": {
      if (inWord.includes(n.word)) return () => new Unclear("unknown", `"${n.word}" is explained by itself`);
      const of = env.words.get(n.word);
      return of ? compile(of, env, [...inWord, n.word]) : () => new Unclear("unknown", `nothing says what "${n.word}" means`);
    }
    case "name": case "get": {
      const path = dotted(n);
      if (path) return compilePath(path, env);
      const of = go((n as Node & { k: "get" }).of), name = (n as Node & { k: "get" }).name, at = print(n), kind = itemsOf((n as Node & { k: "get" }).of, env)?.[name] as Fact | undefined;
      return (cx) => { const l = of(cx); return eachKind(Array.isArray(l) && kind?.else !== undefined ? orElse(l, [name], kind.else) : field(l, name, at), Array.isArray(l) ? kind : undefined, at, cx.env.days.zone); };
    }
    case "index": {
      const of = go(n.of), i = go(n.i), at = print(n);
      return (cx) => { const l = of(cx), k = i(cx); if (unclear(l)) return l; if (unclear(k)) return k; const v = Array.isArray(l) && typeof k === "number" ? l.at(k) : undefined; return nothing(v) ? missing(at) : v; };
    }
    case "filter": {
      const of = go(n.of), test = go(n.test), kinds = itemsOf(n.of, env);
      return (cx) => {
        const l = list(of(cx));
        if (unclear(l)) return l;
        const out: unknown[] = [];
        let bad: Unclear | undefined;
        const stop = each(l, kinds, cx, (x) => { const t = truth(test(cx)); if (unclear(t)) { bad = t; return false; } if (t) out.push(x); });
        return stop ?? bad ?? out;
      };
    }
    case "list": { const items = n.items.map(go); if (n.items.every((x) => x.k === "lit" || x.k === "date" || x.k === "money")) { const v = items.map((f) => f(undefined as never)); return () => v; } return (cx) => { const out: unknown[] = []; for (const f of items) { const v = f(cx); if (unclear(v)) return v; out.push(v); } return out; }; }
    case "not": { const of = go(n.of); return (cx) => { const v = truth(of(cx)); return unclear(v) ? v : !v; }; }
    case "and": { const a = go(n.a), b = go(n.b); return (cx) => { const x = truth(a(cx)); if (x === false) return false; const y = truth(b(cx)); if (y === false) return false; return x === true ? y : x; }; }
    case "or": { const a = go(n.a), b = go(n.b); return (cx) => { const x = truth(a(cx)); if (x === true) return true; const y = truth(b(cx)); if (y === true) return true; return x === false ? y : x; }; }
    case "neg": { const of = go(n.of); return (cx) => { const v = of(cx); if (isMoney(v)) return { amount: -v.amount, currency: v.currency }; if (isSpan(v)) return { n: -v.n, unit: v.unit }; const x = toNumber(v); return unclear(x) ? x : -x; }; }
    case "empty": { const of = go(n.of), no = n.no; return (cx) => { const v = of(cx); if (unclear(v)) return v.kind === "missing" && !cx.case.open ? !no : v; return (nothing(v) || (Array.isArray(v) && v.length === 0)) !== no; }; }
    case "works": { const of = go(n.of), no = n.no; return (cx) => { const v = of(cx); if (unclear(v)) return v; if (!isDate(v)) return wrong(`${show(v)} is not a date`); return env.days.works(dayOf(v, env.days.zone)) !== no; }; }
    case "clock": { const of = go(n.of), time = n.time; return (cx) => { const v = of(cx); if (unclear(v)) return v; if (!isDate(v)) return wrong(`${show(v)} is not a date`); return new Date(momentAt(dayOf(v, env.days.zone), time, env.days.zone)).toISOString(); }; }
    case "cmp": return comparing(n, go(n.a), go(n.b), env);
    case "sum": return summing(n.op, go(n.a), go(n.b), bareNumber(n.a) ? 1 : bareNumber(n.b) ? 2 : 0);
    case "call": return calling(n, env, go);
  }
}

function compilePath(path: string[], env: Env): Fn {
  const name = path[0]!, at = path.join(".");
  // The longest name that is a fact wins: "supplier.new" before "supplier".
  let fact: string | undefined, rest: string[] = [];
  for (let i = path.length; i > 0 && !fact; i--) { const one = path.slice(0, i).join("."); if (Object.hasOwn(env.facts, one)) { fact = one; rest = path.slice(i); } }
  const root = (ROOTS as readonly string[]).includes(name), kind = fact && rest.length && env.facts[fact]!.type === "list" ? env.facts[fact]!.of?.[rest.join(".")] : undefined;
  const outside: Fn = fact
    ? (rest.length ? (cx) => { let v = known(fact, cx), p = fact; if (kind?.else !== undefined && Array.isArray(v)) v = orElse(v, rest, kind.else); else for (const r of rest) { p += `.${r}`; v = field(v, r, p); if (unclear(v)) break; } return eachKind(v, kind, at, cx.env.days.zone); } : (cx) => known(fact, cx))
    : (cx) => { const v = root ? rooted(path, cx) : plainField(path, cx); if (cx.saw) cx.saw[at] = unclear(v) ? null : v; return v; };
  return (cx) => {
    if (cx.frame !== undefined) {
      if (name === "item") { const stands = (cx.frame.of?.[path.slice(1).join(".")] as Fact | undefined)?.else; if (path.length > 1 && stands !== undefined && !unclear(cx.frame.item)) return orElse(cx.frame.item, path.slice(1), stands); let v = cx.frame.item, p = "item"; for (const r of path.slice(1)) { p += `.${r}`; v = field(v, r, p); if (unclear(v)) break; } return nothing(v) ? missing(at) : v; }
      for (let f: Frame | undefined = cx.frame; f; f = f.up) if (inItem(name, f)) {
        const kind = f.of?.[at] as Fact | undefined;
        let v = f.item, p = "";
        if (kind?.else !== undefined && !unclear(v)) { v = orElse(v, path, kind.else); if (v === kind.else) return v; }
        else if (path.length === 1 && !Array.isArray(v)) { v = own(v, name) ? (v as Record<string, unknown>)[name] : undefined; if (nothing(v)) return missing(at); if (unclear(v)) return v; }
        else for (const r of path) { p = p ? `${p}.${r}` : r; v = field(v, r, p); if (unclear(v)) return v; }
        return kind ? asKind(at, kind, v, cx.env.days.zone) : v;
      }
    }
    return outside(cx);
  };
}

/** Nothing of the case stands in it: an amount somebody wrote down. */
const fixedIn = (n: Node, env: Env, seen: readonly string[] = []): boolean => {
  switch (n.k) {
    case "lit": case "money": return true;
    case "neg": return fixedIn(n.of, env, seen);
    case "sum": return fixedIn(n.a, env, seen) && fixedIn(n.b, env, seen);
    case "word": { const of = env.words.get(n.word); return !!of && !seen.includes(n.word) && fixedIn(of, env, [...seen, n.word]); }
    case "name": case "get": return dotted(n)?.[0] === "setting" && !Object.hasOwn(env.facts, "setting");
    default: return false;
  }
};
/** What the call moves, made up to what has gone to the same place today with it. */
const up = (v: unknown, s: SoFar): unknown => {
  if (isMoney(v)) return v.amount === s.now ? { amount: plus(v.amount, s.before), currency: v.currency } : v;
  return typeof v !== "number" ? v : v === s.now ? plus(v, s.before) : s.by !== 1 && v === times(s.now, s.by) ? plus(v, times(s.before, s.by)) : v;
};
/** The same working out, with the day's amount for the call's own while `day` is on. */
export function compileDay(n: Node, env: Env, plain = compile(n, env)): Fn {
  const go = (x: Node): Fn => {
    if (x.k === "sum") return summing(x.op, go(x.a), go(x.b), bareNumber(x.a) ? 1 : bareNumber(x.b) ? 2 : 0);
    const f = x === n ? plain : compile(x, env);
    return x.k === "lit" || x.k === "money" ? f : (cx) => up(f(cx), cx.case.sofar!);
  };
  const all = go(n);
  return (cx) => (cx.day && cx.case.sofar ? all(cx) : plain(cx));
}
function comparing(n: Node & { k: "cmp" }, a: Fn, b: Fn, env: Env): Fn {
  // An amount held against a fixed one is the day's. Held against what was read, such as what an invoice is for, it is the call's.
  if (["<", "<=", ">", ">="].includes(n.op)) { if (fixedIn(n.b, env)) a = compileDay(n.a, env, a); else if (fixedIn(n.a, env)) b = compileDay(n.b, env, b); }
  const op = n.op, bare = bareNumber(n.a) ? 1 : bareNumber(n.b) ? 2 : 0;
  switch (op) {
    case "==": case "!=": return (cx) => { const x = a(cx), y = b(cx); const e = equal(x, y, cx, bare); return unclear(e) ? e : e === (op === "=="); };
    case "<": case "<=": case ">": case ">=": return (cx) => {
      const x = a(cx); if (unclear(x)) return x;
      const y = b(cx); if (unclear(y)) return y;
      if (typeof x === "number" && typeof y === "number") return order(x - y, op);
      const m = measure(x, y, cx, bare);
      return unclear(m) ? m : order(m, op);
    };
    case "in": case "not in": case "contains": {
      const [one, many] = op === "contains" ? [b, a] : [a, b], want = op !== "not in";
      return (cx) => {
        const x = one(cx); if (unclear(x)) return x;
        const l = many(cx); if (unclear(l)) return l;
        if (!Array.isArray(l)) {
          if (typeof l === "string" && textual(x)) return l.toLowerCase().includes(String(x).toLowerCase()) === want;
          return wrong(`${show(l)} is not a list`);
        }
        let bad: Unclear | undefined;
        for (const y of l) { if (++cx.steps > MOST) return new Unclear("unknown", "there is too much here to work through"); const e = equal(x, y, cx); if (e === true) return want; if (unclear(e)) bad = e; }
        return bad ?? !want;
      };
    }
    case "starts with": case "ends with": case "like": return (cx) => {
      const x = a(cx); if (unclear(x)) return x;
      const y = b(cx); if (unclear(y)) return y;
      if (!textual(x) || !textual(y)) return wrong(`${show(x)} is not text`);
      const t = String(x).toLowerCase(), p = String(y).toLowerCase();
      return op === "like" ? like(t, p) : op === "starts with" ? t.startsWith(p) : t.endsWith(p);
    };
  }
}

/** A day and some days is a day; anything with hours in it is a moment. */
function later(from: string, s: Span, cx: Cx): string | Unclear {
  if (isDay(from) && !["minute", "hour", "working hour"].includes(s.unit)) return addDays(from, s, cx.env.days);
  const at = addTo(stamp(from, cx.env.days.zone), s, cx.env.days);
  return Number.isFinite(at) && Math.abs(at) < 8.64e15 ? new Date(at).toISOString() : wrong(Number.isNaN(at) ? "no time is worked in this calendar" : "this comes to no date");
}

function summing(op: "+" | "-" | "*" | "/", a: Fn, b: Fn, bare: 0 | 1 | 2): Fn {
  return (cx) => {
    const x = a(cx); if (unclear(x)) return x;
    const y = b(cx); if (unclear(y)) return y;
    if (typeof x === "number" && typeof y === "number") { const v = op === "+" ? plus(x, y) : op === "-" ? minus(x, y) : op === "*" ? times(x, y) : over(x, y); return Number.isFinite(v) ? v : wrong(y === 0 && op === "/" ? "this divides by nought" : "this comes to no number"); }
    if (isMoney(x) || isMoney(y)) {
      if (op === "*" || op === "/") {
        if (isMoney(x) && isMoney(y)) { if (op === "*") return wrong("money cannot be multiplied by money"); const z = inCurrency(x, y.currency, cx.env); return unclear(z) ? z : y.amount === 0 ? wrong("this divides by nought") : over(z.amount, y.amount); }
        const m = (isMoney(x) ? x : y) as Money, k = toNumber(isMoney(x) ? y : x);
        if (unclear(k)) return k;
        if (op === "/" && !isMoney(x)) return wrong("a number cannot be divided by money");
        const v = op === "*" ? times(m.amount, k) : over(m.amount, k);
        return Number.isFinite(v) ? { amount: v, currency: m.currency } : wrong("this divides by nought");
      }
      const at = (v: unknown, other: Money, plain: boolean): Money | Unclear => { if (isMoney(v)) return v; const k = toNumber(v); if (unclear(k)) return k; return k === 0 ? { amount: 0, currency: other.currency } : plain && cx.env.currency ? { amount: k, currency: cx.env.currency } : wrong(`${say(other)} cannot be added to ${k}, which has no currency`); };
      const p = at(x, y as Money, bare === 1), q = at(y, x as Money, bare === 2);
      if (unclear(p)) return p;
      if (unclear(q)) return q;
      const z = inCurrency(q, p.currency, cx.env);
      return unclear(z) ? z : { amount: op === "+" ? plus(p.amount, z.amount) : minus(p.amount, z.amount), currency: p.currency };
    }
    if (isSpan(y) && isDate(x) && (op === "+" || op === "-")) return later(x, op === "+" ? y : { n: -y.n, unit: y.unit }, cx);
    if (isSpan(x) && isDate(y) && op === "+") return later(y, x, cx);
    if (isDate(x) && isDate(y) && op === "-") {
      const zone = cx.env.days.zone;
      return x.length === 10 || y.length === 10 ? { n: dayNumber(dayOf(x, zone)) - dayNumber(dayOf(y, zone)), unit: "day" } : { n: over(stamp(x, zone) - stamp(y, zone), 6e4), unit: "minute" };
    }
    if (isSpan(x) && isSpan(y) && (op === "+" || op === "-") && x.unit === y.unit) return { n: op === "+" ? plus(x.n, y.n) : minus(x.n, y.n), unit: x.unit };
    if (isSpan(x) && op === "*") { const k = toNumber(y); return unclear(k) ? k : { n: times(x.n, k), unit: x.unit }; }
    const p = toNumber(x), q = toNumber(y);
    if (unclear(p)) return op === "+" && typeof x === "string" && textual(y) ? x + String(y) : wrong(`${show(x)} cannot be worked with here`);
    if (unclear(q)) return op === "+" && typeof y === "string" ? String(x) + y : wrong(`${show(y)} cannot be worked with here`);
    const v = op === "+" ? plus(p, q) : op === "-" ? minus(p, q) : op === "*" ? times(p, q) : over(p, q);
    return Number.isFinite(v) ? v : wrong("this divides by nought");
  };
}

/** A sentence with values put into it, each with its name. What is not there, or is no text or number, is never left as a blank. */
export function joined(parts: readonly (string | readonly [string, unknown])[]): string | Unclear {
  let out = "";
  for (const p of parts) {
    if (typeof p === "string") { out += p; continue; }
    const [name, v] = p;
    if (unclear(v)) return v;
    if (nothing(v)) return missing(name);
    if (!textual(v)) return new Unclear("kind", `{${name}} is ${show(v)}, and only a text or a number can stand inside a text`, name);
    out += String(v);
  }
  return out;
}

function total(l: readonly unknown[], cx: Cx): unknown {
  let sum: unknown = 0;
  for (const v of l) {
    if (isMoney(v)) {
      if (sum === 0) { sum = v; continue; }
      if (!isMoney(sum)) return wrong("some of these have a currency and some have none");
      const z = inCurrency(v, sum.currency, cx.env);
      if (unclear(z)) return z;
      sum = { amount: plus(sum.amount, z.amount), currency: sum.currency };
    } else {
      const k = toNumber(v);
      if (unclear(k)) return k;
      if (isMoney(sum)) { if (k !== 0) return wrong("some of these have a currency and some have none"); } else sum = plus(sum as number, k);
    }
  }
  return sum;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const sameCall = (pattern: string, id: string) => (pattern.includes("*") ? like(id, pattern) : id === pattern);

function calling(n: Node & { k: "call" }, env: Env, go: (n: Node) => Fn): Fn {
  const args = n.args.map(go), [a, b] = args, zone = env.days.zone;
  const one = (run: (v: unknown, cx: Cx) => unknown): Fn => (cx) => { const v = a!(cx); return unclear(v) ? v : run(v, cx); };
  const two = (run: (x: unknown, y: unknown, cx: Cx) => unknown): Fn => (cx) => { const x = a!(cx); if (unclear(x)) return x; const y = b!(cx); return unclear(y) ? y : run(x, y, cx); };
  const dated = (run: (v: string) => unknown): Fn => one((v) => (isDate(v) ? run(dayOf(v, zone)) : wrong(`${show(v)} is not a date`)));
  const textOnly = (run: (v: string) => unknown): Fn => one((v) => (textual(v) ? run(String(v)) : wrong(`${show(v)} is not text`)));
  switch (n.fn) {
    case "count": case "sum": case "any": case "every": {
      const kinds = itemsOf(n.args[0]!, env), fn = n.fn;
      return (cx) => {
        const l = list(a!(cx));
        if (unclear(l)) return l;
        if (!b) return fn === "count" ? l.length : total(l, cx);
        let hits = 0, bad: Unclear | undefined;
        const got: unknown[] = [];
        const stop = each(l, kinds, cx, () => {
          const v = b(cx);
          if (fn === "sum") { if (unclear(v)) { bad = v; return false; } got.push(v); return; }
          const t = truth(v);
          if (unclear(t)) { bad = t; return fn === "count" ? false : undefined; }
          if (t) { hits++; if (fn === "any") return false; } else if (fn === "every") { hits = -1; return false; }
        });
        if (stop) return stop;
        if (fn === "sum") return bad ?? total(got, cx);
        if (fn === "any") return hits > 0 ? true : bad ?? false;
        if (fn === "every") return hits < 0 ? false : bad ?? true;
        return bad ?? hits;
      };
    }
    case "largest": case "smallest": return (cx) => {
      const all: unknown[] = [];
      for (const f of args) { const v = f(cx); if (unclear(v)) return v; if (Array.isArray(v)) all.push(...v); else all.push(v); }
      if (!all.length) return missing(print(n));
      let best = all[0];
      for (const v of all.slice(1)) { const m = measure(v, best, cx, 0); if (unclear(m)) return m; if (n.fn === "largest" ? m > 0 : m < 0) best = v; }
      return best;
    };
    case "first": case "last": return one((v) => { const x = Array.isArray(v) ? v.at(n.fn === "first" ? 0 : -1) : v; return nothing(x) ? missing(print(n)) : x; });
    case "unique": return one((v) => (Array.isArray(v) ? [...new Map(v.map((x) => [typeof x === "object" ? JSON.stringify(x) : String(x), x])).values()] : [v]));
    case "abs": return one((v) => { if (isMoney(v)) return { amount: Math.abs(v.amount), currency: v.currency }; if (isSpan(v)) return { n: Math.abs(v.n), unit: v.unit }; const x = toNumber(v); return unclear(x) ? x : Math.abs(x); });
    case "round": return (cx) => { const v = a!(cx); if (unclear(v)) return v; const p = b ? toNumber(b(cx)) : 0; if (unclear(p)) return p; if (isMoney(v)) return { amount: round(v.amount, p), currency: v.currency }; const x = toNumber(v); return unclear(x) ? x : round(x, Math.max(-12, Math.min(12, Math.trunc(p)))); };
    case "lower": return textOnly((s) => s.toLowerCase());
    case "upper": return textOnly((s) => s.toUpperCase());
    case "length": return textOnly((s) => [...s].length);
    case "or": return (cx) => { const v = a!(cx); return (unclear(v) && v.kind === "missing" && !cx.case.open) || (Array.isArray(v) && !v.length) ? b!(cx) : v; };
    case "money": return two((x, y) => { const v = toNumber(x); if (unclear(v)) return v; return typeof y === "string" && /^[A-Za-z]{3}$/.test(y) ? { amount: v, currency: y.toUpperCase() } : wrong(`${show(y)} is not a currency`); });
    case "amount": return one((v) => (isMoney(v) ? v.amount : toNumber(v)));
    case "currency": return one((v) => (isMoney(v) ? v.currency : wrong(`${show(v)} has no currency`)));
    case "convert": return two((x, y, cx) => (isMoney(x) && typeof y === "string" ? inCurrency(x, y.toUpperCase(), cx.env) : wrong(`${show(x)} has no currency`)));
    case "date": return dated((d) => d);
    case "days": return two((x, y) => (isDate(x) && isDate(y) ? dayNumber(dayOf(y, zone)) - dayNumber(dayOf(x, zone)) : wrong(`${show(isDate(x) ? y : x)} is not a date`)));
    case "working_days": return two((x, y) => { if (!isDate(x) || !isDate(y)) return wrong(`${show(isDate(x) ? y : x)} is not a date`); const d = workingBetween(dayOf(x, zone), dayOf(y, zone), env.days); return Number.isNaN(d) ? wrong("these dates are too far apart") : d; });
    case "weekday": return dated((d) => WEEKDAYS[(((dayNumber(d) + 4) % 7) + 7) % 7]);
    case "day": return dated((d) => Number(d.slice(8)));
    case "month": return dated((d) => Number(d.slice(5, 7)));
    case "year": return dated((d) => Number(d.slice(0, 4)));
    case "month_end": return dated((d) => dayText(dayNumber(addDays(d.slice(0, 8) + "01", { n: 1, unit: "month" }, env.days)) - 1));
    case "look": {
      const table = (n.args[0] as { v: string }).v, named = Object.entries(n.named).map(([k, v]) => [k, go(v)] as const);
      return (cx) => { const given: Record<string, unknown> = {}; for (const [k, f] of named) given[k] = f(cx); return env.look(table, given, cx); };
    }
    case "earlier": case "done": {
      const id = (n.args[0] as { v: string }).v, done = n.fn === "done";
      return (cx) => { const hit = cx.case.before.findLast((c) => sameCall(id, c.call)); if (done) return hit !== undefined; return hit === undefined || nothing(hit.got) ? new Unclear("missing", `there is no answer from ${id} yet`, id) : hit.got; };
    }
  }
  return () => new Unclear("unknown", `there is no ${n.fn}(...)`);
}

/** Reads, compiles and works out in one go, for flows and tests. */
export function evaluate(source: string | Node, env: Env, one: Case): unknown {
  return compile(typeof source === "string" ? parse(source, env.words.keys()) : source, env)(context(env, one));
}
