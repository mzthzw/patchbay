// Questions with agreed answers, given word for word: YAML, CSV, or Markdown with a question to each heading.
import { parse as yaml } from "yaml";
import { csvRows } from "./read/sheet.ts";
import { readMarkdown } from "./read/markdown.ts";
import { dayOf, line, tableText, Unreadable } from "./read/types.ts";

export interface Agreed { question: string; answer: string; /** Other ways it is asked. */ also: string[]; readers?: string[]; /** The last day it holds. */ until?: string; changed?: string; link?: string; line?: number }

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : typeof v === "string" ? v.split(/[;|\n]/) : []).map(line).filter(Boolean);
const NAMES: Record<string, RegExp> = { question: /^(?:question|q|ask|title)$/i, answer: /^(?:answer|a|reply|response|text)$/i, also: /^(?:also|or|aliases|variants|other ways.*|alternatives)$/i, readers: /^(?:readers|groups?|for|audience)$/i, until: /^(?:until|expires?|valid (?:to|until)|review by)$/i, changed: /^(?:changed|updated|date|reviewed)$/i, link: /^(?:link|url|source)$/i };
type Field = keyof typeof NAMES;

function one(f: Record<string, unknown>, at?: number): Agreed | undefined {
  const get = (n: Field) => Object.entries(f).find(([k]) => NAMES[n]!.test(k.trim()))?.[1];
  const question = line(String(get("question") ?? "")), answer = String(get("answer") ?? "").trim();
  if (!question || !answer) return undefined;
  const readers = list(get("readers")), until = dayOf(get("until")), changed = dayOf(get("changed")), link = get("link");
  return { question, answer, also: list(get("also")), ...(readers.length ? { readers } : {}), ...(until ? { until } : {}), ...(changed ? { changed } : {}), ...(typeof link === "string" && /^https?:/.test(link) ? { link } : {}), ...(at ? { line: at } : {}) };
}

export function readAnswers(text: string, name: string): { answers: Agreed[]; left: { what: string; why: string }[]; title?: string; changed?: string } {
  const left: { what: string; why: string }[] = [], answers: Agreed[] = [];
  const no = (what: string) => left.push({ what, why: "it has no question or no answer" });
  if (/\.ya?ml$/i.test(name)) {
    let said: unknown;
    try { said = yaml(text); } catch (e) { throw new Unreadable(`the YAML cannot be read: ${line((e as Error).message).slice(0, 160)}`); }
    const top = said as Record<string, unknown> | unknown[], all = Array.isArray(top) ? top : (top?.answers ?? top?.questions ?? top?.faq ?? Object.entries(top ?? {}).filter(([, v]) => typeof v === "string").map(([question, answer]) => ({ question, answer })));
    if (!Array.isArray(all)) throw new Unreadable("there is no list of questions in it");
    all.forEach((x, i) => { const a = x && typeof x === "object" ? one(x as Record<string, unknown>) : undefined; if (a) answers.push(a); else no(`entry ${i + 1}`); });
    const about = Array.isArray(top) ? {} : top, changed = dayOf(about.changed ?? about.updated);
    return { answers, left, ...(typeof about.title === "string" ? { title: about.title } : {}), ...(changed ? { changed } : {}) };
  }
  if (/\.(csv|tsv)$/i.test(name)) {
    const { rows, lines } = csvRows(text), head = rows[0] ?? [];
    if (!head.some((h) => NAMES.question!.test(h)) || !head.some((h) => NAMES.answer!.test(h))) throw new Unreadable('its first row names no "question" and "answer" columns');
    rows.slice(1).forEach((r, i) => { const a = one(Object.fromEntries(head.map((h, c) => [h, r[c] ?? ""])), lines[i + 1]); if (a) answers.push(a); else no(`row ${lines[i + 1]}`); });
    return { answers, left };
  }
  const doc = readMarkdown(text);
  let now: { question: string; line?: number; body: string[] } | undefined;
  const end = () => {
    if (!now) return;
    const fields: Record<string, unknown> = { question: now.question };
    const body = now.body.join("\n\n").split("\n").filter((l) => { const m = /^\s*[-*]?\s*\*{0,2}(also|also asked|until|readers|link|changed)\*{0,2}\s*:\s*\*{0,2}\s*(.+)$/i.exec(l); if (!m) return true; const k = m[1]!.toLowerCase().split(" ")[0]!; fields[k] = k === "also" ? [...list(fields.also), ...list(m[2])] : k === "readers" ? m[2]!.split(",") : m[2]; return false; }).join("\n").trim();
    const a = one({ ...fields, answer: body }, now.line);
    if (a) answers.push(a); else no(`"${now.question}"`);
  };
  const deepest = Math.max(0, ...doc.blocks.map((b) => (b.is === "head" ? b.level : 0)));
  for (const b of doc.blocks) {
    // Headings over groups of questions are not questions.
    if (b.is === "head") { end(); now = { question: b.text, ...(b.line ? { line: b.line } : {}), body: [] }; if (b.level < deepest && !/\?$/.test(b.text)) now = undefined; }
    else if (now) now.body.push(b.is === "table" ? tableText(b.head, b.rows) : b.text);
  }
  end();
  if (!answers.length) throw new Unreadable("it has no heading with an answer under it");
  return { answers, left, ...(doc.title ? { title: doc.title } : {}), ...(doc.changed ? { changed: doc.changed } : {}) };
}
