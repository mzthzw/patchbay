// Web pages: what a person reading the page would see. Menus, banners and footers go, and so does text that is on the page
// but not shown, which is where words meant only for a model are hidden.
import { parse, type DefaultTreeAdapterMap } from "parse5";
import { dayOf, line, type Block, type Doc } from "./types.ts";

type Node = DefaultTreeAdapterMap["childNode"];
type Element = DefaultTreeAdapterMap["element"];

export interface Page { doc: Doc; /** Every address it links to, as written. */ links: string[]; canonical?: string; robots: { index: boolean; follow: boolean } }

const isElement = (n: Node): n is Element => "tagName" in n;
const at = (e: Element, name: string): string | undefined => e.attrs.find((a) => a.name === name)?.value;
const DROP = new Set(["script", "style", "noscript", "template", "svg", "nav", "iframe", "object", "button", "select", "input", "textarea", "canvas", "video", "audio", "dialog", "head"]);
const BLOCK = new Set(["p", "div", "section", "article", "main", "ul", "ol", "li", "dl", "dt", "dd", "table", "blockquote", "pre", "figure", "figcaption", "details", "summary", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "address", "form", "fieldset", "header", "footer", "aside", "body"]);
const AROUND = /(?:^|[\s_-])(?:nav|navbar|menu|breadcrumbs?|sidebar|cookie|consent|banner|pagination|toc|table-of-contents|share|social|skip-link|sr-only|visually-hidden|related|feedback|newsletter)(?:$|[\s_-])/i;

const styleHides = (s: string) => /display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|(?:^|;)\s*font-size\s*:\s*0(?![.\d])|(?:^|;)\s*opacity\s*:\s*0(?![.\d])|text-indent\s*:\s*-\d{3,}|(?:left|top)\s*:\s*-\d{4,}|clip\s*:\s*rect\(\s*0/i.test(s);
const sameColour = (s: string) => { const c = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(s)?.[1]?.trim().toLowerCase(), b = /background(?:-color)?\s*:\s*([^;]+)/i.exec(s)?.[1]?.trim().toLowerCase(); return (!!c && c === b) || (!b && /^(?:#fff(?:fff)?|white|transparent|rgba\([^)]*,\s*0\))$/.test(c ?? "")); };

export function readHtml(source: string, address?: string): Page {
  const tree = parse(source, { sourceCodeLocationInfo: false });
  const links: string[] = [], robots = { index: true, follow: true }, meta = new Map<string, string>(), dates: string[] = [];
  let canonical: string | undefined, titled = "", base = address, hidden = "";
  const h1: Element[] = [], mains: Element[] = [], articles: Element[] = [];
  let body: Element | undefined;
  const visit = (n: Node) => {
    if (!isElement(n)) return;
    const t = n.tagName;
    if (t === "a") { const to = at(n, "href"); if (to && !/\bnofollow\b/i.test(at(n, "rel") ?? "")) links.push(to); }
    else if (t === "meta") { const k = (at(n, "name") ?? at(n, "property") ?? at(n, "itemprop") ?? "").toLowerCase(); if (k) meta.set(k, at(n, "content") ?? ""); }
    else if (t === "link" && /\bcanonical\b/i.test(at(n, "rel") ?? "")) canonical = at(n, "href");
    else if (t === "base" && at(n, "href")) base = whole(at(n, "href")!, address) ?? address;
    else if (t === "title" && !titled) titled = line(textIn(n));
    else if (t === "script" && at(n, "type") === "application/ld+json") { const d = /"dateModified"\s*:\s*"([^"]+)"/.exec(textIn(n))?.[1]; if (d) dates.push(d); }
    else if (t === "time" && at(n, "datetime")) { const near = textIn(n.parentNode as Element); if (/updat|modif|review|chang/i.test(near.slice(0, 200))) dates.push(at(n, "datetime")!); }
    else if (t === "body") body = n;
    else if (t === "h1") h1.push(n);
    if (t === "main" || at(n, "role") === "main") mains.push(n); else if (t === "article") articles.push(n);
    for (const k of n.childNodes) visit(k);
  };
  for (const n of tree.childNodes) visit(n);
  const rule = `${meta.get("robots") ?? ""},${meta.get("patchbay") ?? ""}`.toLowerCase();
  if (/\b(noindex|none)\b/.test(rule)) robots.index = false;
  if (/\b(nofollow|none)\b/.test(rule)) robots.follow = false;
  canonical = canonical && whole(canonical, base);

  const blocks: Block[] = [];
  let text = "", anchor: string | undefined;
  const flush = () => { const t = text.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{2,}/g, "\n").trim(); text = ""; if (t) blocks.push({ is: "text", text: t }); };
  const shown = (e: Element): boolean => {
    const style = at(e, "style") ?? "";
    if (at(e, "hidden") !== undefined && at(e, "hidden") !== "until-found" || styleHides(style) || sameColour(style)) { hidden += ` ${line(textIn(e))}`; return false; }
    return true;
  };
  const skip = (e: Element, top: boolean) => DROP.has(e.tagName) || ((e.tagName === "header" || e.tagName === "footer" || e.tagName === "aside") && top) || /^(navigation|banner|contentinfo|search|dialog|alert)$/.test(at(e, "role") ?? "") || at(e, "aria-hidden") === "true" || (AROUND.test(`${at(e, "class") ?? ""} ${at(e, "id") ?? ""}`) && !/^(main|article|body|h\d)$/.test(e.tagName) && textIn(e).length < 4000);

  function inline(n: Node): string {
    if (n.nodeName === "#text") return (n as DefaultTreeAdapterMap["textNode"]).value.replace(/\s+/g, " ");
    if (!isElement(n) || DROP.has(n.tagName) || !shown(n) || at(n, "aria-hidden") === "true") return "";
    const t = n.tagName;
    if (t === "br") return "\n";
    if (t === "img") { const alt = line(at(n, "alt") ?? ""); return alt.split(" ").length > 3 ? ` (Picture: ${alt}) ` : ""; }
    const said = n.childNodes.map(inline).join("");
    if (t === "a") { const to = whole(at(n, "href") ?? "", base), name = line(said); return to && /^https?:/.test(to) && name && to.length < 200 && !to.startsWith(`${address}#`) && name !== to && /[\p{L}\p{N}]{2}/u.test(name) ? `${/^\s/.test(said) ? " " : ""}[${name.replace(/[[\]]/g, "")}](${to})${/\s$/.test(said) ? " " : ""}` : said; }
    if (t === "code" || t === "kbd" || t === "samp") return said.trim() ? `\`${said.trim()}\`` : "";
    if (BLOCK.has(t)) return ` ${said} `;
    return said;
  }
  function list(e: Element, deep: number): string[] {
    const out: string[] = [];
    let n = +(at(e, "start") ?? 1);
    for (const li of e.childNodes) {
      if (!isElement(li) || !shown(li)) continue;
      if (li.tagName === "ul" || li.tagName === "ol") { out.push(...list(li, deep + 1)); continue; }
      const own: string[] = [], under: string[] = [];
      for (const k of li.childNodes) { if (isElement(k) && (k.tagName === "ul" || k.tagName === "ol")) under.push(...list(k, deep + 1)); else own.push(inline(k)); }
      const said = line(own.join(""));
      if (said) out.push(`${"  ".repeat(deep)}${e.tagName === "ol" ? `${n++}.` : "-"} ${said}`);
      out.push(...under);
    }
    return out;
  }
  function table(e: Element) {
    const rows: { cells: string[]; head: boolean }[] = [], down = new Map<number, { text: string; left: number }>();
    let caption = "", inner = false;
    const walk = (n: Element) => {
      for (const k of n.childNodes) {
        if (!isElement(k) || !shown(k)) continue;
        if (k.tagName === "caption") caption = line(inline(k));
        else if (k.tagName === "tr") {
          const row: string[] = [];
          let heads = 0, count = 0;
          const carry = () => { for (let d = down.get(row.length); d && d.left > 0; d = down.get(row.length)) { d.left--; row.push(d.text); } };
          for (const c of k.childNodes) {
            if (!isElement(c) || (c.tagName !== "td" && c.tagName !== "th")) continue;
            if (find(c, "table")) inner = true;
            carry();
            const said = line(shown(c) ? c.childNodes.map(inline).join("") : ""), wide = Math.min(50, +(at(c, "colspan") ?? 1) || 1), tall = Math.min(500, +(at(c, "rowspan") ?? 1) || 1);
            count++; if (c.tagName === "th") heads++;
            for (let i = 0; i < wide; i++) { if (tall > 1) down.set(row.length, { text: said, left: tall - 1 }); row.push(i ? "" : said); }
          }
          carry();
          if (row.some(Boolean)) rows.push({ cells: row, head: heads === count && count > 0 });
        } else if (["thead", "tbody", "tfoot"].includes(k.tagName)) walk(k);
      }
    };
    walk(e);
    const wide = Math.max(0, ...rows.map((r) => r.cells.length));
    if (inner || at(e, "role") === "presentation" || wide < 2 || rows.length < 2) { flush(); for (const k of e.childNodes) block(k, false); flush(); return; }
    // Two columns with the name in the first of each and no top row: a list of facts.
    blocks.push({ is: "table", head: rows[0]!.cells, rows: rows.slice(1).map((r) => r.cells), ...(caption ? { caption } : {}) });
  }
  function block(n: Node, top: boolean) {
    if (!isElement(n)) { text += inline(n); return; }
    if (skip(n, top) || !shown(n)) return;
    const t = n.tagName, id = at(n, "id") ?? (t === "a" ? at(n, "name") : undefined);
    if (id && /^(section|div|a|span|article)$/.test(t) && !textIn(n).trim()) anchor = id;
    if (/^h[1-6]$/.test(t)) {
      flush();
      const said = line(n.childNodes.map(inline).join("").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")).replace(/\s*[#¶]$/, "");
      const own = id ?? n.childNodes.filter(isElement).map((k) => at(k, "id") ?? (k.tagName === "a" ? at(k, "name") : undefined)).find(Boolean) ?? (isElement(n.parentNode as Node) && (n.parentNode as Element).tagName === "section" ? at(n.parentNode as Element, "id") : undefined) ?? anchor;
      anchor = undefined;
      if (said) blocks.push({ is: "head", level: +t[1]!, text: said, ...(own ? { anchor: own } : {}) });
      return;
    }
    if (t === "summary") { flush(); const said = line(n.childNodes.map(inline).join("")); if (said) blocks.push({ is: "head", level: 5, text: said }); return; }
    if (t === "ul" || t === "ol") { flush(); const l = list(n, 0); if (l.length) blocks.push({ is: "text", text: l.join("\n") }); return; }
    if (t === "table") { flush(); table(n); return; }
    if (t === "pre") { flush(); const said = textIn(n).replace(/^\n|\s+$/g, ""); if (said) blocks.push({ is: "text", text: `\`\`\`\n${said}\n\`\`\``, whole: true }); return; }
    if (t === "dl") {
      flush();
      const lines: string[] = [];
      const walk = (e: Element) => { for (const k of e.childNodes) if (isElement(k)) { if (k.tagName === "dt") lines.push(`${line(inline(k))}:`); else if (k.tagName === "dd") lines.push(lines.at(-1)?.endsWith(":") ? `${lines.pop()} ${line(inline(k))}` : line(inline(k))); else walk(k); } };
      walk(n);
      if (lines.length) blocks.push({ is: "text", text: lines.join("\n") });
      return;
    }
    if (BLOCK.has(t)) { flush(); for (const k of n.childNodes) block(k, top && t !== "article" && t !== "main"); flush(); return; }
    if (n.childNodes.some((k) => isElement(k) && BLOCK.has(k.tagName))) { for (const k of n.childNodes) block(k, top); return; }
    text += inline(n);
  }
  const size = (e: Element) => textIn(e).length;
  const root = mains.sort((a, b) => size(b) - size(a))[0] ?? (articles.length === 1 ? articles[0] : undefined) ?? body;
  if (root) for (const k of root.childNodes) block(k, true);
  flush();

  const heading = h1.length === 1 ? line(textIn(h1[0]!)) : undefined;
  const title = heading || line(meta.get("og:title") ?? "") || titled.replace(/\s+[|·–—-]\s+[^|·–—]{2,40}$/, "") || undefined;
  if (title) { const i = blocks.findIndex((b) => b.is === "head" && b.level === 1 && b.text === title); if (i >= 0) blocks.splice(i, 1); }
  const changed = dayOf(meta.get("article:modified_time") ?? meta.get("og:updated_time") ?? meta.get("last-modified") ?? meta.get("datemodified") ?? meta.get("dcterms.modified") ?? meta.get("date.modified") ?? dates[0] ?? meta.get("article:published_time"));
  const link = canonical ?? address;
  const doc: Doc = { ...(title ? { title } : {}), blocks, ...(changed ? { changed } : {}), ...(link && /^https?:/.test(link) ? { link } : {}) };
  if (/\p{L}{3}.*\s.*\p{L}{3}/u.test(hidden) && line(hidden).length > 40) doc.left = [{ what: "hidden text", why: `${line(hidden).length} characters are on the page but not shown to a reader` }];
  return { doc, links, ...(canonical ? { canonical } : {}), robots };
}

export const textIn = (n: Node | Element): string => (n.nodeName === "#text" ? (n as DefaultTreeAdapterMap["textNode"]).value : isElement(n) && !["script", "style", "template"].includes(n.tagName) || (isElement(n) && n.tagName === "script" && at(n, "type") === "application/ld+json") ? (n as Element).childNodes.map(textIn).join("") : "");
const find = (e: Element, name: string): boolean => e.childNodes.some((k) => isElement(k) && (k.tagName === name || find(k, name)));
export const whole = (to: string, from?: string): string | undefined => { try { return new URL(to, from).href; } catch { return undefined; } };
