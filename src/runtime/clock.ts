// Schedules: five-part cron lines read in a time zone, right through clock changes.

export interface Cron { minute: number[]; hour: number[]; day: number[]; month: number[]; weekday: number[]; anyDay: boolean; anyWeekday: boolean }

const NAMES: Record<string, string[]> = { month: ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], weekday: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] };

export function readCron(line: string): Cron {
  const parts = line.trim().split(/\s+/);
  if (parts.length !== 5) throw new Error(`"${line}" has ${parts.length} parts; a schedule has five: minute hour day month weekday, e.g. "0 9 * * 1" for Mondays at nine`);
  const read = (part: string, name: string, low: number, high: number): number[] => {
    const out = new Set<number>();
    const value = (s: string) => {
      const named = NAMES[name]?.indexOf(s.toLowerCase().slice(0, 3)) ?? -1;
      const n = named >= 0 ? named + (name === "month" ? 1 : 0) : /^\d+$/.test(s) ? Number(s) : NaN;
      if (!(n >= low && n <= high)) throw new Error(`"${s}" is not a ${name}; use ${low} to ${high}${NAMES[name] ? ` or ${NAMES[name]![0]} to ${NAMES[name]!.at(-1)}` : ""}`);
      return n;
    };
    for (const piece of part.split(",")) {
      const [range, by, extra] = piece.split("/");
      const step = by === undefined ? 1 : Number(by);
      if (extra !== undefined || !Number.isInteger(step) || step < 1 || !range) throw new Error(`"${piece}" is not a ${name}`);
      const [a, b] = range === "*" ? [low, name === "weekday" ? 6 : high] : range.includes("-") ? range.split("-").map(value) : [value(range), by === undefined ? value(range) : high];
      if (a! > b!) throw new Error(`"${range}" runs backwards`);
      for (let n = a!; n <= b!; n += step) out.add(name === "weekday" ? n % 7 : n);
    }
    return [...out].sort((x, y) => x - y);
  };
  return {
    minute: read(parts[0]!, "minute", 0, 59), hour: read(parts[1]!, "hour", 0, 23), day: read(parts[2]!, "day", 1, 31),
    month: read(parts[3]!, "month", 1, 12), weekday: read(parts[4]!, "weekday", 0, 7), anyDay: parts[2]!.startsWith("*"), anyWeekday: parts[4]!.startsWith("*"),
  };
}

const formats = new Map<string, Intl.DateTimeFormat>();
function wall(at: number, zone: string) {
  let f = formats.get(zone);
  if (!f) formats.set(zone, (f = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })));
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return { year: p.year!, month: p.month!, day: p.day!, hour: p.hour!, minute: p.minute!, second: p.second! };
}
export function isZone(zone: string): boolean { try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }); return true; } catch { return false; } }

/** The day there, as 2026-03-31. */
export function dayIn(zone: string, at: number = Date.now()): string {
  const w = wall(at, zone);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

/** A time on the clock there, as a moment. One the clocks skip comes out just after the change; one they repeat, the first time. */
function fromWall(year: number, month: number, day: number, hour: number, minute: number, zone: string): number {
  const want = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (at: number) => { const w = wall(at, zone); return Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second) - Math.floor(at / 1000) * 1000; };
  const before = want - offset(want - 864e5), later = want - offset(want + 864e5);
  for (const at of [Math.min(before, later), Math.max(before, later)]) if (at + offset(at) === want) return at;
  return before;
}

/** The first time it is due after `after`. */
export function nextTime(cron: Cron | string, zone: string, after: number): number | undefined {
  const c = typeof cron === "string" ? readCron(cron) : cron;
  const start = wall(after, zone);
  for (let i = 0; i < 366 * 8; i++) {
    const d = new Date(Date.UTC(start.year, start.month - 1, start.day + i));
    const month = d.getUTCMonth() + 1, day = d.getUTCDate();
    if (!c.month.includes(month)) continue;
    const byDay = c.day.includes(day), byWeekday = c.weekday.includes(d.getUTCDay());
    // Where both are given, either will do: that is how cron has always read it.
    if (!(c.anyDay || c.anyWeekday ? byDay && byWeekday : byDay || byWeekday)) continue;
    for (const hour of c.hour) for (const minute of c.minute) {
      const at = fromWall(d.getUTCFullYear(), month, day, hour, minute, zone);
      if (at > after) return at;
    }
  }
  return undefined;
}
