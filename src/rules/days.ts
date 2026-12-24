// Days, working days and clock times, in the place they are meant. Used by rules and by flows.
import type { Calendar } from "./types.ts";

export type Unit = "minute" | "hour" | "day" | "week" | "month" | "year" | "working day" | "working hour";
export interface Span { n: number; unit: Unit }
export const isSpan = (v: unknown): v is Span => typeof v === "object" && v !== null && typeof (v as Span).unit === "string" && typeof (v as Span).n === "number" && Object.keys(v).length === 2;

const DATE = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/;
const MS = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/;
// The same few days are asked about over and over.
const looked = new Map<string, boolean>();
export const isDay = (v: unknown): v is string => {
  if (typeof v !== "string" || v.length !== 10) return false;
  let is = looked.get(v);
  if (is === undefined) { if (looked.size > 5000) looked.clear(); looked.set(v, (is = DATE.test(v) && real(v))); }
  return is;
};
/** A day, or a moment. "2026-02-30" is neither. */
export const isDate = (v: unknown): v is string => typeof v === "string" && (v.length === 10 ? isDay(v) : (DATE.test(v) && real(v)) || MS.test(v));
const real = (v: string) => { const m = DATE.exec(v)!; const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)); return d.getUTCMonth() === +m[2]! - 1 && +(m[4] ?? 0) < 24 && +(m[5] ?? 0) < 60; };

/** Days since 1970-01-01. */
export const dayNumber = (day: string): number => Math.round(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 864e5);
export const dayText = (n: number): string => new Date(n * 864e5).toISOString().slice(0, 10);

// ---- zones

const formats = new Map<string, Intl.DateTimeFormat>();
export interface Wall { year: number; month: number; day: number; hour: number; minute: number; second: number }
export function wall(at: number, zone: string): Wall {
  if (zone === "UTC") { const d = new Date(at); return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), second: d.getUTCSeconds() }; }
  let f = formats.get(zone);
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })));
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(at)) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { year: p.year!, month: p.month!, day: p.day!, hour: p.hour!, minute: p.minute!, second: p.second! };
}
export function isZone(zone: unknown): zone is string { try { return typeof zone === "string" && !!new Intl.DateTimeFormat("en-GB", { timeZone: zone }); } catch { return false; } }
const two = (n: number) => String(n).padStart(2, "0");
export const dayIn = (zone: string, at: number): string => { const w = wall(at, zone); return `${w.year}-${two(w.month)}-${two(w.day)}`; };
export const timeIn = (zone: string, at: number): string => { const w = wall(at, zone); return `${two(w.hour)}:${two(w.minute)}`; };

/** A time on the clock there, as a moment. One the clocks skip comes out just after the change; one they repeat, the first time. */
export function momentAt(day: string, time: string, zone: string): number {
  const want = dayNumber(day) * 864e5 + (+time.slice(0, 2) * 60 + +time.slice(3, 5)) * 6e4;
  const offset = (at: number) => { const w = wall(at, zone); return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(at / 1000) * 1000; };
  const before = want - offset(want - 864e5), later = want - offset(want + 864e5);
  for (const at of [Math.min(before, later), Math.max(before, later)]) if (at + offset(at) === want) return at;
  return before;
}
/** A date in any of the forms platforms send, as a moment. A day on its own is its first minute there. */
export function stamp(v: string, zone = "UTC"): number {
  const ms = MS.exec(v);
  if (ms) return Number(ms[1]);
  if (v.length === 10) return momentAt(v, "00:00", zone);
  if (!/(Z|[+-]\d\d:?\d\d)$/.test(v)) return momentAt(v.slice(0, 10), v.slice(11, 16), zone);
  return Date.parse(v);
}
/** The day a date falls on there. A day on its own is that day everywhere. */
export const dayOf = (v: string, zone = "UTC"): string => (v.length === 10 || (!MS.test(v) && !/(Z|[+-]\d\d:?\d\d)$/.test(v)) ? v.slice(0, 10) : dayIn(zone, stamp(v)));

// ---- working days

const WEEK = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export interface Working { zone: string; from: string; to: string; works(day: string): boolean; /** Days off it was told of. */ off: Set<string> }
export class CalendarError extends Error {}

const made = new WeakMap<Calendar, Working>();
const usual: Calendar = { zone: "UTC" };
export function working(calendar: Calendar = usual): Working {
  const have = made.get(calendar);
  if (have) return have;
  if (!isZone(calendar.zone)) throw new CalendarError(`"${calendar.zone}" is not a time zone; write one such as "Europe/London"`);
  const days = new Set<number>();
  for (const part of (calendar.week ?? "mon-fri").toLowerCase().split(/\s*,\s*/)) {
    const [a, b = a] = part.split(/\s*-\s*/).map((x) => WEEK.indexOf(x.slice(0, 3)));
    if (a! < 0 || b! < 0 || a === undefined) throw new CalendarError(`"${calendar.week}" is not a week; write "mon-fri" or "mon,wed,fri"`);
    for (let i = a!; ; i = (i + 1) % 7) { days.add(i); if (i === b) break; }
  }
  const hours = /^(\d\d:\d\d)\s*-\s*(\d\d:\d\d)$/.exec(calendar.hours ?? "09:00-17:00");
  if (!hours || hours[1]! >= hours[2]! || hours[2]! > "24:00") throw new CalendarError(`"${calendar.hours}" is not hours of work; write "09:00-17:30"`);
  for (const d of calendar.off ?? []) if (!isDay(d)) throw new CalendarError(`"${d}" is not a day; write 2026-12-25`);
  const off = new Set(calendar.off ?? []);
  if (off.size > 5000) throw new CalendarError("more than 5,000 days off");
  const out: Working = { zone: calendar.zone, from: hours[1]!, to: hours[2]!, off, works: (day) => days.has((dayNumber(day) + 4) % 7) && !off.has(day) };
  made.set(calendar, out);
  return out;
}

/** So many working days on, or back. Nought gives the day itself if it is worked, else the next. */
export function addWorking(day: string, n: number, w: Working): string {
  let at = dayNumber(day);
  const step = n < 0 ? -1 : 1;
  if (n === 0) { while (!w.works(dayText(at))) at++; return dayText(at); }
  for (let left = Math.min(Math.abs(Math.trunc(n)), 100000); left > 0;) { at += step; if (w.works(dayText(at))) left--; }
  return dayText(at);
}
/** Working days after `a` up to and with `b`; below nought when b is first. */
export function workingBetween(a: string, b: string, w: Working): number {
  let from = dayNumber(a), to = dayNumber(b), n = 0;
  const sign = from <= to ? 1 : -1;
  if (sign < 0) [from, to] = [to, from];
  if (to - from > 200000) return NaN;
  for (let d = from + 1; d <= to; d++) if (w.works(dayText(d))) n++;
  return sign * n;
}

const months = (day: string, n: number): string => {
  const y = +day.slice(0, 4), m = +day.slice(5, 7) - 1 + n, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(+day.slice(8, 10), last))).toISOString().slice(0, 10);
};
export function addDays(day: string, span: Span, w: Working): string {
  switch (span.unit) {
    case "day": return dayText(dayNumber(day) + Math.trunc(span.n));
    case "week": return dayText(dayNumber(day) + Math.trunc(span.n * 7));
    case "month": return months(day, Math.trunc(span.n));
    case "year": return months(day, Math.trunc(span.n * 12));
    case "working day": return addWorking(day, span.n, w);
    default: throw new CalendarError(`${span.n} ${span.unit}s cannot be added to a day; it needs a time`);
  }
}
/** A moment so much later by the clock there: a day on is the same time next day, whether that is 23, 24 or 25 hours. */
export function addTo(at: number, span: Span, w: Working): number {
  if (span.unit === "minute") return at + span.n * 6e4;
  if (span.unit === "hour") return at + span.n * 36e5;
  if (span.unit === "working hour") return addHours(at, span.n, w);
  const day = dayIn(w.zone, at), time = timeIn(w.zone, at), next = addDays(day, span, w);
  // Seconds are kept, so that two things a second apart stay so.
  return momentAt(next, time, w.zone) + (at % 6e4);
}
function addHours(at: number, n: number, w: Working): number {
  let left = Math.abs(n) * 36e5, now = at;
  for (let i = 0; i < 100000; i++) {
    const day = dayIn(w.zone, now);
    if (w.works(day)) {
      const open = momentAt(day, w.from, w.zone), close = momentAt(day, w.to, w.zone);
      const from = Math.max(now, open);
      if (from < close) { if (from + left <= close) return from + left; left -= close - from; }
    }
    now = momentAt(dayText(dayNumber(day) + 1), "00:00", w.zone);
  }
  return NaN;
}

const SPAN = /^\s*(\d+(?:\.\d+)?)\s*(working day|working hour|minute|hour|day|week|month|year)s?\s*$/;
export function readSpan(text: string): Span | undefined { const m = SPAN.exec(text); return m ? { n: Number(m[1]), unit: m[2] as Unit } : undefined; }
export const spanText = (s: Span): string => `${s.n} ${s.unit}${Math.abs(s.n) === 1 ? "" : "s"}`;
