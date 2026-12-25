// A spreadsheet's cells. A range is no record with an id: "Rota!A2:C" is a window on a sheet, whatever its size, and what is
// written through one window is seen through the next.
import type { Operation } from "../catalogue/types.ts";
import { isObject, type Placed } from "../runtime/calls.ts";

type Row = unknown[];
/** What is given for a test: { spreadsheetId, range: "Rota!A1:C9", values: [[…]] }. */
export interface Sheet { data: Record<string, unknown>; within: Record<string, string> }
export class NoRange extends Error { override name = "NoRange"; }

const column = (s: string) => [...s.toUpperCase()].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const letters = (n: number): string => (n < 0 ? "" : letters(Math.floor(n / 26) - 1) + String.fromCharCode(65 + (n % 26)));
interface Window { sheet: string | undefined; top: number; left: number; bottom: number; right: number }
function windowOf(range: string): Window {
  const cut = range.lastIndexOf("!"), sheet = cut < 0 ? undefined : range.slice(0, cut).replace(/^'(.*)'$/s, "$1").replaceAll("''", "'"), cells = range.slice(cut + 1), m = /^\$?([A-Z]{1,3})?\$?(\d+)?(?::\$?([A-Z]{1,3})?\$?(\d+)?)?$/i.exec(cells);
  if (!m || (!m[1] && !m[2])) { if (cut < 0) return { sheet: range.replace(/^'(.*)'$/s, "$1"), top: 0, left: 0, bottom: Infinity, right: Infinity }; throw new NoRange(`Unable to parse range: ${range}`); }
  const one = !cells.includes(":"), left = m[1] ? column(m[1]) : 0, top = m[2] ? Number(m[2]) - 1 : 0;
  return { sheet, top, left, bottom: one ? top : m[4] ? Number(m[4]) - 1 : Infinity, right: one ? left : m[3] ? column(m[3]) : Infinity };
}
const named = (sheet: string, top: number, left: number, rows: number, cols: number) => `${/^\w+$/.test(sheet) ? sheet : `'${sheet.replaceAll("'", "''")}'`}!${letters(left)}${top + 1}${rows * cols > 1 ? `:${letters(left + Math.max(1, cols) - 1)}${top + Math.max(1, rows)}` : ""}`;
const turned = (rows: Row[]): Row[] => Array.from({ length: Math.max(0, ...rows.map((r) => r.length)) }, (_, c) => rows.map((r) => r[c] ?? ""));
const full = (r: Row) => { let n = r.length; while (n && (r[n - 1] === undefined || r[n - 1] === null || r[n - 1] === "")) n--; return r.slice(0, n); };
const trimmed = (rows: Row[]) => { const all = rows.map(full); while (all.length && !all.at(-1)!.length) all.pop(); return all; };

/** The answer to a call on ranges. `sheets`: what there is, changed in place; `add` puts one there. Undefined: no such call. */
export function cells(op: Operation, placed: Placed, sheets: Sheet[], add: (data: Record<string, unknown>) => void): { value: Record<string, unknown>; touched?: string } | undefined {
  const way = /\/values(?:\/\{range\})?(?::(\w+))?$/.exec(op.call.path); if (!way) return undefined;
  const id = String(placed.path.spreadsheetId ?? ""), body = isObject(placed.body) ? placed.body : {}, does = way[1] ?? (op.call.method === "GET" ? "get" : "update"), given = placed.query;
  const mine = sheets.filter((s) => { const of = s.data.spreadsheetId ?? s.within.spreadsheet; return of === undefined || of === id; });
  const of = (s: Sheet) => windowOf(String(s.data.range ?? "Sheet1")), names = [...new Set(mine.map((s) => of(s).sheet ?? "Sheet1"))];
  const pick = (range: string) => {
    let w = windowOf(range); if (names.length && w.sheet !== undefined && !names.includes(w.sheet) && !range.includes("!")) w = { ...w, sheet: undefined };
    const sheet = w.sheet ?? names[0] ?? "Sheet1"; if (names.length && !names.includes(sheet)) throw new NoRange(`Unable to parse range: ${range}`);
    return { ...w, sheet };
  };
  const grid = (sheet: string): Row[] => { const out: Row[] = []; for (const s of mine) { const w = of(s); if ((w.sheet ?? "Sheet1") !== sheet) continue; ((Array.isArray(s.data.values) ? s.data.values : []) as Row[]).forEach((r, y) => (Array.isArray(r) ? r : [r]).forEach((v, x) => { (out[w.top + y] ??= [])[w.left + x] = v; })); } return Array.from(out, (r) => Array.from(r ?? [], (v) => v ?? "")); };
  const keep = (sheet: string, rows: Row[]) => {
    const all = trimmed(rows), range = named(sheet, 0, 0, all.length, Math.max(1, ...all.map((r) => r.length))), at = mine.filter((s) => (of(s).sheet ?? "Sheet1") === sheet), data = { range, majorDimension: "ROWS", values: all };
    if (at[0]) Object.assign(at[0].data, data); else { const made = { spreadsheetId: id, ...data }; add(made); mine.push({ data: made, within: {} }); names.push(sheet); }
    for (const s of at.slice(1)) sheets.splice(sheets.indexOf(s), 1);
  };
  const read = (range: string, by: unknown) => {
    const w = pick(range), rows = trimmed(grid(w.sheet).slice(w.top, w.bottom + 1).map((r) => r.slice(w.left, w.right + 1))), cols = Math.max(0, ...rows.map((r) => r.length)), how = by === "COLUMNS" ? "COLUMNS" : "ROWS";
    return { range: named(w.sheet, w.top, w.left, Number.isFinite(w.bottom) ? w.bottom - w.top + 1 : Math.max(1, rows.length), Number.isFinite(w.right) ? w.right - w.left + 1 : Math.max(1, cols)), majorDimension: how, ...(rows.length ? { values: how === "COLUMNS" ? turned(rows) : rows } : {}) };
  };
  const write = (sheet: string, top: number, left: number, given: unknown, by: unknown) => {
    const rows = (Array.isArray(given) ? given : []) as Row[]; if (rows.some((r) => !Array.isArray(r))) throw new NoRange("Invalid value at 'data.values': each row is a list");
    const put = by === "COLUMNS" ? turned(rows) : rows, all = grid(sheet);
    put.forEach((r, y) => r.forEach((v, x) => { while (all.length <= top + y) all.push([]); const row = all[top + y]!; while (row.length <= left + x) row.push(""); if (v !== null && v !== undefined) row[left + x] = v; }));
    keep(sheet, all);
    const cols = Math.max(0, ...put.map((r) => r.length));
    return { spreadsheetId: id, updatedRange: named(sheet, top, left, put.length, cols), updatedRows: put.length, updatedColumns: cols, updatedCells: put.reduce((n, r) => n + r.length, 0) };
  };
  const clear = (range: string) => { const w = pick(range), all = grid(w.sheet), was = read(range, "ROWS").range; keep(w.sheet, all.map((r, y) => (y < w.top || y > w.bottom ? r : r.map((v, x) => (x < w.left || x > w.right ? v : ""))))); return was; };
  const many = (v: unknown) => (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(String), range = String(placed.path.range ?? "");
  switch (does) {
    case "get": return { value: read(range, given.majorDimension) };
    case "batchGet": return { value: { spreadsheetId: id, valueRanges: many(given.ranges).map((r) => read(r, given.majorDimension)) } };
    case "update": { const w = pick(range); return { value: write(w.sheet, w.top, w.left, body.values, body.majorDimension), touched: range }; }
    case "batchUpdate": { const done = (Array.isArray(body.data) ? body.data : []).filter(isObject).map((d) => { const w = pick(String(d.range)); return write(w.sheet, w.top, w.left, d.values, d.majorDimension); }), sum = (k: "updatedRows" | "updatedColumns" | "updatedCells") => done.reduce((n, d) => n + d[k], 0); return { value: { spreadsheetId: id, totalUpdatedRows: sum("updatedRows"), totalUpdatedColumns: sum("updatedColumns"), totalUpdatedCells: sum("updatedCells"), totalUpdatedSheets: new Set(done.map((d) => windowOf(d.updatedRange).sheet)).size, responses: done }, touched: done.map((d) => d.updatedRange).join(", ") }; }
    case "append": {
      // After the last row of the table that stands in the range.
      const w = pick(range), all = grid(w.sheet), last = trimmed(all.map((r) => r.slice(w.left))).length, had = last > w.top, u = write(w.sheet, Math.max(last, w.top), w.left, body.values, body.majorDimension);
      return { value: { spreadsheetId: id, ...(had ? { tableRange: named(w.sheet, w.top, w.left, last - w.top, Math.max(1, ...all.map((r) => r.length - w.left))) } : {}), updates: u }, touched: u.updatedRange };
    }
    case "clear": return { value: { spreadsheetId: id, clearedRange: clear(range) }, touched: range };
    case "batchClear": return { value: { spreadsheetId: id, clearedRanges: many(body.ranges).map(clear) }, touched: many(body.ranges).join(", ") };
    default: return undefined;
  }
}
