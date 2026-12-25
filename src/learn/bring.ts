// Files as they come, to sources ready to be read: what each is, who is staff in it, and personal details taken out. The
// files are read again from where they are each time one is added, so nothing taken out has to be kept to number it the same.
import { createHash } from "node:crypto";
import { cannot, decode, extension, read, Unreadable, type Block, type Doc } from "../knowledge/read/index.ts";
import { lettersIn, openEmail, openMsg, type Letter } from "../knowledge/read/email.ts";
import { Zip } from "../knowledge/read/zip.ts";
import { automation, exported, letters, plain, severalTexts, side, spokenText, subtitles, type Talk, type Turn } from "./formats.ts";
import { hide, type Hid, type Rough } from "./hide.ts";
import { fold, GIVEN } from "./names.ts";
import { domain, ownNames, tell } from "./speakers.ts";
import type { Line, Opened, Source, SourceKind } from "./types.ts";

export interface File { name: string; data: Uint8Array }
/** One source before anything is taken out of it. Never written down. */
export interface Piece { file: string; /** Which of several in one file. */ nth?: number; kind: SourceKind; title: string; on?: string; tool?: string; talk?: Talk; lines?: Line[]; columns?: string[]; steps?: number; pages?: number; failed?: string; notes?: Record<string, string> }

const SOUND = /^(mp3|m4a|wav|mp4|mov|avi|webm|mkv|ogg|opus|flac|aac|amr|wma|3gp)$/;
/** Said when a recording is brought. No speech is turned into text here. */
export const RECORDING = "It is a recording, and a transcript is needed. The tool it was recorded with may have one already: Zoom, Teams, Google Meet, Dialpad, Gong, Amazon Connect and Genesys all keep them to download. Word on the web turns a recording into text under Dictate, Transcribe. Whisper, which is free, does it on your own computer, so the recording goes nowhere. Save it as .vtt, .srt, .docx or .txt and bring that.";

const nameOf = (file: string) => file.replace(/^.*[\\/]/, "").replace(/\.[a-z\d]{1,5}$/i, "").replace(/[_-]+/g, " ").trim();
const dayIn = (s: string): string | undefined => { const m = /(20\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?([0-2]\d|3[01])(?!\d)/.exec(s); return m ? `${m[1]}-${m[2]}-${m[3]}` : undefined; };

/** Everything in one file. A file that cannot be read comes back as one piece that says why, and the rest goes on. */
export async function piecesOf(file: File): Promise<Piece[]> {
  const one = { file: file.name, title: nameOf(file.name), kind: "other" as SourceKind }, day = dayIn(file.name);
  try {
    const all = await open(file);
    return all.map((p, i) => ({ ...p, ...(p.kind === "chat" && p.talk && !p.tool && !p.talk.turns.some((t) => t.on) && (/(?:^|[^a-z])(?:calls?|phone|transcripts?)(?:[^a-z]|$)/i.test(file.name) || p.talk.turns.some((t) => /^caller\b/i.test(t.label))) ? { kind: "call" as const, talk: { ...p.talk, kind: "call" as const } } : {}), file: file.name, title: p.title || (all.length > 1 ? `${nameOf(file.name)}, ${i + 1}` : nameOf(file.name)), ...(all.length > 1 ? { nth: i } : {}), ...(p.on ?? day ? { on: p.on ?? day } : {}) }));
  } catch (e) {
    if (e instanceof Unreadable) return [{ ...one, failed: e.message }];
    return [{ ...one, failed: `it could not be read: ${(e as Error).message.slice(0, 120)}` }];
  }
}

type Part = Omit<Piece, "file" | "title"> & { title?: string };
async function open(file: File): Promise<Part[]> {
  const ext = extension(file.name);
  if (SOUND.test(ext)) throw new Unreadable(RECORDING);
  if (!file.data.byteLength) throw new Unreadable("it is empty");
  if (ext === "json" || ext === "jsonl" || ext === "ndjson") return fromJson(decode(file.data));
  if (ext === "vtt" || ext === "srt") return [said({ kind: "call", turns: subtitles(decode(file.data)) }, "there are no words in it")];
  if (ext === "mbox") return threads(await Promise.all(lettersIn(file.data).map((m) => openEmail(m))));
  if (ext === "eml") return withFiles(await openEmail(file.data));
  if (ext === "msg") return withFiles(openMsg(file.data));
  if (ext === "zip") return packed(file.data);
  if (ext === "log") return fromText(decode(file.data), undefined);
  if (/^(txt|text|md)$/.test(ext) || !ext) { const text = decode(file.data); if (/^\s*[[{]/.test(text)) { try { return fromJson(text); } catch { /* text after all */ } } if (/^\uFEFF?WEBVTT/.test(text)) return [said({ kind: "call", turns: subtitles(text) })]; return fromText(text, await read(file.data, file.name)); }
  const doc = await read(file.data, file.name);
  const tables = doc.blocks.filter((b) => b.is === "table"), rows = tables.reduce((n, t) => n + t.rows.length, 0);
  if (/^(csv|tsv|xlsx)$/.test(ext)) return tables.length ? tables.flatMap((t) => fromTable(t)) : [{ ...body(doc), kind: "sheet" }];
  // A transcript saved from Word or as PDF is still a transcript.
  const text = doc.blocks.map((b) => (b.is === "table" ? "" : b.text)).join("\n");
  if (!rows) return fromText(text, doc);
  return [{ ...body(doc) }];
}
function said(talk: Talk, none = "no conversation was found in it"): Part {
  if (!talk.turns.length) throw new Unreadable(none);
  return { kind: talk.kind, talk, ...(talk.tool ? { tool: talk.tool } : {}), ...(talk.title ? { title: talk.title } : {}), ...(talk.on ?? talk.turns[0]!.on ? { on: talk.on ?? talk.turns[0]!.on! } : {}), ...(talk.notes ? { notes: talk.notes } : {}) };
}
function fromText(text: string, doc: Doc | undefined): Part[] {
  const many = severalTexts(text)?.map((p) => ({ p, turns: spokenText(p.text) }));
  if (many && many.filter((m) => m.turns).length > many.length / 2) return many.filter((m) => m.turns).map((m) => said({ kind: kindOfTalk(m.turns!), title: m.p.title, turns: m.turns! }));
  const turns = spokenText(text);
  if (turns) return [said({ kind: kindOfTalk(turns), turns })];
  if (!doc) throw new Unreadable("there is nothing to read in it");
  return [body(doc)];
}
/** A chat is timed by the clock and typed; a call is timed from its start, or speaks of itself as one. */
function kindOfTalk(ts: Turn[]): SourceKind {
  if (ts.some((t) => t.on)) return "chat";
  if (ts.some((t) => t.ms !== undefined)) return ts[0]!.ms! < 3600_000 ? "call" : "chat";
  return /\b(calling|speaking|phone|hold the line|on the line|ringing|anruf|appel|llama\w*)\b/i.test(ts.slice(0, 6).map((t) => t.words).join(" ")) ? "call" : "chat";
}
function fromJson(text: string): Part[] {
  let x: unknown;
  try { x = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { try { x = text.trim().split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l) as unknown); } catch { throw new Unreadable("it is called JSON and is damaged"); } }
  const run = automation(x);
  if (run) return [{ kind: "automation", tool: run.tool, title: run.title, steps: run.steps.length, lines: run.steps.map((s, i) => ({ at: `step ${i + 1}`, kind: "item", words: s })) }];
  const talks = exported(x);
  if (talks.length) return talks.map((t) => said(t));
  const flat = Array.isArray(x) ? x : Object.values(x as object).find((v) => Array.isArray(v) && v.length > 1);
  if (Array.isArray(flat) && flat.every((r) => typeof r === "object" && r !== null)) {
    const head = [...new Set(flat.slice(0, 200).flatMap((r) => Object.keys(r as object)))], cell = (v: unknown) => (v === null || v === undefined ? "" : typeof v === "object" ? "" : String(v));
    return fromTable({ is: "table", head, rows: flat.map((r) => head.map((h) => cell((r as Record<string, unknown>)[h]))) });
  }
  throw new Unreadable("no conversation, list or automation was found in it");
}

/** Letters about one matter, as one conversation: those with the same subject, or that answer one another. */
function threads(all: Letter[]): Part[] {
  const by = new Map<string, Letter[]>(), key = (l: Letter) => l.subject.replace(/^(\s*(re|fwd?|aw|wg|tr|rv|sv|antw)\s*:)+/i, "").trim().toLowerCase();
  for (const l of all) { const people = [l.from, l.to].map((x) => /[\w.+-]+@[\w.-]+/.exec(x)?.[0]?.toLowerCase() ?? x).sort().join(), k = `${key(l)}|${key(l) ? people : l.date}`; by.set(k, [...(by.get(k) ?? []), l]); }
  return [...by.values()].map((ls) => { ls.sort((a, b) => (a.date < b.date ? -1 : 1)); return thread(ls); });
}
function thread(ls: Letter[]): Part {
  const seen = new Set<string>(), turns: Turn[] = [];
  for (const l of ls) for (const t of letters({ from: l.from, ...(l.date ? { date: l.date } : {}), text: l.text || plain(l.html) })) { const k = t.words.replace(/\W+/g, "").slice(0, 200).toLowerCase(); if (k && !seen.has(k)) { seen.add(k); turns.push(t); } }
  return said({ kind: "email", title: ls[0]!.subject, ...(ls[0]!.date ? { on: ls[0]!.date } : {}), turns }, "there is no message in it");
}
async function withFiles(l: Letter): Promise<Part[]> {
  const inside = (await Promise.all(l.files.filter((f) => !cannot(f.name)).map((f) => open({ name: f.name, data: f.data }).then((ps) => ps.map((p) => ({ ...p, title: p.title || nameOf(f.name) }))).catch(() => [] as Part[])))).flat();
  return [thread([l]), ...inside];
}
async function packed(data: Uint8Array): Promise<Part[]> {
  const zip = new Zip(data), names = zip.names().filter((n) => /\.(json|txt|vtt|srt|eml|csv|xlsx|docx|pdf|html?|md)$/i.test(n) && !/(^|\/)(\.|__MACOSX)/.test(n) && !/(^|\/)(channels|users|groups|dms|mpims|org_users|integration_logs|canvases|content_flags|file_conversations)\.json$/.test(n));
  if (!names.length) throw new Unreadable("nothing in it can be read here: unpack it and bring the files");
  const out: Part[] = [];
  for (const n of names.slice(0, 2000)) { const b = zip.bytes(n); if (b) out.push(...(await open({ name: n, data: b }).then((ps) => ps.map((p) => ({ ...p, title: p.title || nameOf(n) }))).catch(() => []))); }
  if (!out.length) throw new Unreadable("nothing in it could be read");
  return out;
}

/** A table is a list of decisions, one conversation spread over rows, a conversation in each row, or only a table. */
function fromTable(t: Extract<Block, { is: "table" }>): Part[] {
  const n = t.head.map((h) => fold(h).replace(/[_-]+/g, " ").trim()), col = (r: RegExp) => n.findIndex((h) => r.test(h));
  const id = col(/^(conversation|ticket|chat|call|thread|case|session|contact)( ?(id|no|number|ref))?$|^id$/), who = col(/^(sender|author|from|speaker|role|participant|who|sent by|user type|agent customer)( (type|role|name))?$/), words = col(/^(message|body|text|comment|content|utterance|words|message (body|text))$/), when = col(/^(time|date|timestamp|created( at)?|sent( at)?|datetime|date time)$/);
  if (id >= 0 && who >= 0 && words >= 0) {
    const by = new Map<string, string[][]>();
    for (const r of t.rows) by.set(r[id] ?? "", [...(by.get(r[id] ?? "") ?? []), r]);
    if ([...by.values()].some((rs) => rs.length > 1)) return [...by].map(([k, rs]) => said({ kind: "chat", title: `${t.head[id]} ${k}`, turns: rs.filter((r) => r[words]).map((r) => { const w = side(r[who]); const on = when >= 0 ? momentOf(r[when]!) : undefined; return { label: r[who] ?? "", words: plain(r[words]), ...(w ? { who: w } : {}), ...(on ? { on } : {}) }; }) }));
  }
  const talkCol = t.head.findIndex((_, i) => { const cells = t.rows.map((r) => r[i] ?? "").filter((c) => c.length > 60); return cells.length > t.rows.length / 2 && cells.filter((c) => spokenText(c)).length > cells.length * 0.6; });
  if (talkCol >= 0) return t.rows.filter((r) => spokenText(r[talkCol] ?? "")).map((r) => said({ kind: kindOfTalk(spokenText(r[talkCol]!)!), title: id >= 0 ? `${t.head[id]} ${r[id]}` : "", turns: spokenText(r[talkCol]!)!, notes: Object.fromEntries(t.head.map((h, i) => [h, r[i] ?? ""] as const).filter(([, v], i) => i !== talkCol && v && v.length < 80)) }));
  const decided = n.some((h) => /\b(decision|outcome|result|status|approved|resolution|action|verdict|disposition|closed as|granted|refunded|entscheid\w*|ergebnis|décision|statut|decisión|resultado|esito)\b/.test(h));
  const first = t.line ?? 1, lines: Line[] = [{ at: "", kind: "columns", words: t.head.join(" | "), cells: t.head }, ...t.rows.map((r, i): Line => ({ at: `row ${first + i + 1}`, kind: "cells", words: r.join(" | "), cells: t.head.map((_, k) => r[k] ?? "") }))];
  return [{ kind: decided && t.rows.length > 1 ? "decisions" : "sheet", columns: t.head, lines, ...(t.caption ? { title: t.caption } : {}) }];
}
const momentOf = (s: string) => { const t = Date.parse(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(s) ? s.replace(" ", "T") + "Z" : s); return Number.isNaN(t) ? undefined : new Date(t).toISOString(); };

// ---- documents

/** What a document is, by what it says of itself and how it speaks. */
export function kindOfDocument(title: string, text: string): SourceKind {
  const top = `${title}\n${text.slice(0, 400)}`.toLowerCase(), all = text.toLowerCase(), n = (r: RegExp) => all.match(r)?.length ?? 0;
  const policy = (/\b(policy|policies|terms|rules|richtlinie|politique|política|beleid|code of conduct|schedule of charges)\b/.test(top) ? 4 : 0) + n(/\b(must|shall|may not|must not|is not permitted|are entitled|eligible|entitled|limit of|no more than|is required)\b/g);
  const how = (/\b(procedure|process|how to|how we|steps|guide|handbook|playbook|script|runbook|checklist|sop|work instruction|anleitung|procédure|procedimiento|werkinstructie)\b/.test(top) ? 4 : 0) + n(/^\s*(?:\d+[.)]|step \d+|-|\*)\s*(open|click|go to|check|enter|select|ask|send|log|look up|call|find|copy|confirm|create|add|note|record|write|print|file)\b/gm);
  return policy === 0 && how === 0 ? "other" : how > policy ? "procedure" : "policy";
}
const NUMBERED = /^\s*(?:§\s*)?((?:\d+(?:\.\d+)*|[A-Z]\d+(?:\.\d+)*)(?:\s?\([a-z\d]{1,4}\))?)(?:[.):]|\s)\s*(?=\S)/;
function body(doc: Doc): Part {
  const lines: Line[] = [], used = new Set<string>();
  let clause = "";
  const put = (kind: Line["kind"], words: string, b: Block, extra: Partial<Line> = {}) => {
    const w = words.trim(); if (!w) return;
    const num = NUMBERED.exec(w)?.[1]?.replace(/\s/g, ""), letter = /^\s*\(?([a-z]|[ivx]{1,4})[).]\s/.exec(w)?.[1];
    let at = num && !/^(19|20)\d\d$/.test(num) ? num : letter && clause ? `${clause}(${letter})` : "";
    if (num && at) clause = num;
    if (!at || used.has(at)) at = b.page ? `page ${b.page}, line ${lines.filter((l) => l.page === b.page).length + 1}` : `line ${(b.line ?? 0) + (extra.level === undefined ? 0 : 0) || lines.length + 1}`;
    while (used.has(at)) at += "+";
    used.add(at);
    lines.push({ at, kind, words: w, ...(b.page ? { page: b.page } : {}), ...extra });
  };
  for (const b of doc.blocks) {
    if (b.is === "head") put("heading", b.text, b, { level: b.level });
    else if (b.is === "table") { lines.push({ at: "", kind: "columns", words: b.head.join(" | "), cells: b.head, ...(b.page ? { page: b.page } : {}) }); b.rows.forEach((r, i) => put("cells", r.join(" | "), { ...b, ...(b.line !== undefined ? { line: b.line + i + 2 } : {}) }, { cells: r })); }
    else {
      // A paragraph is a line; each point of a list is one too.
      let k = 0, para: string[] = []; const raw = b.text.split("\n"), here = (i: number): Block => ({ ...b, ...(b.line !== undefined ? { line: b.line + i } : {}) });
      const flush = (i: number) => { if (para.length) put("text", bareMarks(para.join(" ")), here(k)); para = []; k = i; };
      raw.forEach((l, i) => { if (!l.trim()) flush(i + 1); else if (/^\s*(?:[-*•–]|\(?[a-z\d]{1,3}[.)]|\d+(?:\.\d+)+)\s+\S/.test(l)) { flush(i); put("item", bareMarks(l.replace(/^\s*[-*•–]\s+/, "")), here(i)); k = i + 1; } else { if (!para.length) k = i; para.push(l.trim()); } });
      flush(raw.length);
    }
  }
  if (!lines.length) throw new Unreadable("there are no words in it; if its pages are pictures, they need text recognition first");
  const words = lines.map((l) => l.words).join("\n");
  return { kind: kindOfDocument(doc.title ?? lines[0]!.words, words), lines, ...(doc.title ? { title: doc.title } : {}), ...(doc.changed ? { on: doc.changed } : {}), ...(doc.pages ? { pages: doc.pages } : {}) };
}
const bareMarks = (s: string) => s.replace(/\*\*|__|`/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\\([|*_[\]])/g, "$1");

// ---- all of them together

export interface Settled { source: Source; opened: Opened; columns?: string[]; notes?: Record<string, string> }
/** What a person said about a source stands over what is worked out. */
export type Kept = Map<string, Pick<Source, "id"> & Partial<Pick<Source, "kind" | "speakers" | "held">>>;
export const keyOf = (p: { file: string; nth?: number }) => `${p.file}#${p.nth ?? 0}`;
const share = (s: string) => createHash("sha256").update(s).digest().readUInt32BE(0) / 2 ** 32;
/** Under this many conversations none is kept back, and nothing found is said to be tested. */
export const ENOUGH = 10, SHARE = 0.3;

/** Which are kept back: always the same ones for the same files. One already read is never moved over when more come. */
export function heldBack<T>(all: { is: T; held?: boolean | undefined; by: string }[]): Set<T> {
  const out = new Set(all.filter((x) => x.held).map((x) => x.is)), fresh = all.filter((x) => x.held === undefined).map((x) => ({ ...x, n: share(x.by) })).sort((a, b) => a.n - b.n);
  if (all.length < ENOUGH) return out;
  const want = Math.min(Math.round(all.length * SHARE) - out.size, Math.ceil(fresh.length / 2));
  for (const x of fresh.slice(0, Math.max(0, want))) out.add(x.is);
  return out;
}

/** The head of a list says what its columns are, and is nobody's name. A list with no head begins with somebody's row, and that is hidden like any other. */
const heading = (l: Line): boolean => l.kind === "columns" && !(l.cells ?? [l.words]).some((c) => /@|\d{3}/.test(c) || fold(c).split(/[^\p{L}]+/u).some((w) => GIVEN.has(w)));

export function settle(pieces: Piece[], kept: Kept = new Map(), people: { staff?: string[] } = {}): Settled[] {
  const talks = pieces.filter((p) => p.talk), seen = new Map<string, number>(), ours = ownNames(talks.map((p) => p.talk!));
  for (const p of talks) for (const l of new Set(p.talk!.turns.map((t) => fold(t.label)))) seen.set(l, (seen.get(l) ?? 0) + 1);
  const sides = new Map(talks.map((p) => {
    // What a person put right comes under the marks a page shows, in the order the sides were told in.
    const told = tell(p.talk!, (l) => seen.get(fold(l)) ?? 1, (l) => ours.has(domain(l) ?? ""), talks.length), was = kept.get(keyOf(p))?.speakers;
    return [p, was?.length === told.length ? told.map((s, i) => ({ ...s, is: was[i]!.is })) : told];
  }));

  const rough: Rough[] = pieces.map((p) => {
    if (!p.talk) return { document: p.kind !== "decisions" && p.kind !== "sheet" ? true : false, title: p.title, ...(p.on ? { on: p.on } : {}), ...(p.columns ? { columns: p.columns } : {}), lines: (p.lines ?? []).map((l) => ({ words: heading(l) ? "" : l.words, ...(l.kind === "cells" && l.cells ? { cells: l.cells } : {}) })) };
    const who = new Map(sides.get(p)!.map((s) => [s.label, s.is]));
    return { title: p.title, ...(p.on ? { on: p.on } : {}), lines: p.talk.turns.map((t) => ({ words: t.words, label: t.label, who: t.inside ? "staff" : t.who === "machine" ? "machine" : who.get(t.label) ?? "unknown" })) };
  });
  const hidden: Hid[] = hide(rough, people), next = new Map<string, number>(), ids = new Set([...kept.values()].map((k) => k.id));
  const back = heldBack(talks.map((p) => ({ is: p, held: kept.get(keyOf(p))?.held, by: keyOf(p) + p.talk!.turns.map((t) => t.words).join("").slice(0, 400) })));

  return pieces.map((p, i): Settled => {
    const h = hidden[i]!, was = kept.get(keyOf(p)), kind = was?.kind ?? p.kind;
    let id = was?.id;
    if (!id) { do { const n = (next.get(p.kind) ?? 0) + 1; next.set(p.kind, n); id = `${p.kind}-${n}`; } while (ids.has(id)); ids.add(id); }
    const lines = p.talk ? turnLines(p.talk, h) : (p.lines ?? []).map((l, k): Line => (heading(l) ? l : { ...l, words: h.lines[k]!.words, ...(h.lines[k]!.cells ? { cells: h.lines[k]!.cells! } : {}) }));
    const speakers = p.talk ? named(p.talk, sides.get(p)!, h) : undefined;
    const source: Source = {
      id, file: p.file, ...(p.nth !== undefined ? { nth: p.nth } : {}), title: h.title || p.title, kind, ...(p.on ? { on: p.on.slice(0, 10) } : {}), ...(p.tool ? { tool: p.tool } : {}),
      state: p.failed ? "failed" : "waiting", ...(p.failed ? { says: p.failed } : {}),
      ...(p.failed ? {} : { parts: p.talk ? { of: "turns", n: p.talk.turns.length } : p.steps ? { of: "steps", n: p.steps } : p.columns ? { of: "rows", n: lines.length - 1 } : p.pages ? { of: "pages", n: p.pages } : { of: "lines", n: lines.length } }),
      ...(speakers ? { speakers } : {}), ...(Object.keys(h.hidden).length ? { hidden: h.hidden } : {}),
      ...(p.talk ? { held: back.has(p), strip: lines.map((l) => [l.who ?? "unknown", l.at, l.words.split(/\s+/).length] as [Line["who"] & string, string, number]) } : {}),
    };
    return { source, opened: { source: id, lines }, ...(p.columns ? { columns: p.columns } : {}), ...(p.notes ? { notes: p.notes } : {}) };
  });
}
/** The sides as shown, under the marks that stand in the text. */
function named(talk: Talk, sides: NonNullable<Source["speakers"]>, h: Hid): NonNullable<Source["speakers"]> {
  return sides.map((s) => ({ label: h.lines[talk.turns.findIndex((t) => t.label === s.label)]?.label ?? s.label, is: s.is }));
}
function turnLines(talk: Talk, h: Hid): Line[] {
  const used = new Map<string, number>(), days = new Set(talk.turns.map((t) => t.on?.slice(0, 10)));
  return talk.turns.map((t, i) => {
    const mm = t.ms === undefined ? undefined : `${String(Math.floor(t.ms / 60000)).padStart(2, "0")}:${String(Math.floor(t.ms / 1000) % 60).padStart(2, "0")}`;
    const base = mm ?? (t.on ? (days.size > 1 ? `${t.on.slice(0, 10)} ` : "") + t.on.slice(11, 16) : `turn ${i + 1}`), n = (used.get(base) ?? 0) + 1;
    used.set(base, n);
    const l = h.lines[i]!;
    return { at: n > 1 ? `${base} (${n})` : base, kind: "turn", words: l.words, who: l.who ?? "unknown", ...(l.label ? { label: l.label } : {}), ...(t.ms !== undefined ? { ms: t.ms } : {}), ...(t.on ? { on: t.on } : {}), ...(t.inside ? { inside: true as const } : {}) };
  });
}
