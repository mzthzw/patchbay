// Quiet hours: between these times nothing goes out to people by itself. It waits, is looked at again when they end, and goes out then.
import type { Blueprint } from "../blueprint/types.ts";

export interface Quiet { from: string; to: string; /** weekdays, weekend, all. None: every day. The day is the one the hours begin on. */ days?: string[]; /** Whose clock. None: the one its other times are on. */ zone?: string }
export const quietOf = (b: Blueprint): Quiet[] => (b as { work?: { quiet?: Quiet[] } }).work?.quiet ?? [];

const WEEK = 7 * 864e5, STEP = 15 * 6e4;
const local = (zone: string) => { const f = new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); return (t: number) => { const p = Object.fromEntries(f.formatToParts(t).map((x) => [x.type, x.value])); return { day: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(p.weekday!), at: `${p.hour}:${p.minute}` }; }; };
const on = (q: Quiet, day: number) => !q.days?.length || q.days.some((d) => d === "all" || (d === "weekend" ? day > 4 : d === "weekdays" && day < 5));

/** When the hours that hold now are over. undefined: none hold. never: there is no end to them. */
export function quietEnd(rows: Quiet[], zone: string, now: number): number | "never" | undefined {
  if (!rows.length) return undefined;
  const clocks = rows.map((q) => local(q.zone ?? zone)), inside = (t: number) => rows.some((q, i) => { const { day, at } = clocks[i]!(t); return (q.from < q.to ? at >= q.from && at < q.to && on(q, day) : (at >= q.from && on(q, day)) || (at < q.to && on(q, (day + 6) % 7))); });
  if (!inside(now)) return undefined;
  let t = Math.floor(now / 6e4) * 6e4;
  for (const end = t + WEEK + 864e5; inside(t); t += STEP) if (t > end) return "never";
  while (t - 6e4 > now && !inside(t - 6e4)) t -= 6e4;
  return t;
}
