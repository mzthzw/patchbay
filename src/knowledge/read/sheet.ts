// Excel (.xlsx) and CSV: every sheet as tables, with dates, percentages and money written as the sheet shows them.
// Hidden sheets, rows and columns are left out and said so: they are often what somebody did not mean to share.
import { dayOf, line, Unreadable, type Block, type Doc } from "./types.ts";
import { path } from "./slides.ts";
import { kid, kids, words, xml, type Tag } from "./xml.ts";
import { Zip } from "./zip.ts";

export interface Sheet { name: string; rows: string[][]; /** The row each came from, counted from 1. */ lines: number[] }

const column = (ref: string) => { let n = 0; for (const c of ref) { const v = c.charCodeAt(0) - 64; if (v < 1 || v > 26) break; n = n * 26 + v; } return n - 1; };
const letters = (n: number) => { let s = ""; for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };

const BUILT_IN: Record<number, string> = { 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 14: "yyyy-mm-dd", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm", 19: "h:mm:ss", 20: "h:mm", 21: "h:mm:ss", 22: "yyyy-mm-dd h:mm", 37: "#,##0", 38: "#,##0", 39: "#,##0.00", 40: "#,##0.00", 45: "mm:ss", 46: "h:mm:ss", 47: "mm:ss" };

interface Look { day: boolean; time: boolean; month: boolean; date: boolean; percent: boolean; money: string; number?: Intl.NumberFormat }
const looks = new Map<string, Look>();
function lookOf(f: string): Look {
  let l = looks.get(f);
  if (l) return l;
  const bare = f.replace(/"[^"]*"|\\.|\[[^\]]*\]|_./g, "");
  const money = /\[\$([^\]-]+)/.exec(f)?.[1] ?? /"?([£$€¥]|\b(?:GBP|EUR|USD)\b)"?/.exec(f.replace(/\[[^\]]*\]/g, ""))?.[1] ?? "";
  l = {
    date: /[ymdhs]/i.test(bare) && !/[#0]/.test(bare.replace(/s\.0+/i, "")), day: /[yd]/i.test(bare), time: /h/i.test(bare), month: !/d/i.test(bare) && /m/i.test(bare), percent: /%/.test(bare), money: /^[A-Z]{3}$/.test(money) ? `${money} ` : money,
    ...(/[0#]/.test(bare) && !/e\+/i.test(bare) ? { number: new Intl.NumberFormat("en-GB", { minimumFractionDigits: Math.min(20, /\.(0+)/.exec(bare)?.[1]!.length ?? 0), maximumFractionDigits: Math.min(20, /\.([0#?]+)/.exec(bare)?.[1]!.length ?? 0), useGrouping: /,/.test(bare) }) } : {}),
  };
  if (looks.size > 5000) looks.clear();
  looks.set(f, l);
  return l;
}
/** A number as its format shows it, without repeating what Excel can do beyond that. */
export function shownAs(value: number, format: string | undefined, from1904 = false): string {
  if (!format) return String(Number(value.toPrecision(15)));
  const sides = format.split(";"), l = lookOf(value < 0 && sides.length > 1 ? sides[1]! : sides[0]!);
  if (l.date) {
    const at = new Date(Math.round((value + (from1904 ? 1462 : 0) - 25569) * 86400) * 1000);
    if (Number.isNaN(+at)) return String(value);
    const iso = at.toISOString(), day = iso.slice(0, 10), time = iso.slice(11, 16);
    if (l.month && !l.time) return day.slice(0, 7);
    return l.day && l.time ? `${day} ${time}` : l.time ? time : day;
  }
  const n = l.percent ? value * 100 : value;
  return `${value < 0 ? "-" : ""}${l.money}${l.number ? l.number.format(Math.abs(n)) : String(Math.abs(Number(n.toPrecision(15))))}${l.percent ? "%" : ""}`;
}

/** Every sheet that is shown, as text. */
export function sheetsOf(data: Uint8Array): { sheets: Sheet[]; left: { what: string; why: string }[]; title?: string; changed?: string } {
  const zip = new Zip(data), book = kid(xml(zip.text("xl/workbook.xml") ?? ""), "workbook");
  if (!book) throw new Unreadable("the file is damaged: there is no workbook in it");
  const rels = new Map(kids(kid(xml(zip.text("xl/_rels/workbook.xml.rels") ?? ""), "Relationships"), "Relationship").map((r) => [r.at.Id!, path("xl/workbook.xml", r.at.Target ?? "")]));
  const said = kids(kid(xml(zip.text("xl/sharedStrings.xml") ?? ""), "sst"), "si").map(rich);
  const look = kid(xml(zip.text("xl/styles.xml") ?? ""), "styleSheet");
  const own = new Map(kids(kid(look, "numFmts"), "numFmt").map((f) => [+f.at.numFmtId!, f.at.formatCode ?? ""]));
  const formats = kids(kid(look, "cellXfs"), "xf").map((x) => own.get(+(x.at.numFmtId ?? 0)) ?? BUILT_IN[+(x.at.numFmtId ?? 0)]);
  const old = ["1", "true"].includes(kid(book, "workbookPr")?.at.date1904 ?? "");
  const sheets: Sheet[] = [], left: { what: string; why: string }[] = [];
  for (const s of kids(kid(book, "sheets"), "sheet")) {
    const name = s.at.name ?? "Sheet";
    if (s.at.state && s.at.state !== "visible") { left.push({ what: `sheet "${name}"`, why: "it is hidden in the workbook" }); continue; }
    const sheet = kid(xml(zip.text(rels.get(s.at["r:id"] ?? "") ?? "") ?? ""), "worksheet");
    if (!sheet) continue;
    const gone = new Set<number>();
    for (const c of kids(kid(sheet, "cols"), "col")) if (c.at.hidden === "1" || c.at.hidden === "true") for (let i = +c.at.min!; i <= Math.min(+c.at.max!, 16384); i++) gone.add(i - 1);
    const rows: string[][] = [], lines: number[] = [];
    let hiddenRows = 0; const hiddenColumns = new Set<number>();
    for (const r of kids(kid(sheet, "sheetData"), "row")) {
      const row: string[] = [];
      let next = 0;
      for (const c of kids(r, "c")) {
        const at = c.at.r ? column(c.at.r) : next;
        next = at + 1;
        const v = words(kid(c, "v")), t = c.at.t;
        const text = t === "s" ? said[+v] ?? "" : t === "inlineStr" ? rich(kid(c, "is")) : t === "b" ? (v === "1" ? "yes" : "no") : t === "e" ? "" : t === "str" || t === "d" ? v : v === "" ? "" : shownAs(+v, formats[+(c.at.s ?? 0)], old);
        if (!text) continue;
        if (gone.has(at)) { hiddenColumns.add(at); continue; }
        row[at] = text.trim();
      }
      if (r.at.hidden === "1" || r.at.hidden === "true") { if (row.length) hiddenRows++; continue; }
      rows.push(Array.from(row, (x) => x ?? "")); lines.push(+(r.at.r ?? lines.length + 1));
    }
    if (hiddenColumns.size) left.push({ what: `sheet "${name}", ${hiddenColumns.size === 1 ? "column" : "columns"} ${[...hiddenColumns].sort((a, b) => a - b).map(letters).join(", ")}`, why: "hidden in the workbook" });
    if (hiddenRows) left.push({ what: `sheet "${name}", ${hiddenRows} ${hiddenRows === 1 ? "row" : "rows"}`, why: "hidden or filtered out in the workbook" });
    // A cell that runs over several rows is said in each.
    for (const m of kids(kid(sheet, "mergeCells"), "mergeCell")) {
      const [a, b] = (m.at.ref ?? "").split(":");
      if (!a || !b || column(a) !== column(b)) continue;
      const top = +a.replace(/\D/g, ""), end = +b.replace(/\D/g, ""), c = column(a), value = rows[lines.indexOf(top)]?.[c];
      if (value && end - top < 1000) lines.forEach((l, i) => { if (l > top && l <= end && !rows[i]![c]) { while (rows[i]!.length < c) rows[i]!.push(""); rows[i]![c] = value; } });
    }
    sheets.push({ name, rows, lines });
  }
  const core = kid(xml(zip.text("docProps/core.xml") ?? ""), "cp:coreProperties"), title = line(words(kid(core, "dc:title"))), changed = dayOf(words(kid(core, "dcterms:modified")));
  return { sheets, left, ...(title ? { title } : {}), ...(changed ? { changed } : {}) };
}
/** Text with several looks in it, without the reading aids some languages carry. */
const rich = (t: Tag | undefined): string => (t ? kids(t).map((k) => (k.name === "t" ? words(k) : k.name === "r" ? words(kid(k, "t")) : "")).join("") : "");

/** The tables of a sheet. A line of one cell above a table is what it is called; an empty row ends it. */
export function tablesIn(sheet: Sheet): { caption?: string; head: string[]; rows: string[][]; lines: number[]; line: number }[] {
  const out: ReturnType<typeof tablesIn> = [];
  let block: { row: string[]; line: number }[] = [], notes: string[] = [];
  const end = () => {
    const wide = Math.max(0, ...block.map((b) => b.row.filter(Boolean).length));
    // Titles and notes come first: rows much narrower than the table under them.
    while (block.length && block[0]!.row.filter(Boolean).length === 1 && wide > 1) notes.push(block.shift()!.row.find(Boolean)!);
    if (!block.length) return;
    if (wide <= 1) { notes.push(...block.map((b) => b.row.find(Boolean)!)); block = []; return; }
    const first = Math.min(...block.map((b) => b.row.findIndex(Boolean)));
    const last = Math.max(...block.map((b) => b.row.findLastIndex(Boolean)));
    const cut = block.map((b) => Array.from({ length: last - first + 1 }, (_, i) => b.row[first + i] ?? ""));
    out.push({ ...(notes.length ? { caption: notes.join(". ") } : {}), head: cut[0]!, rows: cut.slice(1), lines: block.slice(1).map((b) => b.line), line: block[0]!.line });
    notes = []; block = [];
  };
  sheet.rows.forEach((row, i) => {
    if (i && sheet.lines[i]! - sheet.lines[i - 1]! > 1) end();
    if (row.some(Boolean)) block.push({ row, line: sheet.lines[i]! }); else end();
  });
  end();
  if (notes.length) out.push({ caption: notes.join(". "), head: [], rows: [], lines: [], line: 1 });
  return out;
}

export function readSheet(data: Uint8Array): Doc {
  const { sheets, left, title, changed } = sheetsOf(data), blocks: Block[] = [];
  sheets.forEach((s, i) => {
    const tables = tablesIn(s);
    if (!tables.length) { left.push({ what: `sheet "${s.name}"`, why: "it is empty" }); return; }
    if (sheets.length > 1 || !/^sheet ?\d*$/i.test(s.name)) blocks.push({ is: "head", level: 1, text: s.name, page: i + 1 });
    for (const t of tables) {
      if (t.caption && !t.head.length) blocks.push({ is: "text", text: t.caption, page: i + 1 });
      else blocks.push({ is: "table", head: t.head, rows: t.rows, ...(t.caption ? { caption: t.caption } : {}), page: i + 1, line: t.line });
    }
  });
  return { ...(title ? { title } : {}), blocks, ...(changed ? { changed } : {}), pages: sheets.length, ...(left.length ? { left } : {}) };
}

/** CSV as rows. The mark between cells is found from the first lines; quotes, and new lines inside them, are kept to. */
export function csvRows(text: string): { rows: string[][]; lines: number[] } {
  const start = text.slice(0, 20_000), outside = start.replace(/"(?:[^"]|"")*"/g, "");
  const mark = [",", ";", "\t", "|"].map((c) => ({ c, n: outside.split(/\r?\n/).slice(0, 10).map((l) => l.split(c).length - 1) })).sort((a, b) => score(b.n) - score(a.n))[0]!.c;
  const rows: string[][] = [], lines: number[] = [];
  let row: string[] = [], cell = "", quoted = false, at = 1, began = 1;
  const end = () => { row.push(cell.trim()); cell = ""; if (row.some(Boolean)) { rows.push(row); lines.push(began); } row = []; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\n") at++;
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === mark) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { end(); began = at; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) end();
  return { rows, lines };
}
const score = (n: number[]) => { const some = n.filter((x) => x > 0); return some.length ? Math.min(...some) * some.length : 0; };

export function readCsv(text: string): Doc {
  const { rows, lines } = csvRows(text);
  if (!rows.length) throw new Unreadable("it is empty");
  return { blocks: rows.length > 1 && rows[0]!.length > 1 ? [{ is: "table", head: rows[0]!, rows: rows.slice(1), line: lines[0]! }] : [{ is: "text", text: rows.map((r) => r.join("  ")).join("\n") }] };
}
