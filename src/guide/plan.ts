// From one sentence, or from what was kept out of a company's files, to everything that can be laid out before anything is
// asked. No model is needed. Where one has done the thinking, its Thoughts are laid over this and checked in the same way.
import { inTurn, saidWaits, waitsFor } from "./waits.ts";
import type { Blueprint, Setting, Start } from "../blueprint/types.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Effect, Operation } from "../catalogue/types.ts";
import type { Found, Passage, Source } from "../learn/types.ts";
import { companyOf, weekCron } from "../options/company.ts";
import type { House } from "../options/types.ts";
import { cannotOf } from "./cannot.ts";
import { DEED, spots } from "./clauses.ts";
import { EXACT, FRONTS, WRITTEN, frontFace, hostFace, platformName, system, SYSTEMS, type SystemId, WORK, type Work } from "./known.ts";
import { needsOf } from "./needs.ts";
import { CARRIERS, PLAIN, read, untimed, type Reading } from "./read.ts";
import { absentOf, bringsIn, strangers } from "./absent.ts";
import { eventFor, eventName, eventsOf } from "./events.ts";
import { instructionsOf, jobOf, thingIn, titleOf } from "./say.ts";
import { fillable, holds } from "./tools.ts";
import type { Ask, Item, Plan, Thoughts } from "./types.ts";
import { aboutOf, all, cap, cut, lead, slug, telling, uniq } from "./words.ts";

export interface Brought { found: Found[]; sources: Pick<Source, "id" | "title" | "file">[] }
export interface PlanOptions {
  /** Kept out of files. It counts as said. */
  brought?: Brought;
  thoughts?: Thoughts;
  /** Platforms the company uses, or is signed in to. */
  uses?: string[];
  /** Platforms the person named beside the sentence. They are laid out as said, and none is guessed in their place. */
  given?: string[];
  bases?: { name: string; title?: string }[];
  /** This machine's time zone. The company's own stands over it. */
  zone?: string;
  /** What the company has said for all its agents. */
  house?: House | undefined;
  /** Kinds of system the person has said it works with, where their words alone left it open. */
  kinds?: string[];
}

const quote = (...s: string[]) => `You said ${all(s.map((x) => `“${cut(x, 60)}”`))}`;
/** The words that point to a kind of system, and that they do not say which. */
const unsaid = (one: string, ...s: string[]) => `You wrote ${all(s.map((x) => `“${cut(x, 60)}”`))}, but not which ${one}`;
const known = (f: Found) => f.decided?.is !== "left out";

/** What was meant by a word for a kind of system: the one named, one they already use, or the likeliest. */
export interface Meant { id: SystemId | string; platform?: string; name: string; sure: Item["sure"]; why: string; systems: SystemId[]; missing?: string; from?: Item["from"]; /** Only a word in passing points to it: it is asked about, and nothing is laid on it. */ weak?: true; /** Others of its kind, likeliest first, itself among them. */ likely?: string[] }

export function platformsIn(r: Reading, shelf: Shelf, uses: string[] = [], kinds: string[] = []): Meant[] {
  const out: Meant[] = [], here = (id: string) => shelf.platform(id);
  const absent = absentOf(shelf, r.text), told = (a: (typeof absent)[number], name = a.name) => `${name} is not in the catalogue. ${a.why} ${a.how}`, like = (a: { name: string }, name: string) => a.name.toLowerCase().startsWith(name.toLowerCase());
  const bring = (name: string) => { const a = absent.find((x) => like(x, name)); return a ? told(a, name) : `${name} is not in the catalogue yet. ${bringsIn(name)}`; };
  for (const n of r.named) {
    if (out.some((o) => o.platform === n.platform)) { const o = out.find((x) => x.platform === n.platform)!; o.systems = uniq([...o.systems, ...n.systems]); continue; }
    const p = here(n.platform), name = p ? platformName(shelf, p.id) : n.name, systems = n.systems.length ? n.systems : SYSTEMS.filter((s) => s.from.includes(n.platform)).map((s) => s.id);
    out.push({ id: n.platform, platform: n.platform, name, sure: "said", why: quote(n.from), systems, ...(p ? {} : { missing: bring(n.name) }) });
  }
  for (const a of absent) if (!out.some((o) => o.missing ? like(a, o.name) : o.name.toLowerCase() === a.name.toLowerCase())) out.push({ id: slug(a.name), platform: slug(a.name), name: a.name, sure: "said", why: quote(a.name), systems: [], missing: told(a) });
  const google = out.some((o) => /^(google|gmail)/.test(o.platform ?? ""));
  for (const s of r.systems) {
    const serves = system(s.id), had = out.find((o) => o.platform && (serves.from.includes(o.platform) || o.systems.includes(s.id)));
    if (had) { had.systems = uniq([...had.systems, s.id]); continue; }
    const theirs = serves.from.find((id) => uses.includes(id) && here(id));
    const near = google ? [...serves.from].sort((a, b) => Number(/^(google|gmail)/.test(b)) - Number(/^(google|gmail)/.test(a))) : serves.from;
    const pick = theirs ?? near.find((id) => here(id));
    const words = uniq([s.from, ...s.words]).slice(0, 4), said = quote(...words), why = theirs ? `${said}, and you use ${platformName(shelf, theirs)}` : unsaid("system", ...words);
    const weak = !s.sure && !kinds.includes(s.id) ? { weak: true as const, likely: uniq([...near.filter((id) => uses.includes(id)), ...near]).filter((id) => here(id)).slice(0, 3) } : {};
    if (pick) out.push({ ...weak, id: s.id, platform: pick, name: platformName(shelf, pick), sure: theirs ? "likely" : "guess", why, systems: [s.id] });
    else out.push({ ...weak, id: s.id, name: cap(serves.name), sure: "guess", why: said, systems: [s.id], missing: `None of its kind is in the catalogue yet. Name yours. ${bringsIn()}` });
  }
  for (const o of r.own) out.push({ id: `own-${slug(o.name)}`, name: `Your ${o.name}`, sure: "guess", why: unsaid("one", o.from), systems: [], missing: `Which one it is was not said. Name it. ${bringsIn()}` });
  return out;
}

/** Somebody outside tells us: it comes in where people write to us, whatever it is about. */
const TELLS = /\b(customers?|clients?|tenants?|residents?|guests?|patients?|members?|parents?|someone|somebody|anyone|people) (?:says?|tells?|complains?|reports?|asks?|writes?|emails?)\b/i;
/** Where people talk with each other. What somebody says there begins a conversation. */
const TALKS = new Set(["slack", "google-chat", "microsoft-teams", "discord", "telegram", "webex", "whatsapp", "twilio"]);
/** The platform an event comes from: the one named beside it, or the one that keeps such records. */
function sourceOf(words: string, meant: Meant[], shelf: Shelf): Meant | undefined {
  const can = meant.filter((m) => m.platform && !m.missing), named = can.filter((m) => m.sure === "said" && new RegExp(`\\b${m.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(words));
  if (named.length) return named.find((m) => !["slack", "google-chat"].includes(m.platform!)) ?? named[0];
  const tells = TELLS.test(words) && [can.find((m) => m.systems.includes("support")), can.find((m) => m.systems.includes("mail"))].find((m) => m && shelf.facts(m.platform!)?.events);
  if (tells) return tells;
  const by = /\b(e-?mails?|inbox|mailbox|by mail)\b/i.test(words) ? can.filter((m) => m.systems.includes("mail")) : can.filter((m) => m.systems.some((k) => !["mail", "chat", "files", "calendar", "maps"].includes(k) && SYSTEMS.find((s) => s.id === k)?.when.test(words)));
  return by.find((m) => !!shelf.facts(m.platform!)?.events) ?? by[0];
}

/** Whether a hit is about the thing that was looked for, and not only shares a word such as "report" or "list". */
function about(find: string, hit: string): boolean {
  const things = telling(find).filter((w) => !/^(list|get|create|add|update|remove|read|search|send|reply|move|approve|schedule|upload|download|query|status|report|record|records|item|items|details)$/.test(w)).map((w) => w.replace(/(ies|y|es|s)$/, ""));
  if (things.includes("contact")) things.push("person", "people"); // The same, by the name some give them.
  const words = hit.toLowerCase().replace(/\bmail\b/g, "email mail");
  return !things.length || things.some((t) => words.includes(t));
}

const FOUND = new WeakMap<Shelf, Map<string, { best?: Operation; ranked: string[] }>>();
/** Work that is nothing without what the file holds. */
const SAVES = /^upload a file/;
/** The call of a platform that does a piece of everyday work, and others that come near it, best first. */
export function callFor(shelf: Shelf, platform: string, work: Pick<Work, "find" | "effect">, alone: boolean): { best?: Operation; ranked: string[] } {
  const exact = EXACT[platform]?.[work.find]; if (exact === null) return { ranked: [] };
  const kept = FOUND.get(shelf) ?? new Map<string, { best?: Operation; ranked: string[] }>(), key = [platform, shelf.count(platform), work.effect, alone, work.find].join(); FOUND.set(shelf, kept);
  const had = kept.get(key); if (had) return had;
  const hits = shelf.find(work.find, { platforms: [platform], effects: [work.effect], limit: 8 }).filter((h) => about(work.find, `${h.title} ${h.id}`) && fillable(shelf.get(h.id)!) && (!SAVES.test(work.find) || holds(shelf.get(h.id)!)));
  // "tickets.incidents.list" holds both words, and the tickets themselves are what is meant: a call goes after the one it sits under.
  const over = (id: string) => id.slice(0, id.lastIndexOf(".") + 1), under = (id: string) => hits.some((o) => o.id !== id && over(id) !== over(o.id) && over(id).startsWith(over(o.id)));
  // Its own calls for the person signed in, or those for any account, by who it works as.
  const ranked = hits.map((h, i) => ({ h, s: i + (/\.(me|my)\./.test(`.${h.id}.`) ? (alone ? 4 : -4) : 0) + (/\bbeta|\bbulk|\bbatch|deprecated/i.test(h.id) ? 3 : 0) + (under(h.id) ? 6 : 0) + h.id.split(".").length * 0.4 })).sort((a, b) => a.s - b.s).map((x) => x.h.id);
  const own = exact ? shelf.get(`${platform}.${exact}`) : undefined, best = own && !(SAVES.test(work.find) && !holds(own)) ? own : exact && !own ? undefined : shelf.get(ranked[0] ?? ""), out = { ...(best ? { best } : {}), ranked };
  kept.set(key, out); return out;
}

export interface Act { call: string; platform: string; effect: Effect; says: string; from: string; or: string[]; title: string; firm: boolean; /** The words that ask for it and name the platform in one breath. */ said?: string }
/** Work that was spoken of, on a platform that has no call for it. */
export interface Lack { platform: string; says: string; from: string }
/** Whether words name a platform as it was named. */
const naming = (words: string, n: { from: string; name: string }) => [n.from, n.name].some((x) => new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(words));
/** A clause that says to tell somebody something. */
const TELLING = /^(?:(?:please|also|and|then) )*(tell|let|send|post|message|notify|remind|write to|alert|e-?mail|text|ping)\b/i;
/** Somebody outside does it, and not the agent. */
const THEIRS = /\b(they|he|she|nobody|no ?one|anyone|anybody|someone|somebody|(a|the|each|every|any|no) (customer|client|supplier|tenant|patient|guest|buyer|lead|prospect|candidate|parent|member|donor|caller|person)|customers|clients|suppliers|tenants|patients|guests|buyers|prospects|candidates|parents|members|donors|callers|people)( (has|have|had|do|does|did|don'?t|doesn'?t|didn'?t|hasn'?t|haven'?t|not|never|ever|then|finally))* $/i;
/** Where in the words a piece of work was asked of this platform. "Read the invoices in Xero" asks nothing of the mailbox. */
function askedOf(r: Reading, m: Meant, work: Work): { any: boolean; said?: string } {
  const mine = (words: string) => r.named.some((n) => n.platform === m.platform && naming(words, n)), carries = (s: string[]) => s.every((x) => CARRIERS.has(x as SystemId));
  // Mail and chat hold no customers: "email each customer from Outlook" still wants the customer from the accounts.
  const others = r.named.filter((n) => n.platform !== m.platform && (carries(m.systems) || !carries(n.systems)));
  if (work.when.source === ".") { const c = work.effect === "send" ? r.clauses.find((x) => mine(x.words) && (needsOf(x.words).some((n) => n.id === "do:send") || TELLING.test(x.words))) : undefined; return { any: true, ...(c ? { said: c.words } : {}) }; }
  let any = false;
  for (const hit of r.text.matchAll(new RegExp(work.when.source, `${work.when.flags.replace("g", "")}g`))) {
    const c = r.clauses.find((x) => x.at[0] <= hit.index && hit.index < x.at[1]);
    // "Stop the second they answer": it is the customer who does, so it is read and not written.
    if (work.effect !== "read" && /^(answer|repl|respond)/i.test(hit[0]) && THEIRS.test(r.text.slice(Math.max(0, hit.index - 60), hit.index))) continue;
    // "Tell me in Slack what was sent" is written there, and nothing is read.
    if (c && work.effect === "read" && carries(m.systems) && TELLING.test(c.words)) continue;
    if (c && mine(c.words)) return { any: true, said: c.words };
    any ||= !c || !others.some((n) => naming(c.words, n)) || m.systems.some((s) => PLAIN[s]?.test(c.words));
  }
  return { any };
}
/** Calls for the work that was spoken of, best first, a few for each platform. `lacks` takes what no call was found for. */
export function actionsIn(r: Reading, meant: Meant[], shelf: Shelf, alone: boolean, lacks: Lack[] = []): Act[] {
  const out: Act[] = [];
  const quiet = !/\b(answer (it|them|the|each|every)\b|respond|creat|add|rais|send|enter|chang|updat|book|pay|refund|repl|post|write|draft|chas|remind|tell|let|sort|put|sign|make|cancel|move|assign|rout|ring|text|order|email|fill|log|fix)\w*/i.test(r.text);
  for (const m of meant) {
    if (!m.platform || m.missing || !shelf.count(m.platform)) continue;
    const mine: Act[] = [];
    // A product that does several things was named for one of them: "Outlook" for its mail says nothing of its calendar.
    for (const { work, from } of r.works.filter((w) => m.systems.includes(w.work.in) && (w.work.when.source !== "." || m.systems.length === 1 || !!system(w.work.in).when?.test(r.text)))) {
      if (quiet && work.effect !== "read") continue;
      const { any, said } = askedOf(r, m, work); if (!any) continue;
      const firm = work.when.source !== "." || !!said, why = said ? cut(said, 60) : firm ? from : r.systems.find((s) => s.id === work.in)?.from ?? r.named.find((n) => n.platform === m.platform)?.from ?? from;
      const lack = () => { if (firm && work.effect !== "read") lacks.push({ platform: m.platform!, says: work.says, from }); };
      const { best, ranked } = callFor(shelf, m.platform, work, alone);
      if (!best) { lack(); continue; }
      if (mine.some((a) => a.call === best.id)) continue;
      mine.push({ call: best.id, platform: m.platform, effect: best.effect, says: work.says, from: why, title: best.title, or: ranked.filter((id) => id !== best.id).slice(0, 3), firm, ...(said ? { said } : {}) });
    }
    // The plain use of a system stands for it only where nothing firmer was said.
    const firm = mine.filter((a) => a.firm);
    const kept = mine.filter((a) => a.firm || !firm.some((f) => (f.effect === "read") === (a.effect === "read")));
    out.push(...kept.slice(0, r.needs.size > 14 || r.clauses.length > 7 ? 7 : 5));
  }
  return fed(uniq(out, (a) => a.call), shelf);
}
/** A call that wants an id is no use alone: the reads that find it come with it, unless something already there does. */
function fed(acts: Act[], shelf: Shelf): Act[] {
  const out: Act[] = [];
  const bring = (a: Act, deep: number) => {
    const needs = new Map<string, string[]>(); for (const r of shelf.related(a.call)) if (r.required && r.needs.startsWith("path.") && fillable(shelf.get(r.id)!)) needs.set(r.needs, [...(needs.get(r.needs) ?? []), r.id]);
    for (const ids of needs.values()) {
      if (deep > 3 || ids.some((id) => id === a.call || acts.some((x) => x.call === id) || out.some((x) => x.call === id))) continue;
      // What reads the same kind of record finds it too: a search for tickets gives a ticket's id.
      const kind = shelf.get(ids[0]!)?.record, op = shelf.get(ids[0]!); if (!op || acts.some((x) => x.call !== a.call && x.effect === "read" && kind && shelf.get(x.call)?.record === kind)) continue;
      const next: Act = { call: op.id, platform: a.platform, effect: op.effect, says: `Find ${lead(op.title.replace(/^(list|get|search|find|retrieve|returns?)( all| a list of)? /i, "").replace(/\.$/, ""))}`, from: a.from, or: [], title: op.title, firm: a.firm }; bring(next, deep + 1); if (!out.some((x) => x.call === next.call)) out.push(next);
    }
  };
  for (const a of acts) { bring(a, 1); out.push(a); }
  return uniq(out, (a) => a.call);
}


export function plan(asked: string, shelf: Shelf, options: PlanOptions = {}): Plan {
  const brought = options.brought?.found.filter(known).map((f) => (f.kind === "job" ? { ...f, says: aboutOf(f.says) } : f)) ?? [], names = new Map((options.brought?.sources ?? []).map((s) => [s.id, s.title || s.file]));
  // Files speak too: what was kept from them is read with the sentence, and each thing remembers where it stood.
  const from = (f: Found): NonNullable<Item["from"]> => [...f.written, ...f.done].slice(0, 3).map((p: Passage) => ({ file: names.get(p.source) ?? p.source, at: p.at, words: p.words }));
  const where = (f: Found) => { const [first] = from(f); return first ? `${first.file}, ${first.at}` : "From your files"; };
  const jobs = brought.filter((f) => f.kind === "job"), text = (options.brought ? aboutOf(asked.trim()) : asked.trim()) || jobs.map((j) => j.says).join(" ");
  const beside = brought.filter((f) => ["job", "step", "platform"].includes(f.kind)).map((f) => f.says).join("\n");
  const r = read(text, shelf.platforms(), options.given), wide = beside ? read(`${text}\n${beside}`, shelf.platforms(), options.given) : r;
  const t = options.thoughts ?? {}, drop = new Set(t.drop ?? []);

  // ---- starts and who is there
  const fronts = r.fronts.filter((f) => f.front.id !== "email" || !r.fronts.some((x) => x.front.id !== "email"));
  const outsiders = fronts.some((f) => f.front.outside);
  const starts: Plan["starts"] = [];
  const job = t.job ?? jobOf(text || jobs[0]?.says || "");
  const firm = companyOf(options.house), zone = firm.zone ?? options.zone ?? "UTC", week = weekCron(firm);
  const todo = lead(cut(untimed(job).replace(/[.…]$/, ""), 180));
  const put = (id: string, start: Start, says: string, why: string, sure: Item["sure"]) => starts.push({ id: `starts.${id}`, says, why, sure, start });
  const every = platformsIn(wide, shelf, uniq([...(options.uses ?? []), ...(firm.platforms ?? [])]), options.kinds);
  for (const m of every) if (wide !== r && m.weak && brought.some((b) => b.kind === "platform" && read(b.says, shelf.platforms()).named.some((n) => n.platform === m.platform))) delete m.weak;
  if (options.given?.length) for (const m of every) if (m.sure !== "said" && !options.given.includes(m.platform ?? "")) m.weak = true;
  // What only a word in passing points to is asked about. A wrong platform costs more to find and take out than a question does.
  const open = t.platforms || t.actions ? [] : every.filter((m) => m.weak), meant = every.filter((m) => !m.weak); let told = false, unsent: { c: { words: string }; name: string } | undefined;
  let asker = false; // Somebody writes to it where people talk: that is a conversation, and what it says back is its answer there.
  for (const c of r.causes.slice(0, 4)) {
    const m = sourceOf(c.words, meant, shelf); if (!m) { if (sourceOf(c.words, open, shelf)) told = true; continue; }
    if (TELLS.test(c.words) && TALKS.has(m.platform!)) { asker = true; continue; }
    if (!shelf.facts(m.platform!)?.events) continue;
    const mail = /\b(e-?mails?|inbox|mailbox)\b/i.test(c.words); let [record, did] = (mail || TELLS.test(c.words)) && m.systems.includes("mail") ? ["message", "received"] : TELLS.test(c.words) && m.systems.includes("support") ? ["ticket", "created"] : [thingIn(c.words) ?? c.thing.split(" ").at(-1) ?? "record", c.did];
    // The vendor's own name for it. Where its list has nothing of the kind, nobody would ever be told: it looks for itself instead.
    if (did === "created") did = /\b(?:is|are|gets?|was) (?:(?:just|been) )?(\w+(?:ed|en|on|st|pped))\b/i.exec(c.words)?.[1]?.toLowerCase() ?? did;
    const list = eventsOf(shelf, m.platform!), hit = eventFor(list, record!, did!); if (list.length && !hit) { unsent ??= { c, name: m.name }; continue; }
    const event = hit?.event.id ?? eventName(record!, did!); if (starts.some((s) => s.start.on === "event" && s.start.platform === m.platform && s.start.event === event)) continue;
    put(starts.length ? `event.${starts.length + 1}` : "event", { on: "event", platform: m.platform!, event, do: `${cap(cut(c.words, 120))}: ${hit?.wider ? `it is told of every change, so look first whether this is what happened. ` : ""}${todo}` }, `Starts ${/^(when|as soon|each time|every time|once|if|after|the (moment|minute))/i.test(c.words) ? lead(cut(c.words, 90)) : `when ${lead(cut(c.words, 90))}`}, told by ${m.name}`, `${quote(c.words)}.${m.sure === "guess" ? ` ${m.name} is a guess.` : ""}${hit?.wider ? ` ${m.name} tells of every change (${event}), and the agent looks whether it is this one.` : hit ? "" : ` ${m.name}'s own list of events was not found, so the name ${event} has to be checked there.`}`.replace(/\.$/, ""), m.sure === "said" ? "said" : "likely");
  }
  for (const x of r.times.slice(0, 3)) put(starts.length ? `schedule.${starts.length + 1}` : "schedule", { on: "schedule", cron: /working day/i.test(x.from) ? x.cron.replace(/1-5$/, week) : x.cron, zone, do: `Do the work that is due: ${todo}` }, `Starts ${x.says}`, quote(x.from), x.hour ? "said" : "likely");
  // Told by something that is still to be named: how it starts follows from the answer.
  // Who asks in a chat is answered there: nothing has to be posted, and no mail has to go.
  if (asker) for (let i = meant.length - 1; i >= 0; i--) { const m = meant[i]!; if (m.sure !== "said" && m.systems.every((x) => ["mail", "chat", "texts"].includes(x) && !PLAIN[x as SystemId]?.test(r.text))) meant.splice(i, 1); }
  const talked = new Set(asker ? r.named.filter((n) => TALKS.has(n.platform) && r.clauses.every((c) => !naming(c.words, n) || r.causes.some((h) => h.at[0] < c.at[1] && c.at[0] < h.at[1]))).map((n) => n.platform) : []);
  if (!starts.length && unsent) put("schedule", { on: "schedule", cron: "*/15 * * * *", zone, do: `Look for what is new since the last time, and do the work: ${todo}` }, "Looks every 15 minutes for something new", `${quote(unsent.c.words)}. ${unsent.name} does not send word of that, so it looks for itself. How often is a guess`, "likely");
  if (!starts.length && !told && !asker && ["start:schedule", "start:event", "start:email", "start:file", "start:condition", "start:nothing", "last:chase", "last:always"].some((n) => r.needs.has(n)) && !r.needs.has("start:message")) {
    const need = ["start:condition", "start:nothing", "start:event", "start:email", "start:file", "start:schedule", "last:always", "last:chase"].find((n) => r.needs.has(n))!;
    const soon = ["start:event", "start:email", "start:file", "start:condition", "last:always"].includes(need);
    put("schedule", { on: "schedule", cron: soon ? "*/15 * * * *" : `0 8 * * ${week}`, zone, do: soon ? `Look for what is new since the last time, and do the work: ${todo}` : `Do the work that is due: ${todo}` }, soon ? "Looks every 15 minutes for something new" : `Starts every ${week === "1-5" ? "weekday" : week === "*" ? "day" : "working day"} at 08:00`, `${quote(r.needs.get(need)!)}. How often is a guess`, "guess");
  }
  if (t.starts) { starts.length = 0; for (const s of t.starts) put(starts.some((x) => x.start.on === s.on) ? `${s.on}.${starts.length + 1}` : s.on, s, `Starts by ${s.on}`, "Worked out by your coding agent", "likely"); }
  const alone = starts.length > 0;

  // ---- platforms and actions
  for (const x of t.platforms ?? []) if (!meant.some((m) => m.platform === x.id)) { const p = shelf.platform(x.id); meant.push({ id: x.id, platform: x.id, name: platformName(shelf, x.id), sure: "likely", why: x.why ?? "Worked out by your coding agent", systems: SYSTEMS.filter((s) => s.from.includes(x.id)).map((s) => s.id), ...(p ? {} : { missing: `${x.id} is not in the catalogue yet` }) }); }
  for (const m of meant) if (!r.named.some((n) => n.platform === m.platform) && wide !== r) { const f = brought.find((b) => b.kind === "platform" && m.platform && read(b.says, shelf.platforms()).named.some((n) => n.platform === m.platform)); if (f) { m.sure = "said"; m.why = where(f); m.from = from(f); } }
  const platforms: Plan["platforms"] = meant.filter((m) => !drop.has(`platforms.${m.platform ?? m.id}`)).map((m) => ({ id: `platforms.${m.platform ?? m.id}`, says: `Works in ${m.name}`, why: m.why, sure: m.sure, platform: m.platform ?? String(m.id), name: m.name, ...(m.missing ? { missing: m.missing } : m.platform && !shelf.count(m.platform) ? { fetch: true as const } : {}), ...(m.from ? { from: m.from } : {}) }));
  const lacks: Lack[] = [], acts = actionsIn(wide, meant, shelf, alone && outsiders, lacks);
  let actions: Plan["actions"] = acts.map((a) => ({ id: `actions.${a.call}`, says: a.says, why: quote(a.from), sure: a.said ? "said" as const : a.firm ? "likely" as const : "guess" as const, call: a.call, platform: a.platform, effect: a.effect, ...(a.or.length ? { or: a.or } : {}) }));
  if (t.actions) {
    actions = t.actions.flatMap((a) => { const op = shelf.get(a.call); return op ? [{ id: `actions.${op.id}`, says: op.title, why: a.why ?? "Worked out by your coding agent", sure: "likely" as const, call: op.id, platform: op.id.split(".")[0]!, effect: op.effect }] : []; });
    for (const a of actions) if (!platforms.some((p) => p.platform === a.platform)) { const p = shelf.platform(a.platform)!; platforms.push({ id: `platforms.${p.id}`, says: `Works in ${platformName(shelf, p.id)}`, why: "What it does needs it", sure: "likely", platform: p.id, name: platformName(shelf, p.id) }); }
  }
  actions = actions.filter((a) => !drop.has(a.id) && (t.actions || !talked.has(a.platform)));
  const does = new Set(actions.map((a) => a.effect));

  // ---- rules
  const rules: Plan["rules"] = [];
  const writes = (["send", "create", "change", "delete", "money", "access"] as Effect[]).filter((e) => does.has(e));
  const never = r.told.filter((x) => x.kind === "never"), much = r.clauses.length > 7 ? 8 : 4;
  if (writes.length) { const asks = r.told.find((x) => x.kind === "ask"); rules.push({ id: "rules.ask", says: "Reads freely, and asks before anything else", why: asks ? quote(asks.from) : "The usual. Each kind can be let go ahead later", sure: asks ? "said" : "likely", set: { rules: { ask: Object.fromEntries(writes.map((e) => [e, "always"])) } } }); }
  for (const l of r.limits.filter((x) => x.amount > 0).slice(0, 3)) rules.push({ id: `rules.over-${l.amount}`, says: `${l.way === "over" ? "Over" : "Up to"} ${l.amount.toLocaleString("en-GB")} ${l.currency}: ${l.way === "over" ? `waits for a yes${l.who ? ` from ${/^(me|myself)$/i.test(l.who) ? "you" : l.who.toLowerCase()}` : ""}` : "goes ahead"}`, why: quote(l.from), sure: "said", ...(writes.length ? { over: { amount: l.amount, currency: l.currency, ...(l.who ? { who: l.who } : {}) } } : {}) });
  for (const [i, n] of never.slice(0, much).entries()) rules.push({ id: `rules.never-${i + 1}`, says: n.says, why: "Your words", sure: "said", set: { rules: { never: [n.says] } } });
  for (const [i, n] of r.told.filter((x) => x.kind === "only" || x.kind === "always").slice(0, much).entries()) rules.push({ id: `rules.told-${i + 1}`, says: n.says, why: "Your words. Told to the model", sure: "said" });
  // Somebody by their role says yes. Who that is, by name, is asked for.
  const gates = r.approvals.filter((a) => a.who !== "you" && !r.limits.some((l) => l.who && a.words.includes(l.from)));
  for (const [i, a] of gates.entries()) rules.push({ id: `rules.yes-${i + 1}`, says: `${cap(a.who)} says yes first${a.what ? `: ${cut(a.what, 80)}` : ""}`, why: quote(a.words), sure: "said" });
  for (const [i, s] of (t.rules ?? []).entries()) rules.push({ id: `rules.thought-${i + 1}`, says: s, why: "Worked out by your coding agent", sure: "likely", set: { rules: { never: [s] } } });
  for (const f of brought.filter((x) => x.kind === "never")) rules.push({ id: `rules.${f.id}`, says: f.says, why: where(f), sure: "said", from: from(f), set: { rules: { never: [f.says] } } });

  // ---- knowledge
  const knowledge: Plan["knowledge"] = [];
  const base = r.needs.get("know:base") ?? r.needs.get("know:many");
  for (const p of r.papers) { const b = options.bases?.find((x) => telling(`${x.title ?? ""} ${x.name.replace(/-/g, " ")}`).some((w) => p.name.includes(w.replace(/s$/, "")))); knowledge.push({ id: `knowledge.${b?.name ?? slug(p.name)}`, says: `Goes by the ${p.name}`, why: quote(p.words), sure: b ? "likely" : "guess", base: b?.name ?? slug(p.name) }); }
  if (base && !knowledge.length) { const b = options.bases?.[0]; knowledge.push({ id: `knowledge.${b?.name ?? "documents"}`, says: b ? `Looks things up in ${b.title ?? b.name}` : "Looks things up in your documents", why: quote(base), sure: b ? "likely" : "guess", base: b?.name ?? "documents" }); }
  for (const k of t.knowledge ?? []) if (!knowledge.some((x) => x.base === k.base)) knowledge.push({ id: `knowledge.${k.base}`, says: `Looks things up in ${k.base}`, why: k.why ?? "Worked out by your coding agent", sure: "likely", base: k.base });

  // ---- work that lasts, and several agents
  const lasts = (["last:chase", "last:wait", "hold:ladder", "start:nothing"] as const).find((n) => r.needs.has(n));
  const flow: NonNullable<Plan["flow"]> = [], step = (id: string, says: string, why: string) => flow.push({ id: `flow.${id}`, says, why, sure: "likely" });
  let follows = false;
  if (t.flow) t.flow.forEach((s, i) => step(`step-${i + 1}`, s, "Worked out by your coding agent"));
  // To write and then to chase is one thing followed up, which looks each time whether it is still needed.
  else if (!(lasts === "last:chase" && r.waits.lengths.length && r.steps.every((x) => x.is === "do" || x.is === "wait") && new Set(r.steps.map((x) => x.at[0])).size <= 2 && writes.length && actions.some((a) => a.effect === "read")) && r.steps.length >= 3 && r.steps.some((x) => x.is === "do") && (r.steps.some((x) => x.is !== "do") || r.steps.length >= 4))
    for (const [i, x] of r.steps.slice(0, 14).entries()) flow.push({ id: `flow.${x.is}-${i + 1}`, says: x.is === "again" ? `${x.says}, again and again` : x.says, why: quote(x.words), sure: "likely", step: { is: x.is, words: x.words, ...(x.who ? { who: x.who } : {}), ...(x.long ? { long: x.long } : {}) } });
  else if (lasts && writes.length && actions.some((a) => a.effect === "read") && (lasts === "last:chase" || lasts === "last:wait")) {
    const why = quote(r.needs.get(lasts)!);
    const w = waitsFor(r.waits), n = w.for.length - (w.sent ? 1 : 0) || 2; follows = true;
    if (!w.sent) step("first", "Write once, with what is wanted and by when", why);
    step("wait", w.for.length ? `Wait ${inTurn(w.for)}${w.sent ? ", counted from when you sent it" : ""}` : "Wait 5 days", w.for.length ? `You said ${saidWaits(r.waits)}${w.assumed ? `. ${w.assumed}` : ""}` : "How long is a guess"); if (w.for.length) flow.at(-1)!.waits = { for: w.for, sent: w.sent };
    step("look", "Look whether it is settled, and stop if it is", "Nobody is chased for what is done");
    if (n > 1 || w.sent) step("again", w.sent ? "Write a reminder, plainer each time" : "Write again, plainer each time", why);
    step("last", n === 1 ? "After one reminder, hand it to a person" : `After ${n === 2 ? "the second" : `${n}`} ${n === 2 ? "time" : "times"}, hand it to a person`, n === 2 && !w.for.length ? "Two reminders are enough before somebody rings" : "Somebody hears when nothing came of it");
  }
  const team: Item[] = (t.team ?? []).map((m) => ({ id: `team.${m.agent}`, says: `${m.agent}: ${m.when}`, why: "Worked out by your coding agent", sure: "likely" }));
  // Several desks' work in one wish: a part for each, with only what it needs.
  if (!team.length && r.clauses.length > 7 && platforms.length >= 4) {
    const areas = AREAS.map((a) => { const mine = meant.filter((m) => m.systems.some((k) => a.of.includes(k)) && !m.missing), hits = r.clauses.filter((c) => a.of.some((k) => SYSTEMS.find((s) => s.id === k)!.when.test(c.words))); return { ...a, mine, hits }; }).filter((a) => a.hits.length && a.mine.length);
    if (areas.length >= 3) for (const a of areas) team.push({ id: `team.${a.id}`, says: `${a.name}: ${cut(uniq(a.hits.map((c) => lead(cut(c.words, 50)))).slice(0, 4).join("; "), 140)}`, why: `Works in ${uniq(a.mine.map((m) => m.name)).join(", ")}. A model chooses better among few actions`, sure: "guess" });
  }

  // ---- front ends and host
  const out: Plan["fronts"] = [];
  const front = (id: Plan["fronts"][number]["front"]["id"], why: string, sure: Item["sure"]) => { if (!out.some((f) => f.front.id === id)) out.push({ id: `fronts.${id}`, says: `People reach it by ${frontFace(id).name}${WRITTEN.includes(id) ? "" : " (written as a setting; you connect it yourself)"}`, why, sure, front: { id } }); };
  for (const f of fronts.slice(0, 4)) front(f.front.id, quote(f.from), "said");
  for (const f of t.fronts ?? []) front(f.id, "Worked out by your coding agent", "likely");
  if (!out.length) {
    // Where the team already talks, which also gives it somewhere to ask for a yes.
    const home = FRONTS.find((f) => f.on && WRITTEN.includes(f.id) && platforms.some((p) => p.platform === f.on && !p.missing));
    if (r.outside && r.needs.has("with:outside") && !alone) front(r.needs.has("start:voice") ? "voice" : "widget", quote(r.outside), "guess");
    else front(home?.id ?? "web", home ? `You use ${home.id === "teams" ? "Microsoft 365" : home.name}, so people need nothing new` : "n8n has a chat page for it, for people signed in there. Anywhere else you connect a page yourself", "guess");
  }
  if (out.length) starts.push({ id: "starts.message", says: alone ? "Also answers when written to, and asks for a yes there" : "Starts when someone writes to it", why: alone ? "It needs somewhere to ask" : r.needs.get("start:message") ?? r.fronts[0]?.from ? quote((r.needs.get("start:message") ?? r.fronts[0]?.from)!) : told ? "What tells it is asked next" : "Nothing was said of when it starts", sure: r.needs.get("start:message") ?? r.fronts[0]?.from ? "likely" : "guess", start: { on: "message" } });
  const host = r.host ? { id: "host", says: `Runs on ${r.host.host.name}`, why: quote(r.host.from), sure: "said" as const, host: { id: r.host.host.id } }
    : { id: "host", says: `Runs on ${hostFace(homeOf(platforms.map((p) => p.platform), out.map((f) => f.front.id))).name}`, why: "Can be changed at the end without losing anything", sure: "guess" as const, host: { id: homeOf(platforms.map((p) => p.platform), out.map((f) => f.front.id)) } };

  // ---- what files gave
  const kept: NonNullable<Plan["kept"]> = [];
  for (const f of brought) if (f.kind !== "never" && (f.gives.patch || f.gives.test)) kept.push({ id: `kept.${f.id}`, says: f.says, why: where(f), sure: "said", from: from(f), patch: { ...(f.gives.patch ?? {}), ...(f.gives.test ? { tests: { [f.gives.test.name]: f.gives.test } } : {}) } });

  const settings: Record<string, Setting> = { ...(t.settings ?? {}) };
  const manner = brought.filter((f) => f.kind === "manner" || f.kind === "word" || f.kind === "step").map((f) => f.says);
  const which: Plan["which"] = open.map((m) => ({ id: `which.${m.id}`, says: `${cap(system(m.id as SystemId).name)}${m.likely?.length ? `, such as ${m.likely.map((id) => platformName(shelf, id)).join(", ")}` : ""}`, why: m.why.replace(/, but not which system$/, ""), sure: "guess", kind: String(m.id), name: system(m.id as SystemId).name, likely: (m.likely ?? []).map((id) => ({ platform: id, name: platformName(shelf, id) })) }));
  const nothing = unplacedIn(r, meant, asker ? [...acts, ...r.clauses.filter((c) => /\b(tell|let|answer|reply to|send|write to) (them|him|her|the \w+)\b|\b(reply|answer)\b/i.test(c.words)).map((c) => ({ from: c.words }))] : acts, { starts, rules, knowledge, fronts: out, flow }), bare = nothing.filter((x) => x.why === NAMED);
  // A length of time is never passed over: what nothing waits for is told.
  const shows = [...starts, ...rules, ...knowledge].map((x) => x.why).join(" "), stepped = flow.flatMap((f) => (f.step && f.step.is !== "do" ? [f.step.words] : [])).join(" ");
  for (const x of [...(follows ? [] : r.waits.lengths.filter((l) => !shows.includes(l.from) && !stepped.includes(l.from)).map((l) => ({ words: l.from, why: "Nothing in this plan waits, so this length has no place yet" }))), ...r.waits.lost]) if (!nothing.some((y) => y.words === x.words)) nothing.push(x);
  // A wish that names what has to be looked after, one thing after another, is a list to be kept.
  const listed = bare.length >= 3; if (listed) rules.push({ id: "rules.list", says: `Keeps a list of what was named, each with where it stands, by when and who has it: ${bare.map((x) => lead(x.words)).join("; ")}`, why: "You named them one after the other, and nothing more about them", sure: "likely" });
  const jobless = (x: { words: string }) => !jobs.some((j) => j.says.includes(x.words)); // What it is for has its place at the top.
  const unplaced = (listed && !drop.has("rules.list") ? nothing.filter((x) => x.why !== NAMED) : nothing).filter(jobless);
  const extra = [...gates.map((a) => `${cap(a.who)} says yes${a.what ? ` to this: ${a.what}` : ""}. Ask, and wait for the answer.`), ...(listed ? [`Keep one list of these, each with where it stands, by when it has to be done and who has it, and say what is missing or late: ${bare.map((x) => lead(x.words)).join("; ")}.`] : []), ...r.told.filter((x) => x.kind === "only" || x.kind === "always").map((x) => x.says), ...manner];
  // Nothing it could do or answer from: what is missing is asked before anything is made.
  const bare_ = !options.thoughts && !actions.length && !knowledge.length && !kept.length && !/\b(needs?|works? in) no (other )?systems?\b/i.test(text), missing: NonNullable<Plan["missing"]> = bare_ ? [{ id: "where", ask: "Which systems does it work in?", like: "Salesforce, and Outlook for the letters" }, ...(r.approvals.length ? [] : [{ id: "who" as const, ask: "Who has to agree before anything goes out or is changed?", like: "me" }]), ...(starts.some((x) => x.start.on !== "message") || /\b(by|before|until) (the )?(end|start|\d|mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|next|christmas|easter|spring|summer|autumn|winter)/i.test(text) ? [] : [{ id: "when" as const, ask: "When should it start, or by when does it have to be done?", like: "every Monday at 9" }])] : [];
  return {
    ...(missing.length ? { missing } : {}), title: t.title ?? titleOf(text, platforms.find((p) => p.sure === "said")?.name), job, asked: text, ...((firm.currency ?? r.limits[0]?.currency) ? { currency: firm.currency ?? r.limits[0]!.currency } : {}),
    instructions: t.instructions ?? instructionsOf(r, does, extra),
    starts, which, platforms, actions, knowledge: knowledge.filter((x) => !drop.has(x.id)), rules: rules.filter((x) => !drop.has(x.id)),
    ...(flow.length ? { flow } : {}), ...(team.length ? { team } : {}),
    fronts: out.filter((x) => !drop.has(x.id)), host,
    settings, ...(kept.length ? { kept } : {}),
    unplaced,
    cannot: [...cannotOf(r), ...(t.cannot ?? []), ...platforms.filter((p) => p.missing && p.sure === "said").map((p) => ({ what: `Work in ${p.name} as it stands`, why: p.missing!, instead: "A task for somebody, a message, or a person who does it by hand stands in for it. Which one is asked." })), ...(t.actions ? [] : uniq(lacks, (l) => `${l.platform} ${l.says}`).map((l) => ({ what: `${l.says} in ${platformName(shelf, l.platform)}`, why: `${platformName(shelf, l.platform)} has no call for it that is known here.`, instead: "A task for somebody, a message, or a person who does it by hand stands in for it. Which one is asked.", from: l.from })))],
    asks: [] as Ask[],
  };
}

/** Desks a large wish falls into. */
const AREAS: { id: string; name: string; of: SystemId[] }[] = [
  { id: "money", name: "Money", of: ["accounts", "payments", "trips"] }, { id: "people", name: "Staff", of: ["hr", "hiring", "rota", "identity"] }, { id: "customers", name: "Customers", of: ["crm", "support", "shop"] },
  { id: "running", name: "Running the work", of: ["work", "stock", "site", "fleet", "maps", "monitor", "status", "code", "data"] }, { id: "papers", name: "Papers and signatures", of: ["files", "sign", "forms"] }, { id: "writing", name: "Writing to people", of: ["mail", "texts", "phone", "chat", "marketing", "social", "calendar"] },
];
const NAMED = "Named, with nothing said about what should happen";
const EMPTY_WORDS = /^(we'?re|we'?ve|we|i'?ve|i|got|it'?s|there'?s|is|are|has|have|had|about|around|some|lots?|many|few|sort|things?|stuff|day|days|time|times|year|years|now|then|again|who knows|et cetera|etc)$/i;

/** What of the wish came to nothing: whole stretches of it from which no part of the plan was taken. */
function unplacedIn(r: Reading, meant: Meant[], acts: Pick<Act, "from">[], plan: Pick<Plan, "starts" | "rules" | "knowledge" | "fronts"> & { flow: NonNullable<Plan["flow"]> }): Plan["unplaced"] {
  const on: [number, number][] = [], mark = (w: string | RegExp) => { on.push(...spots(r.text, w)); };
  const quoted = (why: string) => { for (const m of why.matchAll(/“([^”]+?)…?”/g)) mark(m[1]!); };
  for (const n of r.named) mark(n.from);
  // Only what the plan shows somebody counts as placed.
  for (const a of acts) mark(a.from);
  for (const m of meant) quoted(m.why);
  for (const x of [...plan.starts, ...plan.rules, ...plan.knowledge, ...plan.fronts]) { quoted(x.why); if (x.why.startsWith("Your words")) mark(x.says); }
  for (const x of r.told) if (x.kind === "only" || x.kind === "always") mark(x.says); for (const x of plan.flow) if (x.step) mark(x.step.words); else if (x.waits) quoted(x.why);
  for (const l of r.languages) mark(l); if (r.host) mark(r.host.from);
  // Two things said in one breath are looked at apart: "surveys and grants" is not placed because the surveys are.
  const parts = r.clauses.flatMap((c) => { const out: { words: string; at: [number, number]; sentence: number; whole: boolean }[] = []; let from = 0; const cuts = [...c.words.matchAll(/\s+(?:and|or|but)\s+/gi)]; for (const m of [...cuts, undefined]) { const to = m ? m.index : c.words.length, words = c.words.slice(from, to).trim(); if (words) out.push({ words, at: [c.at[0] + from, c.at[0] + to], sentence: c.sentence, whole: !cuts.length }); if (m) from = m.index + m[0].length; } return out; });
  const left = parts.filter((c) => !on.some(([a, b]) => a < c.at[1] && c.at[0] < b)), bare = (c: { words: string }) => { const w = telling(c.words); return !/\b(i|we|you|they|there|can|will|must|is|are|has|have)\b|'(s|re|ve|ll) /i.test(c.words) && w.length > 0 && w.length <= 4 && !DEED.test(c.words) && w.some((x) => !EMPTY_WORDS.test(x)); };
  const out: (Plan["unplaced"][number] & { to: number })[] = [];
  for (const c of left) {
    // What stood side by side is shown as it was written, not in crumbs.
    const last = out.at(-1), gap = last ? r.text.slice(last.to, c.at[0]) : "", why = bare(c) ? NAMED : "Nothing it can do or be told by came of this";
    if (last && gap.length < 8 && !/[.!?;\n]/.test(gap) && (why !== NAMED || last.why !== NAMED)) { last.words = r.text.slice(last.to - last.words.length, c.at[1]); last.to = c.at[1]; last.why = "Nothing it can do or be told by came of this"; }
    else out.push({ words: c.words, why, to: c.at[1] });
  }
  // A name nobody here knows is told, also where the rest of its sentence found a place.
  const met = strangers(r.text, [...r.named.flatMap((n) => [n.from, n.name]), ...meant.map((m) => m.name), ...r.languages, ...(r.host ? [r.host.from] : [])]), unknown = (n: string) => `The guide does not know “${n}”. If it is a system you use, ${lead(bringsIn(n))}`;
  const told = out.map(({ words, why }) => { const n = met.find((s) => words.includes(s.name)); return { words, why: n && (why !== NAMED || words === n.name) ? unknown(n.name) : why }; });
  return [...told, ...met.filter((s) => !out.some((o) => o.words.includes(s.name))).map((s) => ({ words: s.name, why: unknown(s.name) }))];
}

/** The cloud somebody with these platforms most likely has. */
export function homeOf(platforms: string[], fronts: string[]): Blueprint["host"]["id"] {
  if (platforms.some((p) => /^(microsoft|azure|dynamics)/.test(p)) || fronts.includes("teams")) return "azure-container-apps";
  if (platforms.some((p) => /^(google|gmail)/.test(p)) || fronts.includes("google-chat")) return "gcp-cloud-run";
  return "docker";
}
