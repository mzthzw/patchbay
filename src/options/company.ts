// What is true of the company and starts every agent off right: its clock, its money, its week, who signs, what it works in.
// Kept in options/<name>.yaml with the settings, under these ids. An agent has no place for them: the guide reads them.
import { list, pick, some, text } from "./make.ts";
import type { House, Kind } from "./types.ts";

export interface Company { currency?: string; zone?: string; /** mon to sun, in that order. */ week?: string[]; hours?: { from: string; to: string }; signs?: "person" | { name: string; email: string }; platforms?: string[] }
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/, HOURS = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;
export interface Fact { id: `company.${keyof Company}`; label: string; about: string; /** Absent where the shape is its own. */ value?: Kind; wrong(v: unknown): string | undefined }
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const zoned = (z: string) => { try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; } };

export const FACTS: Fact[] = [
  { id: "company.currency", label: "Currency", about: "Amounts said without a sign are meant in it.", value: pick("currencies"), wrong: (v) => (typeof v === "string" && /^[A-Z]{3}$/.test(v) ? undefined : "give three letters, such as GBP") },
  { id: "company.zone", label: "Time zone", about: "Times are on this clock, summer time included.", value: pick("zones"), wrong: (v) => (typeof v === "string" && zoned(v) ? undefined : "give a time zone, such as Europe/London") },
  { id: "company.week", label: "Working days", about: "\"Every working day\" means these.", value: some(["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]), wrong: (v) => (Array.isArray(v) && v.length && v.every((d) => DAYS.includes(d)) && new Set(v).size === v.length ? undefined : `give days from ${DAYS.join(", ")}`) },
  { id: "company.hours", label: "Working hours", about: "When people are there to answer.", value: text("09:00-17:00", 11), wrong: (v) => (typeof v === "string" && HOURS.test(v) ? undefined : "give hours such as 09:00-17:00") },
  { id: "company.signs", label: "Who says yes to money", about: "Whoever asked, or one person by name and address.", wrong: (v) => (v === "person" || isObject(v) && typeof v.name === "string" && typeof v.email === "string" && EMAIL.test(v.email) && Object.keys(v).length === 2 ? undefined : 'give "person", or a name and an email address') },
  { id: "company.platforms", label: "Platforms it works in", about: "They answer \"which one?\" without asking.", value: list(text("xero")), wrong: (v) => (Array.isArray(v) && v.every((p) => typeof p === "string" && /^[a-z\d-]+$/.test(p)) ? undefined : "give platforms by id, such as xero") },
];
export const fact = (id: string): Fact | undefined => FACTS.find((f) => f.id === id);

export function companyOf(h: House | undefined): Company {
  const s = h?.set ?? {}, ok = <T>(id: Fact["id"]): T | undefined => (s[id] !== undefined && s[id] !== null && !fact(id)!.wrong(s[id]) ? (s[id] as T) : undefined);
  const currency = ok<string>("company.currency"), zone = ok<string>("company.zone"), week = ok<string[]>("company.week"), hours = ok<string>("company.hours")?.split("-"), signs = ok<Company["signs"]>("company.signs"), platforms = ok<string[]>("company.platforms");
  return { ...(currency ? { currency } : {}), ...(zone ? { zone } : {}), ...(week ? { week: DAYS.filter((d) => week.includes(d)) } : {}), ...(hours ? { hours: { from: hours[0]!, to: hours[1]! } } : {}), ...(signs ? { signs } : {}), ...(platforms ? { platforms } : {}) };
}
/** The working week as cron writes it: "1-5", "1-6", "0,1,2,3,4". */
export function weekCron(c: Company): string {
  const n = (c.week ?? DAYS.slice(0, 5)).map((d) => (DAYS.indexOf(d) + 1) % 7).sort((a, b) => a - b), row = n.every((x, i) => !i || x === n[i - 1]! + 1);
  return n.length === 7 ? "*" : n.length > 1 && row ? `${n[0]}-${n.at(-1)}` : n.join(",");
}
