// The small language used inside a blueprint: `input.amount`, `steps.find.Invoices[AmountDue > 0]`, `today - 14 days`.
// It reads values and compares them. It cannot call anything, loop for ever or change a value.

export type Scope = Record<string, unknown>;

export type Node =
  | { k: "lit"; v: unknown }
  | { k: "span"; n: number; unit: Unit }
  | { k: "name"; name: string; at: number }
  | { k: "get"; of: Node; name: string }
  | { k: "at"; of: Node; index: Node }
  | { k: "all"; of: Node }
  | { k: "filter"; of: Node; test: Node }
  | { k: "pick"; of: Node; fields: { as: string; node: Node }[] }
  | { k: "list"; items: Node[] }
  | { k: "call"; fn: string; args: Node[] }
  | { k: "not"; of: Node }
  | { k: "neg"; of: Node }
  | { k: "empty"; of: Node; not: boolean }
  | { k: "op"; op: string; a: Node; b: Node };
export type Unit = "minute" | "hour" | "day" | "week" | "month" | "year";

export class ValueError extends Error {}

/**
 * A value that is not known yet, because the call that gives it has not been made: the number of an invoice that waits for
 * a yes. Anything worked out from one is one too, and inside a text it stands as ⟦create.number⟧.
 */
export class Later { of: string; constructor(of: string) { this.of = of; } toString() { return `⟦${this.of}⟧`; } toJSON() { return this.toString(); } }
export const isLater = (v: unknown): v is Later => v instanceof Later;
/** Whether any part of a value is still to come. */
export const waits = (v: unknown): boolean => isLater(v) || (typeof v === "string" ? /⟦[^⟧]*⟧/.test(v) : Array.isArray(v) ? v.some(waits) : typeof v === "object" && v !== null && !(v instanceof Uint8Array) && Object.values(v).some(waits));

/** Names a value may start from. `item` exists inside a loop, `result` in a start that reads something, `results` inside a test's script, `failed` where a step went on without its answer. */
/** What only a flow has: its named dates and clocks, what stood before a change, and its own run. */
export const FLOW_ROOTS = ["dates", "clocks", "was", "run"] as const;
export const ROOTS = ["input", "steps", "person", "item", "event", "memory", "setting", "result", "results", "today", "now", "failed", ...FLOW_ROOTS] as const;

const FUNCTIONS: Record<string, { args: [number, number]; run: (...a: any[]) => unknown; about: string }> = {
  count: { args: [1, 1], about: "how many; nothing where there is no list to count, so ask `is empty` where none and not there are the same", run: (v) => (Array.isArray(v) ? v.length : absent(v) ? undefined : empty(v) ? 0 : 1) },
  sum: { args: [1, 1], about: "total of a list of numbers; nothing where one of them is missing", run: (v) => (absent(v) || list(v).some(absent) ? undefined : round(list(v).reduce((t: number, x) => t + num(x), 0), 6)) },
  largest: { args: [1, 1], about: "largest of a list", run: (v) => list(v).reduce((m: unknown, x) => (m === undefined || compare(x, m) > 0 ? x : m), undefined) },
  smallest: { args: [1, 1], about: "smallest of a list", run: (v) => list(v).reduce((m: unknown, x) => (m === undefined || compare(x, m) < 0 ? x : m), undefined) },
  first: { args: [1, 1], about: "first of a list", run: (v) => (Array.isArray(v) ? v[0] : v) },
  last: { args: [1, 1], about: "last of a list", run: (v) => (Array.isArray(v) ? v[v.length - 1] : v) },
  join: { args: [1, 2], about: "a list as text", run: (v, by = ", ") => list(v).filter((x) => !empty(x)).map(text).join(text(by)) },
  unique: { args: [1, 1], about: "a list without repeats", run: (v) => (absent(v) ? undefined : [...new Map(list(v).map((x) => [JSON.stringify(x), x])).values()]) },
  round: { args: [1, 2], about: "a number to so many places", run: (...a) => (a.some(empty) ? undefined : round(num(a[0]), num(a[1] ?? 0))) },
  lower: { args: [1, 1], about: "text in small letters", run: (v) => text(v).toLowerCase() },
  upper: { args: [1, 1], about: "text in capitals", run: (v) => text(v).toUpperCase() },
  date: { args: [1, 1], about: "the day, as 2026-03-31", run: (v) => (empty(v) ? undefined : day(v)) },
  days: { args: [2, 2], about: "days from one date to another", run: (a, b) => (empty(a) || empty(b) ? undefined : Math.round((Date.parse(day(b)) - Date.parse(day(a))) / 864e5)) },
  or: { args: [2, 2], about: "the first unless it is empty", run: (a, b) => (empty(a) ? b : a) },
};
export const functions = Object.fromEntries(Object.entries(FUNCTIONS).map(([k, f]) => [k, f.about]));

/** Not there at all. A list with nothing in it is there. */
const absent = (v: unknown): boolean => v === undefined || v === null || v === "";
/** A number, or one written as text: 1200, "1200.50", "1,200.50". */
const isNumber = (v: unknown): boolean => (typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(/^\s*-?\d{1,3}(,\d{3})+(\.\d+)?\s*$/.test(v) ? v.replace(/,/g, "") : v)));
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : empty(v) ? [] : [v]);
const round = (n: number, places: number) => { const m = 10 ** places; return Math.round((n + Number.EPSILON * Math.sign(n)) * m) / m; };
function num(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/,/g, "")) : v === true ? 1 : NaN;
  if (Number.isNaN(n)) throw new ValueError(`${short(v)} is not a number`);
  return n;
}
/** A day so many days on from another: addDays("2026-06-15", -14). */
export const addDays = (day: string, n: number): string => new Date(Date.parse(day.slice(0, 10)) + n * 864e5).toISOString().slice(0, 10);
export const text = (v: unknown): string => (v === undefined || v === null ? "" : isLater(v) ? v.toString() : typeof v === "object" ? JSON.stringify(v) : String(v));
export const empty = (v: unknown): boolean => !isLater(v) && (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !(v instanceof Date) && Object.keys(v as object).length === 0));
const short = (v: unknown) => { const s = v === undefined ? "nothing" : typeof v === "string" ? `"${v}"` : JSON.stringify(v); return s.length > 60 ? s.slice(0, 57) + "..." : s; };

const DATE = /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/;
const MS = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/;
export const isDate = (v: unknown): v is string => typeof v === "string" && (DATE.test(v) || MS.test(v));
function stamp(v: unknown): number {
  if (typeof v === "number") return v > 1e11 ? v : v * 1000;
  const ms = typeof v === "string" ? MS.exec(v) : null;
  const t = ms ? Number(ms[1]) : typeof v === "string" ? Date.parse(/[T ]/.test(v) && !/(Z|[+-]\d\d:?\d\d)$/.test(v) ? v.replace(" ", "T") + "Z" : v) : NaN;
  if (Number.isNaN(t)) throw new ValueError(`${short(v)} is not a date`);
  return t;
}
const day = (v: unknown) => new Date(stamp(v)).toISOString().slice(0, 10);

function shift(value: unknown, n: number, unit: Unit): string | undefined {
  const whole = typeof value === "string" && value.length === 10;
  const d = new Date(stamp(value));
  if (unit === "minute") d.setTime(d.getTime() + n * 6e4);
  else if (unit === "hour") d.setTime(d.getTime() + n * 36e5);
  else if (unit === "day") d.setUTCDate(d.getUTCDate() + n);
  else if (unit === "week") d.setUTCDate(d.getUTCDate() + 7 * n);
  else {
    const date = d.getUTCDate();
    d.setUTCDate(1);
    if (unit === "month") d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n);
    d.setUTCDate(Math.min(date, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  if (Number.isNaN(d.getTime())) return undefined;
  return whole && unit !== "minute" && unit !== "hour" ? d.toISOString().slice(0, 10) : d.toISOString();
}

/** Below, equal or above. Dates by time, numbers by size, anything else as text. */
export function compare(a: unknown, b: unknown): number {
  if (isDate(a) && isDate(b)) return a.length === 10 || b.length === 10 ? day(a).localeCompare(day(b)) : stamp(a) - stamp(b);
  const both = [a, b].every((v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))));
  if (both) return Number(a) - Number(b);
  return text(a).localeCompare(text(b));
}
export const same = (a: unknown, b: unknown): boolean =>
  a === b || (empty(a) && empty(b)) || (typeof a !== "object" && typeof b !== "object" && !empty(a) && !empty(b) && compare(a, b) === 0);

// ---- reading

type Token = { t: "num" | "str" | "word" | "sym" | "end"; v: string; at: number };
const UNITS = /^(minute|hour|day|week|month|year)s?$/;

function tokens(source: string): Token[] {
  const out: Token[] = [];
  const re = /\s+|(\d+(?:\.\d+)?)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([A-Za-z_$@][\w$@-]*)|(==|!=|>=|<=|[-+*/<>=()[\]{}.,:])/y;
  let at = 0;
  while (at < source.length) {
    re.lastIndex = at;
    const m = re.exec(source);
    if (!m) throw new ValueError(`cannot read "${source.slice(at, at + 12)}" at character ${at + 1}`);
    if (m[1] !== undefined) out.push({ t: "num", v: m[1], at });
    else if (m[2] !== undefined || m[3] !== undefined) out.push({ t: "str", v: (m[2] ?? m[3])!.replace(/\\(.)/g, "$1"), at });
    else if (m[4] !== undefined) {
      // A trailing dash is a minus: "a -b" and "a-1" are sums, "odata-type" is a name.
      out.push({ t: "word", v: m[4].replace(/-+$/, ""), at });
      at += m[4].replace(/-+$/, "").length;
      continue;
    } else if (m[5] !== undefined) out.push({ t: "sym", v: m[5], at });
    at = re.lastIndex;
  }
  out.push({ t: "end", v: "", at });
  return out;
}

function parse(source: string): Node {
  const all = tokens(source);
  let i = 0;
  const now = () => all[i]!;
  const is = (v: string) => now().v === v && now().t !== "str";
  const take = (v: string) => (is(v) ? (i++, true) : false);
  const need = (v: string) => { if (!take(v)) throw new ValueError(`expected "${v}" ${now().t === "end" ? "at the end" : `before "${now().v}"`} in "${source}"`); };
  const either = (): Node => { let a = both(); while (take("or")) a = { k: "op", op: "or", a, b: both() }; return a; };
  const both = (): Node => { let a = not(); while (take("and")) a = { k: "op", op: "and", a, b: not() }; return a; };
  const not = (): Node => (take("not") ? { k: "not", of: not() } : test());
  const test = (): Node => {
    const a = sum();
    for (const op of ["==", "!=", ">=", "<=", ">", "<", "=", "contains", "in"]) if (take(op)) return { k: "op", op: op === "=" ? "==" : op, a, b: sum() };
    if (take("is")) {
      const no = take("not");
      if (take("empty")) return { k: "empty", of: a, not: no };
      const b = sum();
      return { k: "op", op: no ? "!=" : "==", a, b };
    }
    return a;
  };
  const sum = (): Node => { let a = times(); while (is("+") || is("-")) { const op = all[i++]!.v; a = { k: "op", op, a, b: times() }; } return a; };
  const times = (): Node => { let a = unary(); while (is("*") || is("/")) { const op = all[i++]!.v; a = { k: "op", op, a, b: unary() }; } return a; };
  const unary = (): Node => (take("-") ? { k: "neg", of: unary() } : path());
  const path = (): Node => {
    let a = atom();
    for (;;) {
      if (take(".")) {
        if (take("{")) {
          const fields: { as: string; node: Node }[] = [];
          while (!take("}")) {
            const start = i;
            const word = now();
            if (word.t !== "word" && word.t !== "str") throw new ValueError(`expected a field name before "${word.v}" in "${source}"`);
            i++;
            if (take(":")) fields.push({ as: word.v, node: either() });
            else { i = start; const node = either(); fields.push({ as: lastName(node) ?? word.v, node }); }
            if (!take(",") && !is("}")) need("}");
          }
          a = { k: "pick", of: a, fields };
          continue;
        }
        const w = now();
        if (w.t !== "word" && w.t !== "num" && w.t !== "str") throw new ValueError(`expected a field name after "." in "${source}"`);
        i++;
        a = w.t === "num" ? { k: "at", of: a, index: { k: "lit", v: Number(w.v) } } : { k: "get", of: a, name: w.v };
      } else if (is("[")) {
        i++;
        if (take("*")) { need("]"); a = { k: "all", of: a }; continue; }
        const inside = either();
        need("]");
        a = (inside.k === "lit" && (typeof inside.v === "number" || typeof inside.v === "string")) || inside.k === "neg" ? { k: "at", of: a, index: inside } : { k: "filter", of: a, test: inside };
      } else return a;
    }
  };
  const atom = (): Node => {
    const w = all[i++]!;
    if (w.t === "num") {
      if (now().t === "word" && UNITS.test(now().v)) return { k: "span", n: Number(w.v), unit: UNITS.exec(all[i++]!.v)![1] as Unit };
      return { k: "lit", v: Number(w.v) };
    }
    if (w.t === "str") return { k: "lit", v: w.v };
    if (w.t === "word") {
      if (w.v === "true" || w.v === "yes") return { k: "lit", v: true };
      if (w.v === "false" || w.v === "no") return { k: "lit", v: false };
      if (w.v === "null" || w.v === "none") return { k: "lit", v: null };
      if (is("(")) {
        i++;
        const f = FUNCTIONS[w.v];
        if (!f) throw new ValueError(`there is no "${w.v}(...)"; use one of ${Object.keys(FUNCTIONS).join(", ")}`);
        const args: Node[] = [];
        while (!take(")")) { args.push(either()); if (!take(",") && !is(")")) need(")"); }
        if (args.length < f.args[0] || args.length > f.args[1]) throw new ValueError(`${w.v}(...) takes ${f.args[0] === f.args[1] ? f.args[0] : f.args.join(" or ")} value${f.args[1] === 1 ? "" : "s"}`);
        return { k: "call", fn: w.v, args };
      }
      return { k: "name", name: w.v, at: w.at };
    }
    if (w.v === "(") { const a = either(); need(")"); return a; }
    if (w.v === "[") { const items: Node[] = []; while (!take("]")) { items.push(either()); if (!take(",") && !is("]")) need("]"); } return { k: "list", items }; }
    throw new ValueError(w.t === "end" ? `"${source}" stops too soon` : `did not expect "${w.v}" in "${source}"`);
  };
  const node = either();
  if (now().t !== "end") throw new ValueError(`did not expect "${now().v}" in "${source}"`);
  return node;
}
const lastName = (n: Node): string | undefined => (n.k === "get" ? n.name : n.k === "name" ? n.name : n.k === "at" || n.k === "all" || n.k === "filter" ? lastName(n.of) : n.k === "call" ? lastName(n.args[0]!) : undefined);

const known = new Map<string, Node>();
/** What was read, as parts. The outputs write these out in another language. */
export function tree(source: string): Node {
  let node = known.get(source);
  if (!node) { node = parse(source); if (known.size > 5000) known.clear(); known.set(source, node); }
  return node;
}

// ---- working out

function field(of: unknown, name: string): unknown {
  if (isLater(of)) return new Later(`${of.of}.${name}`);
  if (Array.isArray(of)) return of.flatMap((x) => { const v = field(x, name); return v === undefined ? [] : Array.isArray(v) ? v : [v]; });
  if (of === null || typeof of !== "object") return undefined;
  if (Object.hasOwn(of, name)) return (of as Scope)[name];
  return undefined;
}

/** For what is counted or added up: a list that is not there is not an empty one. `all`: nor may one of a list lack the field. */
function whole(n: Node, scope: Scope, all: boolean): unknown {
  if (n.k === "get") {
    const each = (of: unknown): unknown => { if (!Array.isArray(of)) return field(of, n.name); const got = of.map(each); return got.some(absent) ? undefined : got.flat(); };
    const of = whole(n.of, scope, all);
    return all ? each(of) : field(of, n.name);
  }
  if ((n.k === "filter" || n.k === "all") && absent(whole(n.of, scope, all))) return undefined;
  if (n.k === "call" && n.fn === "unique") { const of = whole(n.args[0]!, scope, all); return absent(of) || isLater(of) ? of : FUNCTIONS.unique!.run(of); }
  return run(n, scope);
}

function run(n: Node, scope: Scope): unknown {
  switch (n.k) {
    case "lit": return n.v;
    case "span": return n;
    case "name": return Object.hasOwn(scope, n.name) ? scope[n.name] : undefined;
    case "get": return field(run(n.of, scope), n.name);
    case "at": {
      const of = run(n.of, scope), i = run(n.index, scope);
      if (isLater(of) || isLater(i)) return isLater(of) ? of : i;
      if (Array.isArray(of) && typeof i === "number") return of.at(i);
      return field(of, text(i));
    }
    case "all": { const of = run(n.of, scope); return isLater(of) ? of : Array.isArray(of) ? of : empty(of) ? [] : typeof of === "object" ? Object.values(of as object) : [of]; }
    case "filter": {
      const of = run(n.of, scope);
      if (isLater(of)) return of;
      const fits = list(of).map((x) => [x, run(n.test, inside(scope, x))] as const), late = fits.find(([, y]) => isLater(y));
      return late ? late[1] : fits.filter(([, y]) => truthy(y)).map(([x]) => x);
    }
    case "pick": {
      const of = run(n.of, scope);
      if (isLater(of)) return of;
      const one = (x: unknown) => Object.fromEntries(n.fields.map((f) => [f.as, run(f.node, inside(scope, x))]).filter(([, v]) => v !== undefined));
      return Array.isArray(of) ? of.map(one) : empty(of) ? undefined : one(of);
    }
    case "list": return n.items.map((x) => run(x, scope));
    case "call": { const args = n.args.map((a) => (n.fn === "sum" || n.fn === "count" ? whole(a, scope, n.fn === "sum") : run(a, scope))); return args.find((a) => isLater(a) || (Array.isArray(a) && a.some(isLater))) !== undefined ? args.find(isLater) ?? new Later(n.fn) : FUNCTIONS[n.fn]!.run(...args); }
    case "not": { const of = run(n.of, scope); return isLater(of) ? of : !truthy(of); }
    case "neg": { const of = run(n.of, scope); return isLater(of) ? of : empty(of) ? undefined : -num(of); }
    case "empty": { const of = run(n.of, scope); return isLater(of) ? of : empty(of) !== n.not; }
    case "op": return operate(n, scope);
  }
}
const inside = (scope: Scope, x: unknown): Scope => ({ ...scope, ...(x && typeof x === "object" && !Array.isArray(x) ? (x as Scope) : {}), item: x });
export const truthy = (v: unknown) => !empty(v) && v !== false && v !== 0 && v !== "false";

function operate(n: Node & { k: "op" }, scope: Scope): unknown {
  const a = run(n.a, scope);
  // Of two joined by "and" or "or", one that is known may settle it.
  if (isLater(a) && (n.op === "and" || n.op === "or")) { const b = run(n.b, scope); return !isLater(b) && truthy(b) === (n.op === "or") ? n.op === "or" : a; }
  if (isLater(a)) return a;
  if ((n.op === "and" && truthy(a)) || (n.op === "or" && !truthy(a))) { const b = run(n.b, scope); return isLater(b) ? b : truthy(b); }
  if (n.op === "and" || n.op === "or") return n.op === "or";
  const b = run(n.b, scope);
  if (isLater(b)) return b;
  switch (n.op) {
    case "==": return same(a, b);
    case "!=": return !same(a, b);
    case "contains": return Array.isArray(a) ? a.some((x) => same(x, b)) : text(a).toLowerCase().includes(text(b).toLowerCase());
    case "in": return Array.isArray(b) ? b.some((x) => same(x, a)) : text(b).toLowerCase().includes(text(a).toLowerCase());
    // Nothing is neither above nor below: a missing date must not count as overdue.
    case ">": return !empty(a) && !empty(b) && compare(a, b) > 0;
    case "<": return !empty(a) && !empty(b) && compare(a, b) < 0;
    case ">=": return !empty(a) && !empty(b) && compare(a, b) >= 0;
    case "<=": return !empty(a) && !empty(b) && compare(a, b) <= 0;
  }
  // Three times one hour is a stretch of time, whichever of the two is written first.
  const long = isSpan(a) ? a : n.op === "*" && isSpan(b) ? b : undefined;
  if (long) {
    const by = long === a ? b : a;
    if (n.op !== "*" && n.op !== "/") throw new ValueError("a stretch of time is added to a day or a moment, which goes first: now + 2 hours");
    // A number of days that is missing, or is no number, is not nought days.
    return !isNumber(by) || (n.op === "/" && num(by) === 0) ? undefined : spell(n.op === "*" ? long.n * num(by) : long.n / num(by), long.unit);
  }
  const span = isSpan(b) ? b : undefined;
  if (span && (n.op === "*" || n.op === "/")) throw new ValueError("nothing can be divided by a stretch of time");
  if (span) return empty(a) ? undefined : shift(a, n.op === "-" ? -span.n : span.n, span.unit);
  if (n.op === "+") {
    // Words with nothing after them are still words. A day or an amount with nothing added is not known.
    const words = (v: unknown) => typeof v === "string" && v !== "" && !isDate(v) && !isNumber(v);
    if (empty(a) || empty(b)) return words(a) || words(b) ? text(a) + text(b) : undefined;
    if ((isDate(a) && (typeof b === "number" || /^\d/.test(text(b)))) || (isDate(b) && isNumber(a))) return undefined;
    if ((typeof a === "string" || typeof b === "string") && !(isNumber(a) && isNumber(b))) return text(a) + text(b);
  }
  if (empty(a) || empty(b)) return undefined;
  const x = num(a), y = num(b);
  if (n.op === "/" && y === 0) return undefined;
  return round(n.op === "+" ? x + y : n.op === "-" ? x - y : n.op === "*" ? x * y : x / y, 6);
}
/** Half a day is twelve hours. Half a month is nothing anybody could count. */
const spell = (n: number, unit: Unit): unknown => {
  if (Number.isInteger(n) || unit === "minute" || unit === "hour") return { k: "span", n, unit };
  if (unit === "month" || unit === "year") throw new ValueError(`${n} ${unit}s is no stretch of time that can be counted`);
  return { k: "span", n: n * (unit === "week" ? 168 : 24), unit: "hour" };
};
const isSpan = (v: unknown): v is { n: number; unit: Unit } => typeof v === "object" && v !== null && (v as Node).k === "span";

// ---- what was missing

const SUMS = new Set(["+", "-", "*", "/"]), COUNTS = new Set(["sum", "count", "round", "days"]);
/** A sum, a count, or a day worked out from another. */
export const isSum = (n: Node): boolean => (n.k === "op" && SUMS.has(n.op)) || n.k === "neg" || (n.k === "call" && COUNTS.has(n.fn));
/** What a sum is made of: each field it reads, by its name. */
export function partsOf(n: Node, all = false): { name: string; node: Node; all: boolean }[] {
  if (n.k === "op") return [...partsOf(n.a), ...partsOf(n.b)];
  if (n.k === "neg") return partsOf(n.of);
  if (n.k === "call") return (n.fn === "or" ? n.args.slice(-1) : n.args).flatMap((a) => partsOf(a, n.fn === "sum"));
  if (n.k === "list") return n.items.flatMap((a) => partsOf(a, all));
  const name = nameOf(n);
  return name ? [{ name, node: n, all }] : [];
}
export const nameOf = (n: Node): string | undefined => (n.k === "name" ? n.name : n.k === "get" ? `${nameOf(n.of) ?? "it"}.${n.name}` : n.k === "at" || n.k === "all" || n.k === "filter" ? nameOf(n.of) : undefined);
export const lacks = (name: string, v: unknown): string => (empty(v) ? `${name} is missing` : `${name} is ${short(v)}`);
const lacking = (n: Node, scope: Scope): string | undefined => {
  if (n.k === "op" && (n.op === "and" || n.op === "or")) { const a = run(n.a, scope); return lacking(n.a, scope) ?? (isLater(a) || truthy(a) === (n.op === "or") ? undefined : lacking(n.b, scope)); }
  if (n.k === "op" && !SUMS.has(n.op)) return lacking(n.a, scope) ?? lacking(n.b, scope);
  if (n.k === "not") return lacking(n.of, scope);
  const sum = isSum(n); if ((!sum && n.k !== "call") || run(n, scope) !== undefined) return undefined;
  if (!sum && n.k === "call") return n.args.map((a) => lacking(a, scope)).find((x) => x);
  const parts = partsOf(n).map((p) => [p.name, whole(p.node, scope, p.all)] as const), one = parts.find(([, v]) => empty(v)) ?? parts.find(([, v]) => !isNumber(v) && !isDate(v)) ?? parts.at(-1);
  return one ? lacks(...one) : undefined;
};
/** The filters of an expression, each with the list it looks through. Those inside another filter are not looked at. */
export const filtersOf = (n: Node): Extract<Node, { k: "filter" }>[] => (n.k === "filter" ? [...filtersOf(n.of), n] : n.k === "op" ? [...filtersOf(n.a), ...filtersOf(n.b)] : n.k === "call" ? n.args.flatMap(filtersOf) : n.k === "list" ? n.items.flatMap(filtersOf) : "of" in n ? filtersOf(n.of) : []);
/** How many of a list a filter could not tell, and why: they are not among those it let through. */
const untold = (n: Extract<Node, { k: "filter" }>, scope: Scope): string | undefined => {
  const of = run(n.of, scope); if (isLater(of)) return undefined;
  const all = list(of), why = all.map((x) => lacking(n.test, inside(scope, x))).filter((x) => x);
  return why.length ? `${why.length} of the ${all.length} in ${nameOf(n.of) ?? "the list"} could not be told: ${why[0]}` : undefined;
};
/** Why something in an expression could not be worked out: "steps.get.terms is missing". Only of what was needed to answer it. `lists`: also what a filter could not tell. */
export function gap(source: string, scope: Scope, lists = false): string | undefined {
  const n = tree(source.trim());
  return lacking(n, scope) ?? (lists ? filtersOf(n).map((f) => untold(f, scope)).find((x) => x) : undefined);
}
/** The same for each field of an answer: "due: steps.get.terms is missing". */
export const gaps = (value: unknown, scope: Scope, lists = false): string[] => [...new Set(expressions(value).flatMap((e) => { const g = gap(e.source, scope, lists); return g ? [`${e.at.length ? `${e.at.join(".")}: ` : ""}${g}`] : []; }))];
/** An answer with what could not be worked out said beside it, so that nobody has to guess why it is not there. A "no" that was never worked out is no answer, so it is taken out. */
export function told(value: unknown, not: string[]): unknown {
  if (!not.length) return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...(empty(value) || value === false ? {} : { answer: value }), not_known: not };
  return { ...Object.fromEntries(Object.entries(value).filter(([k, v]) => v !== false || !not.some((n) => n.startsWith(`${k}: `)))), not_known: not };
}

/** Works out one expression. */
export const evaluate = (source: string, scope: Scope): unknown => run(tree(source.trim()), scope);

const START = new RegExp(`^(?:(?:${ROOTS.filter((r) => r !== "today" && r !== "now" && r !== "item").join("|")})[.[]|item(?:[.[]|$)|(?:today|now)(?:\\s*[+-]\\s*\\d+ \\w+)?$|(?:${Object.keys(FUNCTIONS).join("|")})\\()`);

/** What a piece of blueprint text is: an expression, text with expressions in braces, or just text. */
export function reading(value: string): { kind: "value"; source: string } | { kind: "mix"; parts: (string | { source: string })[] } | { kind: "text"; text: string } {
  const s = value.trim();
  if (s.startsWith("=") && !s.startsWith("==")) return { kind: "value", source: s.slice(1).trim() };
  if (START.test(s)) { try { tree(s); return { kind: "value", source: s }; } catch { /* a sentence that begins like one */ } }
  const parts: (string | { source: string })[] = [];
  let from = 0;
  for (const m of value.matchAll(/\{([^{}]+)\}/g)) {
    const source = m[1]!.trim();
    if (!START.test(source)) continue;
    if (m.index > from) parts.push(value.slice(from, m.index));
    parts.push({ source });
    from = m.index + m[0].length;
  }
  if (!parts.length) return { kind: "text", text: value };
  if (from < value.length) parts.push(value.slice(from));
  return { kind: "mix", parts };
}

/** Fills in a value of any shape. Fields that come to nothing are left out. */
export function fill(value: unknown, scope: Scope): unknown {
  if (typeof value === "string") {
    const r = reading(value);
    if (r.kind === "text") return r.text;
    if (r.kind === "value") return evaluate(r.source, scope);
    return r.parts.map((p) => (typeof p === "string" ? p : text(evaluate(p.source, scope)))).join("");
  }
  if (Array.isArray(value)) return value.map((v) => fill(v, scope)).filter((v) => v !== undefined);
  if (isLater(value) || value instanceof Uint8Array) return value;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, scope)]).filter(([, v]) => v !== undefined));
  return value;
}

export const holds = (source: string, scope: Scope): boolean => truthy(evaluate(source, scope));

/** Every path an expression reads, as names, with "*" for each of a list. Fields named inside a filter or a pick follow the list's own path. */
export function paths(source: string): string[][] {
  const out: string[][] = [];
  const walk = (n: Node, from?: string[]): string[] | undefined => {
    switch (n.k) {
      case "name": {
        const p = from && !(ROOTS as readonly string[]).includes(n.name) ? [...from, n.name] : n.name === "item" && from ? from : [n.name];
        return p;
      }
      case "get": { const p = walk(n.of, from); return p && [...p, n.name]; }
      case "at": { const p = walk(n.of, from); if (n.index.k !== "lit") note(walk(n.index, from)); return p && [...p, n.index.k === "lit" && typeof n.index.v === "string" ? n.index.v : "*"]; }
      case "all": { const p = walk(n.of, from); return p && [...p, "*"]; }
      case "filter": { const p = walk(n.of, from); const each = p && [...p, "*"]; note(walk(n.test, each)); return each; }
      case "pick": { const p = walk(n.of, from); for (const f of n.fields) note(walk(f.node, p)); return p; }
      case "list": n.items.forEach((x) => note(walk(x, from))); return undefined;
      case "call": n.args.forEach((x) => note(walk(x, from))); return undefined;
      case "not": case "neg": case "empty": note(walk(n.of, from)); return undefined;
      case "op": note(walk(n.a, from)); note(walk(n.b, from)); return undefined;
      default: return undefined;
    }
  };
  const note = (p?: string[]) => { if (p) out.push(p); };
  note(walk(tree(source.trim())));
  return out;
}

/** Every expression in a value of any shape, with where it is. */
export function expressions(value: unknown, at: string[] = []): { at: string[]; source: string }[] {
  if (typeof value === "string") {
    const r = reading(value);
    return r.kind === "value" ? [{ at, source: r.source }] : r.kind === "mix" ? r.parts.flatMap((p) => (typeof p === "string" ? [] : [{ at, source: p.source }])) : [];
  }
  if (Array.isArray(value)) return value.flatMap((v, i) => expressions(v, [...at, String(i)]));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => expressions(v, [...at, k]));
  return [];
}
