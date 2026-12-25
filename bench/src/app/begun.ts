// How far somebody has come with the first questions. What they answered is the company's and is kept by the server; only
// where they stopped, and what they left for later, is kept in this browser.
import type { PlatformRow } from "../../../src/server/api.ts";
import { store } from "../lib/store.ts";
import { fits } from "./finder.ts";

export const PARTS = [{ id: "worker", name: "Coding agent" }, { id: "models", name: "Models" }, { id: "company", name: "Company" }, { id: "platforms", name: "Platforms" }, { id: "signin", name: "Signing in" }, { id: "view", name: "Basic or Advanced" }, { id: "first", name: "First agent" }] as const;
export type Part = (typeof PARTS)[number]["id"];
export interface Begun { at: Part; done: Part[]; /** Gone through to the end, or put away for good. */ over: boolean }
const KEY = "patchbay.begin", FRESH: Begun = { at: "worker", done: [], over: false }, known = (x: unknown): x is Part => PARTS.some((p) => p.id === x);
/** What was kept, without anything this version does not know. */
export function read(text: string | null): Begun | null { try { const x = JSON.parse(text ?? "null") as Partial<Begun> | null; return x && typeof x === "object" ? { at: known(x.at) ? x.at : "worker", done: Array.isArray(x.done) ? x.done.filter(known) : [], over: x.over === true } : null; } catch { return null; } }
const kept = () => { try { return read(localStorage.getItem(KEY)); } catch { return null; } };
export const begun = store<Begun & { started: boolean }>((() => { const k = kept(); return { ...(k ?? FRESH), started: !!k }; })());
export function keep(next: Partial<Begun>) { begun.set({ ...next, started: true }); const { at, done, over } = begun.get(); try { localStorage.setItem(KEY, JSON.stringify({ at, done, over })); } catch { /* A browser that keeps nothing starts at the first question again. */ } }
/** The questions there are. With no platform picked there is nothing to sign in to, so that is not one. */
export const partsFor = (picked: boolean): (typeof PARTS)[number][] => PARTS.filter((p) => picked || p.id !== "signin");
export const after = (id: Part, picked = true): Part | undefined => partsFor(picked || id === "signin")[partsFor(picked || id === "signin").findIndex((p) => p.id === id) + 1]?.id;
/** What is left of it for somebody who stopped half way. 0: nothing, or it was never begun. */
export const left = (b: Begun & { started: boolean }) => b.started && !b.over ? partsFor(b.done.includes("platforms")).filter((p) => !b.done.includes(p.id)).length : 0;

export interface Named { found: PlatformRow[]; /** A name several go by. */ which: { says: string; of: PlatformRow[] }[]; none: string[] }
/** Platforms out of a list as people type or paste one: a name on each line, or with commas between. */
export function named(text: string, all: PlatformRow[]): Named {
  const out: Named = { found: [], which: [], none: [] }, take = (p: PlatformRow) => { if (!out.found.includes(p)) out.found.push(p); };
  for (const says of new Set(text.split(/[\n\t,;•]+|\s+and\s+|^\s*[-*]\s+|\n\s*[-*]\s+/).map((x) => x.trim().replace(/^[-*\d.)\s]+(?=\p{L})|\.$/gu, "")).filter(Boolean))) {
    const low = says.toLowerCase(), same = all.find((p) => p.name.toLowerCase() === low || p.id === low.replace(/\s+/g, "-")); if (same) { take(same); continue; }
    const near = all.map((p) => [p, fits(says, p.name)] as const).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].name.length - b[0].name.length).map(([p]) => p);
    if (near.length === 1) take(near[0]!); else if (near.length) out.which.push({ says, of: near.slice(0, 5) }); else out.none.push(says);
  }
  return out;
}

/** The jobs that need the least beyond what the company has, the ones that use most of it first, each once. */
export function fitting<J extends { id: string; platforms: string[] }>(jobs: J[], has: string[], n: number): J[] {
  const use = (j: J) => j.platforms.filter((p) => has.includes(p)).length, once = [...new Map(jobs.map((j) => [j.id, j])).values()];
  return (has.length ? once.filter((j) => use(j) > 0).sort((a, b) => use(b) / b.platforms.length - use(a) / a.platforms.length || use(b) - use(a)) : once).slice(0, n);
}

export const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;
/** "Monday to Friday", "Monday, Wednesday and Friday". Days in a row are said by the first and the last of them. */
export function week(days: string[]): string {
  const on = DAYS.map(([id]) => days.includes(id)), n = on.filter(Boolean).length, name = (i: number) => DAYS[i % 7]![1]; if (!n) return "No day"; if (n === 7) return "Every day";
  const first = on.findIndex((x, i) => x && !on[(i + 6) % 7]), run = DAYS.every((_, i) => on[(first + i) % 7] === i < n); if (run && n > 2) return `${name(first)} to ${name(first + n - 1)}`;
  const all = DAYS.filter(([id]) => days.includes(id)).map(([, x]) => x); return all.length < 2 ? all[0]! : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
}
const MONEY: Record<string, string> = { GB: "GBP", US: "USD", CH: "CHF", LI: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK", PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", RS: "RSD", UA: "UAH", TR: "TRY", CA: "CAD", MX: "MXN", BR: "BRL", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", AU: "AUD", NZ: "NZD", IN: "INR", PK: "PKR", BD: "BDT", LK: "LKR", CN: "CNY", HK: "HKD", TW: "TWD", JP: "JPY", KR: "KRW", SG: "SGD", MY: "MYR", TH: "THB", VN: "VND", ID: "IDR", PH: "PHP", AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", IL: "ILS", EG: "EGP", MA: "MAD", ZA: "ZAR", NG: "NGN", KE: "KES", GH: "GHS", ...Object.fromEntries("AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC MT NL PT SI SK".split(" ").map((c) => [c, "EUR"])) };
/** The country a time zone is in, of those whose money is known. */
const countryOf = (zone: string) => Object.keys(MONEY).find((c) => { try { const at = new Intl.Locale(`und-${c}`) as Intl.Locale & { getTimeZones?: () => string[]; timeZones?: string[] }; return (at.getTimeZones?.() ?? at.timeZones)?.includes(zone); } catch { return false; } });
/** The currency to begin with: of the country the clock is set to, and where that is not known, of the browser's language. Many set their language to American English and live elsewhere. */
export const moneyOf = (language: string, zone = ""): string | null => MONEY[zone && countryOf(zone) || (/-([A-Z]{2})\b/.exec(language)?.[1] ?? "")] ?? null;

/** Jobs many firms have, each in another line of work, shown while there is no agent yet. */
export const FIRST_JOBS = ["very-small-firms/freelance-invoices", "customer-service/where-is-my-refund", "sales/quote-nudge", "buying-and-suppliers/quote-comparison", "recruiting/cv-pile", "it-and-security/kit-loans"];
/** The eight most of the library's jobs ask for, as counted on 25 December 2026. A test holds them near the top of that count. */
export const FIRST_PLATFORMS = ["google-drive", "gmail", "google-calendar", "microsoft-graph", "xero", "slack", "docusign", "twilio"];
/** Eight platforms: the company's own first. */
export const firstPlatforms = <P extends { id: string }>(own: string[], all: P[]): P[] => [...new Set([...own, ...FIRST_PLATFORMS])].flatMap((id) => all.find((p) => p.id === id) ?? []).slice(0, 8);
