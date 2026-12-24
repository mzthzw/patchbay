// What every kind of file becomes before it is cut: headings, text and tables, in order, each with its place.

export type Block =
  | { is: "head"; level: number; text: string; page?: number; line?: number; /** For a link to it. */ anchor?: string }
  /** Prose, a list or code, as Markdown. `whole`: not to be cut in two if it can be helped. */
  | { is: "text"; text: string; page?: number; line?: number; whole?: true }
  | { is: "table"; head: string[]; rows: string[][]; caption?: string; page?: number; line?: number };

export interface Doc {
  title?: string;
  blocks: Block[];
  /** From inside the file, as 2026-03-31. */
  changed?: string;
  link?: string;
  /** Said by the file itself: only these groups may read it, on top of what the base says. */
  readers?: string[];
  /** Pages, slides or sheets, where the file has them. */
  pages?: number;
  /** Parts not taken in, and why. */
  left?: { what: string; why: string }[];
  /** Files inside this one. */
  inside?: { name: string; data: Uint8Array; type?: string }[];
}

/** Why a file cannot be read, in words for a person. It is listed in the build and the rest goes on. */
export class Unreadable extends Error { override name = "Unreadable"; }

/** One line, without markup that would break a table or a heading. */
export const line = (s: string): string => s.replace(/\s+/g, " ").trim();

/** A table as Markdown. */
export function tableText(head: string[], rows: string[][]): string {
  const cell = (s: string | undefined) => line(s ?? "").replace(/\|/g, "\\|");
  const n = Math.max(head.length, ...rows.map((r) => r.length));
  const row = (r: string[]) => `| ${Array.from({ length: n }, (_, i) => cell(r[i])).join(" | ")} |`;
  return [row(head), `|${" --- |".repeat(n)}`, ...rows.map(row)].join("\n");
}

/** The day in a date however it is written, or nothing. */
export function dayOf(value: unknown): string | undefined {
  if (value instanceof Date) return Number.isNaN(+value) ? undefined : value.toISOString().slice(0, 10);
  if (typeof value === "number" && value > 1e9) return new Date(value > 1e11 ? value : value * 1000).toISOString().slice(0, 10);
  if (typeof value !== "string") return undefined;
  const s = value.trim();
  const iso = /^(\d{4})-?(\d{2})-?(\d{2})/.exec(s.replace(/^D:/, ""));
  if (iso) return real(+iso[1]!, +iso[2]!, +iso[3]!);
  const named = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})\.?,?\s+(\d{4})\b/i.exec(s) ?? undefined;
  if (named) return real(+named[3]!, month(named[2]!), +named[1]!);
  const us = /\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/i.exec(s);
  if (us) return real(+us[3]!, month(us[1]!), +us[2]!);
  return undefined;
}
const month = (s: string) => ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(s.slice(0, 3).toLowerCase()) + 1;
const real = (y: number, m: number, d: number): string | undefined => (y > 1900 && y < 2200 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined);
