// PDF. The file holds letters at places on a page and nothing more, so lines, headings, lists and tables are worked out from
// where the letters stand and how large they are. A page that is a picture of text is named, never passed over.
import { dayOf, line, Unreadable, type Block, type Doc } from "./types.ts";

interface Bit { x: number; to: number; y: number; size: number; font: string; text: string }
interface Row { y: number; size: number; x: number; to: number; bits: Bit[]; page: number; text: string; font: string }
/** Lines drawn on a page: across at a height, and down at a place. */
interface Rules { across: [y: number, from: number, to: number][]; down: [x: number, from: number, to: number][] }
interface Page { rows: Row[]; high: number; wide: number; rules?: Rules }

export async function readPdf(data: Uint8Array): Promise<Doc> {
  const { getDocumentProxy, getResolvedPDFJS } = await import("unpdf");
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try { pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 }); }
  catch (e) {
    const why = `${(e as Error).name} ${(e as Error).message}`;
    throw new Unreadable(/password/i.test(why) ? "it needs a password" : `the file is damaged: ${line((e as Error).message).slice(0, 120)}`);
  }
  try {
    const left: NonNullable<Doc["left"]> = [], pages: Page[] = [], bare: number[] = [], garbled: number[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      let content, view: number[], page;
      try { page = await pdf.getPage(n); view = page.view; content = await page.getTextContent(); }
      catch (e) { left.push({ what: `page ${n}`, why: `it cannot be read: ${line((e as Error).message).slice(0, 100)}` }); pages.push({ rows: [], high: 0, wide: 0 }); continue; }
      const bits: Bit[] = [];
      for (const i of content.items) {
        if (!("str" in i) || !i.str) continue;
        const [a, b, , d, x, y] = i.transform as number[];
        // Text set at an angle is a watermark or a label in a drawing.
        if (Math.abs(b!) > Math.abs(a!) * 0.2) continue;
        const size = Math.abs(d!) || i.height;
        if (!i.str.trim()) { const last = bits.at(-1); if (last && Math.abs(last.y - y!) < 1 && x! - last.to < size && !last.text.endsWith(" ")) { last.text += " "; } continue; }
        bits.push({ x: x!, to: x! + i.width, y: y!, size, font: i.fontName, text: i.str });
      }
      const rows = rowsOf(bits, n);
      const all = rows.map((r) => r.text).join("");
      if (all.replace(/\s/g, "").length < 8) bare.push(n);
      else if ((all.match(/[\ufffd\ue000-\uf8ff]/g)?.length ?? 0) > all.length * 0.2) { garbled.push(n); rows.length = 0; }
      // Parts that stand beside one another may be a table, and then the lines drawn round them say which cell is which.
      const beside = rows.filter((r, i) => i && Math.abs(r.y - rows[i - 1]!.y) < r.size * 0.4).length;
      const rules = beside > 2 ? await rulesOn(page, (await getResolvedPDFJS()).OPS).catch(() => undefined) : undefined;
      page.cleanup();
      pages.push({ rows, high: view[3]! - view[1]!, wide: view[2]! - view[0]!, ...(rules ? { rules } : {}) });
    }
    if (bare.length) left.push({ what: ranges(bare), why: bare.length === pdf.numPages ? "there is no text in the file, only pictures of pages: run text recognition over it first" : "there is no text there, only a picture or nothing at all" });
    if (garbled.length) left.push({ what: ranges(garbled), why: "the letters are drawn with a font that does not say which letters they are" });
    if (bare.length === pdf.numPages) throw new Unreadable(left[0]!.why);

    dropRunning(pages);
    const { blocks, title: top } = blocksOf(pages);
    const meta = await pdf.getMetadata().catch(() => undefined), info = (meta?.info ?? {}) as Record<string, unknown>;
    const named = typeof info.Title === "string" ? line(info.Title) : "";
    const title = top ?? (named && !/^(microsoft|untitled|document ?\d*$|\(anonymous\))|\.(docx?|pdf|xlsx?|indd|pages)$/i.test(named) ? named : undefined);
    const changed = dayOf(info.ModDate) ?? dayOf(info.CreationDate);
    return { ...(title ? { title } : {}), blocks, ...(changed ? { changed } : {}), pages: pdf.numPages, ...(left.length ? { left } : {}) };
  } finally { await pdf.loadingTask.destroy(); }
}

/** The lines on a page, from what the file says to draw. Thin boxes are lines too, and so are the edges of shaded rows. */
async function rulesOn(page: { getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }> }, ops: Record<string, number>): Promise<Rules> {
  const { fnArray, argsArray } = await page.getOperatorList(), out: Rules = { across: [], down: [] };
  let m = [1, 0, 0, 1, 0, 0];
  const kept: number[][] = [], fills = new Set([ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke]), ends = ops.endPath;
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    if (Math.abs(y1 - y2) < 2.6 && Math.abs(x1 - x2) > 8) out.across.push([(y1 + y2) / 2, Math.min(x1, x2), Math.max(x1, x2)]);
    else if (Math.abs(x1 - x2) < 2.6 && Math.abs(y1 - y2) > 5) out.down.push([(x1 + x2) / 2, Math.min(y1, y2), Math.max(y1, y2)]);
  };
  for (let i = 0; i < fnArray.length; i++) {
    const op = fnArray[i], args = argsArray[i] as unknown[];
    if (op === ops.save) kept.push(m);
    else if (op === ops.restore) m = kept.pop() ?? m;
    else if (op === ops.transform) { const [a, b, c, d, e, f] = args as number[]; m = [m[0]! * a! + m[2]! * b!, m[1]! * a! + m[3]! * b!, m[0]! * c! + m[2]! * d!, m[1]! * c! + m[3]! * d!, m[0]! * e! + m[2]! * f! + m[4]!, m[1]! * e! + m[3]! * f! + m[5]!]; }
    else if (op === ops.constructPath) {
      const [how, [path]] = args as [number, [ArrayLike<number> | null]];
      if (!path || how === ends) continue;
      const at = (x: number, y: number): [number, number] => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!];
      let shape: [number, number][] = [];
      const done = () => {
        if (shape.length < 2) { shape = []; return; }
        const xs = shape.map((p) => p[0]), ys = shape.map((p) => p[1]), x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys);
        if (x2 - x1 < 2.6 || y2 - y1 < 2.6) line(x1, y1, x2, y2);
        else if (fills.has(how) && how === (ops.fill ?? how) && shape.length <= 5) { if (y2 - y1 < 220 && x2 - x1 > 20) { line(x1, y1, x2, y1); line(x1, y2, x2, y2); line(x1, y1, x1, y2); line(x2, y1, x2, y2); } }
        else shape.forEach((p, n) => { if (n) line(...shape[n - 1]!, ...p); });
        shape = [];
      };
      for (let j = 0; j < path.length; ) {
        const step = path[j++]!;
        if (step === 0) { done(); shape = [at(path[j]!, path[j + 1]!)]; j += 2; }
        else if (step === 1) { shape.push(at(path[j]!, path[j + 1]!)); j += 2; }
        else if (step === 2) { shape = []; j += 6; }
        else if (step === 3) { shape = []; j += 4; }
        else if (step === 4) { if (shape.length) shape.push(shape[0]!); }
        else break;
      }
      done();
    }
  }
  return out;
}

function ranges(n: number[]): string {
  const out: string[] = [];
  for (let i = 0; i < n.length; ) { let j = i; while (n[j + 1] === n[j]! + 1) j++; out.push(i === j ? `${n[i]}` : `${n[i]}-${n[j]}`); i = j + 1; }
  return `${n.length === 1 ? "page" : "pages"} ${out.join(", ")}`;
}

/** Letters that follow one another on one line, with a gap no wider than a word space, as one piece. */
function rowsOf(bits: Bit[], page: number): Row[] {
  const out: Row[] = [];
  let row: Bit[] = [];
  const end = () => { if (row.length) out.push(asRow(row, page)); row = []; };
  for (const b of bits) {
    const last = row.at(-1);
    if (last) {
      const near = Math.abs(b.y - last.y) < Math.max(b.size, last.size) * 0.45, gap = b.x - last.to;
      if (near && gap > -last.size * 0.6 && gap < last.size * 1.1) {
        if (gap > last.size * 0.16 && !last.text.endsWith(" ") && !b.text.startsWith(" ")) b.text = ` ${b.text}`;
        row.push(b);
        continue;
      }
      end();
    }
    row.push(b);
  }
  end();
  return out.filter((r) => r.text);
}
function asRow(bits: Bit[], page: number): Row {
  const main = most(bits.map((b) => [b.size, b.text.length] as const))!, font = most(bits.map((b) => [b.font, b.text.trim().length] as const))!;
  // A small raised figure is a note mark, not part of the number before it.
  const text = bits.map((b, i) => (i && b.size < main * 0.8 && /^\s*\d{1,2}\s*$/.test(b.text) && b.y > bits[0]!.y + 1 ? "" : b.text)).join("");
  return { y: bits.find((b) => b.size === main)?.y ?? bits[0]!.y, size: main, x: bits[0]!.x, to: Math.max(...bits.map((b) => b.to)), bits, page, text: line(text), font };
}
function most<T>(list: (readonly [T, number])[]): T | undefined {
  const n = new Map<T, number>();
  for (const [k, w] of list) n.set(k, (n.get(k) ?? 0) + w);
  let best: T | undefined, top = -1;
  for (const [k, w] of n) if (w > top) { top = w; best = k; }
  return best;
}

/** Takes away what is printed at the same height on most pages: running heads, feet and page numbers. */
function dropRunning(pages: { rows: Row[]; high: number }[]) {
  const seen = new Map<string, Set<number>>();
  const key = (r: Row) => `${Math.round(r.y / 3)}|${r.text.replace(/\d+/g, "#").toLowerCase()}`;
  const edge = (r: Row, high: number) => r.y > high * 0.88 || r.y < high * 0.12;
  pages.forEach((p, i) => { for (const r of p.rows) if (edge(r, p.high)) { const k = key(r); (seen.get(k) ?? seen.set(k, new Set()).get(k)!).add(i); } });
  for (const p of pages) p.rows = p.rows.filter((r) => !(edge(r, p.high) && ((seen.get(key(r))!.size >= Math.max(2, Math.min(pages.length * 0.4, 5))) || (/^(?:page )?\d{1,4}(?: (?:of|\/) \d+)?$/i.test(r.text) && pages.length > 1))));
}

const BULLET = /^[•‣▪●○◦■□✓–\uf0b7\uf0a7·*-]\s*(?=\S)/;
const NUMBERED = /^(?:\(?(?:\d+(?:\.\d+)*|[a-z]|[ivx]+)[.)]|\d+(?:\.\d+)+)\s+\S/i;

function blocksOf(pages: Page[]): { blocks: Block[]; title?: string } {
  const all = pages.flatMap((p) => p.rows);
  const body = most(all.map((r) => [Math.round(r.size * 2) / 2, r.text.length] as const)) ?? 10;
  const font = most(all.filter((r) => Math.abs(r.size - body) < 0.6).map((r) => [r.font, r.text.length] as const));
  const large = [...new Set(all.filter((r) => r.size > body * 1.1 && r.text.length < 200).map((r) => Math.round(r.size)))].sort((a, b) => b - a);
  // A short line wholly in another face, more than once in the file, is a heading of the lowest kind.
  const faces = new Map<string, number>();
  for (const r of all) if (r.font !== font && r.size >= body * 0.95 && r.text.length < 90 && /^[\p{Lu}\d]/u.test(r.text) && !/[.:;,]$/.test(r.text)) faces.set(r.font, (faces.get(r.font) ?? 0) + 1);

  // Words the file itself writes with a hyphen keep it when a line ends there.
  const hyphens = new Set(all.flatMap((r) => r.text.toLowerCase().match(/\p{L}+-\p{L}+/gu) ?? []));
  const blocks: Block[] = [];
  let para: { rows: Row[]; list: boolean } | undefined;
  const flush = () => {
    if (!para) return;
    let text = "";
    for (const r of para.rows) {
      const item = BULLET.test(r.text) ? `- ${r.text.replace(BULLET, "")}` : r.text;
      if (!text) text = item;
      else if (BULLET.test(r.text) || (para.list && NUMBERED.test(r.text))) text += `\n${item}`;
      else if (/\p{L}-$/u.test(text) && /^\p{Ll}/u.test(r.text)) text = (hyphens.has(`${/\p{L}+-$/u.exec(text)![0]}${/^\p{L}+/u.exec(r.text)![0]}`.toLowerCase()) ? text : text.slice(0, -1)) + r.text;
      else text += ` ${r.text}`;
    }
    const was = blocks.at(-1);
    blocks.push({ is: "text", text, page: para.rows[0]!.page });
    // A paragraph that runs over the page is one paragraph.
    if (was?.is === "text" && was.page !== para.rows[0]!.page && !/[.!?:;]["')\]]?$/.test(was.text) && /^\p{Ll}/u.test(text)) { was.text += ` ${text}`; blocks.pop(); }
    para = undefined;
  };
  for (const p of pages) {
    const drawn = p.rules ? drawnOn(p.rows, p.rules) : [], held = new Set(drawn.flatMap((t) => [...t.rows]));
    const tables: { rows: Set<Row>; cells: string[][]; done?: boolean }[] = [...drawn, ...tablesOn(p.rows.filter((r) => !held.has(r)), body, p.wide)];
    let last: Row | undefined;
    for (let i = 0; i < p.rows.length; i++) {
      const r = p.rows[i]!;
      const table = tables.find((t) => t.rows.has(r));
      if (table) {
        flush();
        if (!table.done) {
          table.done = true;
          const was = blocks.at(-1);
          // The rest of a table that began on the page before.
          const same = was?.is === "table" && was.page === r.page - 1 && table.cells[0]!.length === was.head.length;
          if (same && was.is === "table") was.rows.push(...(table.cells[0]!.join("|") === was.head.join("|") ? table.cells.slice(1) : table.cells));
          else blocks.push({ is: "table", head: table.cells[0]!, rows: table.cells.slice(1), page: r.page });
        }
        last = undefined;
        continue;
      }
      const size = Math.round(r.size), big = large.indexOf(size);
      const above = last ? last.y - r.y : 99;
      const next = p.rows[i + 1];
      const face = big < 0 && r.font !== font && (faces.get(r.font) ?? 0) > 1 && r.text.length < 90 && /^[\p{Lu}\d]/u.test(r.text) && !/[.:;,]$/.test(r.text) && r.size >= body * 0.95 && (above > r.size * 1.45 || above < 0 || !last || last.size > r.size * 1.1) && (!next || next.font !== r.font || next.y < r.y - r.size * 1.5);
      if ((big >= 0 && r.text.length < 200) || face) {
        flush();
        const level = face ? Math.min(large.length, 4) + 1 : Math.min(big, 4) + 1, was = blocks.at(-1);
        if (was?.is === "head" && was.level === level && last && above > 0 && above < r.size * 1.6 && was.page === r.page && !NUMBERED.test(r.text)) was.text = `${was.text} ${r.text}`;
        else blocks.push({ is: "head", level, text: r.text, page: r.page });
        last = r;
        continue;
      }
      const item = BULLET.test(r.text) || NUMBERED.test(r.text);
      // The mark of a list may stand by itself, with its words a little to the right.
      if (/^(?:[•‣▪●○◦■\uf0b7\uf0a7·–-]|\(?(?:\d+|[a-z])[.)]|\d+(?:\.\d+)+)$/.test(r.text) && next && Math.abs(next.y - r.y) < r.size * 0.5 && next.x > r.x) { next.text = `${r.text} ${next.text}`; next.x = r.x; continue; }
      const joins = para && last && above > 0 && above < Math.max(r.size, last.size) * 1.55 && Math.abs(r.size - last.size) < 1.2;
      if (para && joins && (!item || para.list)) para.rows.push(r);
      else { flush(); para = { rows: [r], list: item }; }
      last = r;
    }
    flush();
  }
  flush();
  leaveContents(blocks);
  // The largest words on the first page, said once, are what the document is called.
  const first = blocks.findIndex((b) => b.is === "head" && b.level === 1 && b.page === 1);
  if (first >= 0 && first < 4 && blocks.filter((b) => b.is === "head" && b.level === 1).length === 1) { const [t] = blocks.splice(first, 1); return { blocks, title: (t as { text: string }).text }; }
  return { blocks };
}

/** A list of contents names every heading and says nothing, so it would be found first for everything. */
function leaveContents(blocks: Block[]) {
  const leads = (b: Block) => (b.is === "table" ? b.rows.length > 1 && [b.head, ...b.rows].filter((r) => /^\d{1,3}$/.test(r.at(-1) ?? "")).length > b.rows.length * 0.6 : b.is === "text" && ((b.text.match(/(?:\.\s?){4,}\s*\d+/g)?.length ?? 0) > 0 || /\S\s+\d{1,3}$/.test(b.text) && b.text.length < 160));
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]!;
    if (b.is === "head" && /^(?:table of )?contents(?: page)?$/i.test(b.text)) { let n = i + 1; while (n < blocks.length && leads(blocks[n]!)) n++; blocks.splice(i, n - i); i--; }
    else if (b.is === "text" && (b.text.match(/(?:\.\s?){5,}\s*\d+/g)?.length ?? 0) > 1) { blocks.splice(i, 1); i--; }
  }
}

/** Tables with lines drawn round their cells. */
function drawnOn(rows: Row[], rules: Rules): { rows: Set<Row>; cells: string[][] }[] {
  const near = (a: number, b: number) => Math.abs(a - b) < 4;
  // Lines that touch belong together.
  type Line = { down: boolean; at: number; from: number; to: number };
  const lines: Line[] = [...rules.across.map(([at, from, to]) => ({ down: false, at, from, to })), ...rules.down.map(([at, from, to]) => ({ down: true, at, from, to }))].slice(0, 6000);
  const group = lines.map((_, i) => i), top = (i: number): number => { while (group[i] !== i) i = group[i] = group[group[i]!]!; return i; };
  const across = lines.map((l, i) => [l, i] as const).filter(([l]) => !l.down).sort((a, b) => a[0].at - b[0].at), down = lines.map((l, i) => [l, i] as const).filter(([l]) => l.down);
  for (const [d, i] of down) for (const [a, j] of across) { if (a.at < d.from - 4) continue; if (a.at > d.to + 4) break; if (a.from < d.at + 4 && a.to > d.at - 4) group[top(i)] = top(j); }
  for (let n = 1; n < across.length; n++) for (let o = n - 1; o >= 0 && near(across[o]![0].at, across[n]![0].at); o--) if (across[o]![0].from < across[n]![0].to + 4 && across[o]![0].to > across[n]![0].from - 4) group[top(across[n]![1])] = top(across[o]![1]);
  const sets = new Map<number, Line[]>();
  lines.forEach((l, i) => { const t = top(i); (sets.get(t) ?? sets.set(t, []).get(t)!).push(l); });
  const places = (l: number[], least: number) => { const out: number[] = []; for (const x of l.sort((a, b) => a - b)) if (!out.length || x - out.at(-1)! > least) out.push(x); return out; };
  const out: { rows: Set<Row>; cells: string[][] }[] = [];
  for (const set of sets.values()) {
    const xs = places(set.filter((l) => l.down).map((l) => l.at), 9), ys = places(set.filter((l) => !l.down).map((l) => l.at), 4).reverse();
    if (xs.length < 3 || ys.length < 3 || xs.length > 60) continue;
    const inside = rows.filter((r) => r.x > xs[0]! - 3 && r.x < xs.at(-1)! && r.y < ys[0]! && r.y > ys.at(-1)! - 2);
    if (inside.length < 3) continue;
    const down = set.filter((l) => l.down), flat = set.filter((l) => !l.down);
    const cells = Array.from({ length: ys.length - 1 }, () => Array.from({ length: xs.length - 1 }, () => [] as { y: number; x: number; text: string }[]));
    const place = (list: number[], v: number, falls: boolean) => { for (let i = 0; i + 1 < list.length; i++) if (falls ? v <= list[i]! && v > list[i + 1]! : v >= list[i]! && v < list[i + 1]!) return i; return -1; };
    /** Up and left to where the cell began. */
    const start = (r: number, c: number): [number, number] => {
      while (c > 0 && !down.some((l) => Math.abs(l.at - xs[c]!) < 9 && l.from < ys[r]! - 2 && l.to > ys[r + 1]! + 2)) c--;
      while (r > 0 && !flat.some((l) => near(l.at, ys[r]!) && l.from < xs[c + 1]! - 2 && l.to > xs[c]! + 2)) r--;
      return [r, c];
    };
    for (const row of inside) {
      // One run of words may pass over a line where cells stand close.
      const parts = new Map<string, Bit[]>();
      for (const b of row.bits) { const r = place(ys, b.y + b.size * 0.3, true), c = place(xs, b.x + Math.min(2, (b.to - b.x) / 2), false); if (r < 0 || c < 0) continue; const k = start(r, c).join(); (parts.get(k) ?? parts.set(k, []).get(k)!).push(b); }
      for (const [k, bits] of parts) { const [r, c] = k.split(",").map(Number) as [number, number]; cells[r]![c]!.push({ y: row.y, x: bits[0]!.x, text: line(bits.map((b) => b.text).join("")) }); }
    }
    const text = cells.map((r) => r.map((c) => c.sort((a, b) => (Math.abs(a.y - b.y) > 2 ? b.y - a.y : a.x - b.x)).map((x) => x.text).join(" ")));
    // What a tall cell says is said in each of its rows.
    text.forEach((r, i) => r.forEach((v, c) => { if (!v && i) { const [a, b] = start(i, c); if (b === c && a < i) r[c] = text[a]![c]!; } }));
    const full = xs.slice(1).map((_, c) => text.some((r) => r[c])), shown = text.filter((r) => r.some(Boolean)).map((r) => r.filter((_, c) => full[c]));
    if (shown.length < 2 || shown[0]!.length < 2) continue;
    // A box round a page of prose is not a table.
    if (shown.flat().some((c) => c.split(" ").length > 400)) continue;
    out.push({ rows: new Set(inside), cells: shown });
  }
  return out;
}

/** Rows whose parts stand in the same columns, three or more under each other, or two under a head that is set apart. */
function tablesOn(rows: Row[], body: number, wide: number): { rows: Set<Row>; cells: string[][]; done?: boolean }[] {
  const lines: { y: number; parts: Row[] }[] = [];
  for (const r of [...rows].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = lines.at(-1);
    if (l && Math.abs(l.y - r.y) < r.size * 0.4) l.parts.push(r); else lines.push({ y: r.y, parts: [r] });
  }
  const out: { rows: Set<Row>; cells: string[][] }[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.parts.length < 2) continue;
    // As far down as lines go on standing in the same columns.
    let columns = lines[i]!.parts.map((p) => [p.x, p.to] as [number, number]).sort((a, b) => a[0] - b[0]);
    let end = i, many = 1;
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j]!, gap = lines[j - 1]!.y - l.y;
      if (gap > body * 4.5) break;
      const next = merge(columns, l.parts);
      if (!next || next.length < 2) break;
      if (l.parts.length === 1) {
        // One part alone is a cell that goes on, if it keeps to its column and stands close.
        const p = l.parts[0]!, inside = columns.some(([a, b], n) => p.x > a - 4 && p.x < b + 4 && p.to < (columns[n + 1]?.[0] ?? wide) - 2);
        if (!inside || gap > body * 2.4 || p.size > body * 1.1) break;
      } else many++;
      columns = next;
      end = j;
    }
    while (end > i && lines[end]!.parts.length === 1 && lines[end - 1]!.y - lines[end]!.y > body * 1.7) end--;
    if (many < 3 && !(many === 2 && end === i + 1 && lines[i]!.parts[0]!.font !== lines[end]!.parts[0]!.font)) continue;
    const parts = lines.slice(i, end + 1).flatMap((l) => l.parts);
    // Two columns of running text also stand side by side. Cells are short.
    const words = parts.map((p) => p.text.split(" ").length).sort((a, b) => a - b)[Math.floor(parts.length / 2)]!;
    if (columns.length === 2 && words > 6 && parts.filter((p) => p.to - p.x > wide * 0.3).length > parts.length * 0.6) continue;
    if (parts.every((p) => /^\W*$/.test(p.text))) continue;
    // Marks of a list with their words beside them are no table.
    if (columns.length === 2 && parts.filter((p) => p.x < columns[0]![1] + 1 && /^(?:\W{1,2}|\(?\w{1,3}[.)]|\d+(?:\.\d+)*\.?)$/.test(p.text)).length >= many * 0.7) continue;
    out.push({ rows: new Set(parts), cells: cellsOf(lines.slice(i, end + 1), columns, body) });
    i = end;
  }
  return out;
}
/** Columns widened by one more line, or nothing where a part lies over two of them. */
function merge(columns: [number, number][], parts: Row[]): [number, number][] | undefined {
  const next = columns.map((c) => [...c] as [number, number]);
  for (const p of parts) {
    const over = next.filter(([a, b]) => p.x < b + 1 && p.to > a - 1);
    if (over.length > 1) return undefined;
    if (over.length) { over[0]![0] = Math.min(over[0]![0], p.x); over[0]![1] = Math.max(over[0]![1], p.to); }
    else next.push([p.x, p.to]);
  }
  next.sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < next.length; i++) if (next[i]![0] < next[i - 1]![1] + 2) return undefined;
  return next;
}
function cellsOf(lines: { y: number; parts: Row[] }[], columns: [number, number][], body: number): string[][] {
  const at = (p: Row) => columns.findIndex(([a, b]) => p.x < b + 1 && p.to > a - 1);
  const gaps = lines.slice(1).map((l, i) => lines[i]!.y - l.y);
  const tight = Math.min(...gaps), firsts = lines.filter((l) => l.parts.some((p) => at(p) === 0)).length;
  // Every line has something in its first column: every line is a row. Otherwise rows stand further apart than lines do.
  const each = firsts >= lines.length * 0.95 || (Math.max(...gaps) - tight < body * 0.25);
  const out: string[][] = [];
  lines.forEach((l, i) => {
    const wrap = i > 0 && !each && gaps[i - 1]! < tight + body * 0.3 && gaps[i - 1]! < body * 1.6;
    if (!wrap || !out.length) out.push(columns.map(() => ""));
    const row = out.at(-1)!;
    for (const p of l.parts) { const c = at(p); if (c >= 0) row[c] = row[c] ? `${row[c]} ${p.text}` : p.text; }
  });
  return out;
}
