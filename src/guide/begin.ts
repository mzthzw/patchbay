// The first time somebody is here: the same questions as /begin in the browser, one line at a time, before there is an agent.
// Every one can be left with "later". What is answered is kept at once in options/<company>.yaml; what is there already is not
// asked again. No key and no password is typed here: those have a field of their own in `patchbay connect`.
import type { Shelf } from "../blueprint/shelf.ts";
import { Mistake } from "../cli/types.ts";
import { companyOf, fact, type Company } from "../options/company.ts";
import { houseOf, sayFact, setHouse } from "../options/house.ts";
import { idOf } from "./asks.ts";
import { all, plural } from "./words.ts";

/** Reads a line, or gives undefined at the end of what there is to read. */
export interface Line { say(text?: string): void; next(): Promise<string | undefined> }
export interface Here { root: string; shelf: Shelf; workers(): Promise<{ id: string; name: string; version?: string }[]>; models(): Promise<{ through: string; state: "ready" | "not signed in" }[]>; /** As the machine has them. */ zone: string; locale: string }
/** What came of it. `left`: the person wanted to stop. */
export interface Began { level?: "basic" | "advanced"; platforms: string[]; left: boolean }

const MODEL: Record<string, string> = { anthropic: "Anthropic, with a key of the company's own", bedrock: "Amazon Bedrock", vertex: "Google Cloud", foundry: "Microsoft Foundry" };
const MONEY: Record<string, string> = { GB: "GBP", US: "USD", CA: "CAD", AU: "AUD", NZ: "NZD", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", IN: "INR", JP: "JPY", ZA: "ZAR", ...Object.fromEntries("IE DE FR ES IT NL BE AT PT FI GR LU".split(" ").map((c) => [c, "EUR"])) };
/** The money of the country this clock belongs to, or else of the language. Neither known: it is asked. A machine in Dublin may well speak American. */
export function moneyOf(zone: string, locale: string): string | undefined {
  const plain = (z: string) => { try { return new Intl.DateTimeFormat("en", { timeZone: z }).resolvedOptions().timeZone; } catch { return z; } }, at = plain(zone);
  const zones = (c: string) => { const l = new Intl.Locale(`und-${c}`) as Intl.Locale & { timeZones?: string[]; getTimeZones?(): string[] | undefined }; return l.getTimeZones?.() ?? l.timeZones ?? []; };
  const country = Object.keys(MONEY).find((c) => zones(c).some((z) => plain(z) === at));
  // A clock in a country not named here says that the language's own money may be wrong.
  return country ? MONEY[country] : /^(UTC|GMT|Etc\/)/.test(at) ? MONEY[/-([A-Z]{2})\b/.exec(locale)?.[1] ?? ""] : undefined;
}
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], LATER = /^(later|skip|not now|leave( it)?)$/i;
const slug = (s: string) => s.normalize("NFKD").toLowerCase().replace(/[^a-z\d]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

/** "GBP, Europe/London, Monday to Saturday, 08:00-18:00": what is said of it, and no more. Words that are none of these come back in `odd`. */
export function facts(said: string): { set: Record<string, unknown>; odd: string[] } {
  const set: Record<string, unknown> = {}, odd: string[] = [];
  for (const part of said.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const day = (w: string) => DAYS.findIndex((d) => w.toLowerCase().startsWith(d)), run = /^([a-z]{3,9}) ?(?:to|-|–|until) ?([a-z]{3,9})$/i.exec(part), hours = /^(\d{1,2})(?::(\d\d))? ?(am|pm)? ?(?:to|-|–|until) ?(\d{1,2})(?::(\d\d))? ?(am|pm)?$/i.exec(part);
    if (/^[a-z]{3}$/i.test(part) && day(part) < 0) set["company.currency"] = part.toUpperCase();
    else if (/^[£$€]$/.test(part)) set["company.currency"] = { "£": "GBP", $: "USD", "€": "EUR" }[part];
    else if (/^[A-Za-z_]+\/[A-Za-z_\/+-]+$|^UTC$/.test(part)) set["company.zone"] = part;
    else if (run && day(run[1]!) >= 0 && day(run[2]!) >= 0) { const a = day(run[1]!), b = day(run[2]!); set["company.week"] = DAYS.filter((_, i) => (a <= b ? i >= a && i <= b : i >= a || i <= b)); }
    else if (day(part) >= 0) set["company.week"] = DAYS.filter((d) => d === DAYS[day(part)] || (set["company.week"] as string[] | undefined)?.includes(d));
    else if (hours) { const at = (h: string, m: string | undefined, half: string | undefined) => `${String(half ? (Number(h) % 12) + (half.toLowerCase() === "pm" ? 12 : 0) : Number(h)).padStart(2, "0")}:${m ?? "00"}`, from = at(hours[1]!, hours[2], hours[3]), to = at(hours[4]!, hours[5], hours[6]); set["company.hours"] = `${from}-${!hours[6] && to <= from && Number(hours[4]) < 12 ? at(hours[4]!, hours[5], "pm") : to}`; }
    else odd.push(part);
  }
  if (set["company.currency"] && !Intl.supportedValuesOf("currency").includes(String(set["company.currency"]))) { odd.push(String(set["company.currency"])); delete set["company.currency"]; }
  for (const [k, v] of Object.entries(set)) if (fact(k)!.wrong(v)) { odd.push(`${sayFact(v)} (${fact(k)!.wrong(v)})`); delete set[k]; }
  return { set, odd };
}
const week = (days: string[]) => { const n = days.map((d) => DAYS.indexOf(d)); return n.length > 2 && n.every((x, i) => !i || x === n[i - 1]! + 1) ? `${FULL[n[0]!]} to ${FULL[n.at(-1)!]}` : all(n.map((x) => FULL[x]!)); };
const sayOf = (c: Company) => [c.currency, c.zone, c.week && week(c.week), c.hours && `${c.hours.from}-${c.hours.to}`].filter(Boolean).join(", ");

export async function begin(io: Line, here: Here): Promise<Began> {
  const { root, shelf } = here, { say } = io, out: Began = { platforms: [], left: false };
  let name = houseOf(root)?.name, title: string | undefined, over = false;
  const now = () => companyOf(houseOf(root)), keep = (id: string, v: unknown) => { const was = houseOf(root)?.name ?? name ?? "company"; name = was; say(setHouse(root, was, id, v, title ? { title } : {}).did); };
  /** The answer, "" for what is suggested, or undefined when it is left for later. Ends all of it at "q" or the end. */
  const ask = async (q: string, how: string): Promise<string | undefined> => {
    if (over) return undefined; say(); say(q); say(how); const t = (await io.next())?.trim();
    if (t === undefined || t === "q") { over = out.left = true; return undefined; } return LATER.test(t) ? undefined : /^(y|yes|ok|okay)$/i.test(t) ? "" : t;
  };

  say("A few questions for the first time. Each can be left: type later. q stops, and what is answered is kept.");
  const found = (await here.workers()).filter((w) => w.id !== "none");
  say(found.length ? `On this machine ${found.length === 1 ? "is" : "are"} ${all(found.map((w) => `${w.name}${w.version ? ` ${w.version}` : ""}`))}. What has to be written as code can be given to ${found.length === 1 ? "it" : "either"}.` : "No coding agent was found on this machine. Claude Code and Codex are looked for. All but what has to be written as code can be made without one.");

  if (!name) { const t = await ask("What is the company called?", "Its name goes on the file that holds for all agents. Enter leaves it."); if (t) { if (slug(t)) { title = t; name = slug(t); } else say("A name needs a letter or a figure in it. It is asked again next time."); } }

  const c = now();
  if (!over && !(c.currency && c.zone && c.week && c.hours)) {
    const money = c.currency ?? moneyOf(here.zone, here.locale), usual: Company = { ...(money ? { currency: money } : {}), zone: c.zone ?? here.zone, week: c.week ?? DAYS.slice(0, 5), hours: c.hours ?? { from: "09:00", to: "17:00" } };
    for (;;) {
      const t = await ask("Which money, clock, days and hours does it work by?", `Enter takes ${sayOf(usual)}. Or say what differs: Monday to Saturday, 08:00-18:00.${money ? "" : " The money is not known: add its three letters, such as EUR."}`); if (t === undefined) break;
      const { set, odd } = facts(t); if (odd.length) { say(`Not understood: ${odd.join(", ")}. Nothing was kept.`); continue; }
      for (const [k, v] of Object.entries({ ...(money ? { "company.currency": money } : {}), "company.zone": usual.zone, "company.week": usual.week, "company.hours": `${usual.hours!.from}-${usual.hours!.to}`, ...set })) keep(k, v); break;
    }
  }
  while (!over && !now().signs) {
    const t = await ask("Who says yes when an agent wants to move money?", "Enter for whoever asked it. Or a name with an email address: Ines Corley ines@example.com."); if (t === undefined) break;
    const mail = /[^\s<>(),]+@[^\s<>(),]+\.[a-z]{2,}/i.exec(t)?.[0], who = mail && t.replace(mail, "").replace(/[<>(),]/g, " ").replace(/\s+/g, " ").trim();
    if (!t) keep("company.signs", "person"); else if (mail && who) keep("company.signs", { name: who, email: mail }); else { say("That needs both a name and an email address."); continue; } break;
  }
  if (!over && houseOf(root)?.set["model.through"] === undefined) {
    const models = (await here.models()).filter((m) => MODEL[m.through]), ready = models.find((m) => m.state === "ready");
    for (;;) {
      const t = await ask("How are models reached? This account is asked, and pays.", `${models.map((m, i) => `${i + 1}. ${MODEL[m.through]}${m.state === "ready" ? ", ready on this machine" : ""}`).join("\n")}\n${ready ? `Enter takes ${models.indexOf(ready) + 1}.` : "None is signed in to yet. Enter leaves it."}`); if (t === undefined || (!t && !ready)) break;
      const one = t ? models[Number(t) - 1] ?? models.find((m) => m.through === t.toLowerCase()) : ready; if (!one) { say(`Give a number from 1 to ${models.length}.`); continue; }
      keep("model.through", one.through); if (one.state !== "ready") say(one.through === "anthropic" ? "Its key is asked for, unseen, by: patchbay connect anthropic" : "It uses the cloud account this machine is signed in to, and that is not set up yet. An agent can be made without it."); break;
    }
  }
  const has = now().platforms ?? [];
  if (!over && !has.length) {
    for (;;) {
      const t = await ask("What does the company work with?", "Names with commas between: Xero, Slack, Outlook. Nothing is signed in to yet."); if (!t) break;
      const said = [...new Set(t.split(/[,;\n]+|\s+and\s+/).map((x) => x.trim()).filter(Boolean))], ids = said.map((x) => [x, idOf(x, shelf)] as const), none = ids.filter(([, id]) => !shelf.platform(id)).map(([x]) => x), good = [...new Set([...out.platforms, ...ids.filter(([, id]) => shelf.platform(id)).map(([, id]) => id)])];
      out.platforms = good; if (good.length) keep("company.platforms", good); if (!none.length) break;
      say(`Not in the catalogue under that name: ${none.join(", ")}. Give another name for ${none.length === 1 ? "it" : "them"}, or type later.`);
    }
  } else out.platforms = has;
  if (!over && out.platforms.length && !has.length) say(`Until they are signed in to, an agent is tried on made-up records. Signing in: ${out.platforms.slice(0, 3).map((p) => `patchbay connect ${p}`).join(", ")}${out.platforms.length > 3 ? `, and so on for ${plural(out.platforms.length - 3, "more", "more")}` : ""}.`);
  if (!over) { const t = await ask("How much do you want to see of an agent?", "Enter for basic: what it does, in sentences, with the rest settled and listed. Or type advanced: every action, right and setting."); if (t !== undefined) out.level = /^a/i.test(t) ? "advanced" : "basic"; }
  return out;
}
/** Asked by itself only where nothing is there yet: no company, no agent. */
export const first = (root: string, agents: number): boolean => { try { return !agents && !houseOf(root); } catch (e) { if (e instanceof Mistake) return false; throw e; } };
