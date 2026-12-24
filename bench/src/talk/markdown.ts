// The little Markdown an answer may hold: bold, code, lists, a table, and links to our own pages. It is read again as words
// come in, so what is not closed yet is shown as if it were.
export type Bit = { is: "text" | "bold" | "code"; text: string } | { is: "link"; text: string; to: string };
export type Block = { is: "p"; bits: Bit[] } | { is: "list"; numbered: boolean; from: number; items: Bit[][] } | { is: "code"; text: string } | { is: "table"; head: string[]; rows: string[][] };

/** A page of this application, and nowhere else. */
export const ours = (to: string) => /^\/(?![/\\])[^\s\\<>"]{0,600}$/.test(to) && !/^\/api(\/|$)/.test(to);

export function bits(s: string): Bit[] {
  const out: Bit[] = [], put = (is: "text" | "bold" | "code", text: string) => { if (!text) return; const last = out.at(-1); if (last && last.is === is && is === "text") last.text += text; else out.push({ is, text }); };
  let i = 0;
  while (i < s.length) {
    if (s[i] === "`") { const z = s.indexOf("`", i + 1); put("code", s.slice(i + 1, z < 0 ? undefined : z)); i = z < 0 ? s.length : z + 1; continue; }
    if (s.startsWith("**", i) && !/\s/.test(s[i + 2] ?? "")) { const z = s.indexOf("**", i + 2); put("bold", s.slice(i + 2, z < 0 ? undefined : z).replace(/\*$/, "")); i = z < 0 ? s.length : z + 2; continue; }
    if (s[i] === "[") {
      const m = /^\[([^\]\n]{1,200})\]\(([^)\s]{0,700})\)/.exec(s.slice(i)); if (m) { if (ours(m[2]!)) out.push({ is: "link", text: m[1]!, to: m[2]! }); else put("text", m[1]!); i += m[0].length; continue; }
      // A link on its way: its words, and not the marks round them.
      const half = /^\[([^\]\n]{1,200})(?:\](?:\([^)\s]*)?)?$/.exec(s.slice(i)); if (half) { put("text", half[1]!); break; }
    }
    const next = s.slice(i + 1).search(/[`[]|\*\*(?!\s)/), z = next < 0 ? s.length : i + 1 + next; put("text", s.slice(i, z)); i = z;
  }
  return out;
}
const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
export function blocks(text: string): Block[] {
  const lines = text.replace(/\r/g, "").split("\n"), out: Block[] = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) { const code: string[] = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i]!)) code.push(lines[i++]!); i++; out.push({ is: "code", text: code.join("\n") }); continue; }
    if (/^\s*\|.*\|/.test(l) && /^\s*\|[\s:|-]+$/.test(lines[i + 1] ?? "")) { const head = cells(l), rows: string[][] = []; i += 2; while (i < lines.length && /^\s*\|/.test(lines[i]!)) { const c = cells(lines[i++]!); rows.push(head.map((_, k) => c[k] ?? "")); } out.push({ is: "table", head, rows }); continue; }
    const item = /^\s*(?:[-*•]|(\d+)[.)])\s+/; const m = item.exec(l);
    if (m) { const numbered = !!m[1], from = Number(m[1] ?? 1), items: Bit[][] = []; let now = ""; while (i < lines.length && (lines[i]!.trim() || item.test(lines[i + 1] ?? ""))) { if (!lines[i]!.trim()) { i++; continue; } const n = item.exec(lines[i]!); if (n && !!n[1] !== numbered) break; if (n) { if (now) items.push(bits(now)); now = lines[i]!.slice(n[0].length); } else now += ` ${lines[i]!.trim()}`; i++; } if (now) items.push(bits(now)); out.push({ is: "list", numbered, from, items }); continue; }
    const p: string[] = []; while (i < lines.length && lines[i]!.trim() && (!p.length || !/^\s*(```|\||[-*•]\s|\d+[.)]\s)/.test(lines[i]!))) p.push(lines[i++]!.trim());
    const s = p.join(" "), h = /^#{1,6}\s+(.*)$/.exec(s); out.push({ is: "p", bits: h ? [{ is: "bold", text: h[1]! }] : bits(s) });
  }
  return out;
}
/** Cut where a new block surely begins, so that while words come only the last piece is read again. */
export function pieces(text: string): string[] {
  const out: string[] = []; let now: string[] = [], code = false, gap = false; const item = /^\s*([-*•]|\d+[.)])\s/;
  for (const l of text.split("\n")) { if (gap && !code && l.trim() && !(item.test(l) && now.some((x) => item.test(x))) && !/^\s/.test(l)) { out.push(now.join("\n")); now = []; } if (/^\s*```/.test(l)) code = !code; gap = !l.trim(); now.push(l); }
  if (now.join("").trim()) out.push(now.join("\n")); return out;
}
/** As it is read aloud. */
export const plain = (text: string) => blocks(text).map((b) => b.is === "p" ? b.bits.map((x) => x.text).join("") : b.is === "list" ? b.items.map((x) => x.map((y) => y.text).join("")).join(". ") : b.is === "table" ? `A table of ${b.rows.length} rows: ${b.head.join(", ")}` : b.is === "code" ? b.text : "").join(" ");
