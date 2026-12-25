// Rule books and conditions written out as plain JavaScript that a person can read and change where it lands: each rule
// with its sentence and clause above it, and below them only the helpers it uses (src/exports/code/lib.js).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formula, heldBy, pieces, sources } from "../../rules/book.ts";
import { dotted, parse, walk } from "../../rules/language.ts";
import { readMoney, ready as readyTable } from "../../rules/tables.ts";
import type { Column, Fact, Rule, RuleBook, Table } from "../../rules/types.ts";
import { cellTest, hoursOf, toCode, weekOf, wordsOf, type Code, type Test } from "./tree.ts";

const text = (v: unknown) => JSON.stringify(v);
const plainName = /^[A-Za-z_$][\w$]*$/;
const key = (k: string) => (plainName.test(k) ? k : text(k));

export function js(code: Code): string {
  switch (code.k) {
    case "lit": return text(code.v);
    case "list": return `[${code.items.map(js).join(", ")}]`;
    case "later": return `() => ${js(code.of)}`;
    case "map": return `{ ${code.of.map(([k, v]) => `${key(k)}: ${js(v)}`).join(", ")} }`;
    case "word": return `c.book.words[${text(code.word)}](c)`;
    // A name with a dot or a space in it is given on its own, so that it is not cut in two.
    case "at": { const i = code.path.findIndex((p, n) => n > 0 && !/^[\w$@-]+$/.test(p)), head = i < 0 ? code.path : code.path.slice(0, i), rest = i < 0 ? [] : code.path.slice(i); return `c.at(${[head.join("."), ...rest].map(text).join(", ")})`; }
    case "do": return `${code.fn}(${[...(code.c ? ["c"] : []), ...code.args.map(js)].join(", ")})`;
  }
}

/** One condition as an expression over `c`. One that cannot be read says so when it is asked, which stops the call. */
export function conditionJs(source: string, words: string[] = [], what = "its condition cannot be read"): string {
  try { return js(toCode(parse(source, words))); } catch { return `new Unclear("unknown", ${text(what)})`; }
}

/** A value of any shape, with what is written after "=" worked out. */
export function valueJs(v: unknown, words: string[]): string {
  const f = formula(v);
  if (f !== undefined) return conditionJs(f, words, "this value cannot be read");
  const p = pieces(v);
  if (p) return `joined(${p.map((x) => (typeof x === "string" ? text(x) : `[${text(x.source.trim())}, ${conditionJs(x.source, words, "this value cannot be read")}]`)).join(", ")})`;
  if (Array.isArray(v)) return `[${v.map((x) => valueJs(x, words)).join(", ")}]`;
  if (v && typeof v === "object") return `{ ${Object.entries(v).map(([k, x]) => `${key(k)}: ${valueJs(x, words)}`).join(", ")} }`;
  return text(v) ?? "undefined";
}

function testJs(t: Test, name: string, date: boolean): string {
  if ("any" in t) return "";
  if ("never" in t) return "false";
  if ("words" in t) return t.words.length === 1 ? `${name} ${t.not ? "!==" : "==="} ${text(t.words[0])}` : `${t.not ? "!" : ""}${text(t.words)}.includes(${name})`;
  const n = (v: number | string) => (date ? `dayNumber(${text(v)})` : String(v));
  const all = t.ranges.map((r) => [r.from && `${name} ${r.from[0]} ${n(r.from[1])}`, r.to && `${name} ${r.to[0]} ${n(r.to[1])}`].filter(Boolean).join(" && "));
  return all.length === 1 ? all[0]! : `(${all.join(" || ")})`;
}
/** A column's name as one of a function's own, or a made one where it cannot be. */
const short = (c: Column, i: number, all: Column[]) => { const n = c.name.replace(/[^\w$]+(\w)?/g, (_, x: string | undefined) => x?.toUpperCase() ?? ""); return plainName.test(n) && !RESERVED.has(n) && !all.some((o, k) => k < i && o.name.replace(/[^\w$]+(\w)?/g, (_, x: string | undefined) => x?.toUpperCase() ?? "") === n) ? n : `column${i + 1}`; };
const RESERVED = new Set("break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static await async of eval arguments undefined dayNumber".split(" "));

const factOnly = (f: Fact | Omit<Fact, "of">) => { const { type, choices, range, currency } = f; return { type, ...(choices ? { choices } : {}), ...(range ? { range } : {}), ...(currency ? { currency } : {}), ...(f.else !== undefined ? { else: f.else } : {}) }; };
const inner = (o: object) => text(o).slice(1, -1).replace(/"([A-Za-z_$][\w$]*)":/g, "$1: ").replace(/,(?=[A-Za-z_$][\w$]*: )/g, ", ");
const places = (on: string) => on.split(/\s*,\s*/).map((x) => x.trim());
const by = <T>(v: T | Record<string, T>, one: boolean): [string, T][] => (one ? [["*", v as T]] : Object.entries(v as Record<string, T>));

/** Where an amount stands that a rule takes as it is, or divides by 100 itself, so that it is read in what the platform counts in. */
function amountAt(source: string, words: string[] = []): { as: string[]; by?: 100 } | undefined {
  try { const n = parse(source, words), as = dotted(n); if (as) return { as }; const a = n.k === "sum" && n.op === "/" && n.b.k === "lit" && n.b.v === 100 ? dotted(n.a) : undefined; return a ? { as: a, by: 100 } : undefined; } catch { return undefined; }
}
const amountJs = (at: { as: string[]; by?: 100 } | undefined, more: object = {}): string => (at ? `, ${inner({ ...at, ...more })}` : "");
/** What the answer of a read counts its amounts in, for a fact that is money. */
export type ReadCoins = (call: string, path: string[]) => { coins: object; platform?: string };

function factJs(name: string, f: Fact, coins?: ReadCoins): string {
  const paid = f.type === "money", read1 = (r: { call: string; give: string }) => { const a = paid && coins ? amountAt(r.give) : undefined; return a ? amountJs(a, coins!(r.call, a.as)) : ""; };
  const at = f.at === undefined ? "" : `, at: [${by(f.at, typeof f.at === "string").map(([on, source]) => `{ on: ${text(places(on))}, is: (c) => ${conditionJs(source)}${paid ? amountJs(amountAt(source)) : ""} }`).join(", ")}]`;
  const read = f.read === undefined ? "" : `, read: [${by(f.read, typeof f.read.call === "string").map(([on, r]) => `{ on: ${text(places(on))}, call: ${text(r.call)}, with: (c) => (${valueJs(r.with ?? {}, [])}), give: (c) => ${conditionJs(r.give)}, gives: ${text(r.give)}${read1(r)} }`).join(", ")}]`;
  const of = f.of ? `, of: { ${Object.entries(f.of).map(([k, x]) => `${key(k)}: { ${inner(factOnly(x))} }`).join(", ")} }` : "";
  return `    ${key(name)}: { ${inner(factOnly(f))}${at}${read}${of} },`;
}

/** A table, or its versions one after the other where it changes from a day on. */
function tablesJs(all: Table[], words: string[], facts: RuleBook["facts"]): string[] {
  const by = new Map<string, Table[]>();
  for (const t of all) by.set(t.id, [...(by.get(t.id) ?? []), t]);
  return [...by].map(([id, some]) => (some.length > 1 || some[0]!.starts || some[0]!.ends ? `    ${key(id)}: [\n${some.map((t) => tableJs(t, words, facts, true)).join("\n")}\n    ],` : tableJs(some[0]!, words, facts)));
}
function tableJs(t: Table, words: string[], facts: RuleBook["facts"], dated = false): string {
  const names = t.in.map(short), then = readyTable(t).ready.rows.map((r) => r.then);
  const own = (c: Column) => c.is ?? (/^[\p{L}_$][\p{L}\p{N}_$.-]*$/u.test(c.name) ? c.name : `sent[${text(c.name)}]`), paid = (c: Column) => { const a = c.type === "money" ? amountAt(own(c), words) : undefined; return a && !Object.hasOwn(facts ?? {}, a.as.join(".")) ? amountJs(a) : ""; };
  const column = (c: Column) => `{ ${inner({ name: c.name, type: c.type, ...(c.choices ? { choices: c.choices } : {}), ...(c.range ? { range: c.range } : {}), ...(c.currency ? { currency: c.currency } : {}) })}, is: (c) => ${conditionJs(own(c), words, `the column ${c.name} cannot be read`)}${paid(c)} }`;
  const rows = t.rows.map((r, i) => {
    const tests = t.in.map((c, k) => testJs(cellTest(r.if?.[c.name], c), names[k]!, c.type === "date")).filter(Boolean);
    const said = t.in.map((c) => r.if?.[c.name]).some((x) => typeof x === "string" && /\d/.test(x)) ? `  // ${t.in.filter((c) => r.if?.[c.name] !== undefined).map((c) => `${c.name} ${r.if[c.name]}`).join(", ").replace(/\s+/g, " ")}` : "";
    return `        { if: (${names.join(", ")}) => ${tests.join(" && ") || "true"}, then: { ${Object.entries(then[i]!).map(([k, v]) => `${key(k)}: ${text(v)}`).join(", ")} } },${said}`;
  });
  return `    // ${line(t.about)}\n    ${dated ? "" : `${key(t.id)}: `}{\n      ${t.starts ? `starts: ${text(t.starts)}, ` : ""}${t.ends ? `ends: ${text(t.ends)}, ` : ""}pick: ${text(t.pick)},\n      in: [${t.in.map(column).join(", ")}],\n      rows: [\n${rows.join("\n")}\n      ],\n    },`;
}

/** Text in a comment stays on its line. */
const line = (s: string) => s.replace(/[\r\n\u2028\u2029]+/g, " ").trim();

/** Names a condition speaks of, as they are written. */
function namesIn(source: string, words: string[]): string[] {
  const out = new Set<string>();
  try { walk(parse(source, words), (n) => { const p = dotted(n)?.join("."); if (p) out.add(p); }); } catch { /* It says so when it is asked. */ }
  return [...out];
}

/** Whether a rule about starts speaks of what came in, which there is none of where a person writes. */
function ofEvent(r: Rule, words: string[], book: RuleBook): boolean {
  const seen = new Set<string>(), look = (source: string, w: string[]): boolean => { let hit = false; try { walk(parse(source, w), (n) => { if (n.k !== "name" || seen.has(n.name)) return; seen.add(n.name); const at = book.facts?.[n.name]?.at; hit ||= n.name === "event" || (at === undefined ? [] : typeof at === "string" ? [at] : Object.values(at)).some((x) => look(x, [])); }); } catch { /* It says so when it is asked. */ } return hit; };
  return [r.on].flat().includes("start") && [r.when, "that" in r.then ? r.then.that : undefined, "where" in r.then ? r.then.where : undefined].some((x) => typeof x === "string" && look(x, words));
}

function ruleJs(r: Rule, words: string[], book: RuleBook): string {
  const t = r.then, on = [r.on].flat(), cond = (s: string, what: string) => `(c) => ${conditionJs(s, words, what)}`;
  const parts = [`id: ${text(r.id)}`, `on: ${text(on.filter((o) => typeof o === "string").map((o) => o.trim()))}`];
  if (r.when !== undefined) parts.push(`when: ${cond(r.when, "its condition cannot be read")}`);
  // A fact that is money by itself has been read as such already.
  const summed = (of: string) => { const a = amountAt(of, words); return a && book.facts?.[a.as.join(".")]?.type !== "money" ? amountJs(a) : ""; };
  const lines = [parts.join(", ")];
  switch (t.do) {
    case "need": {
      const reads = [...(t.that ? namesIn(t.that, words) : []), ...sources(t.with).flatMap((x) => { try { return namesIn(x.source, words); } catch { return []; } })].filter((n, i, l) => book.facts?.[n]?.read && l.indexOf(n) === i);
      lines.push(`then: { do: "need", call: ${text(t.call)}${t.with ? `, with: (c) => (${valueJs(t.with, words)})` : ""}${t.that ? `, that: ${cond(t.that, `its "that" cannot be read`)}` : ""}, tell: ${text(t.tell)}${t.that ? `, asks: ${text(t.that)}` : ""}${reads.length ? `, reads: ${text(reads)}` : ""} }`); break; }
    case "limit": lines.push(`then: { do: "limit", most: ${t.most}, per: ${text([t.per].flat())}, of: ${t.of === "calls" ? `"calls"` : `(c) => ${conditionJs(t.of, words, `its "of" cannot be read`)}`}${t.currency ? `, currency: ${text(t.currency)}` : ""}${t.of === "calls" ? "" : `, asks: ${text(t.of)}${summed(t.of)}`} }`); break;
    case "set": lines.push(`then: { do: "set", field: ${text(t.field)}, to: (c) => (${valueJs(t.to, words)}) }`); break;
    case "ask": { const { not, ...rest } = t; lines.push(`then: { ${inner(rest)}${not ? `, not: ${cond(not, `its "not" cannot be read`)}` : ""} }`); break; }
    case "only": lines.push(`then: { do: "only", list: ${text(t.list)}, where: ${cond(t.where, `its "where" cannot be read`)}, asks: ${text(t.where)} }`); break;
    default: lines.push(`then: { ${inner(t)} }`);
  }
  const more = { ...(r.starts ? { starts: r.starts } : {}), ...(r.ends ? { ends: r.ends } : {}), ...(r.beats?.length ? { beats: r.beats } : {}), ...(heldBy(r) === "read" ? { held: "read" } : {}), ...(ofEvent(r, words, book) ? { event: true } : {}) };
  if (Object.keys(more).length) lines.push(inner(more));
  return `    // ${r.id}. ${line(r.says)}${r.from ? ` (${line(`${r.from.file}, ${r.from.at}`)})` : ""}\n    { ${lines.join(",\n      ")},\n      says: ${text(r.says)}${r.from ? `, from: ${text(`${r.from.file}, ${r.from.at}`)}` : ""}${r.from?.quote && heldBy(r) === "read" ? `, quote: ${text(r.from.quote)}` : ""} },`;
}

/** A whole book as one constant. */
export function bookJs(book: RuleBook, name = "book", coins?: ReadCoins): string {
  const words = wordsOf(book), cal = book.calendar;
  const part = (title: string, lines: string[], open = "{", close = "}") => (lines.length ? `  ${title}: ${open}\n${lines.join("\n")}\n  ${close},` : `  ${title}: ${open}${close},`);
  return [
    `// ${line(book.title)}. ${line(book.about)}`,
    `const ${name} = {`,
    `  name: ${text(book.name)}, zone: ${text(cal?.zone ?? "UTC")}, week: ${text(weekOf(cal?.week))}, hours: ${text(hoursOf(cal?.hours))}, off: ${text(cal?.off ?? [])},${cal ? " dated: true," : ""}${book.currency ? ` currency: ${text(book.currency)},` : ""}${book.rates ? `\n  rates: { ${inner(book.rates)} },` : ""}${book.day ? `\n  day: (c) => ${conditionJs(book.day, words, "the day whose rules hold cannot be read")},` : ""}`,
    part("facts", Object.entries(book.facts ?? {}).map(([n, f]) => factJs(n, f, coins))),
    part("words", Object.entries(book.words ?? {}).map(([w, s]) => `    ${text(w.toLowerCase())}: (c) => ${conditionJs(s, words, `"${w}" cannot be read`)},`)),
    part("tables", tablesJs(book.tables ?? [], words, book.facts)),
    part("rules", (book.rules ?? []).map((r) => ruleJs(r, words, book)), "[", "]"),
    `};`,
  ].join("\n");
}

// ---- the helpers

interface Block { name: string; text: string; needs: string[] }
const blocks = new Map<string, Map<string, Block>>();
/** The library cut into its parts, each with the parts it calls. */
function library(files: string[]): Map<string, Block> {
  const had = blocks.get(files.join());
  if (had) return had;
  const source = files.map((f) => readFileSync(join(import.meta.dirname, f), "utf8").replace(/^(?:\/\/[^\n]*\n)+/, "")).join("\n"), out = new Map<string, Block>();
  const starts = [...source.matchAll(/^(?:\/\*\*(?:[^*]|\*(?!\/))*\*\/\n)?(?:async function|function|class|const) ([\w$]+)/gm)];
  starts.forEach((m, i) => { const end = starts[i + 1]?.index ?? source.length, body = source.slice(m.index, end).replace(/\n\/\/ ----[^\n]*\n/g, "\n").trim(); if (out.has(m[1]!)) throw new Error(`two helpers are called ${m[1]}, in ${files.join(", ")}`); out.set(m[1]!, { name: m[1]!, text: body, needs: [] }); });
  for (const b of out.values()) {
    // Comments and quoted text name helpers without calling them.
    const bare = b.text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
    b.needs = [...new Set([...bare.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)].map((m) => m[1]!))].filter((n) => n !== b.name && out.has(n));
  }
  blocks.set(files.join(), out);
  return out;
}
/** What judges a call; what goes through a tool's steps, over values.js; and what takes a tool's calls past the rules. */
export const JUDGE = ["lib.js", "money.js", "judge.js"], STEPS = ["steps.js", "values.js"], CHECK = ["lib.js", "money.js", "judge.js", "steps.js", "check.js"];
/** The helpers a piece of code uses and all that they use, those that have to stand first at the top. */
export const helpersFor = (code: string, also: string[] = [], files = JUDGE): string => { const h = helpersOf(code, also, files); return [h.first, h.rest].filter(Boolean).join("\n\n"); };
/** `first` has to stand above the code that runs, where the target runs it from the top down; `rest` may stand below it. */
export function helpersOf(code: string, also: string[] = [], files = JUDGE): { first: string; rest: string } {
  const lib = library(files), want = new Set<string>();
  const add = (n: string) => { if (want.has(n) || !lib.has(n)) return; want.add(n); lib.get(n)!.needs.forEach(add); };
  const bare = code.replace(/^\s*\/\/.*$/gm, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""');
  for (const m of bare.matchAll(/(?<![.\w$])([A-Za-z_$][\w$]*)/g)) add(m[1]!);
  also.forEach(add);
  const used = [...lib.values()].filter((b) => want.has(b.name)), early = (b: Block) => /^(class|const) /m.test(b.text.replace(/^\/\*\*[\s\S]*?\*\/\n/, "").split("\n", 1)[0]!), put = (l: Block[]) => l.map((b) => b.text).join("\n\n");
  return { first: put(used.filter(early)), rest: put(used.filter((b) => !early(b))) };
}
/** Helpers that a piece of code calls and does not hold. */
export function absent(code: string): string[] {
  const bare = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/"(?:[^"\\\n]|\\.)*"/g, '""'), has = (n: string) => new RegExp(`(?:function\\*?|const|let|class)\\s+${n}\\b|[{,(]\\s*(?:\\w+:\\s*)?${n}\\s*(?:=[^=>][^,)]*)?(?=[,})])|[,;]\\s*${n}\\s*=[^=]`).test(bare);
  const all = [...new Set([...library(CHECK).keys(), ...library([...STEPS, "money.js", "flows.js"]).keys()])];
  return all.filter((n) => new RegExp(`(?<![.\\w$#]|\\basync )${n.replace(/\$/g, "\\$")}\\(`).test(bare) && !has(n));
}
export { readMoney };
