// PowerPoint (.pptx): one heading to a slide, its text, tables, the figures behind its charts, and the speaker's notes.
import { dayOf, line, type Block, type Doc } from "./types.ts";
import { all, kid, kids, words, xml, type Tag } from "./xml.ts";
import { Zip } from "./zip.ts";

const relations = (zip: Zip, part: string) => new Map(kids(kid(xml(zip.text(part.replace(/([^/]+)$/, "_rels/$1.rels")) ?? ""), "Relationships"), "Relationship").map((r) => [r.at.Id!, { to: path(part, r.at.Target ?? ""), type: r.at.Type?.split("/").at(-1) ?? "" }]));
/** An address inside the file, from the part that names it. */
export function path(from: string, to: string): string {
  if (to.startsWith("/")) return to.slice(1);
  const out = from.split("/").slice(0, -1);
  for (const p of to.split("/")) if (p === "..") out.pop(); else if (p !== ".") out.push(p);
  return out.join("/");
}

const paragraph = (p: Tag): string => line(kids(p).map((k) => (k.name === "a:r" || k.name === "a:fld" ? words(kid(k, "a:t")) : k.name === "a:br" ? " " : "")).join(""));

export function readSlides(data: Uint8Array): Doc {
  const zip = new Zip(data), blocks: Block[] = [], left: Doc["left"] = [];
  const show = "ppt/presentation.xml", links = relations(zip, show);
  const slides = kids(kid(xml(zip.text(show) ?? ""), "p:presentation", "p:sldIdLst"), "p:sldId").map((s) => links.get(s.at["r:id"] ?? "")?.to).filter((s): s is string => !!s);
  slides.forEach((file, i) => {
    const page = i + 1, slide = kid(xml(zip.text(file) ?? ""), "p:sld"), rel = relations(zip, file);
    if (slide?.at.show === "0") { left.push({ what: `slide ${page}`, why: "it is hidden in the presentation" }); return; }
    let title = "";
    const inside: Block[] = [];
    let pictures = 0;
    const shape = (s: Tag) => {
      if (s.name === "p:grpSp") { for (const k of kids(s)) shape(k); return; }
      if (s.name === "p:pic") { pictures++; return; }
      if (s.name === "p:graphicFrame") {
        const table = all(s, "a:tbl").next().value as Tag | undefined;
        if (table) {
          const rows = kids(table, "a:tr").map((r) => kids(r, "a:tc").map((c) => (c.at.hMerge === "1" ? "" : line(kids(kid(c, "a:txBody"), "a:p").map(paragraph).join(" ")))));
          if (rows.length > 1) inside.push({ is: "table", head: rows[0]!, rows: rows.slice(1), page }); else if (rows[0]) inside.push({ is: "text", text: rows[0].join("  "), page });
        }
        const chart = all(s, "c:chart").next().value as Tag | undefined;
        if (chart) { const t = figures(xml(zip.text(rel.get(chart.at["r:id"] ?? "")?.to ?? "") ?? "")); if (t) inside.push({ ...t, page }); }
        // A drawing made of boxes keeps its words in a part of its own.
        const drawn = all(s, "dgm:relIds").next().value as Tag | undefined;
        if (drawn) { const said = boxes(xml(zip.text(rel.get(drawn.at["r:dm"] ?? "")?.to ?? "") ?? "")); if (said) inside.push({ is: "text", text: said, page }); }
        return;
      }
      const kind = kid(s, "p:nvSpPr", "p:nvPr", "p:ph")?.at.type;
      if (kind === "sldNum" || kind === "ftr" || kind === "dt") return;
      const lines = kids(kid(s, "p:txBody"), "a:p").map((p) => ({ text: paragraph(p), deep: +(kid(p, "a:pPr")?.at.lvl ?? 0) })).filter((l) => l.text);
      if (!lines.length) return;
      if ((kind === "title" || kind === "ctrTitle") && !title) { title = lines.map((l) => l.text).join(" "); return; }
      inside.push({ is: "text", text: lines.length > 1 ? lines.map((l) => `${"  ".repeat(l.deep)}- ${l.text}`).join("\n") : lines[0]!.text, page });
    };
    for (const k of kids(kid(slide, "p:cSld", "p:spTree"))) shape(k);
    const notes = [...rel.values()].find((r) => r.type === "notesSlide");
    if (notes) for (const s of all(xml(zip.text(notes.to) ?? ""), "p:sp")) if (kid(s, "p:nvSpPr", "p:nvPr", "p:ph")?.at.type === "body") { const said = kids(kid(s, "p:txBody"), "a:p").map(paragraph).filter(Boolean).join("\n"); if (said) inside.push({ is: "text", text: `Speaker's notes: ${said}`, page }); }
    if (!title && !inside.length) { left.push({ what: `slide ${page}`, why: pictures ? "it has pictures and no words" : "it is empty" }); return; }
    blocks.push({ is: "head", level: 1, text: title || `Slide ${page}`, page }, ...(inside.length ? inside : [{ is: "text" as const, text: title, page }]));
  });
  const core = kid(xml(zip.text("docProps/core.xml") ?? ""), "cp:coreProperties"), named = line(words(kid(core, "dc:title"))), changed = dayOf(words(kid(core, "dcterms:modified")));
  const title = named && !/^powerpoint/i.test(named) ? named : undefined;
  return { ...(title ? { title } : {}), blocks, ...(changed ? { changed } : {}), pages: slides.length, ...(left.length ? { left } : {}) };
}

/** The words of a drawing of boxes, one line to a box. */
export const boxes = (root: Tag): string => [...all(root, "dgm:pt")].map((p) => line(kids(kid(p, "dgm:t"), "a:p").map(paragraph).join(" "))).filter(Boolean).map((l) => `- ${l}`).join("\n");

/** The numbers a chart was drawn from, which the file keeps beside the drawing. */
function figures(root: Tag): { is: "table"; head: string[]; rows: string[][]; caption?: string } | undefined {
  const points = (t: Tag | undefined) => { const out: string[] = []; for (const p of all(t, "c:pt")) out[+(p.at.idx ?? 0)] = line(words(kid(p, "c:v"))); return out; };
  const series = [...all(root, "c:ser")].map((s) => ({ name: line(words(all(kid(s, "c:tx"), "c:v").next().value as Tag | undefined)), names: points(kid(s, "c:cat")), values: points(kid(s, "c:val")) }));
  if (!series.length || !series[0]!.values.length) return undefined;
  const caption = line([...all(kid(root, "c:chartSpace", "c:chart", "c:title"), "a:t")].map(words).join(""));
  return { is: "table", head: ["", ...series.map((s, i) => s.name || `Series ${i + 1}`)], rows: series[0]!.values.map((_, i) => [series[0]!.names[i] ?? String(i + 1), ...series.map((s) => s.values[i] ?? "")]), ...(caption ? { caption } : {}) };
}
