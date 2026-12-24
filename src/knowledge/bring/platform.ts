// Items read from a platform with a call in the catalogue: help articles, policies, files, past tickets. The call is given
// from outside, so this knows nothing of any platform.
import type { Bytes, Listed, Read } from "../../runtime/ports.ts";
import { Unread } from "../../runtime/ports.ts";
import { read as readFile, READERS, Unreadable, type Block, type Doc } from "../read/index.ts";
import { readHtml } from "../read/html.ts";
import { readMarkdown } from "../read/markdown.ts";
import { dayOf, line, tableText } from "../read/types.ts";
import type { FromPlatform } from "../types.ts";
import { sum } from "./folder.ts";
import type { Item, Listing, Opened } from "./types.ts";

/** "fields.summary", "attachments[0].name" or "columns[id=status].value" in one item. */
export function field(item: unknown, path: string): unknown {
  let now: any = item;
  for (const [, name, inside] of path.matchAll(/([^.[\]]+)|\[([^\]]+)\]/g)) {
    if (now === null || now === undefined) return undefined;
    if (inside !== undefined) { const is = /^([\w-]+)=(.*)$/.exec(inside); now = Array.isArray(now) ? (is ? now.find((x) => String(x?.[is[1]!]) === is[2]) : now[Number(inside)]) : undefined; }
    else now = Array.isArray(now) ? now.map((x) => x?.[name!]).filter((x) => x !== undefined) : Object.hasOwn(Object(now), name!) ? now[name!] : undefined;
  }
  return now;
}
/** {name} in a text by the item's field. Whole of the text: as it is, so a number stays one. */
export function filled(value: unknown, item: unknown, forLink = false): any {
  if (typeof value === "string") {
    const one = /^\{([^{}]+)\}$/.exec(value);
    if (one && !forLink) return field(item, one[1]!);
    return value.replace(/\{([^{}]+)\}/g, (_, p: string) => { const v = field(item, p); return forLink ? encodeURIComponent(String(v ?? "")).replace(/%2F/g, "/") : String(v ?? ""); });
  }
  if (Array.isArray(value)) return value.map((v) => filled(v, item, forLink));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, filled(v, item, forLink)]));
  return value;
}
const said = (v: unknown): string => (v === null || v === undefined ? "" : Array.isArray(v) ? v.map(said).filter(Boolean).join("\n\n") : typeof v === "object" ? textOf(v) : String(v));
/** Rich text that comes as a tree (Atlassian's and others'): its words, a line to each block. */
function textOf(v: object): string {
  const n = v as { text?: unknown; type?: unknown; content?: unknown; value?: unknown; body?: unknown };
  if (typeof n.text === "string") return n.text;
  if (Array.isArray(n.content)) { const inline = /^(paragraph|heading|text|codeBlock)$/.test(String(n.type)); return n.content.map((c) => (c && typeof c === "object" ? textOf(c) : said(c))).filter(Boolean).join(inline ? "" : "\n\n"); }
  if (typeof n.value === "string") return n.value;
  if (typeof n.body === "string") return n.body;
  return "";
}
const blocksOf = (text: string): Block[] => (/<(p|div|h[1-6]|ul|ol|table|br|span|strong|a)\b[^>]*>/i.test(text) ? readHtml(text).doc.blocks : readMarkdown(text).blocks);

export function listOf(got: unknown): unknown[] {
  if (Array.isArray(got)) return got;
  if (!got || typeof got !== "object") return [];
  const g = got as Record<string, unknown>;
  if (Array.isArray(g.list)) return g.list;
  const all = Object.values(g).filter(Array.isArray) as unknown[][];
  return all.sort((a, b) => b.length - a.length)[0] ?? [];
}

export async function platform(from: FromPlatform, read: Read, live: boolean): Promise<Listing> {
  const got = (await read(from.call, from.with ?? {}, undefined, { pages: from.pages ?? 200 })) as Listed | unknown;
  const list = listOf(got), more = !!(got as Listed)?.more, left: { what: string; why: string }[] = [], key = from.key ?? "id", items: Item[] = [];
  let out = 0;
  for (const x of list) {
    const id = field(x, key);
    if (id === undefined || id === null || typeof id === "object") { left.push({ what: `an item of ${from.call}`, why: `it has no ${key}` }); continue; }
    if (Object.entries(from.not ?? {}).some(([k, v]) => String(field(x, k)) === String(v))) { out++; continue; }
    const title = line(said(field(x, from.title))) || String(id), changed = from.changed ? dayOf(field(x, from.changed)) : undefined;
    const stamp = from.changed ? String(field(x, from.changed) ?? "") : "", mark = stamp || !from.open ? `${sum(JSON.stringify([stamp || x, title, from.text, from.open ?? null]))}-${READERS}` : undefined;
    const link = from.link ? filled(from.link, x, true) as string : undefined;
    const check = from.may ?? (from.open && { call: from.open.call, with: from.open.with });
    const may = live && check ? filled(check.with, x) as Record<string, unknown> : undefined;
    const doc = (blocks: Block[], more: Partial<Doc> = {}): Doc => ({ ...more, title, blocks, ...(changed ?? more.changed ? { changed: changed ?? more.changed! } : {}), ...(link && /^https?:/.test(link) ? { link } : {}) });
    items.push({ path: String(id), ...(mark ? { mark } : {}), async open(before): Promise<Opened> {
      const own = from.text.map((f) => said(field(x, f))).filter((t) => t.trim());
      let blocks = own.flatMap(blocksOf), extra: Partial<Doc> = {}, bytes = 0, now = mark;
      if (from.open) {
        let body: unknown;
        try { body = await read(from.open.call, filled(from.open.with, x), undefined, from.open.file ? { file: true } : undefined); }
        catch (e) { if (e instanceof Unread) return e.status === 404 || e.status === 410 ? { is: "gone" } : { is: "left", why: `it could not be opened: ${line(e.message).slice(0, 140)}`, keep: true }; throw e; }
        if (from.open.file) {
          const b = body as Bytes, name = said(field(x, from.open.file)) || b.name || title;
          now ??= `${sum(b.data)}-${READERS}`; bytes = b.data.length;
          if (before?.mark === now) return { is: "same", mark: now };
          try { extra = await readFile(b.data, name, b.type); } catch (e) { if (e instanceof Unreadable) return { is: "left", why: e.message }; throw e; }
          blocks = [...blocks, ...extra.blocks!];
        } else {
          const texts = (from.open.text ?? from.text).map((f) => said(field(body, f))).filter((t) => t.trim());
          now ??= `${sum(JSON.stringify([title, texts]))}-${READERS}`;
          if (before?.mark === now) return { is: "same", mark: now };
          blocks = [...blocks, ...texts.flatMap(blocksOf)];
        }
      }
      if (!blocks.length) return { is: "left", why: `there are no words in ${[...from.text, ...(from.open?.text ?? [])].join(", ") || "it"}` };
      return { is: "doc", doc: doc(blocks, extra), mark: now!, bytes: bytes || blocks.reduce((n, b) => n + (b.is === "table" ? tableText(b.head, b.rows).length : b.text.length), 0), ...(may ? { may } : {}) };
    } });
  }
  return { items, whole: () => (more ? `only the first ${list.length} were listed` : true), left: () => (out ? [...left, { what: `${out} ${out === 1 ? "item" : "items"} of ${from.id}`, why: `left out by "not" in base.yaml` }] : left) };
}
