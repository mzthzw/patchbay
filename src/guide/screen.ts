// The terminal itself: lines with styles, keys read from raw input, and a screen that writes only the lines that changed and
// always leaves the terminal as it was, whatever ends the program.
import type { ReadStream, WriteStream } from "node:tty";

export type Style = "dim" | "bold" | "accent" | "ok" | "warn" | "bad" | "on";
export type Seg = [text: string, style?: Style];
export type Line = Seg[];
const CODES: Record<Style, string> = { dim: "2", bold: "1", accent: "36", ok: "32", warn: "33", bad: "31", on: "7" };
const COLOURED = new Set<Style>(["accent", "ok", "warn", "bad"]);

const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]|[\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
/** Nothing that comes from outside may move the cursor or change the terminal: control characters are taken out. */
export const clean = (s: string) => s.replace(/\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)?|.)?/g, "").replace(/\t/g, "  ").replace(/[\x00-\x09\x0b-\x1f\x7f-\x9f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "");
const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
export const width = (s: string) => { if (/^[\x20-\x7e]*$/.test(s)) return s.length; let n = 0; for (const { segment } of letters.segment(s)) n += WIDE.test(segment) ? 2 : /^\p{M}+$/u.test(segment) ? 0 : 1; return n; };
/** As much of a text as fits, with a mark where it was cut. */
export function fitted(s: string, most: number, mark = "…"): string {
  if (width(s) <= most) return s;
  let out = "", n = 0;
  for (const { segment } of letters.segment(s)) { const w = width(segment); if (n + w > most - width(mark)) break; out += segment; n += w; }
  return most > 0 ? out.trimEnd() + mark : "";
}
export const wide = (line: Line) => line.reduce((n, [t]) => n + width(t), 0);
/** A line of exactly so many places. */
export function row(line: Line, most: number, mark = "…"): Line {
  const out: Line = []; let left = most;
  for (const [i, [text, style]] of line.entries()) {
    const w = width(text), more = line.slice(i + 1).some(([t]) => t.trim());
    if (w < left || w === left && !more) { out.push([text, style]); left -= w; continue; }
    if (left > 0) { const t = fitted(text + (more && w === left ? " " : ""), left, mark); out.push([t, style]); left -= width(t); }
    break;
  }
  if (left > 0) out.push([" ".repeat(left)]);
  return out;
}
/** Words over several lines. A word longer than a line is broken. */
export function wrap(text: string, most: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (let word of para.split(" ")) {
      while (width(word) > most) { if (line) { out.push(line); line = ""; } let head = ""; for (const { segment } of letters.segment(word)) { if (width(head + segment) > most) break; head += segment; } if (!head) break; out.push(head); word = word.slice(head.length); }
      if (!line) line = word; else if (width(line) + 1 + width(word) <= most) line += ` ${word}`; else { out.push(line); line = word; }
    }
    out.push(line);
  }
  return out;
}

export interface Look { colour: boolean; ascii: boolean }
/** NO_COLOR as no-color.org has it: set and not empty. */
export const lookOf = (env: NodeJS.ProcessEnv): Look => ({ colour: !env.NO_COLOR && env.TERM !== "dumb", ascii: env.TERM === "linux" || env.PATCHBAY_ASCII === "1" || !/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || "utf-8") });
const PLAIN: Record<string, string> = { "─": "-", "━": "=", "│": "|", "┌": "+", "┐": "+", "└": "+", "┘": "+", "├": "+", "┤": "+", "┬": "+", "┴": "+", "┼": "+", "╭": "+", "╮": "+", "╰": "+", "╯": "+", "›": ">", "✓": "x", "●": "*", "○": ".", "·": "-", "…": "~", "“": '"', "”": '"', "’": "'", "↑": "^", "↓": "v", "←": "<", "→": ">", "▸": ">", "▾": "v", "█": "#", "–": "-" };
export const plainly = (s: string) => s.replace(/[^\x00-\x7f]/gu, (c) => PLAIN[c] ?? c);
export function ansi(line: Line, look: Look): string {
  return line.map(([t, s]) => { const text = look.ascii ? plainly(t) : t; return !s || !text || COLOURED.has(s) && !look.colour ? text : `\x1b[${CODES[s]}m${text}\x1b[0m`; }).join("");
}

export interface Key { name: string; /** What was typed or pasted. */ text?: string; alt?: boolean }
const NAMED: Record<string, string> = { A: "up", B: "down", C: "right", D: "left", H: "home", F: "end", Z: "back-tab", "1~": "home", "3~": "delete", "4~": "end", "5~": "page-up", "6~": "page-down", "7~": "home", "8~": "end" };
/** Reads raw input. What is not whole yet is kept for the next piece. */
export class Keys {
  #rest = ""; #paste: string | undefined;
  /** A lone Escape cannot be told from the start of an arrow key until a moment has passed: `idle` says it has. */
  read(chunk: string, idle = false): Key[] {
    let s = this.#rest + chunk; this.#rest = ""; const out: Key[] = [];
    while (s) {
      if (this.#paste !== undefined) { const end = s.indexOf("\x1b[201~"); if (end < 0) { const keep = /\x1b(\[(2(0(1)?)?)?)?$/.exec(s)?.[0] ?? ""; this.#paste += s.slice(0, s.length - keep.length); this.#rest = keep; break; } out.push({ name: "paste", text: (this.#paste + s.slice(0, end)).replace(/\r\n?/g, "\n") }); this.#paste = undefined; s = s.slice(end + 6); continue; }
      if (s[0] === "\x1b") {
        if (s.startsWith("\x1b[200~")) { this.#paste = ""; s = s.slice(6); continue; }
        const seq = /^\x1b(?:\[|O)([0-9;]*)([A-Za-z~])/.exec(s);
        if (seq) { const n = NAMED[seq[2] === "~" ? `${seq[1]!.split(";")[0]}~` : seq[2]!]; if (n) out.push({ name: n, ...(/;[345678]$/.test(seq[1]!) ? { alt: true } : {}) }); s = s.slice(seq[0].length); continue; }
        if (!idle && /^\x1b(\[[0-9;]*|O)?$/.test(s)) { this.#rest = s; break; }
        if (s.length > 1 && s[1] !== "\x1b" && !/^\x1b[[O]/.test(s)) { const c = s[1]!; out.push(c === "\r" || c === "\n" ? { name: "newline" } : c === "\x7f" ? { name: "word-back" } : c === "b" ? { name: "word-left" } : c === "f" ? { name: "word-right" } : { name: "text", text: c, alt: true }); s = s.slice(2); continue; }
        out.push({ name: "escape" }); s = s.slice(1); continue;
      }
      const code = s.charCodeAt(0), ctrl: Record<number, string> = { 1: "home", 2: "left", 3: "stop", 4: "end-of-input", 5: "end", 6: "right", 8: "backspace", 9: "tab", 10: "newline", 11: "cut-end", 12: "redraw", 13: "enter", 14: "down", 16: "up", 21: "cut-start", 23: "word-back", 26: "suspend", 127: "backspace" };
      if (code < 32 || code === 127) { if (ctrl[code]) out.push({ name: ctrl[code]! }); s = s.slice(1); continue; }
      const [c] = s; out.push({ name: "text", text: c }); s = s.slice(c!.length);
    }
    return out;
  }
  get waiting() { return this.#rest.length > 0 && this.#paste === undefined; }
}

/** One line of text being typed, or several. */
export class Field {
  text: string; at: number;
  constructor(text = "") { this.text = text; this.at = text.length; }
  key(k: Key, long = false): boolean {
    const put = (s: string) => { this.text = this.text.slice(0, this.at) + s + this.text.slice(this.at); this.at += s.length; return true; };
    const back = (to: number) => { this.text = this.text.slice(0, to) + this.text.slice(this.at); this.at = to; return true; };
    const left = () => { const b = [...letters.segment(this.text.slice(0, this.at))].at(-1); return this.at - (b?.segment.length ?? 0); }, right = () => { const [f] = letters.segment(this.text.slice(this.at)); return this.at + (f?.segment.length ?? 0); };
    const wordLeft = () => this.text.slice(0, this.at).replace(/\S+\s*$/, "").length;
    switch (k.name) {
      case "text": return k.alt ? false : put(k.text!);
      case "paste": return put(long ? clean(k.text!) : clean(k.text!).replace(/\s*\n\s*/g, " ").trim());
      case "newline": return long ? put("\n") : false;
      case "backspace": return back(left()); case "word-back": return back(wordLeft()); case "cut-start": return back(0);
      case "delete": { const r = right(); this.text = this.text.slice(0, this.at) + this.text.slice(r); return true; }
      case "cut-end": this.text = this.text.slice(0, this.at); return true;
      case "left": if (k.alt) this.at = wordLeft(); else this.at = left(); return true;
      case "right": if (k.alt) this.at += /^\s*\S*/.exec(this.text.slice(this.at))![0].length; else this.at = right(); return true;
      case "word-left": this.at = wordLeft(); return true; case "word-right": this.at += /^\s*\S*/.exec(this.text.slice(this.at))![0].length; return true;
      case "home": this.at = 0; return true; case "end": this.at = this.text.length; return true;
    }
    return false;
  }
  /** Its last lines, and where the cursor stands in them. */
  lines(most: number, tall: number): { lines: string[]; row: number; col: number } {
    const out: string[] = [""]; let row_ = 0, col = 0, i = 0;
    const mark = () => { if (i === this.at) { row_ = out.length - 1; col = width(out.at(-1)!); } };
    for (const { segment } of letters.segment(this.text)) {
      if (segment !== "\n" && width(out.at(-1)!) + width(segment) > most) { const cutAt = out.at(-1)!.lastIndexOf(" "); if (cutAt > most / 3 && segment !== " ") { const tail = out.at(-1)!.slice(cutAt + 1); out[out.length - 1] = out.at(-1)!.slice(0, cutAt + 1); out.push(tail); if (row_ === out.length - 2 && col > cutAt) { row_++; col = Math.max(0, col - width(out[out.length - 2]!)); } } else out.push(""); }
      mark();
      if (segment === "\n") out.push(""); else out[out.length - 1] += segment;
      i += segment.length;
    }
    if (i === this.at && width(out.at(-1)!) >= most) out.push("");
    mark();
    const from = Math.max(0, Math.min(row_ - tall + 1, out.length - tall), row_ >= tall ? row_ - tall + 1 : 0), top = Math.min(from, row_);
    return { lines: out.slice(top, top + tall), row: row_ - top, col };
  }
}

export interface Drawn { lines: Line[]; cursor?: { row: number; col: number } }
const ON = "\x1b[?1049h\x1b[?2004h\x1b[?25l", OFF = "\x1b[0m\x1b[?25h\x1b[?2004l\x1b[?1049l";

export class Screen {
  readonly look: Look; readonly #in: ReadStream; readonly #out: WriteStream; #was: string[] = []; #open = false; #keys = new Keys(); #timer: NodeJS.Timeout | undefined; #hear: (k: Key) => void; #size: () => void;
  constructor(input: ReadStream, output: WriteStream, look: Look, hear: (k: Key) => void, resized: () => void) { this.#in = input; this.#out = output; this.look = look; this.#hear = hear; this.#size = () => { this.#was = []; if (this.#open) this.#out.write("\x1b[2J"); resized(); }; }
  get columns() { return Math.max(20, this.#out.columns || 80); }
  get rows() { return Math.max(6, this.#out.rows || 24); }

  open() {
    if (this.#open) return; this.#open = true; this.#was = [];
    this.#out.write(ON); this.#in.setRawMode?.(true); this.#in.setEncoding("utf8"); this.#in.on("data", this.#data); this.#in.resume(); this.#out.on("resize", this.#size);
    process.on("exit", this.close); process.on("SIGTERM", this.#ended); process.on("SIGHUP", this.#ended); process.on("SIGCONT", this.#again);
  }
  close = () => {
    if (!this.#open) return; this.#open = false; clearTimeout(this.#timer);
    try { this.#in.setRawMode?.(false); } catch { /* It is gone already. */ }
    try { this.#out.write(OFF); } catch { /* So is this. */ }
    this.#in.off("data", this.#data); this.#in.pause(); this.#out.off("resize", this.#size);
    process.off("exit", this.close); process.off("SIGTERM", this.#ended); process.off("SIGHUP", this.#ended);
  };
  /** Puts the screen away for something that asks at the bare terminal, and brings it back. */
  async aside<T>(work: () => Promise<T>): Promise<T> { this.end(); try { return await work(); } finally { this.open(); } }
  end() { this.close(); process.off("SIGCONT", this.#again); }
  #ended = (signal: NodeJS.Signals) => { this.end(); process.exit(signal === "SIGHUP" ? 129 : 143); };
  #slept = false;
  #again = () => { if (this.#slept) { this.#slept = false; process.off("SIGCONT", this.#again); this.open(); this.#size(); } };
  /** Ctrl-Z: hands the terminal back until `fg`. */
  suspend() { if (process.platform === "win32") return; this.#slept = true; this.close(); process.kill(process.pid, "SIGTSTP"); }
  #data = (chunk: string | Buffer) => { clearTimeout(this.#timer); for (const k of this.#keys.read(String(chunk))) this.#hear(k); if (this.#keys.waiting) this.#timer = setTimeout(() => { for (const k of this.#keys.read("", true)) this.#hear(k); }, 40); };

  draw(d: Drawn) {
    if (!this.#open) return;
    const most = this.columns, tall = this.rows, now = d.lines.slice(0, tall).map((l) => ansi(row(l, most, this.look.ascii ? "~" : "…"), this.look));
    while (now.length < tall) now.push("");
    let s = "";
    for (let i = 0; i < tall; i++) if (now[i] !== this.#was[i]) s += `\x1b[${i + 1};1H${now[i]}\x1b[0m${wide(d.lines[i] ?? []) < most ? "\x1b[K" : ""}`;
    this.#was = now;
    const c = d.cursor ? `\x1b[${d.cursor.row + 1};${Math.min(d.cursor.col + 1, most)}H\x1b[?25h` : "\x1b[?25l";
    this.#out.write(`\x1b[?2026h\x1b[?25l${s}${c}\x1b[?2026l`);
  }
  redraw() { this.#was = []; }
}
