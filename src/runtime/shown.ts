// What a write would send, line by line, for the person who says yes or no to it. Many platforms wrap a mail or a note three
// deep; a person wants To, Subject and the words. Nothing is left out: what does not fit is counted and said.
import { isObject } from "./calls.ts";
import { cutTo } from "./kit.ts";
import { text } from "./values.ts";

export interface Line { name: string; value: string; was?: string }
const MOST = 24, LONG = 4000;

export const label = (k: string) => {
  const s = k.replace(/Recipients$/, "").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().trim() || k;
  return s[0]!.toUpperCase() + s.slice(1);
};
const later = (s: string) => s.replace(/⟦([^⟧]*)⟧/g, "(known once it is made)");
const plain = (v: unknown): string => later(typeof v === "string" ? (v.length > LONG ? `${v.slice(0, LONG)} … and ${v.length - LONG} more characters` : v) : typeof v === "boolean" ? (v ? "Yes" : "No") : text(v));
const empty = (v: unknown): boolean => v === null || v === undefined || v === "" || (typeof v === "object" && !Object.values(v as object).some((x) => !empty(x)));
/** Says how the words beside it are written and nothing about them. */
const ABOUT = /^(contentType|content_type|mimeType|mime_type|format|encoding|type)$/i, WORDS = /^(content|value|text|body|data|html|plain)$/i;

/** One value where an object is only a wrapping: a mail address, words beside how they are written, a reference by id. */
function one(v: unknown): string | undefined {
  if (Array.isArray(v)) { const all = v.filter((x) => !empty(x)).map(one); return all.every((x) => x !== undefined) ? all.join(", ") : undefined; }
  if (!isObject(v)) return empty(v) ? "" : plain(v);
  const has = Object.entries(v).filter(([, x]) => !empty(x));
  if (has.length === 1) return typeof has[0]![1] === "object" || WORDS.test(has[0]![0]) || /^(id|address|email|key|name|\w*(Id|_id|ID))$/.test(has[0]![0]) ? one(has[0]![1]) : undefined;
  const address = v.address ?? v.email, words = has.filter(([k]) => WORDS.test(k));
  if (typeof address === "string" && has.every(([k]) => /^(address|email|name|displayName)$/.test(k))) return `${plain(v.name ?? v.displayName)} <${plain(address)}>`;
  if (words.length === 1 && typeof words[0]![1] === "string" && has.every(([k]) => WORDS.test(k) || ABOUT.test(k))) return plain(words[0]![1]);
  return undefined;
}

/** A mail as Gmail takes it: whole, and coded. A person sees who it goes to and what it says. */
function mail(v: unknown): Line[] | undefined {
  if (typeof v !== "string" || v.length < 20 || !/^[\w+/=-]+$/.test(v)) return undefined;
  const s = Buffer.from(v, "base64").toString("utf8"), cut = /\r?\n\r?\n/.exec(s);
  if (!cut || s.includes("\ufffd")) return undefined;
  const heads = s.slice(0, cut.index).replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).map((l) => /^([\w-]+):\s*(.*)$/.exec(l));
  if (!heads.length || heads.some((h) => !h)) return undefined;
  return [...heads.flatMap((h) => (/^(to|cc|bcc|from|subject|reply-to)$/i.test(h![1]!) ? [{ name: label(h![1]!), value: plain(h![2]) }] : [])), { name: "Message", value: plain(s.slice(cut.index + cut[0].length).trim()) }];
}

/** `coins`: amounts sent in pence, by their path, as people write them. */
export function linesOf(given: Record<string, unknown>, coins: Record<string, string> = {}, was?: Record<string, unknown>): Line[] {
  const out: { path: string[]; line: Line }[] = [];
  let more = 0;
  const add = (path: string[], line: Line) => { if (out.length >= MOST) more++; else out.push({ path, line }); };
  const nameFor = (path: string[]) => { const own = path.filter((k) => !/^\d+$/.test(k)), last = own.at(-1) ?? ""; return label(WORDS.test(last) && own.length > 1 ? own.at(-2)! : last); };
  const old = (path: string[]) => path.reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], was);
  const walk = (v: unknown, path: string[]): void => {
    if (empty(v) && old(path) === undefined) return;
    const coin = coins[path.join(".")], raw = path.at(-1) === "raw" ? mail(v) : undefined;
    if (raw) return raw.forEach((l) => add([...path, l.name], l));
    const s = coin ?? (typeof v === "object" && v !== null && Object.keys(coins).some((k) => k.startsWith(`${path.join(".")}.`)) ? undefined : one(v));
    if (s !== undefined) {
      const before = was && old(path) !== undefined ? one(old(path)) ?? cutTo(old(path), 1500) : undefined;
      return add(path, { name: nameFor(path), value: s, ...(before !== undefined && before !== s ? { was: before } : {}) });
    }
    if (Array.isArray(v)) {
      // Lines of an invoice, one to a line of its own.
      v.forEach((x, i) => {
        const at = [...path, String(i)];
        if (!isObject(x)) return walk(x, at);
        const inner = linesOf(x, Object.fromEntries(Object.entries(coins).flatMap(([k, c]) => (k.startsWith(`${at.join(".")}.`) ? [[k.slice(at.join(".").length + 1), c]] : []))));
        add(at, { name: v.length > 1 ? `${label(path.at(-1) ?? "Item")} ${i + 1}` : label(path.at(-1) ?? "Item"), value: inner.map((l) => `${l.name}: ${l.value}`).join("; ") });
      });
    } else if (isObject(v)) for (const [k, x] of Object.entries(v)) walk(x, [...path, k]);
  };
  for (const [k, v] of Object.entries(given)) walk(v, [k]);
  // Two of one name say whose they are: "Customer name", "Supplier name".
  const lines = out.map(({ path, line }) => {
    const twins = out.filter((o) => o.line.name === line.name).length > 1, own = path.filter((k) => !/^\d+$/.test(k));
    return twins && own.length > 1 && !/\d$/.test(line.name) ? { ...line, name: `${label(own.at(-2)!)} ${line.name[0]!.toLowerCase()}${line.name.slice(1)}` } : line;
  });
  return more ? [...lines, { name: "And", value: `${more} more fields, not shown here` }] : lines;
}

const TO = /^(to|to_?recipients|recipients?|to_?(address|email|number|user)|channel|channel_?(id|name)|chat_?id|conversation_?id|team_?id|user_?id|phone_?number)$/i;
/** Who something sent goes to, however deep it stands. */
export function goesTo(given: unknown, deep = 4): string | undefined {
  if (!isObject(given)) return undefined;
  if (typeof given.raw === "string") { const to = mail(given.raw)?.find((l) => l.name === "To"); if (to) return to.value; }
  for (const [k, v] of Object.entries(given)) if (TO.test(k) && !empty(v)) { const s = one(v); if (s) return s.length > 120 ? `${s.slice(0, 117)}...` : s; }
  if (deep) for (const v of Object.values(given)) if (isObject(v)) { const s = goesTo(v, deep - 1); if (s) return s; }
  return undefined;
}
