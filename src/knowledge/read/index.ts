// Reads one file of any kind into headings, text and tables. What it is, is told from what is in it before its name.
import { Compound, lettersIn, readEmail, readMsg } from "./email.ts";
import { readHtml } from "./html.ts";
import { readMarkdown, readText } from "./markdown.ts";
import { readPdf } from "./pdf.ts";
import { readCsv, readSheet } from "./sheet.ts";
import { readSlides } from "./slides.ts";
import { Unreadable, type Doc } from "./types.ts";
import { readWord } from "./word.ts";
import { Zip } from "./zip.ts";
export { Unreadable, tableText, type Block, type Doc } from "./types.ts";

/** Changed when any reader gives something else for the same file, so that a build reads everything again. */
export const READERS = 1;
const MOST = 300 * 1024 * 1024;

const PLAIN: Record<string, (text: string) => Doc> = { md: readMarkdown, markdown: readMarkdown, mdx: readMarkdown, txt: readText, text: readText, csv: readCsv, tsv: readCsv, vtt: spoken, srt: spoken };
const HTML = /^(html?|xhtml|mhtml?)$/;
/** Files that hold nothing to read for this, by why. */
const NOT: [RegExp, string][] = [
  [/^(png|jpe?g|gif|webp|bmp|tiff?|heic|svg|ico)$/, "it is a picture: words in it need text recognition first"],
  [/^(mp3|m4a|wav|mp4|mov|avi|webm|mkv)$/, "it is a recording: it needs a transcript, saved as text"],
  [/^(rtf|pages|numbers|key|odt|ods|odp|epub|xps|wpd|one)$/, "this kind of file is not read here: save it as Word, Excel, PowerPoint or PDF"],
  [/^(zip|7z|rar|gz|tar)$/, "it is packed: unpack it into the folder"],
  [/^(js|ts|css|json|xml|ya?ml|exe|dll|bin|sqlite|db|woff2?|ttf)$/, "it is not a document"],
];

export const extension = (name: string) => /\.([a-z\d]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
/** Whether a file of this name is worth opening, or why it is not. */
export const cannot = (name: string): string | undefined => NOT.find(([r]) => r.test(extension(name)))?.[1];

/** Text from bytes: as the file says, else UTF-8, else the old Western set Windows used. */
export function decode(data: Uint8Array, said?: string): string {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  if (data[0] === 0xfe && data[1] === 0xff) return new TextDecoder("utf-16be").decode(data);
  if (said && !/^utf-?8$/i.test(said)) { try { return new TextDecoder(said).decode(data); } catch { /* a name nobody knows */ } }
  try { return new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { return new TextDecoder("windows-1252").decode(data); }
}
const charset = (data: Uint8Array, type?: string) => /charset=["']?([\w-]+)/i.exec(type ?? "")?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(Buffer.from(data.buffer, data.byteOffset, Math.min(data.byteLength, 2048)).toString("latin1"))?.[1];

/** `type`: what a server said it was. Throws `Unreadable` with the reason. */
export async function read(data: Uint8Array, name: string, type = "", address?: string): Promise<Doc> {
  if (!data.byteLength) throw new Unreadable("it is empty");
  if (data.byteLength > MOST) throw new Unreadable("it is larger than 300 MB");
  const ext = extension(name), start = Buffer.from(data.buffer, data.byteOffset, Math.min(1024, data.byteLength)).toString("latin1");
  if (start.slice(0, 1024).includes("%PDF-")) return readPdf(data);
  if (start.startsWith("PK\x03\x04")) {
    const parts = new Zip(data);
    if (parts.has("ppt/presentation.xml")) return readSlides(data);
    if (parts.has("xl/workbook.xml")) return readSheet(data);
    if (parts.names().some((n) => /^word\/document\d*\.xml$/.test(n))) return readWord(data);
    if (parts.has("xl/workbook.bin")) throw new Unreadable("it is a binary workbook: save it as .xlsx");
    throw new Unreadable(cannot(name) ?? "it is packed: unpack it into the folder");
  }
  if (start.startsWith("\xd0\xcf\x11\xe0")) {
    if (ext === "msg") return readMsg(data);
    let names: string[] = [];
    try { names = new Compound(data).entries.map((e) => e.name); } catch { /* told by its name below */ }
    if (names.includes("EncryptedPackage")) throw new Unreadable("it needs a password");
    if (names.includes("__properties_version1.0")) return readMsg(data);
    throw new Unreadable(names.includes("WordDocument") || ext === "doc" ? "it is in Word's format from before 2007: save it as .docx" : names.includes("Workbook") || names.includes("Book") || ext === "xls" ? "it is in Excel's format from before 2007: save it as .xlsx" : names.includes("PowerPoint Document") || ext === "ppt" ? "it is in PowerPoint's format from before 2007: save it as .pptx" : "this kind of file is not known here");
  }
  if (ext === "pdf") throw new Unreadable("it is called a PDF and is not one");
  if (/^(docx|xlsx|pptx)$/.test(ext)) throw new Unreadable("the file is damaged");
  if (ext === "eml" || type.startsWith("message/rfc822")) return readEmail(data);
  if (ext === "mbox") {
    const all = lettersIn(data), blocks: Doc["blocks"] = [], inside: NonNullable<Doc["inside"]> = [];
    for (const m of all) { const d = await readEmail(m); blocks.push({ is: "head", level: 1, text: d.title ?? "No subject" }, ...d.blocks.map((b) => (b.is === "head" ? { ...b, level: b.level + 1 } : b))); inside.push(...(d.inside ?? [])); }
    return { blocks, ...(inside.length ? { inside } : {}) };
  }
  if (HTML.test(ext) || /^(text\/html|application\/xhtml)/.test(type)) {
    if (/^mhtml?$/.test(ext)) throw new Unreadable("it is a saved web archive: save the page as HTML or PDF");
    return readHtml(decode(data, charset(data, type)), address).doc;
  }
  const no = cannot(name);
  if (no) throw new Unreadable(no);
  const by = PLAIN[ext] ?? (/^text\/markdown/.test(type) ? readMarkdown : /^text\/csv/.test(type) ? readCsv : /^text\/plain/.test(type) || !ext ? readText : undefined);
  if (/[\x00-\x08]/.test(start) && !start.startsWith("\xff\xfe") && !start.startsWith("\xfe\xff")) throw new Unreadable("this kind of file is not known here");
  if (!by) throw new Unreadable("this kind of file is not known here");
  return by(decode(data, charset(new Uint8Array(0), type)));
}

/** Subtitles: what was said, without the times. */
function spoken(text: string): Doc {
  const said = text.replace(/\r/g, "").split("\n").filter((l) => l.trim() && !/^(WEBVTT|NOTE\b|\d+$)|-->/.test(l.trim())).map((l) => l.replace(/<[^>]+>/g, "").trim());
  return { blocks: said.length ? [{ is: "text", text: said.filter((l, i) => l !== said[i - 1]).join("\n") }] : [] };
}
