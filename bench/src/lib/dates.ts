// Days are written 2026-12-24 and worked out in UTC, so no clock change can move one.
export type Day = string;
const MS = 864e5, two = (n: number) => String(n).padStart(2, "0"); export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const from = (d: Day) => { const [y, m, n] = d.split("-").map(Number); return new Date(Date.UTC(y!, m! - 1, n!)); }, to = (d: Date): Day => d.toISOString().slice(0, 10);
/** Null for a day that does not exist, such as 31 February. */
export const day = (y: number, m: number, d: number): Day | null => { const it = new Date(Date.UTC(y, m - 1, d)); return y > 0 && y < 10000 && it.getUTCMonth() === m - 1 && it.getUTCDate() === d ? to(it) : null; };
export const today = (now = new Date()): Day => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
export const add = (d: Day, n: number): Day => to(new Date(from(d).getTime() + n * MS));
export const addMonths = (d: Day, n: number): Day => { const [y, m, x] = parts(d), i = y * 12 + m - 1 + n, yy = Math.floor(i / 12), mm = i % 12 + 1; return day(yy, mm, Math.min(x, new Date(Date.UTC(yy, mm, 0)).getUTCDate()))!; };
export const parts = (d: Day) => d.split("-").map(Number) as [number, number, number];
/** 0 for Monday. */
export const weekday = (d: Day) => (from(d).getUTCDay() + 6) % 7;
export const sayDay = (d: Day, long = false) => { const [y, m, n] = parts(d), w = WEEK[weekday(d)]!, mo = MONTHS[m - 1]!; return long ? `${w} ${n} ${mo} ${y}` : `${w.slice(0, 3)} ${n} ${mo.slice(0, 3)} ${y}`; };
/** Six weeks that hold the month, from a Monday, so the grid never changes height. */
export const weeks = (d: Day): Day[][] => { const [y, m] = parts(d), first = `${String(y).padStart(4, "0")}-${two(m)}-01`, start = add(first, -weekday(first)); return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, i) => add(start, w * 7 + i))); };

/** A day as people type one: 24/12, 24 dec, dec 24 2027, 2026-12-24, tomorrow, friday, next friday, in 3 weeks. A day with no year is the next one to come. */
export function readDay(text: string, now: Day = today()): Day | null {
  const s = text.trim().toLowerCase().replace(/[,]/g, " ").replace(/\s+/g, " "), [y] = parts(now); if (!s) return null; if (s === "today") return now; if (s === "tomorrow") return add(now, 1); if (s === "yesterday") return add(now, -1);
  const near = (m: number, d: number) => { const it = day(y, m, d); return it && it < add(now, -183) ? day(y + 1, m, d) : it ?? day(y + 1, m, d); }, year = (n: string) => n.length <= 2 ? 2000 + Number(n) : Number(n);
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/); if (m) return day(Number(m[1]), Number(m[2]), Number(m[3]));
  m = s.match(/^(\d{1,2})[-/. ](\d{1,2})(?:[-/. ](\d{4}|\d{2}))?$/); if (m) return m[3] ? day(year(m[3]), Number(m[2]), Number(m[1])) : near(Number(m[2]), Number(m[1]));
  m = s.match(/^in (\d{1,3}) (day|week|month|year)s?$/); if (m) { const n = Number(m[1]); return m[2] === "day" ? add(now, n) : m[2] === "week" ? add(now, n * 7) : addMonths(now, m[2] === "month" ? n : n * 12); }
  m = s.match(/^(next )?([a-z]{3,9})$/); if (m) { const i = WEEK.findIndex((w) => w.toLowerCase().startsWith(m![2]!)); if (i >= 0) { const n = (i - weekday(now) + 7) % 7 || 7; return add(now, m[1] && n < 7 - weekday(now) ? n + 7 : n); } }
  const words = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]* /, "").replace(/(\d)(st|nd|rd|th)\b/, "$1").replace(/\bof /, ""); m = words.match(/^(\d{1,2}) ?([a-z]{3,9})(?: (\d{4}|\d{2}))?$/) ?? words.match(/^([a-z]{3,9}) (\d{1,2})(?: (\d{4}|\d{2}))?$/); if (!m) return null;
  const [a, b] = /^\d/.test(m[1]!) ? [m[1]!, m[2]!] : [m[2]!, m[1]!], mo = MONTHS.findIndex((x) => x.toLowerCase().startsWith(b)) + 1; return !mo ? null : m[3] ? day(year(m[3]), mo, Number(a)) : near(mo, Number(a));
}

/** A time of day as people type one: 8, 830, 8.30pm, 17:05, noon. */
export function readTime(says: string): string | null {
  const s = says.trim().toLowerCase(); if (s === "noon" || s === "midday") return "12:00"; if (s === "midnight") return "00:00"; const m = s.match(/^(\d{1,2})(?:[:.h ]?(\d{2}))?\s*(am|pm|a|p)?$/); if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2] ?? 0), half = m[3]?.[0]; if (half && (h > 12 || h < 1)) return null; if (half === "p" && h < 12) h += 12; if (half === "a" && h === 12) h = 0; return h < 24 && min < 60 ? `${two(h)}:${two(min)}` : null;
}
export const minutes = (t: string) => { const [h = 0, m = 0] = t.split(":").map(Number); return h * 60 + m; };
export const sayTime = (n: number) => { const m = ((n % 1440) + 1440) % 1440; return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
