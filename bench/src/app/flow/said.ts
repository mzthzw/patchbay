// Names that machines use, said as people would: a group, somebody looked up, the days that are worked.
import type { Calendar, Who } from "../../../../src/rules/types.ts";
import { listed, plain, whoWords } from "../../../../src/path/words.ts";

// ---- people

const KNOWN: Record<string, string> = { hr: "HR", it: "IT", pr: "PR", qa: "QA", ceo: "CEO", cfo: "CFO", coo: "COO", vip: "VIP" };
const WORK = /^(?:sales|ops|operations|logistics|accounts|payments|claims|returns|facilities|admissions|communications|comms|orders|bookings|events|contracts|premises|payables|receivables|treasury|benefits|legal|order)$/;
const THEM = /(?:[a-z]{2}(?:er|or|ers|ors|ant|ants|ist|ists|ian|ians)|nurses?|leads?|heads?|clerks?|partners?|officers?|desk|team|board|committee|staff|people|office|crew|group|squad|chair|teams|directors?|reps?|agents?|students?|parents?)$/;
/** "shop" is "the shop team", "finance-director" is "the finance director". An address stands for the one it belongs to. */
export function groupSays(id: string, nameOf?: (mail: string) => string | undefined): string {
  if (id.includes("@")) return nameOf?.(id) ?? id;
  const w = plain(id).split(" ").map((x) => KNOWN[x] ?? x), last = w.at(-1) ?? ""; if (!last) return "nobody yet";
  return `${w[0] === "the" ? "" : "the "}${w.join(" ")}${!WORK.test(last) && THEM.test(last) ? "" : " team"}`;
}
/** Who that is, in words. Several are in turn. */
export function whoSays(w: Who | undefined, nameOf?: (mail: string) => string | undefined, and = "then"): string {
  if (Array.isArray(w)) { const all = w.map((x) => whoSays(x, nameOf)); return !all.length ? "nobody yet" : and === "then" ? all.join(", then ") : listed(all, and); }
  if (w && typeof w === "object" && "group" in w) return groupSays(w.group, nameOf);
  return whoWords(w);
}

// ---- days that are worked

export const WEEK = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;
const IDS = WEEK.map(([id]) => id as string);
/** The days in "mon-fri", "sun-thu" or "mon,wed,fri", Monday first. */
export function weekDays(week = "mon-fri"): string[] {
  const on = new Set<string>(); for (const part of week.toLowerCase().split(/\s*,\s*/)) { const [from = -1, to = from] = part.split(/\s*-\s*/).map((x) => IDS.indexOf(x.slice(0, 3))); if (from < 0 || to < 0) continue; for (let i = from; ; i = (i + 1) % 7) { on.add(IDS[i]!); if (i === to) break; } }
  return IDS.filter((d) => on.has(d));
}
/** The same the other way: three or more in a row are written as from and to, round the end of the week as well. */
export function weekText(days: string[]): string {
  const has = IDS.map((d) => days.includes(d)), n = has.filter(Boolean).length; if (n === 7) return "mon-sun"; if (n > 2) for (let i = 0; i < 7; i++) if (has[i] && !has[(i + 6) % 7] && Array.from({ length: n }, (_, k) => has[(i + k) % 7]).every(Boolean)) return `${IDS[i]}-${IDS[(i + n - 1) % 7]}`;
  return IDS.filter((_, i) => has[i]).join(",");
}
export const hoursOf = (c: Calendar | undefined): [string, string] => { const m = /^(\d\d:\d\d)\s*-\s*(\d\d:\d\d)$/.exec(c?.hours ?? "09:00-17:00"); return m ? [m[1]!, m[2]!] : ["09:00", "17:00"]; };
/** "Monday to Friday, 09:00 to 17:00, London". */
export function calendarSays(c: Calendar | undefined): string {
  const t = weekText(weekDays(c?.week)), name = (id: string) => WEEK.find(([x]) => x === id)?.[1] ?? id, days = t === "mon-sun" ? "Every day" : t.includes("-") ? t.split("-").map(name).join(" to ") : listed(t.split(",").map(name)), [from, to] = hoursOf(c), off = c?.off?.length ?? 0;
  return `${days}, ${from} to ${to}, ${(c?.zone ?? "UTC").split("/").at(-1)!.replaceAll("_", " ")} time${off ? `, but for ${off} ${off === 1 ? "day" : "days"} off` : ""}`;
}
