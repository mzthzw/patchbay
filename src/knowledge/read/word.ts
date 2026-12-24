// Word documents (.docx): headings by style, numbered clauses with their numbers, tables, footnotes, links, and the page
// each part was on when it was last saved. Deleted text in tracked changes and hidden text are not read.
import { dayOf, line, type Block, type Doc } from "./types.ts";
import { all, kid, kids, words, xml, type Tag } from "./xml.ts";
import { Zip } from "./zip.ts";

interface Style { name: string; base?: string; level?: number; list?: { num?: string; deep?: number }; hidden?: boolean; bold?: boolean }
interface Level { text: string; kind: string; start: number }

const val = (t: Tag | undefined) => t?.at["w:val"];
const on = (t: Tag | undefined) => !!t && !["0", "false", "off", "none"].includes(val(t) ?? "1");

export function readWord(data: Uint8Array): Doc {
  const zip = new Zip(data);
  const main = zip.names().find((n) => /^word\/document\d*\.xml$/.test(n)) ?? "word/document.xml";
  const body = kid(xml(zip.text(main) ?? ""), "w:document", "w:body");
  const left: Doc["left"] = [];

  const styles = new Map<string, Style>();
  for (const s of kids(kid(xml(zip.text("word/styles.xml") ?? ""), "w:styles"), "w:style")) {
    const p = kid(s, "w:pPr"), out = val(kid(p, "w:outlineLvl")), num = kid(p, "w:numPr"), base = val(kid(s, "w:basedOn"));
    const name = val(kid(s, "w:name")) ?? "";
    const named = /^heading (\d)$/i.exec(name);
    styles.set(s.at["w:styleId"] ?? "", { name, ...(base ? { base } : {}), ...(named ? { level: +named[1]! } : out !== undefined && +out < 9 ? { level: +out + 1 } : {}),
      ...(num ? { list: { ...(val(kid(num, "w:numId")) ? { num: val(kid(num, "w:numId"))! } : {}), deep: +(val(kid(num, "w:ilvl")) ?? 0) } } : {}), hidden: on(kid(s, "w:rPr", "w:vanish")), bold: on(kid(s, "w:rPr", "w:b")) });
  }
  const from = <K extends keyof Style>(id: string | undefined, key: K): Style[K] | undefined => { for (let s = styles.get(id ?? ""), n = 0; s && n < 12; s = styles.get(s.base ?? ""), n++) if (s[key] !== undefined && s[key] !== false) return s[key]; return undefined; };

  const numbering = kid(xml(zip.text("word/numbering.xml") ?? ""), "w:numbering");
  const kinds = new Map<string, Level[]>(), lists = new Map<string, { of: string; start: Map<number, number> }>();
  for (const a of kids(numbering, "w:abstractNum")) kinds.set(a.at["w:abstractNumId"]!, kids(a, "w:lvl").map((l) => ({ text: val(kid(l, "w:lvlText")) ?? "", kind: val(kid(l, "w:numFmt")) ?? "decimal", start: +(val(kid(l, "w:start")) ?? 1) })));
  for (const n of kids(numbering, "w:num")) lists.set(n.at["w:numId"]!, { of: val(kid(n, "w:abstractNumId")) ?? "", start: new Map(kids(n, "w:lvlOverride").flatMap((o) => (kid(o, "w:startOverride") ? [[+o.at["w:ilvl"]!, +val(kid(o, "w:startOverride"))!] as [number, number]] : []))) });
  const counts = new Map<string, number[]>(), begun = new Set<string>();
  /** The number or bullet Word would show in front of a paragraph. */
  const mark = (num: string, deep: number): { text: string; bullet: boolean } | undefined => {
    const list = lists.get(num), levels = list && kinds.get(list.of), level = levels?.[deep];
    if (!list || !level || level.kind === "none") return undefined;
    if (level.kind === "bullet") return { text: "-", bullet: true };
    let n = counts.get(list.of);
    if (!n) counts.set(list.of, (n = []));
    if (!begun.has(num)) { begun.add(num); for (const [d, start] of list.start) n[d] = start - 1; }
    n[deep] = (n[deep] ?? level.start - 1) + 1;
    n.length = deep + 1;
    return { text: level.text.replace(/%(\d)/g, (_, d: string) => shown(n[+d - 1] ?? levels[+d - 1]?.start ?? 1, levels[+d - 1]?.kind ?? "decimal")), bullet: false };
  };

  const links = new Map(kids(kid(xml(zip.text(main.replace(/([^/]+)$/, "_rels/$1.rels")) ?? ""), "Relationships"), "Relationship").map((r) => [r.at.Id!, r.at.Target ?? ""]));
  const notes = new Map<string, string>();
  for (const [file, root, one] of [["word/footnotes.xml", "w:footnotes", "w:footnote"], ["word/endnotes.xml", "w:endnotes", "w:endnote"]] as const)
    for (const f of kids(kid(xml(zip.text(file) ?? ""), root), one)) if (!f.at["w:type"]) notes.set(`${one}${f.at["w:id"]}`, line(kids(f, "w:p").map((p) => runs(p).text).join(" ")));

  const breaks = !all(body, "w:lastRenderedPageBreak").next().done;
  let page = 1, hidden = 0;
  const paged = breaks || [...all(body, "w:br")].some((b) => b.at["w:type"] === "page");

  /** The words of a paragraph, whether all of them are bold, and any text boxes that hang from it. */
  function runs(p: Tag, style?: string): { text: string; bold: boolean; boxes: Tag[]; notes: string[]; big: number } {
    let text = "", bold = true, any = false, big = 0;
    const boxes: Tag[] = [], said: string[] = [];
    const walk = (t: Tag) => {
      for (const k of kids(t)) {
        if (k.name === "w:r") {
          const r = kid(k, "w:rPr");
          if (on(kid(r, "w:vanish")) || from(val(kid(r, "w:rStyle")), "hidden") || (style && from(style, "hidden") && !kid(r, "w:vanish"))) { if (words(k).trim()) hidden++; continue; }
          let here = "";
          for (const x of kids(k)) {
            if (x.name === "w:t") here += words(x);
            else if (x.name === "w:tab") here += "\t";
            else if (x.name === "w:noBreakHyphen") here += "-";
            else if (x.name === "w:cr") here += "\n";
            else if (x.name === "w:br") { if (x.at["w:type"] === "page") { if (!breaks) page++; } else here += "\n"; }
            else if (x.name === "w:lastRenderedPageBreak") page++;
            else if (x.name === "w:footnoteReference" || x.name === "w:endnoteReference") { const n = notes.get(`${x.name.replace("Reference", "")}${x.at["w:id"]}`); if (n) said.push(n); }
            else if (x.name === "mc:AlternateContent" || x.name === "w:drawing" || x.name === "w:pict") { const b = all(kid(x, "mc:Choice") ?? x, "w:txbxContent").next(); if (!b.done) boxes.push(b.value); }
          }
          if (here.trim()) { any = true; if (!(on(kid(r, "w:b")) || (!kid(r, "w:b") && style && from(style, "bold")))) bold = false; big = Math.max(big, +(val(kid(r, "w:sz")) ?? 0)); }
          text += here;
        } else if (k.name === "w:hyperlink") {
          const before = text;
          text = ""; walk(k);
          const to = links.get(k.at["r:id"] ?? "");
          text = before + (to && /^https?:/i.test(to) && text.trim() && !text.includes(to) ? `[${text.trim()}](${to})` : text);
        } else if (["w:ins", "w:smartTag", "w:fldSimple", "w:sdt", "w:sdtContent", "w:moveTo", "w:customXml", "w:dir", "w:bdo"].includes(k.name)) walk(k);
      }
    };
    walk(p);
    return { text: text.replace(/[ \t]*\t[ \t]*/g, "  ").trim(), bold: bold && any, boxes, notes: said, big };
  }

  const blocks: Block[] = [];
  const loose: { at: number; big: number }[] = [];
  let title: string | undefined, styled = false;
  const list: { text: string[]; page: number } = { text: [], page: 1 };
  const flush = () => { if (list.text.length) blocks.push({ is: "text", text: list.text.join("\n"), ...(paged ? { page: list.page } : {}) }); list.text = []; };

  function paragraph(p: Tag) {
    const pr = kid(p, "w:pPr"), style = val(kid(pr, "w:pStyle"));
    const was = page, r = runs(p, style);
    const at = paged ? { page: r.text ? was === page || !breaks ? page : page : was } : {};
    const name = styles.get(style ?? "")?.name.toLowerCase() ?? "";
    for (const b of r.boxes) { flush(); for (const k of kids(b)) part(k); }
    if (/^toc (?:\d|heading)|^table of figures/.test(name)) return;
    const num = kid(pr, "w:numPr"), own = num ? { num: val(kid(num, "w:numId")), deep: +(val(kid(num, "w:ilvl")) ?? 0) } : undefined, said = from(style, "list");
    const which = own?.num ?? said?.num, deep = own?.deep ?? said?.deep ?? 0;
    const m = which && which !== "0" ? mark(which, deep) : undefined;
    if (!r.text) return;
    const out = val(kid(pr, "w:outlineLvl"));
    const level = out !== undefined && +out < 9 ? +out + 1 : from(style, "level");
    const text = r.text + r.notes.map((n) => ` (Note: ${n})`).join("");
    if (name === "title" && !title) { flush(); title = line(r.text); return; }
    if (level) { flush(); styled = true; blocks.push({ is: "head", level, text: line(m && !m.bullet ? `${m.text} ${r.text}` : r.text), ...at }); return; }
    if (m) { if (!list.text.length) list.page = page; list.text.push(`${"  ".repeat(deep)}${m.text} ${line(text)}`); return; }
    flush();
    if (r.bold && r.text.length < 90 && !/[.:;,]$/.test(r.text) && !r.text.includes("\n")) loose.push({ at: blocks.length, big: r.big });
    blocks.push({ is: "text", text, ...at });
  }
  function table(t: Tag) {
    flush();
    const start = page, rows: string[][] = [];
    const lines = [...kids(t).flatMap((k) => (k.name === "w:tr" ? [k] : k.name === "w:sdt" ? kids(kid(k, "w:sdtContent"), "w:tr") : []))];
    for (const tr of lines) {
      if (kid(tr, "w:trPr", "w:del")) continue;
      const row: string[] = [];
      for (const tc of kids(tr).flatMap((k) => (k.name === "w:tc" ? [k] : k.name === "w:sdt" ? kids(kid(k, "w:sdtContent"), "w:tc") : []))) {
        const pr = kid(tc, "w:tcPr"), wide = +(val(kid(pr, "w:gridSpan")) ?? 1), merged = kid(pr, "w:vMerge");
        // A cell that runs over several rows is said in each, so a row can be read alone.
        const text = merged && val(merged) !== "restart" ? rows.at(-1)?.[row.length] ?? "" : inCell(tc);
        for (let i = 0; i < wide; i++) row.push(i ? "" : text);
      }
      rows.push(row);
    }
    const wide = Math.max(0, ...rows.map((r) => r.length));
    if (wide <= 1 || rows.length === 1) { for (const r of rows) for (const c of r) if (c) blocks.push({ is: "text", text: c, ...(paged ? { page: start } : {}) }); return; }
    if (rows.some((r) => r.some(Boolean))) blocks.push({ is: "table", head: rows[0]!, rows: rows.slice(1), ...(paged ? { page: start } : {}) });
  }
  const inCell = (tc: Tag): string => kids(tc).map((k) => (k.name === "w:p" ? cellLine(k) : k.name === "w:tbl" ? kids(k, "w:tr").map((tr) => kids(tr, "w:tc").map(inCell).join(", ")).join("; ") : k.name === "w:sdt" ? inCell(kid(k, "w:sdtContent")!) : "")).filter(Boolean).join("\n");
  const cellLine = (p: Tag) => { const r = runs(p, val(kid(p, "w:pPr", "w:pStyle"))); return r.text + r.notes.map((n) => ` (Note: ${n})`).join(""); };
  function part(k: Tag) {
    if (k.name === "w:p") paragraph(k);
    else if (k.name === "w:tbl") table(k);
    else if (k.name === "w:sdt") { if (/table of contents/i.test(val(kid(k, "w:sdtPr", "w:docPartObj", "w:docPartGallery")) ?? "")) { runs(kid(k, "w:sdtContent") ?? k); return; } for (const x of kids(kid(k, "w:sdtContent"))) part(x); }
    else if (["w:ins", "w:moveTo", "w:customXml"].includes(k.name)) for (const x of kids(k)) part(x);
  }
  for (const k of kids(body)) part(k);
  flush();
  // Written without heading styles: short lines all in bold do the same work.
  if (!styled && loose.length > 1) {
    const sizes = [...new Set(loose.map((l) => l.big))].sort((a, b) => b - a);
    for (const l of loose) { const b = blocks[l.at]!; if (b.is === "text") blocks[l.at] = { is: "head", level: 1 + Math.min(2, sizes.indexOf(l.big)), text: line(b.text), ...(b.page ? { page: b.page } : {}) }; }
  }
  if (hidden) left.push({ what: "hidden text", why: `${hidden} ${hidden === 1 ? "part is" : "parts are"} marked hidden in Word, so nobody reading the document sees ${hidden === 1 ? "it" : "them"}` });
  const core = kid(xml(zip.text("docProps/core.xml") ?? ""), "cp:coreProperties"), named = line(words(kid(core, "dc:title")));
  title ??= named && !/^(microsoft word|document ?\d*$|untitled)/i.test(named) ? named : undefined;
  const changed = dayOf(words(kid(core, "dcterms:modified")));
  return { ...(title ? { title } : {}), blocks, ...(changed ? { changed } : {}), ...(paged ? { pages: page } : {}), ...(left.length ? { left } : {}) };
}

function shown(n: number, kind: string): string {
  if (/letter/i.test(kind)) { let s = ""; for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(97 + ((x - 1) % 26)) + s; return kind.startsWith("upper") ? s.toUpperCase() : s; }
  if (/roman/i.test(kind)) { let s = "", x = n; for (const [v, r] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const) while (x >= v) { s += r; x -= v; } return kind.startsWith("upper") ? s.toUpperCase() : s; }
  if (kind === "decimalZero") return String(n).padStart(2, "0");
  return String(n);
}
