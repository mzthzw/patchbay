// What kind of thing each part of a condition is, worked out without running it, so that a mistake is found when the rule
// is written: a name nobody has said the meaning of, money beside a plain number, a choice that is not on the list.
import { dotted, print, type Node } from "./language.ts";
import type { Fact, RuleBook } from "./types.ts";
import { ROOTS } from "./work.ts";
/** Names that a call may have a field of as well. */
const SHADED = ["input", "steps", "event"];

export type Kind = { type: Fact["type"] | "span" | "record" | "unknown" | "nothing"; choices?: string[]; currency?: string; of?: Record<string, Omit<Fact, "of">>; percent?: true; /** Holds more than is known here. */ open?: true; /** Written in the rule itself. */ said?: string | number | boolean };
export interface Wrong { at: number; to: number; says: string; /** Only a doubt. */ note?: true; fix?: string }
export interface Fields {
  /** What a field of the call is; undefined where there is none of that name; "unknown" where nobody can say. */
  field(path: string[]): Kind | "unknown" | undefined;
  /** Names to offer when one is wrong. */
  names(): string[];
}

const ANY: Kind = { type: "unknown" };
const ORDERED = new Set(["number", "whole", "money", "date", "moment", "span", "unknown", "nothing"]);
const numeric = (k: Kind) => k.type === "number" || k.type === "whole";
const called: Record<Kind["type"], string> = { text: "text", number: "a number", whole: "a whole number", money: "money", date: "a date", moment: "a time", "yes/no": "yes or no", choice: "a choice", list: "a list", span: "a length of time", record: "a set of fields", unknown: "something", nothing: "nothing" };

export function nearest(name: string, among: Iterable<string>, most = 3): string[] {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, ""), a = flat(name);
  const out: [number, string][] = [];
  for (const one of among) {
    const b = flat(one);
    let score = a === b ? 1 : b && a && (b.includes(a) || a.includes(b)) ? 0.6 + 0.3 * (Math.min(a.length, b.length) / Math.max(a.length, b.length)) : 0;
    if (score < 0.9) {
      let row = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
      score = Math.max(score, 1 - row[b.length]! / Math.max(a.length, b.length, 1));
    }
    if (score >= 0.5) out.push([score, one]);
  }
  return out.sort((x, y) => y[0] - x[0] || x[1].localeCompare(y[1])).slice(0, most).map(([, n]) => n);
}
const or = (names: string[]) => (names.length < 2 ? `"${names[0]}"` : `${names.slice(0, -1).map((n) => `"${n}"`).join(", ")} or "${names.at(-1)}"`);

/** One of a list, inside `any(...)` and the like. `under`: where that list is among the call's own fields. */
interface Item { of?: Kind["of"]; known: boolean; under?: string[] }
/** The path to something whatever places in lists are named on the way: Contacts[0].Name is at Contacts.Name. */
const through = (n: Node): string[] | undefined => { if (n.k === "name") return [n.name]; if (n.k === "get") { const p = through(n.of); return p && [...p, n.name]; } return n.k === "index" || n.k === "filter" ? through(n.of) : undefined; };

export class Kinds {
  book: RuleBook; words: Map<string, Node>; fields: Fields; wrong: Wrong[] = [];
  constructor(book: RuleBook, words: Map<string, Node>, fields: Fields) { this.book = book; this.words = words; this.fields = fields; }

  /** Looks a condition over. `want`: what it must come to. */
  check(n: Node, want: "yes/no" | "any" = "yes/no"): Wrong[] {
    this.wrong = [];
    const k = this.of(n);
    if (want === "yes/no" && !["yes/no", "unknown"].includes(k.type) && !(k.type === "text" && k.said === undefined)) this.#say(n, `this is ${called[k.type]}, and a condition must be yes or no`);
    return this.wrong;
  }
  #say(n: Node, says: string, more: Partial<Wrong> = {}) { if (!this.wrong.some((w) => w.at === n.at && w.says === says)) this.wrong.push({ at: n.at, to: n.to, says, ...more }); }

  of(n: Node, item?: Item): Kind {
    const facts = this.book.facts ?? {};
    switch (n.k) {
      case "lit": return n.v === null ? { type: "nothing" } : typeof n.v === "number" ? { type: "number", said: n.v, ...(n.percent ? { percent: true } : {}) } : typeof n.v === "boolean" ? { type: "yes/no", said: n.v } : { type: "text", said: n.v };
      case "date": return { type: "date" };
      case "money": return { type: "money", currency: n.currency, said: n.amount };
      case "span": return { type: "span" };
      case "word": { const w = this.words.get(n.word); if (!w) return ANY; const inner = new Kinds(this.book, new Map([...this.words].filter(([k]) => k !== n.word)), this.fields); return inner.of(w); }
      case "name": case "get": {
        const path = dotted(n);
        if (path) return this.#path(n, path, item);
        const of = this.of((n as Node & { k: "get" }).of, item), name = (n as Node & { k: "get" }).name;
        if (of.type === "list" && of.of) { const f = of.of[name]; if (!f) { const near = nearest(name, Object.keys(of.of)); this.#say(n, `there is no "${name}" in ${print((n as Node & { k: "get" }).of)}${near.length ? `; did you mean ${or(near)}?` : ""}`); return ANY; } return { type: "list", of: { "": f } }; }
        const src = (n as Node & { k: "get" }).of;
        if (src.k === "call" && src.fn === "look") {
          const t = this.book.tables?.find((x) => x.id === (src.args[0] as { v: string }).v), col = t?.out.find((o) => o.name === name);
          if (t && !col) this.#say(n, `the table "${t.id}" gives no "${name}"; it gives ${or(t.out.map((o) => o.name))}`);
          return col ? { type: col.type === "who" ? "text" : col.type } : ANY;
        }
        // Inside a list of the call's own: Contacts[0].Name.
        const at = through(n);
        if (at && !item && !this.#root(at[0]!) && !at.some((_, i) => facts[at.slice(0, i + 1).join(".")])) {
          const f = this.fields.field(at);
          if (f && f !== "unknown") return f;
          if (f === undefined && of.type !== "unknown") { const near = nearest(at.join("."), this.fields.names()); this.#say(n, `there is no "${at.join(".")}"${near.length ? `; did you mean ${or(near)}?` : ""}`); }
        }
        return ANY;
      }
      case "index": { const of = this.of(n.of, item); this.of(n.i, item); const at = of.type === "list" && !of.of ? through(n.of) : undefined; if (at) { const f = this.fields.field(at); if (f && f !== "unknown" && f.type === "list") return { type: "record" }; } return of.type === "list" && of.of?.[""] ? this.#fact(of.of[""]) : of.type === "list" ? { type: "record", ...(of.of ? { of: of.of } : {}) } : ANY; }
      case "filter": { const of = this.of(n.of, item); this.#inside(n.of, of, n.test); return { ...of, type: "list" }; }
      case "list": { const all = n.items.map((x) => this.of(x, item)); return { type: "list", ...(all[0] ? { of: { "": { type: all[0].type === "span" || all[0].type === "record" || all[0].type === "unknown" || all[0].type === "nothing" ? "text" : all[0].type, about: "" } } } : {}) }; }
      case "not": this.#yes(n.of, item); return { type: "yes/no" };
      case "and": case "or": this.#yes(n.a, item); this.#yes(n.b, item); return { type: "yes/no" };
      case "neg": return this.of(n.of, item);
      case "empty": this.of(n.of, item); return { type: "yes/no" };
      case "works": case "clock": { const k = this.of(n.of, item); if (!["date", "moment", "unknown", "text"].includes(k.type)) this.#say(n.of, `this is ${called[k.type]}, not a date`); return n.k === "works" ? { type: "yes/no" } : { type: "moment" }; }
      case "cmp": this.#compare(n, item); return { type: "yes/no" };
      case "sum": return this.#sum(n, item);
      case "call": return this.#call(n, item);
    }
    void facts;
  }
  #yes(n: Node, item?: Item) { const k = this.of(n, item); if (!["yes/no", "unknown"].includes(k.type) && !(k.type === "text" && k.said === undefined)) this.#say(n, `this is ${called[k.type]}, not yes or no; put it beside something, such as ${print(n)} ${ORDERED.has(k.type) ? "> 0" : "== \"...\""}`); }
  #fact = (f: Omit<Fact, "of"> & { of?: Fact["of"] }): Kind => ({ type: f.type, ...(f.choices ? { choices: f.choices } : {}), ...(f.currency ? { currency: f.currency } : {}), ...(f.of ? { of: f.of } : {}) });

  /** A name that stands for something beside the call's fields. Where the call has a field of that name, it is the field. */
  #root(name: string): boolean { if (!(ROOTS as readonly string[]).includes(name)) return false; const f = SHADED.includes(name) ? this.fields.field([name]) : undefined; return f === undefined || f === "unknown"; }

  #path(n: Node, path: string[], item?: Item): Kind {
    const facts = this.book.facts ?? {}, name = path.join(".");
    if (path[0] === "item") return ANY;
    if (item?.of && Object.hasOwn(item.of, name)) return this.#fact(item.of[name]!);
    const inner = item?.under && this.fields.field([...item.under, ...path]);
    if (inner && inner !== "unknown") return inner;
    for (let i = path.length; i > 0; i--) {
      const f = facts[path.slice(0, i).join(".")];
      if (!f) continue;
      if (i === path.length) return this.#fact(f);
      const rest = path.slice(i).join(".");
      if (f.type === "list" && f.of) { const g = f.of[rest]; if (g) return { type: "list", of: { "": g } }; const near = nearest(rest, Object.keys(f.of)); this.#say(n, `there is no "${rest}" in ${path.slice(0, i).join(".")}${near.length ? `; did you mean ${or(near)}?` : `; it has ${or(Object.keys(f.of))}`}`); return ANY; }
      if (f.type !== "list") this.#say(n, `${path.slice(0, i).join(".")} is ${called[f.type]} and has no "${rest}"`);
      return ANY;
    }
    const root = path[0]!;
    if (root === "today") return { type: "date" };
    if (root === "now") return { type: "moment" };
    if (root === "answer") return { type: "text" };
    if (root === "person") { if (path.length > 1 && !["id", "name", "email", "groups"].includes(path[1]!)) this.#say(n, `a person has an id, a name, an email and groups, and no "${path[1]}"`); return path[1] === "groups" ? { type: "list", of: { "": { type: "text", about: "" } } } : { type: "text" }; }
    if (this.#root(root) && root !== "sent") return ANY;
    const field = this.fields.field(root === "sent" ? path.slice(1) : path);
    if (field && field !== "unknown") return field;
    if (field === undefined && SHADED.includes(root)) { this.#say(n, `there is no "${name}" in the call: it has a field of its own called "${root}", and that is what this reads. For what a tool is given, watch the tool: on: tool <its name>`); return ANY; }
    const under = item?.under ? `${item.under.join(".")}.` : "", names = this.fields.names(), own = [...(item?.of ? Object.keys(item.of) : []), ...(under ? names.filter((x) => x.startsWith(under)).map((x) => x.slice(under.length)) : [])], near = nearest(name, new Set([...own, ...Object.keys(facts), ...Object.keys(this.book.words ?? {}), ...names]));
    const maybe = near.length ? `; did you mean ${or(near)}?` : "";
    if (field === "unknown" && item && !item.known) return ANY;
    // A name close to one that is known is a slip of the pen. Another may be a field of a call nobody has described here.
    if (field === "unknown" && (!near.length || !Object.keys(facts).length)) { this.#say(n, `nothing here says what "${name}" is; add it to the book's facts, so that it can be checked`, { note: true }); return ANY; }
    // Fields of a call are often a fact's name in capitals. With no list of the fields it may be either.
    if (field === "unknown" && near[0]?.toLowerCase() === name.toLowerCase()) { this.#say(n, `nothing here says what "${name}" is${maybe}`, { note: true, fix: near[0] }); return ANY; }
    this.#say(n, `nothing says what "${name}" is${maybe || ". Add it to the book's facts, or name a field of the call"}`, near[0] ? { fix: near[0] } : {});
    return ANY;
  }

  #inside(list: Node, of: Kind, test: Node, want: "yes/no" | "any" = "yes/no"): Kind {
    if (!["list", "unknown"].includes(of.type)) this.#say(list, `this is ${called[of.type]}, not a list`);
    const under = of.of ? undefined : through(list), item: Item = { known: of.of !== undefined, ...(of.of ? { of: of.of } : {}), ...(under && !this.book.facts?.[under.join(".")] ? { under } : {}) }, k = this.of(test, item);
    if (want === "yes/no" && !["yes/no", "unknown", "text"].includes(k.type)) this.#say(test, `this is ${called[k.type]}; what is tried on each of a list must be yes or no`);
    return k;
  }

  #pair(a: Node, b: Node, x: Kind, y: Kind, order: boolean, whole: Node): void {
    if (x.type === "unknown" || y.type === "unknown") return;
    if (x.type === "nothing" || y.type === "nothing") return this.#say(whole, `to ask whether something is there, write "${print(x.type === "nothing" ? b : a)} is empty"`);
    const [m, o, on, mk] = x.type === "money" ? [x, y, b, a] : [y, x, a, b];
    if (m.type === "money") {
      if (o.type === "money") { if (m.currency && o.currency && m.currency !== o.currency && !this.book.rates) this.#say(whole, `${m.currency} and ${o.currency} cannot be put side by side: the book has no rates`); return; }
      if (numeric(o)) { if (o.said === 0) return; if (o.said !== undefined && this.book.currency) return; const c = this.book.currency ?? m.currency; if (o.said !== undefined) this.#say(on, `${print(mk)} is money; say the currency, such as ${print(on)} ${c ?? "GBP"}`, { fix: `${print(on)} ${c ?? "GBP"}` }); else this.#say(on, `${print(mk)} is money and ${print(on)} is a number with no currency`); return; }
      return this.#say(on, `${print(mk)} is money and ${print(on)} is ${called[o.type]}`);
    }
    if (x.type === "span" || y.type === "span") { if (x.type !== y.type) { const [s, n2] = x.type === "span" ? [y, b] : [x, a]; this.#say(n2, numeric(s) ? `say of what: ${print(n2)}${n2.k === "lit" ? " days, or working days" : " * 1 day, or * 1 working day"}` : `this is ${called[s.type]}, beside a length of time`); } return; }
    const day = (k: Kind) => k.type === "date" || k.type === "moment";
    if (day(x) || day(y)) { const [other, on2] = day(x) ? [y, b] : [x, a]; if (day(other)) return; return this.#say(on2, other.said !== undefined && other.type === "text" ? `"${other.said}" is not a date; write 2026-12-31` : `this is ${called[other.type]}, beside a date`); }
    for (const [k, v, on2] of [[x, y, b], [y, x, a]] as const) if (k.type === "choice" && k.choices && typeof v.said === "string" && !k.choices.includes(v.said)) { const near = nearest(v.said, k.choices, 1); this.#say(on2, `"${v.said}" is not one of ${k.choices.join(", ")}`, near[0] ? { fix: JSON.stringify(near[0]) } : {}); return; }
    if (order) {
      if (!ORDERED.has(x.type) || !ORDERED.has(y.type)) { const [k, on2] = !ORDERED.has(x.type) ? [x, a] : [y, b]; if (k.type === "text" && k.said === undefined) return; this.#say(on2, `this is ${called[k.type]}, which has no order`); }
      return;
    }
    if (numeric(x) && numeric(y)) return;
    const kin = (k: Kind) => (k.type === "choice" ? "text" : numeric(k) ? "number" : k.type);
    if (kin(x) !== kin(y)) { if ((kin(x) === "text" && kin(y) === "number") || (kin(x) === "number" && kin(y) === "text")) { const said = x.said ?? y.said; if (typeof said !== "string" || !Number.isNaN(Number(said))) return; } this.#say(whole, `${print(a)} is ${called[x.type]} and ${print(b)} is ${called[y.type]}`); }
  }
  #compare(n: Node & { k: "cmp" }, item?: Item): void {
    const x = this.of(n.a, item), y = this.of(n.b, item);
    if (n.op === "in" || n.op === "not in" || n.op === "contains") {
      const [one, many, on, list] = n.op === "contains" ? [y, x, n.b, n.a] : [x, y, n.a, n.b];
      if (many.type === "list" && many.of?.[""]) { if (list.k === "list") for (const i of list.items) this.#pair(on, i, one, this.of(i, item), false, n); else this.#pair(on, list, one, this.#fact(many.of[""]), false, n); }
      else if (many.type === "list" && many.of) this.#say(list, `${print(list)} is a list of records; say which part, such as ${print(list)}.${Object.keys(many.of)[0]}`);
      else if (!["text", "choice", "unknown", "list"].includes(many.type)) this.#say(list, `this is ${called[many.type]}, not a list or a text`);
      return;
    }
    if (n.op === "like" || n.op === "starts with" || n.op === "ends with") { for (const [k, on] of [[x, n.a], [y, n.b]] as const) if (!["text", "choice", "unknown", "number", "whole"].includes(k.type)) this.#say(on, `this is ${called[k.type]}, not text`); return; }
    this.#pair(n.a, n.b, x, y, n.op !== "==" && n.op !== "!=", n);
  }
  #sum(n: Node & { k: "sum" }, item?: Item): Kind {
    const x = this.of(n.a, item), y = this.of(n.b, item), t = [x.type, y.type];
    if (t.includes("unknown")) return t.includes("money") ? { type: "money" } : ANY;
    if (n.op === "*" || n.op === "/") {
      if (x.type === "money" && y.type === "money") { if (n.op === "*") this.#say(n, "money cannot be multiplied by money"); return { type: "number" }; }
      if (t.includes("money")) { const o = x.type === "money" ? y : x; if (!numeric(o)) this.#say(n, `money cannot be worked with ${called[o.type]}`); return { type: "money", ...((x.currency ?? y.currency) ? { currency: (x.currency ?? y.currency)! } : {}) }; }
      if (x.type === "span" && numeric(y)) return { type: "span" };
      if (!numeric(x) || !numeric(y)) this.#say(!numeric(x) ? n.a : n.b, `this is ${called[numeric(x) ? y.type : x.type]}, not a number`);
      return { type: "number" };
    }
    const dated = (k: Kind) => k.type === "date" || k.type === "moment", hours = (s: Node) => s.k === "span" && /minute|hour/.test(s.unit);
    if (dated(x)) { if (y.type === "span") return { type: hours(n.b) ? "moment" : x.type }; if (dated(y) && n.op === "-") return { type: "span" }; this.#say(n.b, numeric(y) ? `say of what: ${print(n.b)}${n.b.k === "lit" ? " days, or working days" : " * 1 day, or * 1 working day"}` : `this is ${called[y.type]}, and cannot be added to a date`); return { type: "date" }; }
    if (dated(y) && x.type === "span" && n.op === "+") return { type: hours(n.a) ? "moment" : y.type };
    if (x.type === "span" && y.type === "span") return { type: "span" };
    if (t.includes("money")) { this.#pair(n.a, n.b, x, y, true, n); return { type: "money", ...((x.currency ?? y.currency) ? { currency: (x.currency ?? y.currency)! } : {}) }; }
    if (n.op === "+" && t.every((k) => k === "text" || k === "choice" || k === "number" || k === "whole") && !t.every((k) => k === "number" || k === "whole")) return { type: "text" };
    if (!numeric(x) || !numeric(y)) this.#say(!numeric(x) ? n.a : n.b, `this is ${called[numeric(x) ? y.type : x.type]}, not a number`);
    return { type: x.type === "whole" && y.type === "whole" ? "whole" : "number" };
  }
  #call(n: Node & { k: "call" }, item?: Item): Kind {
    const [a, b] = n.args, first = a ? this.of(a, item) : ANY;
    switch (n.fn) {
      case "count": case "any": case "every": if (b) this.#inside(a!, first, b); else if (!["list", "unknown"].includes(first.type)) this.#say(a!, `this is ${called[first.type]}, not a list`); return { type: n.fn === "count" ? "whole" : "yes/no" };
      case "sum": { if (b) { const k = this.#inside(a!, first, b, "any"); return k.type === "money" ? k : { type: "number" }; } if (first.type !== "list" && first.type !== "unknown") this.#say(a!, `this is ${called[first.type]}, not a list`); const f = first.of?.[""]; if (first.of && !f) this.#say(a!, `say what to add up, such as sum(${print(a!)}, ${Object.keys(first.of).find((k) => ["money", "number"].includes(first.of![k]!.type)) ?? "amount"})`); return f ? this.#fact(f) : ANY; }
      case "largest": case "smallest": { const all = n.args.map((x) => this.of(x, item)); return all.length === 1 && first.of?.[""] ? this.#fact(first.of[""]) : all[0]!.type === "list" ? ANY : { type: all[0]!.type, ...(all[0]!.currency ? { currency: all[0]!.currency } : {}) }; }
      case "first": case "last": return first.of?.[""] ? this.#fact(first.of[""]) : first.type === "list" && first.of ? { type: "record", of: first.of } : ANY;
      case "unique": return { ...first, type: "list" };
      case "abs": case "round": if (b) this.of(b, item); return first;
      case "lower": case "upper": return { type: "text" };
      case "or": { const k = this.of(b!, item); return first.type === "unknown" ? k : { ...first }; }
      case "money": { const c = this.of(b!, item); return { type: "money", ...(typeof c.said === "string" ? { currency: c.said } : {}) }; }
      case "convert": { const c = this.of(b!, item); if (!this.book.rates) this.#say(n, "the book has no rates to convert with"); return { type: "money", ...(typeof c.said === "string" ? { currency: c.said } : {}) }; }
      case "amount": return { type: "number" };
      case "currency": case "weekday": return { type: "text" };
      case "length": case "days": case "working_days": case "day": case "month": case "year": {
        const all = n.args.map((x) => [x, this.of(x, item)] as const);
        if (n.fn !== "length") for (const [x, k] of all) if (!["date", "moment", "unknown", "text"].includes(k.type) || (k.type === "text" && k.said !== undefined)) this.#say(x, `this is ${called[k.type]}, not a date`);
        return { type: "whole" };
      }
      case "date": case "month_end": return { type: "date" };
      case "look": {
        const id = (a as { v: string }).v, t = this.book.tables?.find((x) => x.id === id);
        if (!t) { const near = nearest(id, (this.book.tables ?? []).map((x) => x.id)); this.#say(a!, `there is no table "${id}"${near.length ? `; did you mean ${or(near)}?` : ""}`); return ANY; }
        for (const [k, v] of Object.entries(n.named)) { this.of(v, item); if (!t.in.some((c) => c.name === k)) this.#say(v, `the table "${id}" has no column "${k}"; it has ${or(t.in.map((c) => c.name))}`); }
        return { type: "record" };
      }
      case "done": return { type: "yes/no" };
      default: return ANY;
    }
  }
}
