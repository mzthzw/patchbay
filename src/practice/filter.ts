// Reads the filter languages platforms use, enough to answer them: Xero's where, OData's $filter, JQL, SOQL and its
// relatives, ServiceNow's encoded queries, and "status:open" searches. One small grammar covers them, since they differ
// mostly in how they spell the same comparisons.
import { addDays } from "../runtime/values.ts";

/** A mistake in the filter: the platform would refuse it. */
export class FilterError extends Error { override name = "FilterError"; }
/** A filter that may well be right but that practice cannot work out. */
export class BeyondPractice extends Error { override name = "BeyondPractice"; }

export type Look<R> = (record: R, path: string) => unknown;
export interface Filter<R> {
  test: (record: R, look: Look<R>) => boolean;
  /** Fields it speaks of. */
  fields: string[];
  order: { field: string; down: boolean }[];
  select?: string[]; from?: string; most?: number; skip?: number;
}
export interface Now { today: string; me: string[]; /** The moment, for "-7d". Absent: nine in the morning. */ at?: string }

type Token = { k: "name" | "text" | "number" | "op" | "date"; v: string; at: number };
const OPS: Record<string, string> = { "==": "=", "=": "=", eq: "=", "!=": "!=", "<>": "!=", ne: "!=", ">": ">", gt: ">", "<": "<", lt: "<", ">=": ">=", ge: ">=", "<=": "<=", le: "<=", "~": "has", "!~": "hasnt" };

/** NetSuite's, for the records of its REST service. https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/section_1545222128.html */
const SUITE: Record<string, string> = {
  EMPTY: "empty", EMPTY_NOT: "not empty", IS: "=", IS_NOT: "!=", EQUAL: "=", EQUAL_NOT: "!=", ANY_OF: "=", ANY_OF_NOT: "!=", ON: "=", ON_NOT: "!=", CONTAIN: "has", CONTAIN_NOT: "hasnt", START_WITH: "starts", END_WITH: "ends",
  GREATER: ">", GREATER_OR_EQUAL: ">=", LESS: "<", LESS_OR_EQUAL: "<=", AFTER: ">", ON_OR_AFTER: ">=", BEFORE: "<", ON_OR_BEFORE: "<=",
};
/** Whether what stands in a search box is a filter and not words to look for: name contains 'x', companyName IS "x", 'id' in parents. */
export const isFilter = (s: string): boolean => new RegExp(`^\\s*\\(?\\s*(not\\s+)?[\\w.]+\\s*(=|!=|<=?|>=?|\\s(${Object.keys(SUITE).join("|")})\\b)|^\\s*\\(?\\s*(not\\s+)?[\\w.]+\\s+(contains|has)\\s+['"{]|['"]\\s+in\\s+\\w`).test(s);

function tokens(s: string): Token[] {
  const out: Token[] = [];
  const re = /\s+|(DateTime(?:Offset)?\s*\(\s*\d+(?:\s*,\s*\d+)*\s*\)|(?:datetime|datetimeoffset|date|guid)'[^']*'|Guid\("[^"]*"\))|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.|'')*')|(\d{4}-\d\d-\d\d(?:T[\d:.]+(?:Z|[+-]\d\d:?\d\d)?)?)|(-?\d+(?:\.\d+)?(?![\w])|[-+]\d+[wdhmMyQ]\b)|(==|!=|<>|>=|<=|!~|&&|\|\||[=<>~(),![\]])|([A-Za-z][A-Za-z\d_]*-\d+(?![\w-])|[A-Za-z_@$][\w@$]*(?:(?:[./]|\[)[A-Za-z_@$*][\w@$*]*\]?)*(?::[\w-]+)?)/gy;
  let last = 0, m: RegExpExecArray | null;
  while (last < s.length) {
    re.lastIndex = last;
    m = re.exec(s);
    if (!m) throw new FilterError(`cannot read "${s.slice(last, last + 24)}"`);
    last = re.lastIndex;
    if (m[1]) { const n = m[1].match(/\d+/g) ?? []; out.push(/^DateTime/i.test(m[1]) && m[1].includes("(") ? { k: "date", v: `${n[0]}-${(n[1] ?? "1").padStart(2, "0")}-${(n[2] ?? "1").padStart(2, "0")}`, at: m.index } : { k: /^guid/i.test(m[1]) ? "text" : "date", v: m[1].replace(/^\w+\(?["']|["']\)?$/g, ""), at: m.index }); }
    else if (m[2]) out.push({ k: "text", v: m[2].slice(1, -1).replace(/''/g, "'").replace(/\\(.)/g, "$1"), at: m.index });
    else if (m[3]) out.push({ k: "date", v: m[3], at: m.index });
    else if (m[4]) out.push({ k: /[a-z]$/i.test(m[4]) ? "text" : "number", v: m[4], at: m.index });
    else if (m[5]) out.push({ k: "op", v: m[5], at: m.index });
    // INC-12 is a record's key, and no field is called so.
    else if (m[6]) out.push({ k: /^[A-Za-z]\w*-\d+$/.test(m[6]) ? "text" : "name", v: m[6], at: m.index });
  }
  return out;
}

const plain = (v: unknown): string => (v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v)).toLowerCase();
const DAY = /^\d{4}-\d\d-\d\d/;
/** Mon, 15 Jun 2026 09:00:00 +0000, as Twilio and mail write it. */
const POSTAL = /^(?:[a-z]{3}, )?\d{1,2} [a-z]{3} \d{4} \d\d:\d\d/i, iso = <T>(v: T): T | string => (typeof v === "string" && POSTAL.test(v) && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : v);
/** Less than, equal, more than; undefined where the two cannot be put in order. */
export function order(a: unknown, b: unknown): number | undefined {
  if (a === null || a === undefined || a === "" || b === null || b === undefined) return undefined;
  a = iso(a); b = iso(b);
  if (typeof a === "number" && typeof b === "string" && DAY.test(b)) b = Date.parse(b) / (a > 1e11 ? 1 : 1000);
  if (typeof b === "number" && typeof a === "string" && DAY.test(a) && b > 1e8) a = Date.parse(a) / (b > 1e11 ? 1 : 1000);
  const x = Number(a), y = Number(b);
  if (a !== "" && b !== "" && !Number.isNaN(x) && !Number.isNaN(y)) return x - y;
  let s = plain(a), t = plain(b);
  if (DAY.test(s) && DAY.test(t)) { if (s.length === 10 || t.length === 10) { s = s.slice(0, 10); t = t.slice(0, 10); } else { s = new Date(s).toISOString(); t = new Date(t).toISOString(); } }
  return s < t ? -1 : s > t ? 1 : 0;
}
/** Text, a number or a record's own name for itself: a status is "Open", an assignee is its account id or its address. */
const SELF = /^(id|gid|sid|key|name|value|code|number|login|username|user_?name|display_?name|account_?id|public_?id|email|email_?address|.{2,}id)$/i;
export const selves = (v: object): unknown[] => Object.entries(v).filter(([k, x]) => SELF.test(k) && x !== null && x !== "" && typeof x !== "object").map(([, x]) => x);
const equal = (a: unknown, b: unknown): boolean => (a !== null && typeof a === "object" && !Array.isArray(a) && b !== null && typeof b !== "object" ? selves(a).some((x) => plain(x) === plain(b)) : equal1(a, b));
const equal1 = (a: unknown, b: unknown): boolean => (b === null ? a === null || a === undefined || a === "" : Array.isArray(a) ? a.some((x) => equal(x, b)) : typeof b === "boolean" ? plain(a) === String(b) : order(a, b) === 0);

/** `only`: it is a condition and nothing else, so "order by" in it is somebody's text. */
export function readFilter<R>(source: string, now: Now, only = false): Filter<R> {
  const out: Filter<R> = { test: () => true, fields: [], order: [] };
  let s = source.trim();
  if (!s) return out;
  if (!only && (/\^|^(ORDERBY)/.test(s) || /^[\w.]+(=|!=|LIKE|STARTSWITH|IN|>=?|<=?)[^=\s"'(][^\s]*$/.test(s) && !/\s/.test(s) && !/["']/.test(s))) return encoded(s, now);
  const sql = only ? null : /^select\s+([\s\S]+?)\s+from\s+([\w.]+)(?:\s+(?:as\s+)?(?!where|order|limit|offset|group)\w+)?([\s\S]*)$/i.exec(s);
  if (sql) {
    if (sql[1]!.trim() !== "*") out.select = sql[1]!.split(/,(?![^(]*\))/).map((x) => x.trim().replace(/\s+as\s+\w+$/i, ""));
    out.from = sql[2]!;
    s = sql[3]!.trim();
    if (/\bgroup\s+by\b/i.test(s)) throw new BeyondPractice("grouping");
    s = s.replace(/\boffset\s+(\d+)\s*$/i, (_, n) => { out.skip = Number(n); return ""; }).replace(/\blimit\s+(\d+)\s*$/i, (_, n) => { out.most = Number(n); return ""; }).trim();
  } else if (/^select\b/i.test(s)) throw new FilterError("a SELECT needs a FROM");
  if (!only) s = s.replace(/\border\s*by\s+([\s\S]+)$/i, (_, list: string) => { out.order = orders(list); return ""; }).trim();
  if (sql && s) { if (!/^where\s/i.test(s)) throw new FilterError(`cannot read "${s.slice(0, 24)}"`); s = s.slice(5).trim(); if (!s) throw new FilterError("nothing after WHERE"); }
  if (!s) return out;
  const t = tokens(s);
  let i = 0;
  const peek = () => t[i], isWord = (w: RegExp) => peek()?.k === "name" && w.test(peek()!.v);
  const fail = (): never => { throw new FilterError(peek() ? `cannot read "${s.slice(peek()!.at, peek()!.at + 24)}"` : `"${s}" ends too soon`); };
  type Test = Filter<R>["test"];
  const both = (): Test => { let a = either1(); while (isWord(/^and$/i) || peek()?.v === "&&" || (peek()?.v === "," && peek()?.k === "op")) { i++; const x = a, y = either1(); a = (r, l) => x(r, l) && y(r, l); } return a; };
  const any = (): Test => { let a = both(); while (isWord(/^or$/i) || peek()?.v === "||") { i++; const x = a, y = both(); a = (r, l) => x(r, l) || y(r, l); } return a; };
  const either1 = (): Test => {
    if (isWord(/^not$/i) || peek()?.v === "!") { i++; const x = either1(); return (r, l) => !x(r, l); }
    if (peek()?.v === "(" ) { i++; const x = any(); if (peek()?.v !== ")") fail(); i++; return x; }
    return one();
  };
  type Get = (r: R, l: Look<R>) => unknown;
  /** A field, a constant, or a function of them. */
  const operand = (right = false): { get: Get; field?: string; ago?: string } => {
    const x = t[i++];
    if (!x) return fail();
    if (x.k === "number") return { get: () => Number(x.v) };
    if (x.k === "text" || x.k === "date") { const v = x.v; return { get: () => v, ...(AGO.test(v) ? { ago: moved(moment(now), v) } : {}) }; }
    if (x.k !== "name") { i--; return fail(); }
    if (/^(true|false)$/i.test(x.v)) return { get: () => /^t/i.test(x.v) };
    if (/^(null|empty|none|unresolved)$/i.test(x.v)) return { get: () => null };
    const rel = relative(x.v, now);
    if (rel) return { get: () => rel };
    if (peek()?.v === "(") {
      i++;
      const args: ReturnType<typeof operand>[] = [];
      while (peek() && peek()!.v !== ")") { args.push(operand()); if (peek()?.v === ",") i++; }
      if (!peek()) fail();
      i++;
      return call(x.v, args);
    }
    const path = x.v.replaceAll("/", ".");
    // On the right a bare word is a value (project = OPS), unless the record has a field of that name.
    if (right) return { get: (r, l) => l(r, path) ?? x.v };
    out.fields.push(path);
    return { get: (r, l) => l(r, path), field: path };
  };
  const call = (name: string, a: ReturnType<typeof operand>[]): ReturnType<typeof operand> => {
    const f = name.toLowerCase().split(".").at(-1)!, holder = name.includes(".") ? name.slice(0, name.lastIndexOf(".")) : undefined;
    const self: Get = holder ? (out.fields.push(holder), (r, l) => l(r, holder)) : a[0]?.get ?? (() => undefined);
    const arg = holder ? a[0]?.get : a[1]?.get;
    const words = (x: Get) => (r: R, l: Look<R>) => plain(x(r, l));
    switch (f) {
      case "contains": case "substringof": { const [h, n] = f === "substringof" ? [a[1]!.get, a[0]!.get] : [self, arg ?? (() => "")]; return { get: (r, l) => words(h)(r, l).includes(words(n)(r, l)) }; }
      case "startswith": return { get: (r, l) => words(self)(r, l).startsWith(words(arg ?? (() => ""))(r, l)) };
      case "endswith": return { get: (r, l) => words(self)(r, l).endsWith(words(arg ?? (() => ""))(r, l)) };
      case "tolower": case "toupper": case "lower": case "upper": case "trim": return { get: words(self) };
      case "length": return { get: (r, l) => words(self)(r, l).length };
      case "date": case "todate": return { get: (r, l) => String(self(r, l) ?? "").slice(0, 10) };
      case "now": case "utcnow": return { get: () => moment(now) };
      case "today": case "currentdate": return { get: () => now.today };
      case "currentuser": case "me": return { get: () => now.me };
      case "startofday": case "startofweek": case "startofmonth": case "startofyear": case "endofday": case "endofweek": case "endofmonth": case "endofyear": {
        const unit = { day: "d", week: "w", month: "M", year: "y" }[f.replace(/^(start|end)of/, "")]!, by = a[0]?.get(undefined as R, () => undefined), day = new Date(`${now.today}T00:00:00Z`);
        const from = unit === "d" ? now.today : unit === "w" ? addDays(now.today, -((day.getUTCDay() + 6) % 7)) : unit === "M" ? `${now.today.slice(0, 8)}01` : `${now.today.slice(0, 4)}-01-01`;
        let at = `${from}T00:00:00.000Z`; if (f.startsWith("end")) at = new Date(Date.parse(moved(at, `+1${unit}`)) - 1000).toISOString();
        if (by !== undefined) at = moved(at, typeof by === "number" ? `${by < 0 ? "" : "+"}${by}${unit}` : String(by)); return { get: () => at };
      }
      default: throw new BeyondPractice(`${name}()`);
    }
  };
  const one = (): Test => {
    const left = operand();
    const x = peek();
    if (!x || (x.k === "op" && (x.v === ")" || x.v === "," || x.v === "&&" || x.v === "||")) || (x.k === "name" && /^(and|or)$/i.test(x.v))) {
      if (left.field && !x && t.length === 1) throw new FilterError(`"${left.field}" is compared with nothing`);
      return (r, l) => { const v = left.get(r, l); return v === true || v === "true"; };
    }
    const word = x.v.toLowerCase();
    if (word === "is") { i++; const no = isWord(/^not$/i); if (no) i++; const y = operand(true); return (r, l) => equal(left.get(r, l), y.get(r, l)) !== no; }
    let no = false;
    if (word === "not") { no = true; i++; }
    const w = peek()?.v.toLowerCase() ?? "";
    if ((w === "in" || w === "includes") && left.field === undefined && t[i + 1]?.k === "name") { i++; const of = operand(); return (r, l) => { const v = of.get(r, l), x = left.get(r, l); return (Array.isArray(v) ? v.some((y) => equal(y, x)) : equal(v, x)) !== no; }; }
    const said = SUITE[peek()?.v ?? ""];
    if (said) {
      i++;
      if (said === "empty" || said === "not empty") return (r, l) => { const v = left.get(r, l); return (v === undefined || v === null || v === "") === (said === "empty"); };
      const list: Get[] = [];
      if (peek()?.v === "[") { i++; while (peek() && peek()!.v !== "]") { list.push(operand(true).get); if (peek()?.v === ",") i++; } if (!peek()) fail(); i++; } else list.push(operand(true).get);
      const first = (r: R, l: Look<R>) => { const v = list[0]!(r, l), us = typeof v === "string" && /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v); return us ? `${us[3]}-${us[1]!.padStart(2, "0")}-${us[2]!.padStart(2, "0")}` : v; };
      return (r, l) => {
        const v = left.get(r, l), y = first(r, l), o = order(v, y);
        switch (said) {
          case "=": return list.some((g, n) => equal(v, n ? g(r, l) : y)); case "!=": return !list.some((g, n) => equal(v, n ? g(r, l) : y));
          case "has": return plain(v).includes(plain(y)); case "hasnt": return !plain(v).includes(plain(y));
          case "starts": return plain(v).startsWith(plain(y)); case "ends": return plain(v).endsWith(plain(y));
          default: return o !== undefined && (said === ">" ? o > 0 : said === "<" ? o < 0 : said === ">=" ? o >= 0 : o <= 0);
        }
      };
    }
    if (w === "in" || w === "includes") {
      i++;
      if (peek()?.v !== "(") fail();
      i++;
      const list: Get[] = [];
      while (peek() && peek()!.v !== ")") { if (isWord(/^select$/i)) throw new BeyondPractice("a query inside a query"); list.push(operand(true).get); if (peek()?.v === ",") i++; }
      if (!peek()) fail();
      i++;
      return (r, l) => { const v = left.get(r, l); return list.some((g) => equal(v, g(r, l))) !== no; };
    }
    if (w === "like" || w === "contains" || w === "has") { i++; const y = operand(true); return (r, l) => like(left.get(r, l), String(y.get(r, l) ?? ""), w === "like") !== no; }
    if (w === "between") { i++; const a = operand(); if (!isWord(/^and$/i)) fail(); i++; const b = operand(); return (r, l) => { const v = left.get(r, l); return ((order(v, a.get(r, l)) ?? -1) >= 0 && (order(v, b.get(r, l)) ?? 1) <= 0) !== no; }; }
    const op = OPS[w] ?? OPS[peek()?.v ?? ""];
    if (!op || no) return fail();
    i++;
    const right = operand(true);
    return (r, l) => {
      const a = left.get(r, l), b = right.ago !== undefined && /[<>]/.test(op) ? right.ago : right.get(r, l);
      if (Array.isArray(b)) return b.some((x) => equal(a, x)) === (op === "=");
      if (op === "=") return equal(a, b);
      if (op === "!=") return !equal(a, b);
      if (op === "has" || op === "hasnt") return like(a, String(b ?? ""), false) === (op === "has");
      const o = order(a, b);
      return o !== undefined && (op === ">" ? o > 0 : op === "<" ? o < 0 : op === ">=" ? o >= 0 : o <= 0);
    };
  };
  out.test = any();
  if (i < t.length) fail();
  return out;
}

const like = (v: unknown, pattern: string, wild: boolean) => {
  const p = pattern.toLowerCase(), s = Array.isArray(v) ? v.map(plain).join("\n") : plain(v);
  if (!wild) return s.includes(p.replace(/^\*|\*$/g, ""));
  return new RegExp(`^${p.split("%").map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("_", ".")).join("[\\s\\S]*")}$`).test(s);
};
export const orders = (list: string) => list.split(",").map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^(-?)([\w.@/]+)(?:[\s:|]+(asc|desc|ascending|descending)\w*)?(?:\s+nulls\s+\w+)?$/i.exec(x); if (!m) throw new FilterError(`cannot order by "${x}"`); return { field: m[2]!.replaceAll("/", "."), down: m[1] === "-" || /^desc/i.test(m[3] ?? "") }; });

/** "-7d", "+2w": so long from now. */
const AGO = /^[-+]\d+[wdhmMyQ]$/, moment = (now: Now) => now.at ?? `${now.today}T09:00:00.000Z`;
function moved(at: string, by: string): string {
  const m = /^([-+]?)(\d+)([wdhmMyQ])$/.exec(by); if (!m) throw new FilterError(`cannot read "${by}" as a stretch of time`);
  const n = Number(m[2]) * (m[1] === "-" ? -1 : 1), d = new Date(at), long = { w: 7 * 86_400_000, d: 86_400_000, h: 3_600_000, m: 60_000 }[m[3]!];
  if (long) return new Date(d.getTime() + n * long).toISOString();
  d.setUTCMonth(d.getUTCMonth() + n * (m[3] === "y" ? 12 : m[3] === "Q" ? 3 : 1)); return d.toISOString();
}
/** Days with names: TODAY, LAST_N_DAYS:30 (its start), THIS_MONTH, -7d. */
function relative(word: string, now: Now): string | undefined {
  const w = word.toUpperCase();
  const n = /^(LAST|NEXT)_N_DAYS:(\d+)$/.exec(w);
  if (n) return addDays(now.today, n[1] === "LAST" ? -Number(n[2]) : Number(n[2]));
  return ({ TODAY: now.today, YESTERDAY: addDays(now.today, -1), TOMORROW: addDays(now.today, 1), THIS_MONTH: now.today.slice(0, 8) + "01", THIS_YEAR: now.today.slice(0, 5) + "01-01" } as Record<string, unknown>)[w] as string | undefined;
}

/** active=true^priority=1^ORshort_descriptionLIKEprinter^ORDERBYDESCopened_at */
function encoded<R>(s: string, now: Now): Filter<R> {
  const out: Filter<R> = { test: () => true, fields: [], order: [] };
  const groups: ((r: R, l: Look<R>) => boolean)[][] = [];
  for (const raw of s.split("^")) {
    if (!raw || raw === "EQ") continue;
    const by = /^ORDERBY(DESC)?([\w.]+)$/.exec(raw);
    if (by) { out.order.push({ field: by[2]!, down: !!by[1] }); continue; }
    const other = /^OR(?=[a-z])/.test(raw);
    const m = /^([a-z][\w.]*?)(NOT LIKE|NOT IN|ISNOTEMPTY|ISEMPTY|STARTSWITH|ENDSWITH|LIKE|IN|ON|!=|>=|<=|=|>|<)(.*)$/s.exec(other ? raw.slice(2) : raw.replace(/^NQ/, ""));
    if (!m) throw new FilterError(`cannot read "${raw}"`);
    const [, field, op, given] = m as unknown as [string, string, string, string];
    out.fields.push(field);
    const value = /^javascript:/.test(given) ? /getUserID/i.test(given) ? now.me : /daysAgo\w*\((\d+)/i.test(given) ? addDays(now.today, -Number(/\((\d+)/.exec(given)![1])) : /beginningOfToday|nowDateTime/i.test(given) ? now.today : (() => { throw new BeyondPractice(given); })() : given;
    const test = (r: R, l: Look<R>) => {
      const v = l(r, field), o = order(v, value);
      if (Array.isArray(value)) return value.some((x) => equal(v, x)) === (op === "=");
      switch (op) {
        case "=": return value === "" ? v === undefined || v === "" || v === null : equal(v, value);
        case "!=": return !equal(v, value);
        case "ISEMPTY": return v === undefined || v === null || v === "";
        case "ISNOTEMPTY": return !(v === undefined || v === null || v === "");
        case "LIKE": return like(v, value as string, false);
        case "NOT LIKE": return !like(v, value as string, false);
        case "STARTSWITH": return plain(v).startsWith(plain(value));
        case "ENDSWITH": return plain(v).endsWith(plain(value));
        case "IN": case "NOT IN": return (value as string).split(",").some((x) => equal(v, x)) === (op === "IN");
        case ">": return o !== undefined && o > 0;
        case "<": return o !== undefined && o < 0;
        case ">=": return o !== undefined && o >= 0;
        case "<=": return o !== undefined && o <= 0;
        default: return plain(v).slice(0, 10) === plain(value).slice(0, 10);
      }
    };
    if (other && groups.length) groups.at(-1)!.push(test); else groups.push([test]);
  }
  out.test = (r, l) => groups.every((g) => g.some((t) => t(r, l)));
  return out;
}

/** type:ticket status:open "exact words" loose words */
export function readSearch<R>(source: string): { pairs: { field: string; op: string; value: string }[]; words: string[] } {
  const pairs: { field: string; op: string; value: string }[] = [], words: string[] = [];
  for (const m of source.matchAll(/(-?[\w.]+)(:|>=|<=|>|<)("[^"]*"|\S+)|"([^"]*)"|(\S+)/g)) {
    // An address, a time and "Re:" are words.
    if (m[1] && !/^\d+$/.test(m[1]) && !m[3]!.startsWith("//")) pairs.push({ field: m[1], op: m[2] === ":" ? "=" : m[2]!, value: m[3]!.replace(/^"|"$/g, "") });
    else words.push((m[4] ?? m[5] ?? m[0]).toLowerCase());
  }
  return { pairs, words };
}
