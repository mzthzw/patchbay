// Values and conditions of steps, written out as JavaScript over `input`, `steps`, `person`, `item` and the rest, with the
// few helpers of values.js they use.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expressions, filtersOf, isSum, nameOf, partsOf, reading, ROOTS, tree, type Node } from "../../runtime/values.ts";

const text = (v: unknown) => JSON.stringify(v);
const plain = /^[A-Za-z_$][\w$]*$/;
const key = (k: string) => (plain.test(k) ? k : text(k));
const COMPARE: Record<string, string> = { ">": "above", "<": "below", ">=": "atLeast", "<=": "atMost", contains: "contains" };
const SUMS: Record<string, string> = { "+": "plus", "-": "minus", "*": "times", "/": "dividedBy" };
/** Names a record may well have a field of, too. The field wins inside a filter, as it does in the engine. */
const SHARED = ["person", "event", "memory", "setting", "result", "results", "input", "steps", "failed"];

/** What is counted or added up: a list that is not there is not an empty one. `all`: nor may one of a list lack the field. */
function strict(n: Node, inside: string[], all: boolean): string {
  if (n.k === "get" && all) {
    const names: string[] = [];
    let of: Node = n;
    while (of.k === "get") { names.unshift(of.name); of = of.of; }
    if (of.k === "name" && of.name !== "item" && !(ROOTS as readonly string[]).includes(of.name) && inside.length === 1) { names.unshift(of.name); return `allOfField(${inside[0]}, ${names.map(text).join(", ")})`; }
    return `allOfField(${strict(of, inside, all)}, ${names.map(text).join(", ")})`;
  }
  if (n.k === "filter") return write(n, inside).replace(/^list\(/, "listOf(").replace(`(${write(n.of, inside)})`, () => `(${strict(n.of, inside, all)})?`);
  if (n.k === "all") return `eachOf(${strict(n.of, inside, all)})`;
  if (n.k === "call" && n.fn === "unique") return `unique(${strict(n.args[0]!, inside, all)})`;
  return write(n, inside);
}

/** `inside`: what each open filter calls the one it looks at, outermost first. */
function write(n: Node, inside: string[]): string {
  const w = (x: Node) => write(x, inside), yes = (x: Node) => (isYes(x) ? w(x) : `truthy(${w(x)})`), then = (body: (inner: string[]) => string) => { const name = inside.length ? `item${inside.length + 1}` : "item"; return `(${name}) => ${body([...inside, name])}`; };
  switch (n.k) {
    case "lit": return text(n.v);
    case "span": throw new Error("a length of time stands only after + or -");
    case "name": {
      if (n.name === "item") return inside.at(-1) ?? "item";
      const root = (ROOTS as readonly string[]).includes(n.name);
      if (root) return inside.length && SHARED.includes(n.name) ? `own(${text(n.name)}, [${inside.toReversed().join(", ")}], ${n.name})` : n.name;
      return inside.length > 1 ? `own(${text(n.name)}, [${inside.toReversed().join(", ")}])` : inside.length ? `get(${inside[0]}, ${text(n.name)})` : "undefined";
    }
    case "get": {
      const names: string[] = [];
      let of: Node = n;
      while (of.k === "get") { names.unshift(of.name); of = of.of; }
      // A field of what the filter looks at reads as one path.
      if (of.k === "name" && of.name !== "item" && !(ROOTS as readonly string[]).includes(of.name) && inside.length === 1) return `get(${inside[0]}, ${[of.name, ...names].map(text).join(", ")})`;
      return `get(${w(of)}, ${names.map(text).join(", ")})`;
    }
    case "at": return `nth(${w(n.of)}, ${w(n.index)})`;
    case "all": return `each(${w(n.of)})`;
    case "filter": return `list(${w(n.of)}).filter(${then((i) => (isYes(n.test) ? write(n.test, i) : `truthy(${write(n.test, i)})`))})`;
    case "pick": return `pick(${w(n.of)}, ${then((i) => `({ ${n.fields.map((f) => `${key(f.as)}: ${write(f.node, i)}`).join(", ")} })`)})`;
    case "list": return `[${n.items.map(w).join(", ")}]`;
    case "call": return n.fn === "sum" || n.fn === "count" ? `${n.fn}(${strict(n.args[0]!, inside, n.fn === "sum")})` : `${n.fn}(${n.args.map(w).join(", ")})`;
    case "not": return `!${bracket(n.of, yes(n.of))}`;
    case "neg": return n.of.k === "lit" && typeof n.of.v === "number" ? `-${n.of.v}` : `negative(${w(n.of)})`;
    case "empty": return `${n.not ? "!" : ""}empty(${w(n.of)})`;
    case "op": {
      if (n.op === "and" || n.op === "or") return `${group(n.a, n.op, yes(n.a))} ${n.op === "and" ? "&&" : "||"} ${group(n.b, n.op, yes(n.b))}`;
      if (n.op === "==") return `same(${w(n.a)}, ${w(n.b)})`;
      if (n.op === "!=") return `!same(${w(n.a)}, ${w(n.b)})`;
      if (n.op === "in") return `contains(${w(n.b)}, ${w(n.a)})`;
      if (COMPARE[n.op]) return `${COMPARE[n.op]}(${w(n.a)}, ${w(n.b)})`;
      if (n.b.k === "span") return `later(${w(n.a)}, ${n.op === "-" ? -n.b.n : n.b.n}, ${text(n.b.unit)})`;
      // Three times one hour, whichever of the two is written first.
      const long = (x: Node) => { if (x.k !== "op" || (x.op !== "*" && x.op !== "/")) return; const s = x.a.k === "span" ? x.a : x.op === "*" && x.b.k === "span" ? x.b : undefined, by = s === x.a ? x.b : (x as { a: Node }).a; return s && by.k !== "span" ? { s, by: w(by), over: x.op === "/" } : undefined; }, much = n.op === "+" || n.op === "-" ? long(n.b) : undefined;
      if (much) return `longer(${w(n.a)}, ${n.op === "-" ? -much.s.n : much.s.n}, ${much.by}, ${text(much.s.unit)}${much.over ? ", true" : ""})`;
      return `${SUMS[n.op]}(${w(n.a)}, ${w(n.b)})`;
    }
  }
}
const isYes = (n: Node): boolean => n.k === "not" || n.k === "empty" || (n.k === "op" && !SUMS[n.op]) || (n.k === "lit" && typeof n.v === "boolean");
const bracket = (n: Node, s: string) => (n.k === "op" && (n.op === "and" || n.op === "or") ? `(${s})` : s);
const group = (n: Node, op: string, s: string) => (n.k === "op" && (n.op === "and" || n.op === "or") && n.op !== op ? `(${s})` : s);

/** One expression. */
export const expression = (source: string): string => write(tree(source.trim()), []);
/** One condition, as true or false. */
export const condition = (source: string, /** Whose fields the names are, where they are of one thing: "known". */ of?: string): string => { const n = tree(source.trim()), i = of ? [of] : []; return isYes(n) ? write(n, i) : `truthy(${write(n, i)})`; };

/** Why something in an expression could not be worked out, as `gap` of the engine says it. Nothing where it has no sum in it. */
export function gapOf(source: string, lists = false): string | undefined {
  const both = (a?: string, b?: string) => (a && b ? `${a} ?? ${b}` : a ?? b), look = (n: Node, inside: string[]): string | undefined => {
    const w = write(n, inside), more = (x: Node) => look(x, inside);
    if (n.k === "op" && (n.op === "and" || n.op === "or")) { const b = more(n.b), a = write(n.a, inside), yes = isYes(n.a) ? bracket(n.a, a) : `truthy(${a})`; return both(more(n.a), b && (n.op === "and" ? `(${yes} ? ${b} : undefined)` : `(${yes} ? undefined : ${b})`)); }
    if (n.k === "op" && !SUMS[n.op]) return both(more(n.a), more(n.b));
    if (n.k === "not") return more(n.of);
    if (n.k === "call" && !isSum(n)) { const of = n.args.map(more).reduce(both, undefined); return of && `(${w} === undefined ? ${of} : undefined)`; }
    const parts = isSum(n) ? partsOf(n) : [];
    return parts.length ? `lackOf(${w}, [${parts.map((p) => `[${text(p.name)}, ${strict(p.node, inside, p.all)}]`).join(", ")}])` : undefined;
  };
  const n = tree(source.trim()), untold = lists ? filtersOf(n).flatMap((f) => { const why = look(f.test, ["item"]); return why ? [`untold(${write(f.of, [])}, ${text(nameOf(f.of) ?? "the list")}, (item) => ${why})`] : []; }) : [];
  return untold.reduce(both, look(n, []));
}
/** The same for each part of a value that has a sum in it: `[["due", ...]]`. */
export function gapsOf(v: unknown, lists = false): string | undefined {
  const all = expressions(v).flatMap((e) => { const g = gapOf(e.source, lists); return g ? [`[${text(e.at.join("."))}, () => ${g}]`] : []; });
  return all.length ? `[${all.join(", ")}]` : undefined;
}

/** A value of any shape, filled in as the engine fills it: what comes to nothing is left out when it is sent. `wrap` puts something around single expressions. */
export function value(v: unknown, deep = 0, wrap: (js: string, source: string) => string = (js) => js): string {
  if (typeof v === "string") {
    const r = reading(v);
    if (r.kind === "text") return text(r.text);
    if (r.kind === "value") return wrap(expression(r.source), r.source);
    return `\`${r.parts.map((p) => (typeof p === "string" ? p.replace(/[\\`]|\$\{/g, "\\$&") : `\${text(${wrap(expression(p.source), p.source)})}`)).join("")}\``;
  }
  const open = (items: string[], a: string, z: string) => { const one = `${a}${a === "{" ? " " : ""}${items.join(", ")}${a === "{" ? " " : ""}${z}`; return one.length + deep * 2 < 110 ? one : `${a}\n${items.map((x) => "  ".repeat(deep + 1) + x).join(",\n")},\n${"  ".repeat(deep)}${z}`; };
  if (Array.isArray(v)) { const items = v.map((x) => value(x, deep + 1, wrap)); return v.length ? `${open(items, "[", "]")}${v.some((x) => typeof x === "string" && reading(x).kind === "value") ? ".filter((x) => x !== undefined)" : ""}` : "[]"; }
  if (v && typeof v === "object") { const all = Object.entries(v); return all.length ? open(all.map(([k, x]) => `${key(k)}: ${value(x, deep + 1, wrap)}`), "{", "}") : "{}"; }
  return text(v) ?? "undefined";
}

const SOURCE = readFileSync(join(import.meta.dirname, "values.js"), "utf8");
const PARTS = new Map(SOURCE.slice(SOURCE.indexOf("\n\n")).split(/\n(?=(?:\/\*\*.*\n|\/\/.*\n)?function )/).flatMap((part) => { const name = /^function (\w+)/m.exec(part)?.[1]; return name ? [[name, part.trim()] as const] : []; }));
/** The helpers some code uses, and those they use, as written in values.js. Written over several lines where they are. */
export function helpersOf(code: string, more: string[] = []): string {
  const need = new Set<string>();
  const add = (of: string, not?: string) => { for (const name of PARTS.keys()) if (name !== not && !need.has(name) && new RegExp(`(?<![.\\w$"])${name}\\(`).test(of)) { need.add(name); add(PARTS.get(name)!, name); } };
  for (const name of more) if (PARTS.has(name)) { need.add(name); add(PARTS.get(name)!, name); }
  add(code);
  return [...PARTS].filter(([name]) => need.has(name)).map(([, part]) => part).join("\n\n");
}
