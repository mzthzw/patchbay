// Decision tables: read once, then looked up; and checked over the whole of every column, not by trying values. Each row
// is a box with one side per column. Gaps, overlaps and rows that can never be reached are found by cutting each column
// where any row begins or ends, and following every combination of the pieces that differ.
import { dayNumber, dayText, isDay } from "./days.ts";
import { LanguageError } from "./language.ts";
import { grouped, isMoney, placesOf } from "./numbers.ts";
import type { Column, Table, Who } from "./types.ts";
import { asKind, nothing, say, unclear, Unclear } from "./work.ts";

/** A place between numbers: just before `v`, or just after it. */
export interface Cut { v: number; after: boolean }
export type Range = { from: Cut; to: Cut };
/** Part of a column: ranges of a number, or some of its words, or all but some. */
export type Part = { ranges: Range[] } | Words;
type Words = { words: string[]; not: boolean };

const END: Cut = { v: Infinity, after: true }, START: Cut = { v: -Infinity, after: false };
const before = (a: Cut, b: Cut) => (a.v !== b.v ? a.v < b.v : !a.after && b.after);
const same = (a: Cut, b: Cut) => a.v === b.v && a.after === b.after;
const later = (a: Cut, b: Cut) => (before(a, b) ? b : a);
const sooner = (a: Cut, b: Cut) => (before(a, b) ? a : b);

export const isNumeric = (t: Column["type"]) => t === "number" || t === "whole" || t === "money" || t === "date";
/** The smallest step a column can take; none for a plain number. */
export const stepOf = (c: Pick<Column, "type" | "currency">): number | undefined => (c.type === "whole" || c.type === "date" ? 1 : c.type === "money" ? 10 ** -placesOf(c.currency ?? "GBP") : undefined);
const settle = (n: number) => Number(n.toFixed(6));
/** With a step, "after 1000.00" and "from 1000.01" are one place. */
const tidy = (c: Cut, step?: number): Cut => (step === undefined || !Number.isFinite(c.v) ? c : c.after ? { v: settle((Math.floor(settle(c.v / step)) + 1) * step), after: false } : { v: settle(Math.ceil(settle(c.v / step)) * step), after: false });

export const range = (from: Cut, to: Cut, step?: number): Range => ({ from: tidy(from, step), to: tidy(to, step) });
const wide = (r: Range) => before(r.from, r.to);

export function whole(c: Column): Part {
  if (isNumeric(c.type)) return { ranges: [range(c.range && c.range[0] !== null ? { v: c.range[0], after: false } : START, c.range && c.range[1] !== null ? { v: c.range[1], after: true } : END, stepOf(c))] };
  return c.type === "yes/no" ? { words: ["yes", "no"], not: false } : c.choices ? { words: [...c.choices], not: false } : { words: [], not: true };
}
export function meet(a: Part, b: Part): Part {
  if ("ranges" in a && "ranges" in b) return { ranges: a.ranges.flatMap((x) => b.ranges.map((y) => ({ from: later(x.from, y.from), to: sooner(x.to, y.to) })).filter(wide)) };
  const p = a as Words, q = b as Words;
  if (p.not && q.not) return { words: [...new Set([...p.words, ...q.words])], not: true };
  if (p.not) return { words: q.words.filter((w) => !p.words.includes(w)), not: false };
  return { words: p.words.filter((w) => q.words.includes(w) !== q.not), not: false };
}
export function without(all: Part, a: Part): Part {
  if ("ranges" in a) {
    const out: Range[] = [];
    let from = START;
    for (const r of joined(a.ranges)) { if (before(from, r.from)) out.push({ from, to: r.from }); from = r.to; }
    if (before(from, END)) out.push({ from, to: END });
    return meet(all, { ranges: out });
  }
  return meet(all, { words: a.words, not: !a.not });
}
export function joined(ranges: Range[]): Range[] {
  const out: Range[] = [];
  for (const r of ranges.filter(wide).sort((x, y) => (same(x.from, y.from) ? 0 : before(x.from, y.from) ? -1 : 1))) {
    const last = out.at(-1);
    if (last && !before(last.to, r.from)) last.to = later(last.to, r.to); else out.push({ ...r });
  }
  return out;
}
export const none = (p: Part): boolean => ("ranges" in p ? !p.ranges.some(wide) : !p.not && p.words.length === 0);
export const holds = (p: Part, v: number | string): boolean => ("ranges" in p ? p.ranges.some((r) => { const at = { v: v as number, after: false }, past = { v: v as number, after: true }; return !before(at, r.from) && !before(r.to, past); }) : p.words.includes(v as string) !== p.not);

/** A round number, or a likely day, inside a range. */
export function pleasant(r: Range, step?: number): number {
  const low = r.from.v, high = r.to.v;
  if (low === -Infinity && high === Infinity) return 0;
  const inside = (n: number) => holds({ ranges: [r] }, n);
  if (low === -Infinity) { for (const n of [0, high - 1, high - (step ?? 1), high]) if (inside(n)) return n; }
  const tries: number[] = [];
  const top = high === Infinity ? Math.max(low * 2, low + 100) : high;
  for (let p = 10 ** Math.ceil(Math.log10(Math.max(top - low, 1e-6))); p >= 1e-7; p /= 10) {
    for (const by of [1, 0.5, 0.25]) { const n = settle((Math.floor(settle(low / (p * by))) + 1) * p * by); tries.push(n); }
    if (tries.some((n) => inside(n) && (n > low || !r.from.after))) break;
  }
  for (const n of tries) if (inside(n) && (step === undefined || Number.isInteger(settle(n / step)))) return n;
  for (const n of [low, settle(low + (step ?? 0)), settle((low + top) / 2), high]) if (inside(n)) return n;
  return settle((low + top) / 2);
}
export const sample = (p: Part, step?: number): number | string => {
  if ("ranges" in p) return pleasant(p.ranges[0]!, step);
  if (!p.not) return p.words[0]!;
  for (const w of ["something else", "another", "none of these"]) if (!p.words.includes(w)) return w;
  return `not ${p.words[0]}`;
};

export function partText(p: Part, c: Pick<Column, "type" | "currency" | "choices">): string {
  if (!("ranges" in p)) {
    if (!p.not) return p.words.length === (c.type === "yes/no" ? 2 : c.choices?.length) ? "any" : p.words.join(" or ");
    return p.words.length ? `anything but ${p.words.join(", ")}` : "any";
  }
  const n = (v: number) => (c.type === "date" ? dayText(v) : grouped(v)), step = stepOf(c), date = c.type === "date";
  return p.ranges.map((r) => {
    const lone = step !== undefined ? settle(r.from.v + step) === r.to.v : r.from.v === r.to.v;
    if (lone) return n(r.from.v);
    const low = r.from.v === -Infinity ? "" : r.from.after ? `over ${n(r.from.v)}` : step !== undefined && !date && !Number.isInteger(r.from.v) && Number.isInteger(settle(r.from.v - step)) ? `over ${n(settle(r.from.v - step))}` : `from ${n(r.from.v)}`;
    const end = step !== undefined ? settle(r.to.v - step) : r.to.v;
    const high = r.to.v === Infinity ? "" : r.to.after || step !== undefined ? (step !== undefined && !date && !Number.isInteger(end) && Number.isInteger(r.to.v) ? `under ${n(r.to.v)}` : `up to ${n(end)}`) : `under ${n(r.to.v)}`;
    return [low, high].filter(Boolean).join(" ") || "any";
  }).join(", or ");
}

// ---- cells

const AMOUNT = String.raw`(\d{4}-\d\d-\d\d|[£€¥₹]?\s*-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|[£€¥₹]?\s*-?\d+(?:\.\d+)?)\s*(%)?\s*([A-Z]{3}\b)?`;
const LOW: Record<string, boolean> = { over: true, above: true, "more than": true, after: true, ">": true, from: false, "at least": false, ">=": false };
const HIGH: Record<string, boolean> = { under: false, below: false, "less than": false, before: false, "<": false, "up to": true, "at most": true, to: true, "..": true, "<=": true, until: true };
const SIGNS: Record<string, string> = { "£": "GBP", "€": "EUR", "¥": "JPY", "₹": "INR" };

/** Reads one cell. Throws a LanguageError with the place. */
export function readCell(cell: string | number | boolean | undefined | null, c: Column): Part {
  const all = whole(c);
  if (cell === undefined || cell === null) return all;
  if (typeof cell === "boolean") { if (c.type !== "yes/no") throw new LanguageError(String(cell), 0, 4, `${c.name} is ${kindText(c)}, not yes or no`); return { words: [cell ? "yes" : "no"], not: false }; }
  const s = String(cell);
  if (/^\s*(any|\*|-|)\s*$/i.test(s)) return all;
  const but = /^\s*(not|anything but|all but)\s+/i.exec(s);
  const at0 = but ? but[0].length : 0;
  const read = isNumeric(c.type) ? numbers(s, at0, c) : words(s, at0, c);
  return but ? without(all, read) : meet(all, read);
}
const kindText = (c: Column) => ({ text: "text", number: "a number", whole: "a whole number", money: "money", date: "a date", "yes/no": "yes or no", choice: "a choice" })[c.type];

function numbers(s: string, start: number, c: Column): Part {
  const ranges: Range[] = [], step = stepOf(c);
  const word = /\s*(more than|less than|at least|at most|up to|above|below|under|after|before|until|over|from|to|>=|<=|\.\.|>|<|=)\s*/iy, value = new RegExp(`\\s*${AMOUNT}`, "y"), between = /\s*(,|\bor\b|;)\s*/iy, and = /\s*and\s+/iy;
  let at = start;
  const eat = (re: RegExp) => { re.lastIndex = at; const m = re.exec(s); if (m) at = re.lastIndex; return m; };
  const amount = (): number => {
    const from = at, m = eat(value);
    if (!m) throw new LanguageError(s, at, at + 1, `expected ${kindText(c)} here, such as "over 500 up to 2000"`);
    const where = [from + (m[0].length - m[0].trimStart().length), at] as const;
    const raw = m[1]!.trim(), sign = SIGNS[raw[0]!], code = m[3] ?? sign;
    if (c.type === "date") { if (!isDay(raw)) throw new LanguageError(s, ...where, `${raw} is not a day; write 2026-12-31`); return dayNumber(raw); }
    if (/^\d{4}-/.test(raw)) throw new LanguageError(s, ...where, `${c.name} is ${kindText(c)}, not a date`);
    if (code && c.type !== "money") throw new LanguageError(s, ...where, `${c.name} is ${kindText(c)}, not money`);
    if (code && c.currency && code !== c.currency) throw new LanguageError(s, ...where, `${c.name} is in ${c.currency}, not ${code}`);
    const n = Number(raw.replace(/[£€¥₹,\s]/g, ""));
    return m[2] ? settle(n / 100) : n;
  };
  for (;;) {
    let from: Cut = START, to: Cut = END, any = false;
    for (;;) {
      const here = at, w = eat(word), key = w?.[1]!.toLowerCase();
      if (!w) { if (any) { if (eat(and)) continue; break; } const v = amount(); from = { v, after: false }; to = { v, after: true }; any = true; if (/\s*(to\b|\.\.|up to\b|until\b|under\b|below\b|<)/iy.test(s.slice(at))) { to = END; continue; } break; }
      any = true;
      if (key === "=") { const v = amount(); from = { v, after: false }; to = { v, after: true }; }
      else if (Object.hasOwn(LOW, key!)) from = later(from, { v: amount(), after: LOW[key!]! });
      else {
        // "500 to under 1000"
        const w2 = key === "to" || key === ".." ? eat(word) : null, k = w2 ? w2[1]!.toLowerCase() : key!;
        if (!Object.hasOwn(HIGH, k)) throw new LanguageError(s, here, at, `cannot read "${s.slice(here, at).trim()}" here`);
        to = sooner(to, { v: amount(), after: HIGH[k]! });
      }
    }
    ranges.push(range(from, to, step));
    if (!eat(between)) break;
  }
  if (s.slice(at).trim()) throw new LanguageError(s, at + (s.slice(at).length - s.slice(at).trimStart().length), s.length, `cannot read "${s.slice(at).trim()}" in a column of ${c.type === "money" ? "money" : c.type + "s"}`);
  return { ranges: joined(ranges) };
}

function words(s: string, start: number, c: Column): Part {
  const out: string[] = [], re = /\s*(?:"([^"]*)"|'([^']*)'|((?:(?!\s+or\s|,|;).)+))\s*(?:,\s*or\s|,|;|\bor\s|$)/iy;
  const allowed = c.type === "yes/no" ? ["yes", "no"] : c.choices;
  for (let at = start; at < s.length;) {
    re.lastIndex = at;
    const m = re.exec(s);
    if (!m) throw new LanguageError(s, at, s.length, "cannot read this; write \"GB or IE\", with quotes round a name that has a comma in it");
    const v = (m[1] ?? m[2] ?? m[3])!.trim(), lead = m[0].length - m[0].trimStart().length;
    if (/^[<>=]/.test(v)) throw new LanguageError(s, at + lead, at + lead + 1, `${c.name} is ${kindText(c)}, which has no order`);
    const found = allowed ? allowed.find((a) => a.toLowerCase() === v.toLowerCase()) : v;
    if (found === undefined) throw new LanguageError(s, at + lead, at + lead + v.length, `${c.name} cannot be "${v}"; it is one of ${allowed!.join(", ")}`);
    if (v) out.push(found);
    at = re.lastIndex;
  }
  return { words: [...new Set(out)], not: false };
}

// ---- ready to look up

export interface ReadyTable { table: Table; rows: { parts: Part[]; then: Record<string, unknown> }[]; find(values: (number | string)[]): number[] }
export interface CellFault { row: number; column: string; says: string }

export function ready(t: Table): { ready: ReadyTable; faults: CellFault[] } {
  const faults: CellFault[] = [], names = new Set(t.in.map((c) => c.name));
  const rows = t.rows.map((r, i) => {
    for (const k of Object.keys(r.if ?? {})) if (!names.has(k)) faults.push({ row: i, column: k, says: `there is no column "${k}"; there is ${[...names].join(", ")}` });
    for (const k of Object.keys(r.then ?? {})) if (!t.out.some((o) => o.name === k)) faults.push({ row: i, column: k, says: `"${k}" is not among the table's results: ${t.out.map((o) => o.name).join(", ")}` });
    const parts = t.in.map((c): Part => {
      try { return readCell(r.if?.[c.name], c); } catch (e) { faults.push({ row: i, column: c.name, says: (e as Error).message }); return { words: [], not: false }; }
    });
    const then: Record<string, unknown> = {};
    for (const o of t.out) {
      const v = r.then?.[o.name];
      if (nothing(v)) continue;
      const m = o.type === "money" ? readMoney(v) : undefined;
      if (o.type === "money" && !m) faults.push({ row: i, column: o.name, says: `${JSON.stringify(v)} is not money; write "5000 GBP"` });
      if (o.type === "number" && !Number.isFinite(Number(v))) faults.push({ row: i, column: o.name, says: `${JSON.stringify(v)} is not a number` });
      if (o.type === "date" && !isDay(v)) faults.push({ row: i, column: o.name, says: `${JSON.stringify(v)} is not a day; write 2026-12-31` });
      if (o.type === "yes/no" && !["yes", "no", "true", "false"].includes(String(v))) faults.push({ row: i, column: o.name, says: `${JSON.stringify(v)} is neither yes nor no` });
      then[o.name] = m ?? (o.type === "number" ? Number(v) : o.type === "yes/no" ? v === true || v === "yes" || v === "true" : v);
    }
    return { parts, then };
  });
  return { faults, ready: { table: t, rows, find: (values) => { const out: number[] = []; for (let i = 0; i < rows.length; i++) if (rows[i]!.parts.every((p, k) => holds(p, values[k]!))) { out.push(i); if (t.pick === "first") break; } return out; } } };
}
export function readMoney(v: unknown): { amount: number; currency: string } | undefined {
  if (isMoney(v)) return v;
  const m = /^\s*([\d,]+(?:\.\d+)?)\s*([A-Z]{3})\s*$/.exec(String(v));
  return m ? { amount: Number(m[1]!.replace(/,/g, "")), currency: m[2]! } : undefined;
}

/** A fact as the table counts it: days as numbers, money in the column's currency. */
export function asCell(c: Column, v: unknown, zone = "UTC"): number | string | Unclear {
  const k = asKind(c.name, { type: c.type, about: "", ...(c.choices ? { choices: c.choices } : {}), ...(c.range ? { range: c.range } : {}), ...(c.currency ? { currency: c.currency } : {}) }, v, zone);
  if (unclear(k)) return k;
  if (c.type === "date") return dayNumber(k as string);
  if (isMoney(k)) return c.currency && k.currency !== c.currency ? new Unclear("kind", `${c.name} is ${say(k)}, and the table is in ${c.currency}`, c.name) : k.amount;
  if (typeof k === "boolean") return k ? "yes" : "no";
  return typeof k === "number" ? k : String(k);
}

/** The row's results; a list of them where the table picks all; or why there is none. */
export function lookUp(t: ReadyTable, values: (number | string)[]): { rows: number[]; got: unknown } {
  const rows = t.find(values), title = `the table "${t.table.id}"`, saw = () => t.table.in.map((c, i) => `${c.name} ${c.type === "date" ? dayText(values[i] as number) : typeof values[i] === "number" ? grouped(values[i] as number) : values[i]}`).join(", ");
  if (t.table.pick === "all") return { rows, got: rows.map((i) => t.rows[i]!.then) };
  if (!rows.length) return { rows, got: new Unclear("unknown", `${title} has no row for ${saw()}`, t.table.id) };
  if (rows.length > 1) return { rows, got: new Unclear("unknown", `${title} has ${rows.length} rows for ${saw()} (${rows.map((r) => r + 1).join(", ")}), and only one may fit`, t.table.id) };
  return { rows, got: t.rows[rows[0]!]!.then };
}

/** Who a cell names: a group, "person", a list of them, or a `Who` written out. */
export const whoIn = (v: unknown): Who | undefined => (nothing(v) ? undefined : v === "person" ? "person" : typeof v === "string" ? (v.includes(",") ? v.split(",").map((x) => whoIn(x.trim())!) : { group: v }) : Array.isArray(v) ? v.map((x) => whoIn(x)!) : (v as Who));

// ---- checking the whole of a table

export interface TableFinding { kind: "gap" | "overlap" | "never"; rows: number[]; says: string; /** A case that shows it. */ example?: Record<string, unknown> }
/** Undefined as the last word of `sure`: the table was too large to follow to the end. */
export function survey(t: ReadyTable, most = 200000): { found: TableFinding[]; sure: boolean } {
  const { table, rows } = t, cols = table.in, found: TableFinding[] = [];
  const all = cols.map(whole), steps = cols.map(stepOf);
  const show = (c: number, v: number | string) => (cols[c]!.type === "date" ? dayText(v as number) : cols[c]!.type === "yes/no" ? v === "yes" : cols[c]!.type === "money" && cols[c]!.currency ? { amount: v, currency: cols[c]!.currency } : v);
  const example = (box: (Part | undefined)[]) => Object.fromEntries(cols.map((c, i) => [c.name, show(i, sample(box[i] ?? all[i]!, steps[i]))]));
  const boxText = (box: (Part | undefined)[]) => cols.map((c, i) => { const p = box[i]; const s = p && partText(p, c); return s && s !== "any" ? `${c.name} ${s}` : ""; }).filter(Boolean).join(", ") || "every case";
  const list = (n: number[]) => (n.length < 2 ? `row ${n[0]! + 1}` : `rows ${n.slice(0, -1).map((x) => x + 1).join(", ")} and ${n.at(-1)! + 1}`);

  const dead = rows.map((r) => r.parts.some(none));
  dead.forEach((d, i) => { if (d) found.push({ kind: "never", rows: [i], says: `row ${i + 1} fits nothing: ${cols.filter((_, k) => none(rows[i]!.parts[k]!)).map((c) => `${c.name} "${String(table.rows[i]!.if[c.name] ?? "")}"`).join(", ")} leaves no value` }); });

  if (table.pick === "only") for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
    if (dead[i] || dead[j]) continue;
    const box = cols.map((_, k) => meet(rows[i]!.parts[k]!, rows[j]!.parts[k]!));
    if (!box.some(none)) found.push({ kind: "overlap", rows: [i, j], says: `${list([i, j])} both fit ${boxText(box)}`, example: example(box) });
  }

  // Each column in pieces, with the rows that take each piece. Pieces that the same rows take go together.
  const everyRow = (1n << BigInt(rows.length)) - 1n;
  const pieces = cols.map((c, k) => {
    const bits = new Map<bigint, Part>();
    const add = (p: Part) => { let mask = 0n; const v = "ranges" in p ? undefined : p; rows.forEach((r, i) => { const q = r.parts[k]!; if (v ? !none(meet(q, v)) : !none(meet(q, p))) mask |= 1n << BigInt(i); }); const have = bits.get(mask); bits.set(mask, !have ? p : "ranges" in p ? { ranges: joined([...(have as { ranges: Range[] }).ranges, ...p.ranges]) } : p.not ? { words: (have as { words: string[] }).words, not: true } : { words: [...(have as { words: string[] }).words, ...p.words], not: (have as { not: boolean }).not }); };
    if (isNumeric(c.type)) {
      const cuts = [...(all[k] as { ranges: Range[] }).ranges, ...rows.flatMap((r) => ("ranges" in r.parts[k]! ? (r.parts[k] as { ranges: Range[] }).ranges : []))].flatMap((r) => [r.from, r.to]).sort((a, b) => (same(a, b) ? 0 : before(a, b) ? -1 : 1)).filter((x, i, l) => i === 0 || !same(x, l[i - 1]!));
      for (let i = 0; i + 1 < cuts.length; i++) { const p = meet(all[k]!, { ranges: [{ from: cuts[i]!, to: cuts[i + 1]! }] }); if (!none(p)) add(p); }
    } else {
      const said = new Set(rows.flatMap((r) => (r.parts[k] as { words: string[] }).words)), a = all[k] as { words: string[]; not: boolean };
      for (const w of a.not ? said : a.words) add({ words: [w], not: false });
      if (a.not) {
        // Everything nobody names, as one piece.
        const rest: Part = { words: [...said], not: true };
        let mask = 0n;
        rows.forEach((r, i) => { if ((r.parts[k] as { not: boolean }).not) mask |= 1n << BigInt(i); });
        const have = bits.get(mask) as { words: string[] } | undefined;
        bits.set(mask, have ? { words: [...said].filter((w) => !have.words.includes(w)), not: true } : rest);
      }
    }
    return [...bits].map(([mask, part]) => ({ mask, part }));
  });
  let left = most, sure = true;
  type Box = (Part | undefined)[];
  const gaps = new Map<string, Box[]>(), reached = new Set<number>(), been = new Set<string>();
  const wanted = 40;
  const gapsFrom = (k: number, mask: bigint): Box[] => {
    if (mask === 0n) return [[]];
    if (k === cols.length) return [];
    const key = `${k}:${mask}`, have = gaps.get(key);
    if (have) return have;
    if (--left < 0) { sure = false; return []; }
    const out: Box[] = [];
    for (const p of pieces[k]!) for (const rest of gapsFrom(k + 1, mask & p.mask)) if (out.length < wanted) out.push([p.part, ...rest]);
    // One box that spans the whole of this column says it better than its pieces do.
    const merged: Box[] = [];
    for (const g of out) { const twin = merged.find((m) => JSON.stringify(m.slice(1)) === JSON.stringify(g.slice(1))); if (twin && "ranges" in twin[0]! && "ranges" in g[0]!) twin[0] = { ranges: joined([...twin[0].ranges, ...g[0].ranges]) }; else merged.push(g); }
    gaps.set(key, merged);
    return merged;
  };
  if (table.pick !== "all") {
    for (const box of gapsFrom(0, everyRow)) found.push({ kind: "gap", rows: [], says: `no row for ${boxText(box)}`, example: example(box) });
  }
  if (table.pick === "first") {
    const see = (k: number, mask: bigint): void => {
      if (mask === 0n) return;
      const first = (() => { let i = 0, m = mask; while ((m & 1n) === 0n) { m >>= 1n; i++; } return i; })();
      if (k === cols.length) { reached.add(first); return; }
      const key = `${k}:${mask}`;
      if (been.has(key)) return;
      been.add(key);
      if (--left < 0) { sure = false; return; }
      for (const p of pieces[k]!) see(k + 1, mask & p.mask);
    };
    see(0, everyRow);
    if (sure) rows.forEach((r, i) => {
      if (reached.has(i) || dead[i]) return;
      const above = rows.map((_, j) => j).filter((j) => j < i && !dead[j] && !cols.some((_, k) => none(meet(rows[j]!.parts[k]!, r.parts[k]!))));
      found.push({ kind: "never", rows: [i, ...above], says: `row ${i + 1} is never reached: ${list(above)} ${above.length === 1 ? "takes" : "take"} everything it fits`, example: example(r.parts.map((p, k) => meet(p, all[k]!))) });
    });
  }
  return { found, sure };
}
