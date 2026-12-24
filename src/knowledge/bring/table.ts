// A list that is looked up: every row kept as it is, with the columns that pick it out.
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { decode, read, Unreadable } from "../read/index.ts";
import { csvRows, sheetsOf, tablesIn } from "../read/sheet.ts";
import type { Readers } from "../readers.ts";
import type { KeptTable } from "../store/types.ts";
import type { Against, From } from "../types.ts";
import { fold } from "../words.ts";
import { dayInName } from "./folder.ts";

const plain = (s: string) => fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export async function table(from: Extract<From, { from: "table" }>, root: string, readers: Readers): Promise<{ table: KeptTable; bytes: number; twice: Against[] }> {
  const file = join(root, from.path), data = new Uint8Array(await readFile(file).catch(() => { throw new Error(`The file ${from.path} is not there`); }));
  let head: string[] | undefined, rows: string[][] = [], lines: number[] = [], changed: string | undefined, caption: string | undefined;
  const fits = (h: string[]) => from.key.every((k) => h.some((x) => plain(x) === plain(k)));
  const seen: string[][] = [];
  if (/\.xlsx$/i.test(from.path)) {
    const book = sheetsOf(data);
    changed = book.changed;
    if (from.sheet && !book.sheets.some((s) => s.name === from.sheet)) throw new Error(`${from.path} has no sheet "${from.sheet}" that is shown. It has: ${book.sheets.map((s) => s.name).join(", ")}`);
    for (const s of book.sheets) for (const t of !from.sheet || s.name === from.sheet ? tablesIn(s) : []) { if (t.head.length) seen.push(t.head); if (!head && fits(t.head)) { head = t.head; rows = t.rows; lines = t.lines; caption = t.caption; } }
  } else if (/\.(csv|tsv)$/i.test(from.path)) {
    const c = csvRows(decode(data));
    if (c.rows[0]) { seen.push(c.rows[0]); if (fits(c.rows[0])) { head = c.rows[0]; rows = c.rows.slice(1); lines = c.lines.slice(1); } }
  } else {
    const doc = await read(data, from.path);
    changed = doc.changed;
    for (const b of doc.blocks) if (b.is === "table") { seen.push(b.head); if (!head && fits(b.head)) { head = b.head; rows = b.rows; lines = b.rows.map((_, i) => (b.line ?? 0) + 2 + i); caption = b.caption; } }
  }
  if (!head) throw new Unreadable(seen.length ? `no table in ${from.path} has the columns ${from.key.join(", ")}. It has: ${seen.slice(0, 3).map((h) => h.filter(Boolean).join(", ")).join("; or ")}` : `there is no table in ${from.path}`);
  const s = await stat(file), title = from.title ?? caption ?? from.path.split("/").at(-1)!.replace(/\.[a-z]+$/i, "").replace(/[-_]+/g, " ");
  // The same key twice with other values: nobody can say which row counts.
  const at = from.key.map((k) => head!.findIndex((h) => plain(h) === plain(k))), first = new Map<string, number>(), twice: Against[] = [];
  rows.forEach((r, i) => {
    const k = at.map((c) => plain(r[c] ?? "")).join("\n"), was = first.get(k);
    if (was === undefined) first.set(k, i);
    else if (rows[was]!.some((v, c) => (v ?? "") !== (r[c] ?? ""))) { const c = rows[was]!.findIndex((v, n) => (v ?? "") !== (r[n] ?? "")); twice.push({ a: `${from.id}#row-${lines[was]}`, b: `${from.id}#row-${lines[i]}`, about: at.map((n) => `${head![n]} ${r[n]}`).join(", "), says: [`${head![c]}: ${rows[was]![c]}`, `${head![c]}: ${r[c]}`] }); }
  });
  return { bytes: data.length, twice, table: { source: from.id, title, ...(from.about ? { about: from.about } : {}), key: from.key, head, rows, lines, readers, path: from.path, changed: changed ?? dayInName(from.path) ?? new Date(s.mtimeMs).toISOString().slice(0, 10) } };
}
