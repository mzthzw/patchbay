// Markdown and plain text. Text stays as it was written; only headings, tables and code are told apart, with their lines.
import { parse as yaml } from "yaml";
import { readHtml } from "./html.ts";
import { dayOf, line, Unreadable, type Block, type Doc } from "./types.ts";

const asList = (v: unknown): string[] | undefined => (typeof v === "string" ? v.split(",").map((x) => x.trim()).filter(Boolean) : Array.isArray(v) ? v.map(String) : undefined);

/** Marks that only change how a heading looks. */
const bare = (s: string) => line(s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/(\*\*|__|`)(.+?)\1/g, "$2").replace(/(^|\s)[*_](\S.*?\S|\S)[*_](?=\s|$)/g, "$1$2").replace(/<[^>]+>/g, "").replace(/\\([\\`*_{}[\]()#+\-.!|>~])/g, "$1"));

export function readMarkdown(source: string): Doc {
  const doc: Doc = { blocks: [] };
  let text = source.replace(/\r\n?/g, "\n"), skipped = 0;
  const front = /^---\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(text);
  if (front) {
    let said: unknown;
    try { said = yaml(front[1]!); } catch { said = undefined; }
    if (said && typeof said === "object" && !Array.isArray(said)) {
      const f = said as Record<string, unknown>;
      if (f.draft === true || f.published === false) throw new Unreadable("it is marked as a draft");
      if (typeof f.title === "string") doc.title = line(f.title);
      const day = dayOf(f.changed ?? f.updated ?? f.last_updated ?? f.lastUpdated ?? f.last_modified ?? f.lastmod ?? f["last-updated"] ?? f.modified ?? f.reviewed ?? f.date);
      if (day) doc.changed = day;
      const link = f.link ?? f.url ?? f.canonical;
      if (typeof link === "string" && /^https?:\/\//.test(link)) doc.link = link;
      const readers = asList(f.readers);
      if (readers) doc.readers = readers;
      skipped = front[0].split("\n").length - 1;
      text = text.slice(front[0].length);
    }
  }
  const lines = text.split("\n");
  let held: string[] = [], from = 0, comment = false;
  const flush = () => {
    while (held.length && !held.at(-1)!.trim()) held.pop();
    if (held.length) doc.blocks.push({ is: "text", text: held.join("\n"), line: from + 1 + skipped });
    held = [];
  };
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i]!;
    // Notes to other writers are not shown on the page, so they are not read here.
    if (comment) { const end = l.indexOf("-->"); if (end < 0) continue; comment = false; l = l.slice(end + 3); }
    l = l.replace(/<!--.*?-->/g, "");
    const starts = l.indexOf("<!--");
    if (starts >= 0) { comment = true; l = l.slice(0, starts); }

    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(l);
    if (fence) {
      flush();
      const end = lines.findIndex((x, n) => n > i && x.trim().startsWith(fence[1]!) && !x.trim().slice(fence[1]!.length).trim());
      const last = end < 0 ? lines.length - 1 : end;
      doc.blocks.push({ is: "text", text: [l, ...lines.slice(i + 1, last + 1)].join("\n"), line: i + 1 + skipped, whole: true });
      i = last;
      continue;
    }
    const atx = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/.exec(l);
    if (atx) {
      flush();
      const own = /\s*\{#([\w-]+)\}\s*$/.exec(atx[2] ?? "");
      const said = bare((atx[2] ?? "").replace(/\s*\{#[\w-]+\}\s*$/, ""));
      if (said) doc.blocks.push({ is: "head", level: atx[1]!.length, text: said, line: i + 1 + skipped, anchor: own?.[1] ?? anchor(said) });
      continue;
    }
    const under = held.length ? /^ {0,3}(=+|-+)[ \t]*$/.exec(l) : null;
    if (under && held.length === 1 && held[0]!.trim() && !/^\s*([-*+>|]|\d+[.)])/.test(held[0]!)) {
      const said = bare(held[0]!);
      held = [];
      doc.blocks.push({ is: "head", level: under[1]![0] === "=" ? 1 : 2, text: said, line: i + skipped, anchor: anchor(said) });
      continue;
    }
    if (l.includes("|") && /^ {0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("-") && cells(l).length === cells(lines[i + 1]!).length) {
      flush();
      const rows: string[][] = [];
      let n = i + 2;
      for (; n < lines.length && lines[n]!.includes("|") && lines[n]!.trim(); n++) rows.push(cells(lines[n]!));
      doc.blocks.push({ is: "table", head: cells(l), rows, line: i + 1 + skipped });
      i = n - 1;
      continue;
    }
    if (/^\s*<table[\s>]/i.test(l)) {
      const end = lines.findIndex((x, n) => n >= i && /<\/table>/i.test(x));
      if (end >= 0) { flush(); for (const b of readHtml(lines.slice(i, end + 1).join("\n")).doc.blocks) doc.blocks.push({ ...b, line: i + 1 + skipped }); i = end; continue; }
    }
    if (/^(import|export)\s.+from\s+["'].+["'];?\s*$/.test(l)) continue;
    l = l.replace(/<\/?[a-zA-Z][^<>]*>/g, (t) => (/^<br/i.test(t) ? "\n" : /^<https?:/i.test(t) ? t : ""));
    if (!l.trim() && !held.length) continue;
    if (!l.trim()) { if (!/^\s*([-*+]|\d+[.)])\s/.test(held.at(-1) ?? "") || !/^\s*([-*+]|\d+[.)])\s|^\s{2,}\S/.test(lines[i + 1] ?? "")) { flush(); continue; } }
    if (!held.length) from = i;
    held.push(l);
  }
  flush();
  // One top heading and nothing before it is the title.
  const first = doc.blocks[0];
  if (first?.is === "head" && first.level === 1 && doc.blocks.filter((b) => b.is === "head" && b.level === 1).length === 1) { doc.title ??= first.text; doc.blocks.shift(); }
  return doc;
}

const cells = (l: string) => l.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|").replace(/<br\s*\/?>/gi, " "));
/** As the usual hosts of Markdown make the address of a heading. */
export const anchor = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-");

/** Text with no markup. A line in capitals or with a number in front, alone between empty lines, is taken for a heading. */
export function readText(source: string): Doc {
  const blocks: Block[] = [];
  let at = 1;
  const parts = source.replace(/\r\n?/g, "\n").split(/(\n[ \t]*\n+)/);
  parts.forEach((p, i) => {
    if (i % 2 === 0 && p.trim()) {
      const own = p.replace(/^\n+|\s+$/g, ""), one = !own.includes("\n"), t = own.trim();
      if (one && t.length < 80 && !/[.:;,?!]$/.test(t) && (/^(?:\d+\.)*\d+\.?\s+\p{Lu}/u.test(t) || (t === t.toUpperCase() && /\p{Lu}{3}/u.test(t))) && parts[i + 2]?.trim()) blocks.push({ is: "head", level: Math.min(4, /^\d+(?:\.\d+)*/.exec(t)?.[0].split(".").length ?? 1), text: line(t), line: at });
      else blocks.push({ is: "text", text: own, line: at + (/^\n*/.exec(p)![0].length) });
    }
    at += p.split("\n").length - 1;
  });
  return { blocks };
}
