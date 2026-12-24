// Email: .eml, .mbox and Outlook's .msg. Who, when and about what, the text, and any files attached to it.
import { readHtml } from "./html.ts";
import { dayOf, line, Unreadable, type Block, type Doc } from "./types.ts";

export const readEmail = async (data: Uint8Array): Promise<Doc> => letterDoc(await openEmail(data));
export const readMsg = (data: Uint8Array): Doc => letterDoc(openMsg(data));

/** One message as it came. `date` is as 2026-03-31T09:12:00.000Z where it can be told. */
export interface Letter { subject: string; from: string; to: string; date: string; text: string; html: string; files: { name: string; data: Uint8Array; type?: string }[] }
export async function openEmail(data: Uint8Array): Promise<Letter> {
  const { default: PostalMime } = await import("postal-mime");
  let mail;
  try { mail = await PostalMime.parse(data); } catch (e) { throw new Unreadable(`the message is damaged: ${line((e as Error).message).slice(0, 100)}`); }
  const who = (a: { name?: string; address?: string } | undefined) => (a ? line(a.name && a.address && a.name !== a.address ? `${a.name} <${a.address}>` : a.address || a.name || "") : "");
  if (!mail.from && !mail.subject && !mail.text && !mail.html) throw new Unreadable("there is no message in it");
  return {
    subject: mail.subject ?? "", from: who(mail.from as { name?: string; address?: string } | undefined), to: (mail.to ?? []).map((t) => who(t as { name?: string; address?: string })).join(", "), date: mail.date ?? "",
    text: mail.text ?? "", html: mail.html ?? "",
    files: (mail.attachments ?? []).filter((a) => a.disposition !== "inline" || !/^image\//.test(a.mimeType)).map((a, i) => ({ name: a.filename || `attachment ${i + 1}`, data: typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content), type: a.mimeType })),
  };
}

function letterDoc(m: Letter): Doc {
  const day = dayOf(m.date) ?? (m.date && !Number.isNaN(Date.parse(m.date)) ? new Date(m.date).toISOString().slice(0, 10) : undefined);
  const blocks: Block[] = [];
  const top = [m.from && `From ${m.from}`, m.to && `to ${m.to}`, day && `on ${day}`].filter(Boolean).join(" ");
  if (top) blocks.push({ is: "text", text: top });
  const [own, earlier] = m.text.trim() ? parted(m.text) : ["", ""];
  if (own) for (const p of own.split(/\n\s*\n+/)) blocks.push({ is: "text", text: p.trim() });
  else if (m.html) blocks.push(...readHtml(m.html).doc.blocks);
  if (earlier) blocks.push({ is: "head", level: 2, text: "Earlier in the thread" }, ...earlier.split(/\n\s*\n+/).map((p) => ({ is: "text" as const, text: p.trim() })));
  return { title: line(m.subject.replace(/^(?:\s*(?:re|fw|fwd|aw|wg|tr)\s*:)+/i, "")) || "No subject", blocks: blocks.filter((b) => b.is !== "text" || b.text), ...(day ? { changed: day } : {}), ...(m.files.length ? { inside: m.files } : {}) };
}
/** What this message says, and what it answers. The part under "-- " is a signature and goes. */
function parted(text: string): [string, string] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const cut = lines.findIndex((l, i) => /^\s*-{2,}\s*(?:original message|forwarded message|ursprüngliche nachricht|message d'origine)\s*-{2,}/i.test(l) || (/^\s*(?:on|am|le|el)\s.{6,200}(?:wrote|schrieb|a écrit|escribió)\s*:\s*$/i.test(l) || (/^\s*on\s.{6,}$/i.test(l) && /wrote:\s*$/i.test(lines[i + 1] ?? ""))) || (/^\s*_{10,}\s*$/.test(l) && /^\s*from:/i.test(lines[i + 1] ?? "")) || (/^\s*>/.test(l) && lines.slice(i).every((x) => !x.trim() || /^\s*>/.test(x))));
  const tidy = (l: string[]) => { const s = l.findIndex((x) => x === "-- " || x === "--"); return (s >= 0 ? l.slice(0, s) : l).map((x) => x.replace(/^\s*(?:>\s?)+/, "")).join("\n").trim(); };
  return cut < 0 ? [tidy(lines), ""] : [tidy(lines.slice(0, cut)), tidy(lines.slice(cut))];
}

/** Several messages in one file, one after another. */
export function lettersIn(data: Uint8Array): Uint8Array[] {
  const text = Buffer.from(data.buffer, data.byteOffset, data.byteLength), out: Uint8Array[] = [];
  let from = 0;
  for (let i = text.indexOf("\nFrom ", 0, "latin1"); i >= 0; i = text.indexOf("\nFrom ", i + 1, "latin1")) {
    if (!/^From \S+ +\w{3} \w{3}/.test(text.toString("latin1", i + 1, i + 80))) continue;
    out.push(text.subarray(from, i)); from = i + 1;
  }
  out.push(text.subarray(from));
  return out.map((m) => { const nl = m.indexOf(10); return /^From /.test(Buffer.from(m.buffer, m.byteOffset, 5).toString("latin1")) ? m.subarray(nl + 1) : m; }).filter((m) => m.length > 20);
}

// ---- Outlook's own file, and how to tell an old Office file from one with a password

interface Entry { name: string; kind: number; left: number; right: number; child: number; start: number; size: number }
export class Compound {
  #d: Buffer; #fat: number[] = []; #mini: number[] = []; #sector: number; #small: number; #under: number; #body: Buffer;
  entries: Entry[] = [];
  constructor(data: Uint8Array) {
    const d = (this.#d = Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    this.#sector = 1 << d.readUInt16LE(30); this.#small = 1 << d.readUInt16LE(32); this.#under = d.readUInt32LE(56);
    const tables: number[] = [];
    for (let i = 0; i < 109; i++) { const s = d.readUInt32LE(76 + i * 4); if (s < 0xfffffffa) tables.push(s); }
    for (let s = d.readUInt32LE(68), n = 0; s < 0xfffffffa && n < 10_000; n++) { const at = this.#at(s); for (let i = 0; i < this.#sector / 4 - 1; i++) { const x = d.readUInt32LE(at + i * 4); if (x < 0xfffffffa) tables.push(x); } s = d.readUInt32LE(at + this.#sector - 4); }
    for (const s of tables) for (let i = 0, at = this.#at(s); i < this.#sector / 4 && at + i * 4 + 4 <= d.length; i++) this.#fat.push(d.readUInt32LE(at + i * 4));
    const list = this.#chain(d.readUInt32LE(48));
    for (let i = 0; i + 128 <= list.length; i += 128) this.entries.push({ name: list.toString("utf16le", i, i + Math.max(0, list.readUInt16LE(i + 64) - 2)), kind: list[i + 66]!, left: list.readUInt32LE(i + 68), right: list.readUInt32LE(i + 72), child: list.readUInt32LE(i + 76), start: list.readUInt32LE(i + 116), size: list.readUInt32LE(i + 120) });
    const small = this.#chain(d.readUInt32LE(60));
    for (let i = 0; i + 4 <= small.length; i += 4) this.#mini.push(small.readUInt32LE(i));
    this.#body = this.entries[0] ? this.#chain(this.entries[0].start) : Buffer.alloc(0);
  }
  #at(sector: number) { return (sector + 1) * this.#sector; }
  #chain(start: number): Buffer { const out: Buffer[] = []; for (let s = start, n = 0; s < 0xfffffffa && n <= this.#fat.length; s = this.#fat[s] ?? 0xfffffffe, n++) out.push(this.#d.subarray(this.#at(s), this.#at(s) + this.#sector)); return Buffer.concat(out); }
  bytes(e: Entry): Buffer {
    if (e.size >= this.#under) return this.#chain(e.start).subarray(0, e.size);
    const out: Buffer[] = [];
    for (let s = e.start, n = 0; s < 0xfffffffa && n <= this.#mini.length; s = this.#mini[s] ?? 0xfffffffe, n++) out.push(this.#body.subarray(s * this.#small, (s + 1) * this.#small));
    return Buffer.concat(out).subarray(0, e.size);
  }
  inside(e: Entry): Entry[] { const out: Entry[] = [], walk = (i: number, deep: number) => { const x = this.entries[i]; if (!x || i === 0xffffffff || deep > 5000 || out.includes(x)) return; walk(x.left, deep + 1); out.push(x); walk(x.right, deep + 1); }; walk(e.child, 0); return out; }
}

export function openMsg(data: Uint8Array): Letter {
  let file: Compound;
  try { file = new Compound(data); } catch { throw new Unreadable("the message is damaged"); }
  const root = file.entries[0], top = root ? file.inside(root) : [];
  const get = (among: Entry[], id: string): string | undefined => {
    const wide = among.find((e) => e.name.toUpperCase() === `__SUBSTG1.0_${id}001F`), narrow = among.find((e) => e.name.toUpperCase() === `__SUBSTG1.0_${id}001E`);
    return wide ? file.bytes(wide).toString("utf16le").replace(/\0+$/, "") : narrow ? new TextDecoder("windows-1252").decode(file.bytes(narrow)).replace(/\0+$/, "") : undefined;
  };
  const raw = (among: Entry[], id: string) => { const e = among.find((x) => x.name.toUpperCase() === `__SUBSTG1.0_${id}0102`); return e && file.bytes(e); };
  const said = get(top, "1000"), html = raw(top, "1013"), subject = get(top, "0037");
  if (said === undefined && !html && subject === undefined) throw new Unreadable("there is no message in it");
  const set = top.find((e) => e.name === "__properties_version1.0"), props = set && file.bytes(set);
  let date = "";
  if (props) for (let i = 32; i + 16 <= props.length; i += 16) { const tag = props.readUInt32LE(i); if (tag === 0x00390040 || (tag === 0x0e060040 && !date)) { const t = Number(props.readBigUInt64LE(i + 8) / 10_000n) - 11_644_473_600_000; if (t > 0) date = new Date(t).toISOString(); } }
  const from = [get(top, "0C1A"), get(top, "5D01") ?? get(top, "0C1F")].filter((x): x is string => !!x && !x.startsWith("/O=") && !x.startsWith("/o="));
  const files = top.filter((e) => /^__attach_version/i.test(e.name)).flatMap((e) => { const i = file.inside(e), body = raw(i, "3701"); return body ? [{ name: get(i, "3707") ?? get(i, "3704") ?? get(i, "3001") ?? "attachment", data: new Uint8Array(body) }] : []; });
  return { subject: subject ?? "", from: from.length > 1 && from[0] !== from[1] ? `${from[0]} <${from[1]}>` : from[0] ?? "", to: get(top, "0E04") ?? "", date, text: said ?? "", html: html ? new TextDecoder("utf-8").decode(html) : "", files };
}
