// The XML inside office files. It keeps the order of what it reads, and never fetches or expands anything.

import { Unreadable } from "./types.ts";

export interface Tag { name: string; at: Record<string, string>; in: (Tag | string)[] }

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (s: string) => (s.includes("&") ? s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, x: string, n: string, w: string) => {
  const code = x ? parseInt(x, 16) : n ? Number(n) : undefined;
  return code !== undefined ? (code > 0 && code < 0x110000 ? String.fromCodePoint(code) : "") : NAMED[w] ?? all;
}) : s);

/** The short forms used here for the parts of office files. A program may write others and say so at the top. */
const USUAL: [RegExp, string][] = [[/\/spreadsheetml\/(?:2006\/)?main$/, ""], [/\/wordprocessingml\/(?:2006\/)?main$/, "w"], [/\/presentationml\/(?:2006\/)?main$/, "p"], [/\/drawingml\/(?:2006\/)?main$/, "a"], [/\/drawingml\/(?:2006\/)?chart$/, "c"], [/\/officeDocument\/(?:2006\/)?relationships$/, "r"], [/\/package\/2006\/relationships$/, ""]];

/** Names keep the usual short form ("w:p"). */
export function xml(source: string): Tag {
  const root: Tag = { name: "", at: {}, in: [] };
  const short = new Map<string, string>();
  const usual = (name: string) => { if (!short.size) return name; const c = name.indexOf(":"), to = short.get(c < 0 ? "" : name.slice(0, c)); return to === undefined ? name : (to ? `${to}:` : "") + name.slice(c + 1); };
  const open: Tag[] = [root];
  let here = root, i = 0;
  while (i < source.length) {
    const lt = source.indexOf("<", i);
    if (lt < 0) break;
    if (lt > i) here.in.push(plain(source.slice(i, lt)));
    if (source.startsWith("<!--", lt)) { i = after(source, "-->", lt); continue; }
    if (source.startsWith("<![CDATA[", lt)) { const end = source.indexOf("]]>", lt); here.in.push(source.slice(lt + 9, end < 0 ? undefined : end)); i = end < 0 ? source.length : end + 3; continue; }
    if (source[lt + 1] === "?" || source[lt + 1] === "!") { i = after(source, ">", lt); continue; }
    let gt = lt + 1, quote = "";
    for (; gt < source.length; gt++) { const c = source[gt]!; if (quote) { if (c === quote) quote = ""; } else if (c === '"' || c === "'") quote = c; else if (c === ">") break; }
    if (source[lt + 1] === "/") {
      const name = usual(source.slice(lt + 2, gt).trim());
      const n = open.findLastIndex((t) => t.name === name);
      if (n > 0) { open.length = n; here = open[n - 1]!; }
    } else {
      const whole = source.slice(lt + 1, gt), shut = whole.endsWith("/");
      const m = /^[^\s/>]+/.exec(whole);
      if (m) {
        const tag: Tag = { name: m[0], at: {}, in: [] };
        if (whole.length > m[0].length + 1) for (const a of whole.matchAll(/([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) tag.at[a[1]!] = plain(a[2] ?? a[3] ?? "");
        if (whole.includes("xmlns")) for (const [k, v] of Object.entries(tag.at)) if (/^xmlns(?::|$)/.test(k)) { const from = k.slice(6), to = USUAL.find(([r]) => r.test(v))?.[1]; if (to !== undefined && to !== from) short.set(from, to); }
        if (short.size) { tag.name = usual(tag.name); for (const k of Object.keys(tag.at)) if (k.includes(":") && usual(k) !== k) tag.at[usual(k)] = tag.at[k]!; }
        here.in.push(tag);
        if (!shut) { open.push(tag); here = tag; if (open.length > 600) throw new Unreadable("the file is damaged: its parts lie inside one another without end"); }
      }
    }
    i = gt + 1;
  }
  return root;
}
const after = (s: string, end: string, from: number) => { const n = s.indexOf(end, from); return n < 0 ? s.length : n + end.length; };

export const kids = (t: Tag | undefined, name?: string): Tag[] => (t?.in.filter((x): x is Tag => typeof x !== "string" && (!name || x.name === name)) ?? []);
export const kid = (t: Tag | undefined, ...path: string[]): Tag | undefined => { let x = t; for (const p of path) x = x?.in.find((k): k is Tag => typeof k !== "string" && k.name === p); return x; };
/** Every tag of that name, however deep. */
export function* all(t: Tag | undefined, name: string): Generator<Tag> { for (const k of t?.in ?? []) if (typeof k !== "string") { if (k.name === name) yield k; yield* all(k, name); } }
export const words = (t: Tag | undefined): string => (t ? t.in.map((x) => (typeof x === "string" ? x : words(x))).join("") : "");
