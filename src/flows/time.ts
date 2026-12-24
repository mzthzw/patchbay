// Moments, spans and clocks that stand still. All by one calendar: its zone, its days and its hours.
import { addDays, addTo, dayIn, dayNumber, dayOf, dayText, isDate, isDay, momentAt, readSpan, spanText, stamp, working, type Span, type Unit, type Working } from "../rules/days.ts";
import type { Clock } from "./types.ts";

export class FlowError extends Error { override name = "FlowError"; }
export const iso = (at: number): string => new Date(at).toISOString();
export function span(text: string): Span { const s = readSpan(text); if (!s) throw new FlowError(`"${text}" is not a length of time; write "3 days", "2 working days" or "4 hours"`); return s; }
export function after(at: number, text: string, w: Working): number {
  const to = addTo(at, span(text), w);
  if (Number.isNaN(to)) throw new FlowError(`"${text}" never comes by this calendar`);
  return to;
}
/** A day means when work starts on it. A time with no zone is the calendar's. */
export function moment(v: unknown, w: Working): number {
  if (typeof v !== "string" || !isDate(v)) throw new FlowError(`${JSON.stringify(v)} is not a day or a time`);
  return isDay(v) ? momentAt(v, w.from, w.zone) : stamp(v, w.zone);
}

const byDay = (u: Unit) => u === "day" || u === "week" || u === "month" || u === "year" || u === "working day";
/** Time worked between two moments. */
export function worked(a: number, b: number, w: Working): number {
  let ms = 0;
  for (let d = dayNumber(dayIn(w.zone, a)), end = dayNumber(dayIn(w.zone, b)); d <= end; d++) {
    const day = dayText(d);
    if (w.works(day)) ms += Math.max(0, Math.min(b, momentAt(day, w.to, w.zone)) - Math.max(a, momentAt(day, w.from, w.zone)));
  }
  return ms;
}
export interface Ticking {
  state: "running" | "paused" | "stopped" | "out";
  /** A day, for time counted in days: it runs out when that day is over. Else a moment. */
  due?: string;
  /** What was left when it was paused or stopped: days, working days or milliseconds. */
  left?: number;
  began: string;
  /** How many of its warnings were given. */
  warned: number;
}
const next = (day: string) => dayText(dayNumber(day) + 1);
export const outAt = (due: string, w: Working): number => (due.length === 10 ? momentAt(next(due), "00:00", w.zone) : Date.parse(due));

export function begin(c: Clock, from: unknown, now: number, w: Working): Ticking {
  const s = span(c.lasts), at = from === undefined ? now : moment(from, w);
  const due = byDay(s.unit) ? addDays(typeof from === "string" ? dayOf(from, w.zone) : dayIn(w.zone, at), s, w) : iso(after(at, c.lasts, w));
  return { state: "running", due, began: iso(at), warned: 0 };
}
/** Days: whole days still to come after today. Hours: milliseconds. Below nought when it is over. */
export function left(c: Clock, t: Ticking, now: number, w: Working): number {
  if (t.due === undefined) return t.left ?? 0;
  const u = span(c.lasts).unit;
  if (u === "working day") { const a = dayNumber(dayIn(w.zone, now)), b = dayNumber(t.due); let n = 0; for (let d = Math.min(a, b) + 1; d <= Math.max(a, b); d++) if (w.works(dayText(d))) n++; return a <= b ? n : -n; }
  if (byDay(u)) return dayNumber(t.due) - dayNumber(dayIn(w.zone, now));
  return u === "working hour" ? worked(now, Date.parse(t.due), w) : Date.parse(t.due) - now;
}
export function pause(c: Clock, t: Ticking, now: number, w: Working): Ticking { const { due: _, ...rest } = t; return { ...rest, state: "paused", left: left(c, t, now, w) }; }
export function goOn(c: Clock, t: Ticking, now: number, w: Working): Ticking {
  const { left: n = 0, ...rest } = t, u = span(c.lasts).unit;
  const due = u === "working day" ? addDays(dayIn(w.zone, now), { n, unit: "working day" }, w) : byDay(u) ? dayText(dayNumber(dayIn(w.zone, now)) + n) : u === "working hour" ? iso(addTo(now, { n: n / 36e5, unit: "working hour" }, w)) : iso(now + n);
  return { ...rest, state: "running", due: n === 0 && byDay(u) ? dayIn(w.zone, now) : due };
}
/** When its next warning is due, if it has one. */
export function warnAt(c: Clock, t: Ticking, w: Working): number | undefined {
  if (!c.warn || t.due === undefined) return undefined;
  const all = c.warn.before.map((b) => { const s = span(b), back = { n: -s.n, unit: s.unit }; return t.due!.length === 10 && byDay(s.unit) ? momentAt(addDays(t.due!, back, w), w.from, w.zone) : addTo(outAt(t.due!, w), back, w); }).sort((a, b) => a - b);
  return all[t.warned];
}
export function leftText(c: Clock, n: number): string {
  const u = span(c.lasts).unit;
  if (u === "working day") return spanText({ n, unit: u });
  if (byDay(u)) return spanText({ n, unit: "day" });
  const m = Math.round(n / 6e4);
  return m % 60 === 0 || Math.abs(m) >= 2880 ? spanText({ n: Math.round(m / 60), unit: u === "working hour" ? u : "hour" }) : spanText({ n: m, unit: "minute" });
}
/** What a condition may read of it. */
export function reading(c: Clock, t: Ticking | undefined, now: number, w: Working): Record<string, unknown> {
  if (!t) return { state: "not started" };
  const n = left(c, t, now, w), u = span(c.lasts).unit;
  return { state: t.state, left: byDay(u) ? n : Math.round(n / 36e4) / 10, ...(t.due === undefined ? {} : { due: t.due }), began: t.began };
}
export { working, type Working };
