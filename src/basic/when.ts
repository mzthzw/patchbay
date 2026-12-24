// The clock, both ways: "30 8 * * 1-5" is "On weekdays at 08:30", and what somebody picks goes back to the same form.
import { times } from "../path/words.ts";
import { cap, listed } from "./words.ts";

/** What a person can pick. "other" is kept as it is and named in words. */
export type When =
  | { every: "day" | "weekday"; at: string }
  | { every: "week"; days: number[]; at: string }
  | { every: "month"; date: number | "last"; at: string }
  | { every: "hours" | "minutes"; n: number; /** Only within these hours, and only on these days. */ from?: number; to?: number; days?: string }
  | { every: "other"; cron: string };

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], NAMES = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const two = (n: number | string) => String(n).padStart(2, "0"), num = (s: string) => /^\d+$/.test(s);
export const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
function daysOf(w: string): number[] | undefined {
  const one = (x: string) => num(x) ? Number(x) % 7 : NAMES.indexOf(x.toUpperCase()), out: number[] = [];
  for (const p of w.split(",")) { const r = p.split("-"), a = one(r[0]!), b = r[1] === undefined ? a : one(r[1]); if (a < 0 || b < 0 || r.length > 2) return undefined; for (let i = a, n = 0; n < 7; i = (i + 1) % 7, n++) { out.push(i); if (i === b) break; } }
  return [...new Set(out)].sort((a, b) => (a || 7) - (b || 7));
}
export function when(cron: string): When {
  const other: When = { every: "other", cron }, f = cron.trim().split(/\s+/); if (f.length !== 5) return other; const [m, h, d, mo, w] = f as [string, string, string, string, string]; if (mo !== "*") return other;
  const step = (x: string) => /^\*\/(\d+)$/.exec(x)?.[1], span = /^(\d+)-(\d+)$/.exec(h), days = w === "*" ? undefined : w;
  const around = { ...(span ? { from: Number(span[1]), to: Number(span[2]) } : {}), ...(days ? { days } : {}) };
  if (d === "*" && (step(m) || m === "*") && (h === "*" || span)) return { every: "minutes", n: Number(step(m) ?? 1), ...around };
  if (d === "*" && num(m) && Number(m) === 0 && (h === "*" || step(h) || span)) return { every: "hours", n: Number(step(h) ?? 1), ...around };
  if (!num(m) || !num(h)) return other; const at = `${two(h)}:${two(m)}`;
  if (d !== "*") return w !== "*" ? other : d === "L" ? { every: "month", date: "last", at } : num(d) ? { every: "month", date: Number(d), at } : other;
  const set = days ? daysOf(days) : undefined; if (days && !set) return other;
  if (!set || set.length === 7) return { every: "day", at }; if (set.join() === "1,2,3,4,5") return { every: "weekday", at }; return { every: "week", days: set, at };
}
export function cronOf(w: When): string {
  if (w.every === "other") return w.cron;
  if ("n" in w) { const hours = w.from !== undefined ? `${w.from}-${w.to}` : "*"; return w.every === "minutes" ? `${w.n === 1 ? "*" : `*/${w.n}`} ${hours} * * ${w.days ?? "*"}` : `0 ${w.n === 1 ? hours : `*/${w.n}`} * * ${w.days ?? "*"}`; }
  const [h, m] = w.at.split(":").map(Number), head = `${m} ${h}`;
  return w.every === "month" ? `${head} ${w.date === "last" ? "L" : w.date} * *` : `${head} * * ${w.every === "week" ? [...w.days].sort((a, b) => a - b).join(",") : w.every === "weekday" ? "1-5" : "*"}`;
}
const daysWords = (days: string | undefined) => { const set = days ? daysOf(days) : undefined; return !days ? "" : !set ? "" : set.join() === "1,2,3,4,5" ? " on weekdays" : ` on ${listed(set.map((x) => `${DAYS[x]}s`))}`; };
/** "On weekdays at 08:30", at the start of a sentence. */
export function whenWords(cron: string): string {
  const w = when(cron); switch (w.every) {
    case "day": return `Every day at ${w.at}`;
    case "weekday": return `On weekdays at ${w.at}`;
    case "week": return w.days.length === 1 ? `Every ${DAYS[w.days[0]!]} at ${w.at}` : `On ${listed(w.days.map((x) => `${DAYS[x]}s`))} at ${w.at}`;
    case "month": return `On ${w.date === "last" ? "the last day" : `the ${nth(w.date)}`} of every month at ${w.at}`;
    case "minutes": case "hours": { const unit = w.every.slice(0, -1); return `Every ${w.n === 1 ? unit : `${w.n} ${w.every}`}${w.from !== undefined ? ` from ${two(w.from)}:00 to ${two(w.to! + 1)}:00` : ""}${daysWords(w.days)}`; }
    case "other": return cap(times(cron));
  }
}
export { DAYS };
