// Cuts a document into pieces small enough to give to a model and whole enough to be read alone: one matter to a piece, the
// headings above it kept, a table never parted from its top row.
import { anchor } from "./read/markdown.ts";
import { line, tableText, type Block, type Doc } from "./read/types.ts";
import type { Base } from "./types.ts";
import { sentencesOf, visible } from "./words.ts";

export interface Part { heads: string[]; text: string; page?: number; line?: number; anchor?: string }
export interface Cut { by: "heading" | "page" | "record" | "size"; most: number; overlap: number }

export const cutOf = (base: Pick<Base, "cut">): Cut => { const by = base.cut?.by ?? "heading", most = Math.max(40, base.cut?.most ?? (by === "record" ? 1200 : 350)); return { by, most, overlap: Math.min(base.cut?.overlap ?? 40, Math.floor(most / 3)) }; };

const count = (s: string) => { let n = 0, inside = false; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i), gap = c === 32 || c === 10 || c === 9 || c === 13; if (!gap && !inside) n++; inside = !gap; if (c >= 0x3040 && c < 0xa000) n += 0.5; } return Math.ceil(n); };

export function cut(doc: Doc, how: Cut): Part[] {
  const out: Part[] = [];
  const stack: { level: number; text: string; anchor?: string }[] = [];
  let held: { text: string; words: number; block: Block; loose?: boolean }[] = [], heads: string[] = [], at: { page?: number; line?: number; anchor?: string } = {};
  const title = line(doc.title ?? "").toLowerCase();
  const place = () => stack.map((h) => h.text).filter((h, i, all) => h.toLowerCase() !== title && h !== all[i - 1]);

  const flush = () => {
    if (!held.length) return;
    const text = held.map((h) => h.text).join("\n\n");
    if (/[\p{L}\p{N}]/u.test(text)) out.push({ heads, text, ...at });
    held = [];
  };
  const put = (text: string, block: Block, again = false) => {
    const words = count(text), size = held.reduce((n, h) => n + h.words, 0);
    if (held.length && size + words > how.most) {
      const last = held.at(-1)!, page = block.page;
      const from = { ...(page !== undefined ? { page } : {}), ...(block.line !== undefined ? { line: block.line } : {}), ...(at.anchor ? { anchor: at.anchor } : {}) };
      flush();
      at = from;
      // A few sentences are said again, so that nothing is cut off from what it leans on.
      if (!again && last.block.is === "text" && !last.block.whole && block.is === "text" && how.overlap) { const tail = ending(last.text, how.overlap); if (tail) held.push({ text: tail, words: count(tail), block: last.block, loose: true }); }
    }
    if (!held.length || held.every((h) => h.loose)) at = { ...(block.page !== undefined ? { page: block.page } : {}), ...(block.line !== undefined ? { line: block.line } : {}), ...(at.anchor ? { anchor: at.anchor } : {}) };
    held.push({ text, words, block });
  };
  const add = (b: Block) => {
    if (b.is === "head") return;
    if (b.is === "table") {
      const top = b.caption ? `${b.caption}\n\n` : "";
      const head = b.head.map(visible), rows = b.rows.map((r) => r.map(visible));
      const room = Math.max(40, how.most - count(head.join(" ")) - count(top));
      let group: string[][] = [], size = 0;
      const end = () => { if (group.length || !rows.length) put(top + tableText(head, group), b, true); group = []; size = 0; };
      for (const r of rows) { const n = count(r.join(" ")) + r.length; if (group.length && size + n > room) end(); group.push(r); size += n; }
      end();
      return;
    }
    const text = visible(b.text);
    if (count(text) <= how.most) { put(text, b); return; }
    // Too long for one piece: by lines, then by sentences, then by words.
    let part = "", size = 0;
    const end = () => { if (part.trim()) put(part.trimEnd(), b); part = ""; size = 0; };
    for (const l of text.split("\n")) for (const s of count(l) > how.most / 2 && !b.whole ? sentencesOf(l) : [l]) {
      const bits = count(s) > how.most ? chunks(s, how.most) : [s];
      for (const x of bits) { const n = count(x); if (size && size + n > how.most) end(); part += (part ? (l === s ? "\n" : " ") : "") + x; size += n; }
    }
    end();
  };

  for (const b of doc.blocks) {
    if (b.is === "head") {
      const text = line(visible(b.text)).slice(0, 200);
      if (!text) continue;
      if (how.by === "heading") flush();
      while (stack.length && stack.at(-1)!.level >= b.level) stack.pop();
      stack.push({ level: b.level, text, ...(b.anchor ? { anchor: b.anchor } : {}) });
      if (how.by !== "heading") { if (how.by === "page" && held.length && held[0]!.block.page !== b.page) flush(); if (held.length || how.by === "record") { put(`${"#".repeat(Math.min(6, b.level + 1))} ${text}`, { is: "text", text, ...(b.page !== undefined ? { page: b.page } : {}), ...(b.line !== undefined ? { line: b.line } : {}) }); continue; } }
      heads = place();
      at = b.anchor ? { anchor: b.anchor } : {};
      continue;
    }
    if (how.by === "page" && held.length && held[0]!.block.page !== b.page) { flush(); heads = place(); }
    add(b);
  }
  flush();
  return out;
}

/** The last whole sentences, up to so many words. */
function ending(text: string, most: number): string {
  if (/^\s*(?:[-*|]|\d+[.)])/.test(text)) return "";
  const all = sentencesOf(text), out: string[] = [];
  let size = 0;
  for (let i = all.length - 1; i > 0; i--) { const n = count(all[i]!); if (size + n > most) break; out.unshift(all[i]!); size += n; }
  return out.join(" ");
}
function chunks(s: string, most: number): string[] { const w = s.split(/\s+/), out: string[] = []; for (let i = 0; i < w.length; i += most) out.push(w.slice(i, i + most).join(" ")); return out; }

/** Names for the pieces of a document that stay the same from one build to the next. */
export function naming(document: string): (p: Part) => string {
  const seen = new Map<string, number>();
  return (p) => {
    const name = anchor(p.heads.at(-1) ?? "").slice(0, 60).replace(/-+$/, "") || (p.page !== undefined ? `page-${p.page}` : "");
    const id = name ? `${document}#${name}` : document, n = (seen.get(id) ?? 0) + 1;
    seen.set(id, n);
    return n === 1 ? id : `${id}.${n}`;
  };
}
