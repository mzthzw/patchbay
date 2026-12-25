// Reads what someone asked for, with plain rules and no model: which products are named, which kinds of system are meant, what
// is to be done in them, when, by whom and within what limits. Each thing keeps the words it came from.
import { waitsIn, type Waits } from "./waits.ts";
import type { Platform } from "../catalogue/types.ts";
import { approvalsIn, clausesOf, DEED, happenings, papersIn, stepsIn, type Approval, type Clause, type Happening, type Told_ } from "./clauses.ts";
import { FRONTS, HINTS, HOSTS, kindsOf, NAMES, system, SYSTEMS, WORK, type FrontFace, type HostFace, type SystemId, type Work } from "./known.ts";
import { needsOf } from "./needs.ts";
import { cap, cut, sentences, uniq } from "./words.ts";

export interface Named { platform: string; name: string; from: string; systems: SystemId[] }
export interface Timed { cron: string; says: string; from: string; /** The hour was said, not guessed. */ hour: boolean }
export interface Limit { way: "over" | "under"; amount: number; currency: string; who?: string; from: string }
export interface Told { kind: "never" | "always" | "only" | "ask"; says: string; from: string }

export interface Reading {
  text: string; parts: string[];
  needs: Map<string, string>;
  named: Named[];
  /** Meant and not named, most likely first. `sure`: the work cannot be done without it. */
  systems: { id: SystemId; from: string; /** Every word that led to it. */ words: string[]; score: number; sure: boolean }[];
  works: { work: Work; from: string }[];
  fronts: { front: FrontFace; from: string }[];
  host?: { host: HostFace; from: string };
  times: Timed[];
  limits: Limit[];
  told: Told[];
  /** How long to wait before the next time. */
  waits: Waits;
  /** People outside the company, in the word used: "customers". */
  outside?: string;
  languages: string[];
  /** The wish taken apart, for one that asks for several things. */
  clauses: Clause[]; causes: Happening[]; approvals: Approval[]; papers: { name: string; words: string; at: [number, number] }[]; steps: Told_[];
  /** A system of their own that was spoken of and not named: "our booking system". */
  own: { name: string; from: string }[];
}

const hit = (re: RegExp, text: string) => re.exec(text)?.[0]?.trim();
const all = (re: RegExp, text: string) => uniq([...text.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))].map((m) => m[0].trim().toLowerCase()).filter(Boolean));

type Listed = Pick<Platform, "id" | "name"> & { category?: string };
export function read(asked: string, platforms: Listed[] = [], given: string[] = []): Reading {
  const text = asked.trim(), parts = sentences(text);
  const needs = new Map(needsOf(text).map((n) => [n.id, n.from]));
  const named = namesIn(text, platforms);
  // Named beside the sentence, in a list: it counts as if it stood in it.
  for (const id of given) if (!named.some((n) => n.platform === id)) { const n = NAMES.find((x) => x.id === id), name = n?.name ?? platforms.find((p) => p.id === id)?.name ?? id; named.push({ platform: id, name, from: name, systems: n?.systems ?? SYSTEMS.filter((x) => x.from.includes(id)).map((x) => x.id) }); }
  const covered = new Set(named.flatMap((n) => n.systems));
  // A product with several parts serves for the rest too: whoever has their mail in Microsoft 365 has their files there.
  if (named.some((n) => n.platform === "microsoft-graph")) for (const s of ["mail", "calendar", "files", "chat"] as const) covered.add(s);
  // "A Jira ticket" is work for Jira, and says nothing of a help desk.
  const other = named.reduce((t, n) => t.replace(new RegExp(`(${n.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}) (?!and\\b|or\\b|to\\b|when\\b|so\\b|for\\b)[\\w-]+`, "gi"), "$1"), text);
  // A named product also serves whatever else is spoken of that it does: Microsoft 365 for "set up their accounts".
  for (const n of named) for (const s of SYSTEMS) if (s.from.includes(n.platform) && !n.systems.includes(s.id) && s.when.test(other)) { n.systems = [...n.systems, s.id]; covered.add(s.id); }
  // Where they have said how people are written to, "tell them" does not mean one more way.
  const carried = named.some((n) => n.systems.some((s) => ["mail", "chat", "texts"].includes(s))) || FRONTS.some((f) => /^(whatsapp|sms|telegram|discord|slack|teams|google-chat)$/.test(f.id) && f.says.test(text));
  // Nor does "tell the desk in Slack", or telling a colleague anywhere: only what is left after those can speak of another.
  const ways = carried ? new RegExp(`\\b(${[...named.filter((n) => n.systems.some((s) => ["mail", "chat", "texts"].includes(s))).map((n) => n.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), "whats ?app", "sms", "telegram", "discord", "slack", "teams", "google chat"].join("|")})\\b`, "i") : undefined;
  const rest = ways ? clausesOf(other).filter((c) => !ways.test(c.words)).map((c) => c.words.replace(COLLEAGUES, "")).join(". ") : other;
  if (carried) for (const s of ["mail", "chat", "texts"] as const) if (!SYSTEMS.find((x) => x.id === s)!.when.test(rest) && !PLAIN[s]?.test(other)) covered.add(s);
  const systems = meant(other, needs, named.length, covered).filter((s) => !covered.has(s.id));
  const active = new Set([...named.flatMap((n) => n.systems), ...(named.some((n) => n.platform === "microsoft-graph") ? (["mail", "calendar", "files", "chat"] as const) : []), ...systems.map((s) => s.id)]);
  // What sets it off has happened already: "when an order is added" asks for nothing to be added.
  const deeds = text.replace(/\b(when(ever)?|as soon as|each time|every time|once|after|if)\b[^,.;:\n]*,/gi, " , ");
  const works = WORK.filter((w) => active.has(w.in)).flatMap((work) => { const from = hit(work.when, work.effect === "read" || work.when.source === "." ? text : deeds); return from !== undefined ? [{ work, from }] : []; });
  const fronts = FRONTS.flatMap((front) => { const from = hit(front.says, text); return from ? [{ front, from }] : []; });
  const host = HOSTS.map((x) => ({ host: x, from: hit(x.says, text) })).find((x) => x.from) as Reading["host"];
  const outside = hit(/\b(customers?|clients?|guests?|patients?|parents?|suppliers?|tenants?|landlords?|residents?|the public|visitors?|applicants?|candidates?|donors?|contractors?|families|family|subscribers?|buyers?|passengers?|councillors?|villagers?|people (ring|write|message|text|ask))\b/i, text);
  const clauses = clausesOf(text), causes = happenings(text, clauses), approvals = approvalsIn(text), limits = limitsIn(text), steps = stepsIn(text, clauses, { causes, approvals });
  // "Keep them told every half hour until it is mended" is how one step goes, and not what sets the work off.
  const within = (from: string) => { const i = text.indexOf(from), c = clauses.find((x) => x.at[0] <= i && i < x.at[1]); return !!c && (steps.some((x) => x.is === "again" && x.at[0] === c.at[0]) || causes.some((h) => clauses.some((x) => x.sentence === c.sentence && x.at[0] <= h.at[0] && h.at[0] < x.at[1] && h.at[0] < c.at[0])) && /\b(minutes?|hours?|hourly)\b/i.test(from)); };
  return { clauses, causes, approvals, steps, waits: waitsIn(text), papers: papersIn(text, clauses), own: ownIn(text), text, parts, needs, named, systems, works, fronts, ...(host ? { host } : {}), times: timesIn(text).filter((t) => !within(t.from)), limits, told: toldIn(parts), ...(outside ? { outside } : {}), languages: languagesIn(text) };
}

/** "Our booking system" that is no kind anybody sells under one name. */
function ownIn(text: string): { name: string; from: string }[] {
  const out: { name: string; from: string }[] = [];
  for (const m of text.matchAll(/\b(?:our|the|a|their|my) ((?:[\w-]+ ){1,2}?)(system|software|portal|database|app|register|till)\b/gi)) {
    const kind = m[1]!.trim().replace(/^(old|new|own|same|whole|other|current|main|online|big|little|different|separate)\b ?/i, ""); if (!kind || /^(and|of|in|to|for|is|on)$/i.test(kind)) continue;
    const name = `${kind} ${m[2]}`.toLowerCase(); if (!SYSTEMS.some((s) => s.when.test(name)) && !out.some((o) => o.name === name)) out.push({ name, from: m[0] });
  }
  return out.slice(0, 3);
}

function namesIn(text: string, platforms: Listed[]): Named[] {
  const out: Named[] = [];
  const add = (x: Named, at: number) => { if (!/\b(not|don'?t|do not|without|instead of|away from|never) (\w+ ){0,2}$/i.test(text.slice(Math.max(0, at - 30), at)) && !out.some((o) => o.platform === x.platform && o.name === x.name)) out.push(x); };
  for (const n of NAMES) { const m = n.says.exec(text); if (m) add({ platform: n.id, name: n.name, from: m[0].trim(), systems: n.systems }, m.index); }
  // "We use Xero, Box and Ramp": in a list of names, one that is also a word is a name.
  const lists = [...text.matchAll(/\b(?:use|using|in|on|from|with|between|have|run)\s+((?:[^.,;:!?\n]{2,40},\s*)+(?:and\s+)?[^.,;:!?\n]{2,40})/g)].map((m) => ({ at: m.index, items: m[1]!.split(/,\s*|\s+and\s+/).map((x) => x.trim()) }));
  for (const n of NAMES) if (!out.some((o) => o.platform === n.id)) { const l = lists.find((x) => x.items.includes(n.name)); if (l) add({ platform: n.id, name: n.name, from: n.name, systems: n.systems }, l.at); }
  for (const p of platforms) {
    if (out.some((o) => o.platform === p.id)) continue;
    // A name that is also a word counts only as it is written, "Check" and "LINE", and not where a sentence or an order begins with it.
    const name = p.name.replace(/\s*\(.*\)$/, ""), safe = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), plain = /^([A-Z][a-z]+|[A-Z]+)$/.test(name) && name.length < 9;
    const m = new RegExp(`(?<![\\w-])${safe}(?![\\w-])`, plain ? "" : "i").exec(text), opens = m && /(^|[.!?:;\n]\s*|\s[-–—]\s)$/.test(text.slice(0, m.index));
    if (m && !(opens && plain && (m.index === 0 || DEED.test(name))) && !NAMES.some((n) => n.id === p.id)) add({ platform: p.id, name: p.name, from: m[0], systems: kindsOf(p) }, m.index);
  }
  return out;
}

/** A whole desk's work in one breath, and not one job told at length. */
export const isLong = (text: string) => text.split(/\s+/).length > 28 || clausesOf(text).length > 6;
/** Work that cannot be done without a system of this kind. */
const NEEDED: [SystemId, string[]][] = [["mail", ["do:send", "start:email", "last:chase"]], ["calendar", ["do:book"]], ["files", ["read:documents", "read:scans", "do:files", "start:file"]], ["code", ["read:code", "do:write-code"]], ["data", ["read:database"]], ["sign", ["do:sign"]]];
/** Words that name the thing itself. One is enough: "everyone emails contracts" is about email. */
export const PLAIN: Partial<Record<SystemId, RegExp>> = {
  mail: /\b(e-?mail\w*|inbox|mailbox)\b/i, calendar: /\b(calendars?|diar(y|ies)|appointments?|bookings?|re-?book\w*|viewings?|interviews?|meetings?|rotas?|book(ing)? (it|them|a|the|in|slots?))\b/i, files: /\b(folders?|shared? drives?|spreadsheets?|sheets?|excel|pdfs?|documents?|paperwork|scans?|photos?|handbook|minutes)\b/i,
  chat: /\b(channels?|team chat|post(s|ed)? (it|a|the|to|in) .{0,20}(channel|chat|team))\b/i, texts: /\b(texts?|texted|texting|sms|whats ?app\w*)\b/i, phone: /\b(rings?|ringing|phones?|phoned|voicemails?)\b/i, sign: /\b(signed|signatures?|e-?sign\w*|countersign\w*|sign (it|the|a|their))\b/i, forms: /\bforms?\b/i,
};
/** Those that hold the records the work is about. The rest carry messages and files. */
export const CARRIERS = new Set<SystemId>(["mail", "calendar", "files", "chat", "texts", "phone", "forms", "website"]);

/** Telling those who work here. */
const COLLEAGUES = /\b(tell(s|ing)?|let(s|ting)?|remind(s|ing)?|notif(y|ies|ying)|told) (me|us|the (team|desk|staff|office|manager|owner|others)|staff|everyone)\b/gi;

function meant(text: string, needs: Map<string, string>, named: number, covered: Set<SystemId>): Reading["systems"] {
  // A wish for a whole desk's work speaks of each thing once, so there one word has to do, and there are more of them.
  const long = isLong(text);
  const found = SYSTEMS.flatMap((s) => { const words = all(s.when, text); return words.length ? [{ id: s.id, from: words[0]!, words, score: words.length, sure: false }] : []; });
  const add = (id: SystemId, from: string, sure: boolean) => { const s = found.find((x) => x.id === id); if (s) { s.score++; s.sure ||= sure; } else found.push({ id, from, words: [from], score: sure ? 1 : 0.5, sure }); };
  // The invoices are in the accounts that were named, and are no papers in a folder.
  const inRecords = (need: string) => need === "read:documents" && [...covered].some((c) => !CARRIERS.has(c) && system(c).when.test(needs.get(need)!));
  for (const [id, by] of NEEDED) for (const need of by) if (needs.has(need)) { if (inRecords(need)) continue; if (id !== "sign" || found.some((x) => x.id === id)) add(id, needs.get(need)!, true); }
  for (const s of found) if (PLAIN[s.id]?.test(text)) s.sure = true;
  // A contract that says what is owed is something to go by. Nothing is signed on its account.
  const paper = papersIn(text), signs = found.findIndex((s) => s.id === "sign");
  if (signs >= 0 && found[signs]!.words.every((x) => paper.some((p) => p.words.toLowerCase().includes(x.toLowerCase())) && !/^(e-?)?sign/i.test(x))) found.splice(signs, 1);
  // Somebody who names three has said what they work in, and is not told of more on the strength of a word in passing.
  if (long && named < 3) {
    for (const [id, re] of Object.entries(HINTS) as [SystemId, RegExp][]) { const words = all(re, text).filter((x) => id !== "sign" || !paper.some((p) => p.words.toLowerCase().includes(x.toLowerCase()))); if (!words.length) continue; const s = found.find((x) => x.id === id); if (s) { s.words = uniq([...s.words, ...words]); s.score += words.length / 2; } else found.push({ id, from: words[0]!, words, score: words.length / 2, sure: false }); }
    // Nobody runs such work without writing to people and keeping papers.
    for (const [id, by] of [["mail", ["do:send", "last:chase", "with:outside", "last:wait"]], ["files", ["read:documents", "read:scans", "hold:proof", "do:files", "know:base", "know:case", "think:check"]], ["calendar", ["do:book", "think:plan"]]] as [SystemId, string[]][]) if (!found.some((x) => x.id === id)) { const need = by.find((n) => needs.has(n)); if (need) add(id, needs.get(need)!, false); }
  }
  const records = found.filter((s) => !CARRIERS.has(s.id)).sort((a, b) => b.score - a.score), best = records[0]?.score ?? 0;
  // One word in passing does not mean a system: "deadline" beside five words about invoices is not a task board.
  const kept = long ? records.slice(0, 5) : records.filter((s, i) => i === 0 || (i < 3 && (s.sure || s.score >= Math.max(2, best * 0.6))));
  const usual = (s: SystemId) => long && ["mail", "files", "calendar", "texts"].includes(s);
  const carriers = found.filter((s) => CARRIERS.has(s.id) && (s.sure || s.score > 1 || usual(s.id) || ["texts", "phone"].includes(s.id))).filter((s) => !(s.id === "chat" && found.some((x) => x.id === "mail" && x.score > s.score)) && !(s.id === "forms" && s.score < 2 && kept.length) && !(s.id === "phone" && !/\b(phones?|phoned|ringing|rings? (us|me|in|them|people|round|back)|voicemails?|answer\w* the)\b/i.test(text)));
  for (const s of kept) s.sure ||= !long && s.score > 1;
  return [...kept, ...carriers.sort((a, b) => Number(b.sure) - Number(a.sure) || b.score - a.score).slice(0, 5)];
}

// ---- times
const DAYS: Record<string, number> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
const HOURS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, noon: 12, midday: 12, midnight: 0 };
const NAMES_OF = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function hourIn(text: string): { hour: number; minute: number } | undefined {
  const near = /\b(half|quarter|twenty|ten|five)(?: minutes)? (past|to) (\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midday|midnight)\b(?: ?(am|pm)\b)?/i.exec(text);
  if (near && !(near[2]!.toLowerCase() === "to" && /^(half)$/i.test(near[1]!))) {
    const by = { half: 30, quarter: 15, twenty: 20, ten: 10, five: 5 }[near[1]!.toLowerCase()]!, on = Number(near[3]) || HOURS[near[3]!.toLowerCase()]!, early = near[4]?.toLowerCase() === "am" || /morning/i.test(text) || on >= 7;
    if (on >= 1 && on <= 12) { const hour = on === 12 ? 12 : near[4]?.toLowerCase() === "pm" || !early || /evening|afternoon|night/i.test(text) ? on + 12 : on; return near[2]!.toLowerCase() === "to" ? { hour: (hour + 23) % 24, minute: 60 - by } : { hour, minute: by }; }
  }
  const m = /\b(?:at|by|before|from|around|about) (\d{1,2})(?::(\d\d))? ?(am|pm|o'?clock)?\b|\b(\d{1,2})(?::(\d\d))? ?(am|pm)\b|\b(\d{1,2}):(\d\d)\b/i.exec(text);
  if (m) {
    let hour = Number(m[1] ?? m[4] ?? m[7]); const minute = Number(m[2] ?? m[5] ?? m[8] ?? 0), half = (m[3] ?? m[6] ?? "").toLowerCase();
    if (hour > 23 || minute > 59) return undefined;
    if (half === "pm" && hour < 12) hour += 12; else if (half === "am" && hour === 12) hour = 0; else if (!half && hour > 0 && hour < 7 && !m[7]) hour += 12;
    return { hour, minute };
  }
  const w = /\b(?:at|by|before|around) (one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|noon|midday|midnight)\b/i.exec(text);
  if (w) { const hour = HOURS[w[1]!.toLowerCase()]!; return { hour: hour > 0 && hour < 7 && !/morning/i.test(text) ? hour + 12 : hour, minute: 0 }; }
  return undefined;
}

export const clock = (hour: number, minute = 0) => `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;

/** Times to run at, as cron lines. */
/** The job without the time it opens with: when it runs is set elsewhere, and changes. */
export function untimed(text: string): string {
  const t = text.trim(), first = timesIn(t)[0]?.from; if (!first || t.slice(0, first.length).toLowerCase() !== first.toLowerCase()) return t;
  const rest = t.slice(first.length).replace(/^\s*(at|by|around)?\s*(\d{1,2}([:.]\d{2})?\s*(am|pm|o'?clock)?)?\s*[,:]?\s*/i, ""); return rest.split(/\s+/).length > 2 ? rest : t;
}
export function timesIn(text: string): Timed[] {
  const out: Timed[] = [];
  for (const part of text.split(/(?<=[.;!?\n])\s+/)) {
    const said = hourIn(part), day = (usual: number) => said ?? { hour: usual, minute: 0 };
    const put = (from: string, usual: number, rest: string, says: (at: string) => string) => { const { hour, minute } = day(usual); out.push({ cron: `${minute} ${hour} ${rest}`, says: says(clock(hour, minute)), from: from.trim(), hour: !!said }); };
    let m: RegExpExecArray | null;
    if ((m = /\bevery (\d+|five|ten|fifteen|twenty|thirty) ?minutes?\b|\bevery half (an )?hour\b/i.exec(part))) { const n = /half/i.test(m[0]) ? 30 : Number(m[1]) || { five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 }[m[1]!.toLowerCase()]!; if (n >= 1 && n < 60) { out.push({ cron: `*/${n} * * * *`, says: `every ${n} minutes`, from: m[0], hour: true }); continue; } }
    if ((m = /\bevery (\d+) hours?\b/i.exec(part)) && Number(m[1]) < 24 && Number(m[1]) > 1) { out.push({ cron: `0 */${m[1]} * * *`, says: `every ${m[1]} hours`, from: m[0], hour: true }); continue; }
    if ((m = /\b(every hour|hourly|each hour)\b/i.exec(part))) { out.push({ cron: "0 * * * *", says: "every hour", from: m[0], hour: true }); continue; }
    if ((m = /\b(quarterly|(each|every|end of (the |each |every )?) ?quarter|quarter[- ]end)\b/i.exec(part))) { put(m[0], 9, "1 1,4,7,10 *", (at) => `on the first day of each quarter at ${at}`); continue; }
    if ((m = /\b(on )?the (\d{1,2})(st|nd|rd|th) of (each|every|the) month\b/i.exec(part)) && Number(m[2]) <= 28) { const d = m[2]!; put(m[0], 9, `${d} * *`, (at) => `on day ${d} of each month at ${at}`); continue; }
    if ((m = /\b(once a month|monthly|(each|every) month|month[- ]end|(end|start|beginning|first) of (the |each |every )?month)\b/i.exec(part))) { put(m[0], 9, "1 * *", (at) => `on the first of each month at ${at}`); continue; }
    if ((m = /\b(every|each|on) ((?:sun|mon|tues|wednes|thurs|fri|satur)day)s?(?:(?:,| and| or) ((?:sun|mon|tues|wednes|thurs|fri|satur)day)s?)?\b|\b((?:sun|mon|tues|wednes|thurs|fri|satur)day)s\b|\b((?:sun|mon|tues|wednes|thurs|fri|satur)day) (mornings?|afternoons?|evenings?|nights?)\b/i.exec(part)) && !/^on (sun|mon|tues|wednes|thurs|fri|satur)day$/i.test(m[0])) {
      const which = uniq([m[2], m[3], m[4], m[5]].filter(Boolean).map((d) => DAYS[d!.toLowerCase()]!)).sort();
      put(m[0], /afternoon/i.test(m[0]) ? 14 : /evening|night/i.test(m[0]) ? 18 : 9, `* * ${which.join(",")}`, (at) => `every ${which.map((d) => NAMES_OF[d]).join(" and ")} at ${at}`); continue;
    }
    if ((m = /\b(once a week|weekly|(each|every) week|(end|start) of (the |each |every )?week)\b/i.exec(part))) { const end = /end of/i.test(m[0]); put(m[0], end ? 16 : 9, `* * ${end ? 5 : 1}`, (at) => `every ${end ? "Friday" : "Monday"} at ${at}`); continue; }
    if ((m = /\b((every|each) (working |week ?)day|weekdays)\b/i.exec(part))) { put(m[0], 8, "* * 1-5", (at) => `every weekday at ${at}`); continue; }
    if ((m = /\b((every|each) (single )?(morning|day|night|evening|afternoon)|daily|nightly|overnight|first thing|(end|start) of (the |each |every )?day|at closing)\b/i.exec(part))) {
      const night = /night/i.test(m[0]), late = /evening|end of|closing/i.test(m[0]);
      put(m[0], night ? 2 : late ? 17 : /afternoon/i.test(m[0]) ? 14 : 8, night || /every (single )?day|daily|closing/i.test(m[0]) ? "* * *" : "* * 1-5", (at) => (night || /every (single )?day|daily|closing/i.test(m![0]) ? `every day at ${at}` : `every weekday at ${at}`)); continue;
    }
    if ((m = /\b(yearly|annually|once a year|(each|every) year|year[- ]end)\b/i.exec(part))) { put(m[0], 9, "1 1 *", (at) => `on 1 January at ${at}`); continue; }
  }
  return uniq(out, (x) => x.cron);
}

// ---- money and rules
const SIGN: Record<string, string> = { "£": "GBP", $: "USD", "€": "EUR" };
const ROLE = /\b(me|my manager|the manager|manager|line manager|director|the boss|boss|owner|the board|board|trustees?|head of [a-z]+|head|partner|finance|cfo|ceo|treasurer|chair(man|woman)?|committee|governors?|two people|two signatures|both of us|deputy)\b/i;
export function limitsIn(text: string): Limit[] {
  const out: Limit[] = [];
  // Who says yes may stand on either side of a comma: "if it is more than £2,000, ask me first".
  for (const whole of text.split(/(?<=[.;!?\n])\s+/)) for (const part of whole.split(/(?<=,)\s+/)) for (const m of part.matchAll(/\b(over|above|more than|anything (?:over|above)|under|below|less than|up to|within) (?:about )?([£$€]) ?(\d[\d,]*(?:\.\d+)?) ?(k|m)?\b/gi)) {
    if (!/^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(m[3]!)) continue; // 1,50 is one and a half in some places, never 150.
    const amount = Number(m[3]!.replace(/,/g, "")) * (m[4]?.toLowerCase() === "k" ? 1e3 : m[4]?.toLowerCase() === "m" ? 1e6 : 1), who = (ROLE.exec(part) ?? (/\b(ask|check|yes|approv\w*|sign\w*|ok|okay)\b/i.test(whole) ? ROLE.exec(whole) : null))?.[0];
    out.push({ way: /over|above|more/i.test(m[1]!) ? "over" : "under", amount, currency: SIGN[m[2]!]!, ...(who ? { who } : {}), from: part.trim().replace(/[,.;]$/, "") });
  }
  return uniq(out, (x) => `${x.way}${x.amount}`);
}

/** Whether a clause forbids something. "They don't pay" and "why don't we" tell of something, and forbid nothing. */
const bans = (clause: string) => !/\?\s*$/.test(clause) && !/^(I|we|I'?ve|we'?ve|I'?m)\b/i.test(clause) && (/\b((it|this|that|they|must|should) must ?n[o']t|must ?n[o']t be|must never|(it|they) (is|are|'s|'re) not (allowed )?to|won'?t have (it|them|any)|can'?t have (it|them|any))\b/i.test(clause)
  || /^(and |but |or |so |also |please |it |this |should |can |to |has to |- )*never (?!again|find|found|get|got|came|works?|knew?|sure|seem)\w/i.test(clause)
  || /\b(don'?t|do not) (ever |just )?(let|send|tell|make|touch|change|put|give|book|charge|pay|promise|delete|post|share|email|ring|call|move|cancel|reply|answer|show|use|guess|invent)\b/i.test(clause) && !/\b(I|we|you|they|people|who|which|that|families|customers|clients|parents|why|if|when)\s+(really |just |still |often )?(don'?t|do not)\b/i.test(clause));

/** The piece of a long list of duties that holds the rule: "that they're asking only what their question needs". */
const HOLDS = /\b(only|must|always|has to|have to be|needs? to be|go(es)? first|make sure|within|no (more|less|fewer|later) than|at (most|least|the latest)|nothing|nobody|no one|none of)\b/i;
function core(part: string): string {
  const bits = part.split(/,\s+/); if (bits.length < 5) return part;
  const some = bits.filter((b) => HOLDS.test(b)); return some.length && some.length < bits.length ? some.join(", ").replace(/^(and|but|that)\s+/i, "") : part;
}
function toldIn(parts: string[]): Told[] {
  const out: Told[] = [];
  for (const part of parts) {
    const ban = part.split(/(?<=[,;:])\s+|\s+(?=(?:and|but) (?:never|don'?t|do not)\b)/i).filter(bans);
    const kind = ban.length ? "never"
      : /\b((let|show) me (see|check|look|first|read|approve)|(ask|check with) me|before (it|anything|they|any of it) (goes|go|is sent|gets sent)|i('ll| will| want to| have to|'d like to)? ?(check|read|approve|press send|say yes|sign (it )?off)|just (looks?|check) and says? yes|without (me|my|asking)|sign(s|ed)? (it |them )?off|approv\w+)\b/i.test(part) ? "ask"
      : /\b(nothing|nobody|no one|none of (it|them)) .{3,80}\b(until|unless|without|but|except|before)\b/i.test(part) ? "only"
      : /\bonly (if|when|after|the|what|for|people|on|to)\b/i.test(part) ? "only"
      : /\b(must|always|has to|have to be|needs? to be|go first|goes first|make sure|within (an?|\d+|two|three|five|ten|\w+) (minutes?|hours?|days?|weeks?)|no (more|less|fewer|later) than|at (most|least)|at the latest)\b/i.test(part) ? "always" : undefined;
    if (kind && part.length > 8) out.push({ kind, says: cap(cut(kind === "never" ? ban.join(" ").replace(/^(and|but)\s+/i, "").replace(/[,;:]$/, "") : core(part), 220)), from: part });
  }
  return out;
}

const TONGUES = "Spanish|French|German|Polish|Welsh|Irish|Arabic|Urdu|Romanian|Portuguese|Italian|Dutch|Mandarin|Cantonese|Chinese|Japanese|Korean|Hindi|Punjabi|Bengali|Gujarati|Turkish|Ukrainian|Russian|Somali|Tagalog|Vietnamese|Greek|Swedish|Danish|Norwegian|Finnish|Czech|Hungarian|Bulgarian|Hebrew|Farsi|Pashto|Tamil|Thai|Indonesian|Malay";
const languagesIn = (text: string) => uniq([...text.matchAll(new RegExp(`\\b(${TONGUES})\\b`, "g"))].map((m) => m[1]!));
