// Whether conditions can hold together, worked out over whole ranges and lists of choices. Three answers: "no", which is
// certain; "yes", which comes with a case that was then put to the rules themselves and found to be one; and "may", where
// a part of a condition is beyond this (text that contains other text, working days) and no such case was found.
import { dayNumber, dayText, isDate } from "./days.ts";
import { dotted, parse, print, type Compare, type Node } from "./language.ts";
import { placesOf } from "./numbers.ts";
import { pleasant, whole, without, meet, none, sample, type Part, type ReadyTable } from "./tables.ts";
import type { Fact } from "./types.ts";
import { nothing, ROOTS, type Env } from "./work.ts";

type Lin = { k: "lin"; t: Record<string, number>; c: number; strict: boolean };
export type F =
  | { k: "yes" } | { k: "no" }
  | { k: "and" | "or"; of: F[] }
  /** Sum of the terms and c is at most nought, or below it. */
  | Lin
  | { k: "word"; v: string; part: { words: string[]; not: boolean } }
  | { k: "has"; v: string; yes: boolean }
  | { k: "maybe"; key: string; yes: boolean; node: Node; frame: string }
  | { k: "list"; v: string; how: "any" | "every"; test: Node; yes: boolean };
export interface Var { key: string; node: Node; kind: Fact["type"] | "count" | "span" | "derived"; step?: number; low?: number; high?: number; choices?: string[]; currency?: string; fact?: Fact }

const YES: F = { k: "yes" }, NO: F = { k: "no" };
const and = (...of: F[]): F => (of.some((f) => f.k === "no") ? NO : of.length === 1 ? of[0]! : { k: "and", of });
const or = (...of: F[]): F => (of.some((f) => f.k === "yes") ? YES : of.length === 1 ? of[0]! : of.length ? { k: "or", of } : NO);

/** A sum of variables, with what must be true for it to be this one. */
interface Sum { t: Record<string, number>; c: number; unit: "number" | "money" | "day" | "moment" | "span"; when: F[]; currency?: string; /** A plain number written in the rule. */ bare?: boolean; /** A length in hours or minutes, which no clock change alters. */ exact?: true }

export interface Found { answer: "yes" | "no" | "may"; example?: Example; /** What it could not follow. */ beyond?: string[] }
export interface Example { facts: Record<string, unknown>; fields: Record<string, unknown>; roots: Record<string, unknown>; today: string; now?: number }

export class Reasoner {
  env: Env; tables: Map<string, ReadyTable>; today: string; vars = new Map<string, Var>(); left: number;
  constructor(env: Env, tables: Map<string, ReadyTable>, today: string, most = 6000, vars?: Map<string, Var>) { this.env = env; this.tables = tables; this.today = today; this.left = most; if (vars) this.vars = vars; }

  // ---- what things are

  #kindOf(n: Node, item?: Fact["of"]): { type: Fact["type"] | undefined; fact?: Fact } {
    const path = dotted(n)?.join(".");
    if (path === undefined) return { type: undefined };
    const f = item?.[path] ?? this.env.facts[path];
    if (f) return { type: f.type, fact: f as Fact };
    if (path === "today") return { type: "date" };
    if (path === "now") return { type: "moment" };
    return { type: undefined };
  }
  #var(n: Node, kind: Var["kind"], more: Partial<Var> = {}): Var {
    const key = print(n);
    let v = this.vars.get(key);
    if (!v) {
      const f = more.fact, step = kind === "whole" || kind === "count" || kind === "date" ? 1 : kind === "money" ? 10 ** -placesOf(more.currency ?? this.env.currency ?? "GBP") : undefined;
      v = { key, node: n, kind, ...(step ? { step } : {}), ...(kind === "count" ? { low: 0 } : {}), ...(f?.range && f.range[0] !== null ? { low: f.range[0] } : {}), ...(f?.range && f.range[1] !== null ? { high: f.range[1] } : {}), ...(f?.choices ? { choices: f.choices } : {}), ...more };
      this.vars.set(key, v);
    }
    return v;
  }
  #resolve(n: Node, deep = 0): Node { return n.k === "word" && deep < 20 && this.env.words.has(n.word) ? this.#resolve(this.env.words.get(n.word)!, deep + 1) : n; }

  // ---- conditions as constraints: what must be so for `n` to be surely yes, or surely no

  read(node: Node, yes: boolean, item?: Fact["of"]): F {
    const n = this.#resolve(node), opaque = (): F => ({ k: "maybe", key: print(n), yes, node: n, frame: "" });
    switch (n.k) {
      case "lit": return n.v === yes ? YES : typeof n.v === "boolean" ? NO : opaque();
      case "and": return yes ? and(this.read(n.a, true, item), this.read(n.b, true, item)) : or(this.read(n.a, false, item), this.read(n.b, false, item));
      case "or": return yes ? or(this.read(n.a, true, item), this.read(n.b, true, item)) : and(this.read(n.a, false, item), this.read(n.b, false, item));
      case "not": return this.read(n.of, !yes, item);
      case "empty": { const path = dotted(n.of), f = this.#kindOf(n.of, item).fact; if (f && !nothing(f.else)) return n.no === yes ? YES : NO; return path ? { k: "has", v: this.#var(n.of, this.#kindOf(n.of, item).type ?? "text", this.#more(n.of, item)).key, yes: n.no === yes } : opaque(); }
      case "name": case "get": {
        const table = this.#rows(n, item);
        if (table) return or(...table.map((r) => and(...r.when, r.v === yes || r.v === (yes ? "yes" : "no") ? YES : NO)));
        const path = dotted(n), kind = this.#kindOf(n, item).type;
        if (!path || (kind !== undefined && kind !== "yes/no")) return opaque();
        return { k: "word", v: this.#var(n, "yes/no", { choices: ["yes", "no"], ...this.#more(n, item) }).key, part: { words: [yes ? "yes" : "no"], not: false } };
      }
      case "call": {
        if ((n.fn === "any" || n.fn === "every") && dotted(n.args[0]!)) return { k: "list", v: this.#var(n.args[0]!, "list", this.#more(n.args[0]!, item)).key, how: n.fn, test: n.args[1]!, yes };
        return opaque();
      }
      // Sure either way only if what it compares is there.
      case "cmp": return this.#compare(n, yes, item) ?? and(...[n.a, n.b].map((x) => this.#resolve(x)).filter((x) => dotted(x) && !(ROOTS as readonly string[]).includes(dotted(x)![0]!)).map((x): F => ({ k: "has", v: this.#var(x, this.#kindOf(x, item).type ?? "text", this.#more(x, item)).key, yes: true })), opaque());
      default: return opaque();
    }
  }
  #more(n: Node, item?: Fact["of"]): Partial<Var> { const { fact } = this.#kindOf(n, item); return fact ? { fact, ...(fact.currency ? { currency: fact.currency } : {}), ...(fact.type === "yes/no" ? { choices: ["yes", "no"] } : {}) } : {}; }

  #compare(n: Node & { k: "cmp" }, yes: boolean, item?: Fact["of"]): F | undefined {
    const flip: Record<string, Compare> = { "<": ">=", "<=": ">", ">": "<=", ">=": "<", "==": "!=", "!=": "==", in: "not in", "not in": "in" };
    let op: Compare = n.op;
    if (!yes) { if (!flip[op]) return undefined; op = flip[op]!; }
    if (op === "in" || op === "not in") {
      const many = this.#resolve(n.b);
      if (many.k !== "list") return undefined;
      const each = many.items.map((x) => this.#compare({ ...n, op: op === "in" ? "==" : "!=", b: x }, true, item));
      if (each.some((f) => !f)) return undefined;
      return op === "in" ? this.#words(n.a, many.items, false, item) ?? or(...(each as F[])) : this.#words(n.a, many.items, true, item) ?? and(...(each as F[]));
    }
    if (op === "==" || op === "!=") {
      const w = this.#words(n.a, [n.b], op === "!=", item) ?? this.#words(n.b, [n.a], op === "!=", item);
      if (w) return w;
    }
    if (["contains", "like", "starts with", "ends with"].includes(op)) return undefined;
    const xs = this.#sums(n.a, item), ys = this.#sums(n.b, item);
    if (!xs || !ys) return undefined;
    const out: F[] = [];
    for (const x of xs) for (const y of ys) {
      const [a, b] = [this.#coined(x, y), this.#coined(y, x)];
      if (!a || !b) return undefined;
      const t: Record<string, number> = { ...a.t };
      for (const [k, v] of Object.entries(b.t)) t[k] = (t[k] ?? 0) - v;
      for (const k of Object.keys(t)) if (Math.abs(t[k]!) < 1e-12) delete t[k];
      const c = a.c - b.c, down = (strict: boolean): F => ({ k: "lin", t, c, strict }), up = (strict: boolean): F => ({ k: "lin", t: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, -v])), c: -c, strict });
      // With no rates, two amounts can be put side by side only in one currency.
      const coins = new Set([x.currency, y.currency].filter((z) => z !== undefined));
      if (!this.env.rates && x.unit === "money" && coins.size > 1) { out.push(NO); continue; }
      const coin = !this.env.rates && coins.size === 1 ? Object.keys(t).map((k) => this.vars.get(k)!).filter((v) => v.kind === "money" && !v.fact?.currency && dotted(v.node)).map((v): F => ({ k: "word", v: this.#var({ k: "call", fn: "currency", args: [v.node], named: {}, at: 0, to: 0 }, "derived").key, part: { words: [...coins] as string[], not: false } })) : [];
      const f = op === "<" ? down(true) : op === "<=" ? down(false) : op === ">" ? up(true) : op === ">=" ? up(false) : op === "==" ? and(down(false), up(false)) : or(down(true), up(true));
      out.push(and(...a.when, ...b.when, ...coin, f));
    }
    return or(...out);
  }
  /** Both sides in one currency. Where the book has no rates, being compared at all means having that currency. */
  #coined(x: Sum, y: Sum): Sum | undefined {
    if (x.unit === y.unit) return x;
    // A field nobody has described is taken for what it is put beside.
    const keys = Object.keys(x.t);
    if (x.unit === "number" && keys.length === 1 && x.c === 0 && (y.unit === "day" || y.unit === "moment" || y.unit === "money")) {
      const v = this.vars.get(keys[0]!)!;
      const as = y.unit === "day" ? "date" : y.unit === "moment" ? "moment" : "money";
      if (v.fact || !dotted(v.node) || (v.kind !== "number" && v.kind !== as)) return undefined;
      v.kind = as; if (as === "date") v.step = 1; else if (as === "money") v.step = 10 ** -placesOf(y.currency ?? "GBP");
      if (y.currency && y.unit === "money") v.currency ??= y.currency;
      return { ...x, unit: y.unit };
    }
    if (x.unit === "number" && y.unit === "money") return x.bare && (this.env.currency || x.c === 0) ? { ...x, unit: "money", currency: this.env.currency ?? y.currency ?? "" } : undefined;
    return y.unit === "number" && x.unit === "money" ? x : undefined;
  }

  /** `x` is one of some words, or none of them. */
  #words(a: Node, items: Node[], not: boolean, item?: Fact["of"]): F | undefined {
    const x = this.#resolve(a), values = items.map((i) => this.#resolve(i));
    if (x.k === "lit" || !values.every((v) => v.k === "lit" && (typeof v.v === "string" || typeof v.v === "boolean"))) return undefined;
    const words = values.map((v) => { const l = (v as { v: string | boolean }).v; return l === true ? "yes" : l === false ? "no" : (l as string); });
    const rows = this.#rows(x, item);
    if (rows) return or(...rows.map((r) => and(...r.when, words.includes(r.v === true ? "yes" : r.v === false ? "no" : String(r.v)) !== not ? YES : NO)));
    const path = dotted(x), { type } = this.#kindOf(x, item);
    if (path) {
      if (type !== undefined && !["text", "choice", "yes/no"].includes(type)) return undefined;
      const flags = values.every((v) => typeof (v as { v: unknown }).v === "boolean");
      return { k: "word", v: this.#var(x, type ?? (flags ? "yes/no" : "text"), { ...(flags ? { choices: ["yes", "no"] } : {}), ...this.#more(x, item) }).key, part: { words, not } };
    }
    if (x.k === "call" && x.fn === "weekday") return { k: "word", v: this.#var(x, "derived", { choices: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] }).key, part: { words, not } };
    if (x.k === "call" && x.fn === "currency") return { k: "word", v: this.#var(x, "derived").key, part: { words, not } };
    if (values.every((v) => typeof (v as { v: unknown }).v === "boolean") && values.length === 1) return this.read(x, (words[0] === "yes") !== not, item);
    if (x.k === "call" && ["lower", "upper", "first", "last"].includes(x.fn)) return { k: "word", v: this.#var(x, "derived").key, part: { words, not } };
    return undefined;
  }

  /** A column of a table, row by row: when each row is the one, and what it then gives. */
  #rows(n: Node, item?: Fact["of"]): { when: F[]; v: unknown }[] | undefined {
    if (n.k !== "get") return undefined;
    const of = this.#resolve(n.of);
    if (of.k !== "call" || of.fn !== "look") return undefined;
    const t = this.tables.get((of.args[0] as { v: string }).v);
    if (!t || t.table.pick === "all" || t.rows.length > 80) return undefined;
    const cols = t.table.in.map((c) => ({ c, n: of.named[c.name] ?? (c.is === undefined ? nameNode(c.name) : undefined) }));
    if (cols.some((c) => !c.n)) return undefined;
    const fits = (r: { parts: Part[] }, yes: boolean): F => {
      const each = cols.map(({ c, n: x }, i): F => {
        const p = yes ? r.parts[i]! : without(whole(c), r.parts[i]!);
        if (none(p)) return NO;
        if (!("ranges" in p)) return p.not && !p.words.length ? YES : { k: "word", v: this.#var(x!, c.type === "yes/no" ? "yes/no" : c.type === "choice" ? "choice" : "text", { ...(c.choices ? { choices: c.choices } : c.type === "yes/no" ? { choices: ["yes", "no"] } : {}), ...this.#more(x!, item) }).key, part: p };
        const s = this.#sums(x!, item)?.[0];
        if (!s) return { k: "maybe", key: `${print(x!)} in ${c.name}`, yes: true, node: x!, frame: "" };
        const below = (v: number, strict: boolean): F => ({ k: "lin", t: s.t, c: s.c - v, strict }), over = (v: number, strict: boolean): F => ({ k: "lin", t: Object.fromEntries(Object.entries(s.t).map(([k, y]) => [k, -y])), c: v - s.c, strict });
        return or(...p.ranges.map((g) => and(...(g.from.v === -Infinity ? [] : [over(g.from.v, g.from.after)]), ...(g.to.v === Infinity ? [] : [below(g.to.v, !g.to.after)]))));
      });
      return yes ? and(...each) : or(...each);
    };
    return t.rows.map((r, i) => ({ when: [fits(r, true), ...(t.table.pick === "first" ? t.rows.slice(0, i).map((x) => fits(x, false)) : [])], v: r.then[n.name] }));
  }

  /** A number, some money, a day or a length of time as sums of variables. More than one where it depends. */
  #sums(node: Node, item?: Fact["of"]): Sum[] | undefined {
    const n = this.#resolve(node);
    const both = (a: Node, b: Node, run: (x: Sum, y: Sum) => Sum | undefined): Sum[] | undefined => {
      const xs = this.#sums(a, item), ys = this.#sums(b, item);
      if (!xs || !ys || xs.length * ys.length > 16) return undefined;
      const out = xs.flatMap((x) => ys.map((y) => run(x, y)));
      return out.some((s) => !s) ? undefined : (out as Sum[]);
    };
    const add = (x: Sum, y: Sum, by: number, unit: Sum["unit"]): Sum => { const t = { ...x.t }; for (const [k, v] of Object.entries(y.t)) t[k] = (t[k] ?? 0) + by * v; const currency = x.currency ?? y.currency; return { t, c: x.c + by * y.c, unit, when: [...x.when, ...y.when], ...(currency ? { currency } : {}), ...(x.bare && y.bare ? { bare: true } : {}) }; };
    const scale = (x: Sum, by: number): Sum => ({ ...x, t: Object.fromEntries(Object.entries(x.t).map(([k, v]) => [k, v * by])), c: x.c * by });
    const one = (v: Var, unit: Sum["unit"], when: F[] = []): Sum[] => [{ t: { [v.key]: 1 }, c: 0, unit, when, ...(v.currency ? { currency: v.currency } : {}) }];
    switch (n.k) {
      case "lit": return typeof n.v === "number" ? [{ t: {}, c: n.v, unit: "number", when: [], ...(n.percent ? {} : { bare: true }) }] : undefined;
      case "date": return [{ t: {}, c: dayNumber(n.v), unit: "day", when: [] }];
      case "money": { const c = this.#inBase(n.amount, n.currency); return c === undefined ? undefined : [{ t: {}, c, unit: "money", when: [], currency: n.currency }]; }
      // In days; hours and minutes only ever meet moments, which are in days as well.
      case "span": if (n.unit === "hour" || n.unit === "minute") return [{ t: {}, c: n.n / (n.unit === "hour" ? 24 : 1440), unit: "span", when: [], exact: true }]; if (n.unit === "day" || n.unit === "week") return [{ t: {}, c: n.n * (n.unit === "week" ? 7 : 1), unit: "span", when: [] }];
        // Months are not all one length: a number of days between the fewest and the most they can be.
        if ((n.unit === "month" || n.unit === "year") && Number.isInteger(n.n) && n.n > 0) { const m = n.n * (n.unit === "year" ? 12 : 1), y = m / 12; return one(this.#var(n, "whole", Number.isInteger(y) ? { low: y * 365 + Math.floor(y / 4) - Math.ceil(y / 100), high: y * 365 + Math.ceil(y / 4) } : { low: Math.floor(m * 30.4) - 3, high: Math.ceil(m * 30.5) + 3 }), "span"); }
        return undefined;
      case "neg": return this.#sums(n.of, item)?.map((x) => scale(x, -1));
      case "name": case "get": {
        const rows = this.#rows(n, item);
        if (rows) { const out = rows.flatMap((r): (Sum | undefined)[] => { const m = r.v as { amount?: number; currency?: string }; if (typeof r.v === "number") return [{ t: {}, c: r.v, unit: "number", when: r.when }]; const c = m && typeof m === "object" && typeof m.amount === "number" ? this.#inBase(m.amount, m.currency!) : undefined; return [c === undefined ? undefined : { t: {}, c, unit: "money", when: r.when }]; }); return out.length <= 16 && out.every(Boolean) ? (out as Sum[]) : undefined; }
        const path = dotted(n), { type, fact } = this.#kindOf(n, item);
        if (!path) return undefined;
        if (type === "number" || type === "whole") return one(this.#var(n, type, { fact: fact! }), "number");
        if (type === "date") return one(this.#var(n, "date", fact ? { fact } : {}), "day");
        if (type === "moment") return one(this.#var(n, "moment", fact ? { fact } : {}), "moment");
        if (type === "money") return one(this.#var(n, "money", { fact: fact!, ...(fact!.currency ? { currency: fact!.currency } : {}) }), "money");
        // A field nothing is said about: what it is compared with says what it must be.
        return type === undefined && !(ROOTS as readonly string[]).slice(1, 3).includes(path[0]!) ? one(this.#var(n, "number"), "number") : undefined;
      }
      case "sum":
        if (n.op === "+" || n.op === "-") return both(n.a, n.b, (x, y) => {
          const by = n.op === "+" ? 1 : -1;
          if (x.unit === "day" && y.unit === "day") return by < 0 ? add(x, y, -1, "span") : undefined;
          if (x.unit === "day" && y.unit === "span") return y.exact ? undefined : add(x, y, by, "day");
          if (x.unit === "moment" && y.unit === "span") return y.exact ? add(x, y, by, "moment") : undefined;
          if (x.unit === "moment" && y.unit === "moment") return by < 0 ? { ...add(x, y, -1, "span"), exact: true } : undefined;
          if (x.unit === y.unit) return add(x, y, by, x.unit);
          const p = this.#coined(x, y), q = this.#coined(y, x);
          return p && q && p.unit === q.unit ? add(p, q, by, p.unit) : undefined;
        });
        return both(n.a, n.b, (x, y) => {
          const kx = !Object.keys(x.t).length && x.unit === "number", ky = !Object.keys(y.t).length && y.unit === "number";
          if (n.op === "*") return ky ? { ...scale(x, y.c), when: [...x.when, ...y.when] } : kx ? { ...scale(y, x.c), when: [...x.when, ...y.when] } : undefined;
          return ky && y.c !== 0 ? { ...scale(x, 1 / y.c), when: [...x.when, ...y.when] } : undefined;
        }) ?? this.#derived(n, "number");
      case "call": {
        const [a, b] = n.args;
        switch (n.fn) {
          case "abs": return this.#sums(a!, item)?.flatMap((x) => { const less: F = { k: "lin", t: x.t, c: x.c, strict: true }, more: F = { k: "lin", t: scale(x, -1).t, c: -x.c, strict: false }; return [{ ...x, when: [...x.when, more] }, { ...scale(x, -1), when: [...x.when, less] }]; });
          case "largest": case "smallest": {
            if (n.args.length < 2 || n.args.length > 4) return this.#derived(n, "number");
            const all = n.args.map((x) => this.#sums(x, item));
            if (all.some((x) => x?.length !== 1)) return undefined;
            const s = all.map((x) => x![0]!);
            if (new Set(s.map((x) => x.unit)).size > 1) return undefined;
            return s.map((x, i) => ({ ...x, when: [...x.when, ...s.filter((_, j) => j !== i).map((y): F => { const d = n.fn === "largest" ? add(y, x, -1, x.unit) : add(x, y, -1, x.unit); return { k: "lin", t: d.t, c: d.c, strict: false }; })] }));
          }
          case "amount": return this.#sums(a!, item)?.map((x) => ({ ...x, unit: "number" as const }));
          case "convert": return this.#sums(a!, item);
          case "date": return this.#sums(a!, item);
          case "days": return both(a!, b!, (x, y) => (x.unit === "day" && y.unit === "day" ? add(y, x, -1, "number") : undefined));
          case "or": { const path = dotted(a!); const xs = this.#sums(a!, item), ys = this.#sums(b!, item); if (!path || !xs || !ys) return undefined; const key = this.#var(a!, "number").key; return [...xs, ...ys.map((y) => ({ ...y, ...(xs[0]!.unit === "money" && y.bare ? { unit: "money" as const } : {}), when: [...y.when, { k: "has", v: key, yes: false } as F] }))]; }
          case "count": { const v = this.#var(n, "count"); return one(v, "number"); }
          case "length": { const v = this.#var(n, "count"); return one(v, "number"); }
          case "month": return one(this.#var(n, "whole", { low: 1, high: 12 }), "number");
          case "day": return one(this.#var(n, "whole", { low: 1, high: 31 }), "number");
          case "year": return one(this.#var(n, "whole", { low: 1, high: 9999 }), "number");
          case "working_days": return one(this.#var(n, "whole"), "number");
          case "sum": return this.#derived(n, this.#isMoney(n, item) ? "money" : "number");
          case "money": return this.#derived(n, "money");
          case "round": return this.#derived(n, this.#isMoney(a!, item) ? "money" : "number");
        }
        return undefined;
      }
      default: return undefined;
    }
  }
  #derived(n: Node, unit: "number" | "money"): Sum[] { const v = this.#var(n, unit); return [{ t: { [v.key]: 1 }, c: 0, unit, when: [] }]; }
  #isMoney(n: Node, item?: Fact["of"]): boolean {
    const path = dotted(n);
    if (path) { if (this.#kindOf(n, item).type === "money") return true; const last = path.at(-1)!, list = this.env.facts[path.slice(0, -1).join(".")]; return list?.of?.[last]?.type === "money"; }
    if (n.k === "call" && n.fn === "sum") return this.#isMoney(n.args[1] ?? n.args[0]!, n.args[1] ? this.#kindOf(n.args[0]!).fact?.of : item);
    if (n.k === "sum") return this.#isMoney(n.a, item) || this.#isMoney(n.b, item);
    return n.k === "money" || (n.k === "call" && n.fn === "money");
  }
  #inBase(amount: number, currency: string): number | undefined {
    const r = this.env.rates;
    if (!r) return amount;
    return currency === r.to ? amount : r.each[currency] ? amount * r.each[currency]! : undefined;
  }
  /** When each row of a table is the one that decides, by what its columns say they are. */
  rows(table: string): F[] | undefined {
    const look: Node = { k: "call", fn: "look", args: [{ k: "lit", v: table, at: 0, to: 0 }], named: Object.fromEntries((this.tables.get(table)?.table.in ?? []).flatMap((c) => { if (c.is === undefined) return []; try { return [[c.name, parse(c.is, this.env.words.keys())]]; } catch { return []; } })), at: 0, to: 0 };
    return this.#rows({ k: "get", of: look, name: "", at: 0, to: 0 })?.map((r) => and(...r.when));
  }

  // ---- solving

  solve(goals: F[], item?: Fact["of"]): { answer: "no" } | { answer: "may" } | { answer: "yes"; model: Model } {
    const start: State = { lins: [], words: new Map(), has: new Map(), maybes: new Map(), lists: [], ors: [] };
    return this.#search(start, goals, item);
  }
  #search(was: State, goals: F[], item?: Fact["of"]): ReturnType<Reasoner["solve"]> {
    if (--this.left < 0) return { answer: "may" };
    const s: State = { lins: [...was.lins], words: new Map(was.words), has: new Map(was.has), maybes: new Map(was.maybes), lists: [...was.lists], ors: [...was.ors] };
    const queue = [...goals], present = (v: string) => { if (s.has.get(v) === false) return false; s.has.set(v, true); return true; };
    while (queue.length) {
      const f = queue.pop()!;
      switch (f.k) {
        case "yes": break;
        case "no": return { answer: "no" };
        case "and": queue.push(...f.of); break;
        case "or": s.ors.push(f); break;
        case "has": if (f.yes) { if (!present(f.v)) return { answer: "no" }; } else { if (s.has.get(f.v) === true) return { answer: "no" }; s.has.set(f.v, false); } break;
        case "word": {
          const v = this.vars.get(f.v), had = s.words.get(f.v) ?? (v?.choices ? { words: v.choices, not: false } : { words: [], not: true });
          const next = meet(had, f.part) as { words: string[]; not: boolean };
          if (none(next) || !present(f.v)) return { answer: "no" };
          s.words.set(f.v, next);
          break;
        }
        case "maybe": { const had = s.maybes.get(f.key); if (had && had.yes !== f.yes) return { answer: "no" }; s.maybes.set(f.key, f); break; }
        case "list": if (!present(f.v)) return { answer: "no" }; s.lists.push(f); break;
        case "lin": {
          const keys = Object.keys(f.t);
          if (!keys.length) { if (f.strict ? f.c >= -1e-9 : f.c > 1e-9) return { answer: "no" }; break; }
          for (const k of keys) if (this.vars.get(k)?.node && dotted(this.vars.get(k)!.node) && !present(k)) return { answer: "no" };
          s.lins.push(f);
        }
      }
    }
    const values = this.#assign(s.lins);
    if (!values) return { answer: "no" };
    if (s.ors.length) {
      const [first, ...rest] = s.ors.sort((a, b) => a.of.length - b.of.length);
      let may = values === "may";
      for (const f of first!.of) { const r = this.#search({ ...s, ors: rest }, [f], item); if (r.answer === "yes") return r; if (r.answer === "may") may = true; }
      return may ? { answer: "may" } : { answer: "no" };
    }
    const lists = this.#lists(s);
    if (lists === "no") return { answer: "no" };
    if (values === "may" || lists === "may") return { answer: "may" };
    return { answer: "yes", model: { numbers: values, words: s.words, has: s.has, maybes: s.maybes, lists } };
  }

  /** One item for each that some must be, every one of them as all must be. */
  #lists(s: State): Map<string, Model[]> | "no" | "may" {
    const out = new Map<string, Model[]>(), by = new Map<string, { some: { n: Node; yes: boolean }[]; all: { n: Node; yes: boolean }[] }>();
    for (const l of s.lists) { const e = by.get(l.v) ?? { some: [], all: [] }; by.set(l.v, e); (l.how === "any" ? (l.yes ? e.some : e.all) : l.yes ? e.all : e.some).push({ n: l.test, yes: l.yes }); }
    for (const [v, { some, all }] of by) {
      const of = this.vars.get(v)?.fact?.of, items: Model[] = [];
      for (const want of some.length ? some : [undefined]) {
        const inner = new Reasoner(this.env, this.tables, this.today, Math.min(this.left, 800));
        const r = inner.solve([...(want ? [want] : []), ...all].map((x) => inner.read(x.n, x.yes, of)), of);
        this.left -= 20;
        if (r.answer === "no") { if (want) return "no"; continue; }
        if (r.answer === "may") return "may";
        items.push({ ...r.model, inner });
      }
      out.set(v, items);
    }
    return out;
  }

  /** Values that fit every sum, or undefined where none can. Variables are taken out one at a time, then put back. */
  #assign(lins: Lin[]): Record<string, number> | "may" | undefined {
    type Row = { t: Record<string, number>; c: number; strict: boolean };
    const names = new Set(lins.flatMap((l) => Object.keys(l.t)));
    let rows: Row[] = lins.map((l) => ({ t: { ...l.t }, c: l.c, strict: l.strict }));
    for (const k of names) { const v = this.vars.get(k); if (v?.low !== undefined) rows.push({ t: { [k]: -1 }, c: v.low, strict: false }); if (v?.high !== undefined) rows.push({ t: { [k]: 1 }, c: -v.high, strict: false }); }
    // A bound on one variable moves to its nearest step: over 1000.00 is from 1000.01.
    const snap = (r: Row): Row => {
      const ks = Object.keys(r.t);
      if (ks.length !== 1) return r;
      const k = ks[0]!, a = r.t[k]!, step = this.vars.get(k)?.step;
      if (step === undefined) return { t: { [k]: Math.sign(a) }, c: r.c / Math.abs(a), strict: r.strict };
      const edge = (-r.c / a) / step, near = Math.round(edge), on = Math.abs(edge - near) < 1e-6;
      const n = a > 0 ? (on ? (r.strict ? near - 1 : near) : Math.floor(edge)) : on ? (r.strict ? near + 1 : near) : Math.ceil(edge);
      return { t: { [k]: Math.sign(a) }, c: Number((-Math.sign(a) * n * step).toFixed(9)), strict: false };
    };
    rows = rows.map(snap);
    const order: { k: string; rows: Row[] }[] = [], left = [...names];
    while (left.length) {
      left.sort((a, b) => cost(rows, a) - cost(rows, b));
      const k = left.shift()!, up = rows.filter((r) => (r.t[k] ?? 0) > 0), down = rows.filter((r) => (r.t[k] ?? 0) < 0);
      order.push({ k, rows: [...up, ...down] });
      const next = rows.filter((r) => !r.t[k]);
      for (const u of up) for (const d of down) {
        const a = u.t[k]!, b = -d.t[k]!, t: Record<string, number> = {};
        for (const [x, v] of Object.entries(u.t)) if (x !== k) t[x] = v / a;
        for (const [x, v] of Object.entries(d.t)) if (x !== k) t[x] = (t[x] ?? 0) + v / b;
        for (const x of Object.keys(t)) if (Math.abs(t[x]!) < 1e-9) delete t[x];
        const row = { t, c: u.c / a + d.c / b, strict: u.strict || d.strict };
        if (!Object.keys(t).length) { if (row.strict ? row.c >= -1e-9 : row.c > 1e-9) return undefined; } else next.push(snap(row));
      }
      if (next.length > 1500) return "may";
      rows = next;
    }
    const out: Record<string, number> = {};
    for (const { k, rows: rs } of order.reverse()) {
      let low = -Infinity, high = Infinity, lowIn = true, highIn = true;
      for (const r of rs) {
        const a = r.t[k]!; let c = r.c;
        for (const [x, v] of Object.entries(r.t)) if (x !== k) c += v * out[x]!;
        const edge = Number((-c / a).toFixed(9));
        if (a > 0) { if (edge < high || (edge === high && r.strict)) { high = edge; highIn = !r.strict; } } else if (edge > low || (edge === low && r.strict)) { low = edge; lowIn = !r.strict; }
      }
      const v = this.vars.get(k), step = v?.step, g = { from: { v: low, after: !lowIn }, to: { v: high, after: highIn } };
      let n: number;
      const like = v?.kind === "date" ? dayNumber(this.today) : v?.kind === "moment" ? dayNumber(this.today) + 0.5 : undefined;
      if (like !== undefined && (like > low || (like === low && lowIn)) && (like < high || (like === high && highIn))) n = like;
      else if (like !== undefined && step) n = low === -Infinity ? (highIn ? Math.floor(high) : Math.ceil(high) - 1) : lowIn ? Math.ceil(low) : Math.floor(low) + 1;
      else n = pleasant(g, step);
      if (step !== undefined) { const snapped = Number((Math.round(n / step) * step).toFixed(9)); n = snapped; }
      if (n < low - 1e-9 || n > high + 1e-9 || (n === low && !lowIn) || (n === high && !highIn)) return "may";
      out[k] = n;
    }
    return out;
  }

  // ---- a case from an answer

  example(m: Model): Example {
    const out: Example = { facts: {}, fields: {}, roots: {}, today: this.today };
    const put = (n: Node, v: unknown) => {
      const path = dotted(n);
      if (!path) return;
      const name = path.join(".");
      if (name === "today") out.today = v as string;
      else if (name === "now") out.now = Date.parse(v as string);
      else if (Object.hasOwn(this.env.facts, name)) out.facts[name] = v;
      else if ((ROOTS as readonly string[]).includes(path[0]!)) deep(out.roots, path, v);
      else deep(out.fields, path, v);
    };
    const later: (() => void)[] = [];
    for (const [k, yes] of m.has) { const v = this.vars.get(k)!; if (yes && !(k in m.numbers) && !m.words.has(k) && !m.lists.has(k)) put(v.node, this.#usual(v)); }
    for (const [k, p] of m.words) {
      const v = this.vars.get(k)!, w = sample(p) as string;
      if (dotted(v.node)) put(v.node, v.choices?.length === 2 && v.choices[0] === "yes" ? w === "yes" : w);
      else later.push(() => this.#shape(v, w, put, out));
    }
    for (const [k, n] of Object.entries(m.numbers)) {
      const v = this.vars.get(k)!;
      if (dotted(v.node)) put(v.node, v.kind === "date" ? dayText(n) : v.kind === "moment" ? new Date(Math.round(n * 1440) * 6e4).toISOString() : v.kind === "money" ? this.#coin(n, v) : n);
      else later.push(() => this.#shape(v, n, put, out));
    }
    for (const [k, items] of m.lists) put(this.vars.get(k)!.node, items.map((i) => { const e = (i.inner ?? this).example(i); return { ...unflat(e.facts), ...e.fields }; }));
    for (const f of m.maybes.values()) if (f.k === "maybe") later.push(() => this.#shape({ key: f.key, node: f.node, kind: "derived" }, f.yes, put, out));
    for (const run of later) run();
    return out;
  }
  #coin(n: number, v: Var): unknown { const base = this.env.rates?.to, currency = v.fact?.currency ?? this.env.currency ?? base ?? [...this.vars.values()].find((x) => x.currency)?.currency ?? this.coin ?? "GBP"; const rate = base && currency !== base ? this.env.rates!.each[currency] : undefined; return { amount: rate ? Number((n / rate).toFixed(placesOf(currency))) : n, currency }; }
  /** The currency the rules at hand are written in, for examples. */
  coin: string | undefined;
  #usual(v: Var): unknown { const t = v.fact?.type ?? v.kind; return t === "date" ? this.today : t === "moment" ? `${this.today}T12:00:00.000Z` : t === "money" ? this.#coin(v.low ?? 100, v) : t === "number" || t === "whole" ? (v.low ?? 1) : t === "yes/no" ? true : t === "choice" ? v.choices?.[0] ?? "one" : t === "list" ? [{}] : "something"; }

  /** Makes the simplest value that would give a part this result: a list of three for count(lines) = 3. */
  #shape(v: Var, want: number | string | boolean, put: (n: Node, v: unknown) => void, out: Example): void {
    const n = this.#resolve(v.node), get = (x: Node): unknown => { const p = dotted(x)?.join("."); return p === undefined ? undefined : p === "today" ? out.today : out.facts[p]; };
    if (n.k === "cmp" && n.op !== "in" && n.op !== "not in") {
      const lit = n.b.k === "lit" ? n.b.v : undefined;
      if (lit === undefined || want === false) return;
      const list = this.env.facts[dotted(n.a)?.join(".") ?? ""]?.type === "list";
      if (get(n.a) === undefined || !list) put(n.a, list ? [lit] : n.op === "like" ? String(lit).replaceAll("*", "x") : lit);
      return;
    }
    if (n.k === "works") { const d = get(n.of); let at = dayNumber(typeof d === "string" ? d.slice(0, 10) : this.today); for (let i = 0; i < 40 && this.env.days.works(dayText(at)) !== (want !== n.no); i++) at++; put(n.of, dayText(at)); return; }
    if (n.k !== "call") return;
    const a = n.args[0]!, path = dotted(a), day = () => { const d = get(a); return typeof d === "string" && isDate(d) ? d.slice(0, 10) : this.today; };
    if (n.fn === "count" && !n.args[1] && path) { const have = get(a); const list = Array.isArray(have) ? have : []; while (list.length < (want as number) && list.length < 200) list.push(list[0] ?? {}); put(a, list.slice(0, want as number)); }
    if (n.fn === "sum" && path) {
      const money = v.kind === "money", value = money ? this.#coin(want as number, v) : want;
      if (n.args[1]) { const f = dotted(n.args[1]); if (f) put(a, [deep({}, f, value)]); } else { const list = path.slice(0, -1); if (list.length) put(nameNode(list.join(".")), [deep({}, path.slice(-1), value)]); }
    }
    if (n.fn === "money" && path) { const c = n.args[1]!, m = this.#coin(want as number, v) as { amount: number; currency: string }; put(a, m.amount); if (dotted(c)) put(c, m.currency); }
    if (n.fn === "length") put(a, "x".repeat(Math.min(5000, want as number)));
    if (n.fn === "currency") { const m = get(a) as { amount?: number } | undefined; put(a, { amount: m?.amount ?? 100, currency: want }); }
    if (n.fn === "weekday") { let at = dayNumber(day()); const names = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]; for (let i = 0; i < 7 && names[(at + 4) % 7] !== want; i++) at++; put(a, dayText(at)); }
    if (n.fn === "month") put(a, `${day().slice(0, 5)}${String(want).padStart(2, "0")}-${Number(day().slice(8)) > 28 ? "28" : day().slice(8)}`);
    if (n.fn === "day") put(a, `${day().slice(0, 8)}${String(Math.min(28, want as number)).padStart(2, "0")}`);
    if (n.fn === "year") put(a, `${String(want).padStart(4, "0")}${day().slice(4)}`);
    if (n.fn === "lower" || n.fn === "upper") put(a, want);
  }
}
interface State { lins: Lin[]; words: Map<string, { words: string[]; not: boolean }>; has: Map<string, boolean>; maybes: Map<string, F & { k: "maybe" }>; lists: (F & { k: "list" })[]; ors: (F & { k: "and" | "or" })[] }
export interface Model { numbers: Record<string, number>; words: Map<string, { words: string[]; not: boolean }>; has: Map<string, boolean>; maybes: Map<string, F & { k: "maybe" }>; lists: Map<string, Model[]>; inner?: Reasoner }

const cost = (rows: { t: Record<string, number> }[], k: string) => { let up = 0, down = 0; for (const r of rows) { const v = r.t[k] ?? 0; if (v > 0) up++; else if (v < 0) down++; } return up * down - up - down; };
export const nameNode = (path: string): Node => path.split(".").reduce<Node | undefined>((of, name) => (of ? { k: "get", of, name, at: 0, to: 0 } : { k: "name", name, at: 0, to: 0 }), undefined)!;
export function deep(o: Record<string, unknown>, path: string[], v: unknown): Record<string, unknown> {
  let at = o;
  for (const p of path.slice(0, -1)) at = (at[p] = typeof at[p] === "object" && at[p] !== null ? at[p] : {}) as Record<string, unknown>;
  at[path.at(-1)!] = v;
  return o;
}
const unflat = (o: Record<string, unknown>) => { const out: Record<string, unknown> = {}; for (const [k, v] of Object.entries(o)) deep(out, k.split("."), v); return out; };
