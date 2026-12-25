// A compiled condition, before it is written in one language or another. Python and JavaScript have the same helpers by the
// same names, so what differs is only how a value, a list and "work this out later" are written.
import { dotted, print, type Node } from "../../rules/language.ts";
import type { Column, RuleBook } from "../../rules/types.ts";
import { readCell, type Part } from "../../rules/tables.ts";
import { dayText } from "../../rules/days.ts";

export type Code =
  | { k: "lit"; v: unknown }
  | { k: "list"; items: Code[] }
  /** A helper, called. `c`: it needs the case. */
  | { k: "do"; fn: string; c?: true; args: Code[] }
  /** Worked out only if it is needed, or once for each of a list. */
  | { k: "later"; of: Code }
  | { k: "map"; of: [string, Code][] }
  /** A name in a rule: found in the call, the facts or the list it is inside. */
  | { k: "at"; path: string[] }
  | { k: "word"; word: string };

const lit = (v: unknown): Code => ({ k: "lit", v });
const run = (fn: string, ...args: Code[]): Code => ({ k: "do", fn, args });
const runC = (fn: string, ...args: Code[]): Code => ({ k: "do", fn, c: true, args });
const later = (of: Code): Code => ({ k: "later", of });

/** A plain number written in the rule itself, not one that was sent. */
const own = (n: Node): boolean => (n.k === "lit" ? typeof n.v === "number" && !n.percent : n.k === "neg" ? own(n.of) : n.k === "sum" ? own(n.a) && own(n.b) : false);
const written = (a: Node, b: Node): Code[] => (own(a) ? [lit(1)] : own(b) ? [lit(2)] : []);
/** Nothing has to be looked up to know it, and it is always there. */
const sure = (n: Node): boolean => (n.k === "lit" ? n.v !== null : n.k === "money" || n.k === "date" || n.k === "span" || (n.k === "list" && n.items.every(sure)));
/** The second of two, which is worked out only once the first is known: a look-up is a call to somebody's system. */
const after = (first: Node[], n: Node): Code => (sure(n) || first.every(sure) ? toCode(n) : later(toCode(n)));
/** The name of a list, for what its items are said to hold. */
const nameOf = (n: Node): Code => lit(dotted(n.k === "filter" ? n.of : n)?.join(".") ?? null);

export function toCode(n: Node): Code {
  switch (n.k) {
    case "lit": return n.v === null ? run("missing", lit("none")) : lit(n.v);
    case "date": return lit(n.v);
    case "money": return run("money", lit(n.amount), lit(n.currency));
    case "span": return run("span", lit(n.n), lit(n.unit));
    case "word": return { k: "word", word: n.word };
    case "name": return { k: "at", path: [n.name] };
    case "get": { const path = dotted(n); if (path) return { k: "at", path }; const of = nameOf(n.of); return of.k === "lit" && of.v !== null ? runC("fieldOf", toCode(n.of), of, lit(n.name), lit(print(n))) : run("field", toCode(n.of), lit(n.name), lit(print(n))); }
    case "index": return run("itemAt", toCode(n.of), toCode(n.i), lit(print(n)));
    case "filter": return runC("where", toCode(n.of), nameOf(n.of), later(toCode(n.test)));
    case "list": return sure(n) ? { k: "list", items: n.items.map(toCode) } : run("allOf", { k: "list", items: n.items.map((x, i) => after(n.items.slice(0, i), x)) });
    case "not": return run("no", toCode(n.of));
    case "and": return run("both", toCode(n.a), later(toCode(n.b)));
    case "or": return run("either", toCode(n.a), later(toCode(n.b)));
    case "neg": return run("minus", toCode(n.of));
    case "empty": { const e = run("isEmpty", toCode(n.of)); return n.no ? run("no", e) : e; }
    case "works": { const w = runC("isWorkingDay", toCode(n.of)); return n.no ? run("no", w) : w; }
    case "clock": return runC("atTime", toCode(n.of), lit(n.time));
    case "sum": return runC("sums", toCode(n.a), lit(n.op), after([n.a], n.b), ...written(n.a, n.b));
    case "cmp": {
      const a = toCode(n.a);
      if (n.op === "in") return runC("isIn", a, after([n.a], n.b));
      if (n.op === "not in") return run("no", runC("isIn", a, after([n.a], n.b)));
      if (n.op === "contains") return runC("isIn", toCode(n.b), after([n.b], n.a));
      const b = n.op === "==" || n.op === "!=" ? toCode(n.b) : after([n.a], n.b);
      if (n.op === "starts with" || n.op === "ends with" || n.op === "like") return run("reads", a, lit(n.op), b);
      return runC("compare", a, lit(n.op), b, ...written(n.a, n.b));
    }
    case "call": return called(n);
  }
}

const LISTS: Record<string, string> = { count: "countOf", sum: "sumOf", any: "anyOf", every: "everyOf" };
const ONE: Record<string, string> = { unique: "unique", abs: "absOf", lower: "lowerOf", upper: "upperOf", length: "lengthOf", amount: "amountOf", currency: "currencyOf" };
function called(n: Node & { k: "call" }): Code {
  const [a, b] = n.args as [Node, Node?], args = n.args.map(toCode), lazy = n.args.map((x, i) => after(n.args.slice(0, i), x));
  if (LISTS[n.fn]) return runC(LISTS[n.fn]!, args[0]!, ...(b ? [nameOf(a), later(args[1]!)] : []));
  if (ONE[n.fn]) return run(ONE[n.fn]!, args[0]!);
  switch (n.fn) {
    case "largest": case "smallest": return runC(n.fn, lit(print(n)), ...lazy);
    case "first": case "last": return run(`${n.fn}Of`, args[0]!, lit(print(n)));
    case "round": return run("roundTo", args[0]!, lazy[1] ?? lit(0));
    case "or": return run("orElse", args[0]!, later(args[1]!));
    case "money": return run("moneyOf", ...lazy);
    case "convert": return runC("convertTo", ...lazy);
    case "date": case "weekday": case "day": case "month": case "year": case "month_end": return runC("partOf", args[0]!, lit(n.fn));
    case "days": return runC("daysFrom", ...lazy);
    case "working_days": return runC("workingDays", ...lazy);
    case "look": { const named = Object.entries(n.named); return runC("tableRow", args[0]!, ...(named.length ? [{ k: "map" as const, of: named.map(([k, v]): [string, Code] => [k, toCode(v)]) }] : [])); }
    case "earlier": return runC("earlier", args[0]!);
    case "done": return runC("wasDone", args[0]!);
  }
  throw new Error(`no code is written for ${n.fn}(...)`);
}

/** Which days are worked, as numbers from Sunday, 0. */
export function weekOf(week = "mon-fri"): number[] {
  const names = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"], out = new Set<number>();
  for (const part of week.toLowerCase().split(/\s*,\s*/)) { const [a, b = a] = part.split(/\s*-\s*/).map((x) => names.indexOf(x.slice(0, 3))) as [number, number?]; for (let i = a; ; i = (i + 1) % 7) { out.add(i); if (i === b) break; } }
  return [...out].sort();
}
export const hoursOf = (hours = "09:00-17:00"): [string, string] => hours.split(/\s*-\s*/) as [string, string];

/** One side of a table's row as plain comparisons. `true` where any value fits. */
export type Test = { any: true } | { never: true } | { words: string[]; not: boolean } | { ranges: { from?: [">" | ">=", number | string]; to?: ["<" | "<=", number | string] }[] };
export function cellTest(cell: string | number | boolean | undefined, c: Column): Test {
  let part: Part;
  try { part = readCell(cell, c); } catch { return { never: true }; }
  const show = (v: number) => (c.type === "date" ? dayText(v) : v);
  if (!("ranges" in part)) return part.not && !part.words.length ? { any: true } : !part.not && !part.words.length ? { never: true } : { words: part.words, not: part.not };
  const ranges = part.ranges.map((r) => ({
    ...(r.from.v === -Infinity ? {} : { from: [r.from.after ? ">" : ">=", show(r.from.v)] as [">" | ">=", number | string] }),
    ...(r.to.v === Infinity ? {} : { to: [r.to.after ? "<=" : "<", show(r.to.v)] as ["<" | "<=", number | string] }),
  }));
  return !ranges.length ? { never: true } : ranges.some((r) => !r.from && !r.to) ? { any: true } : { ranges };
}

/** Every helper a piece of code calls. */
export function helpers(code: Code, into = new Set<string>()): Set<string> {
  if (code.k === "do") { into.add(code.fn); code.args.forEach((a) => helpers(a, into)); }
  else if (code.k === "list") code.items.forEach((a) => helpers(a, into));
  else if (code.k === "later") helpers(code.of, into);
  else if (code.k === "map") code.of.forEach(([, a]) => helpers(a, into));
  return into;
}
export const wordsOf = (book: RuleBook): string[] => Object.keys(book.words ?? {}).map((w) => w.toLowerCase());
