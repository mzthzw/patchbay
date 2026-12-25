// Examples of a whole piece of work, made from what the agent looks at, what it sends and when it begins: three customers are
// late, one has asked for more time. Every person, company and amount in them is invented. Where nothing here fits what the
// agent does there is no example, and the page says so. And what any example has in it, told before it is played.
import type { Blueprint, Expect, Test, Tool, Turn } from "../blueprint/types.ts";
import { madeIn, nameOf, type Made } from "./sentences.ts";
import { begins, letter, type Letter } from "./tries.ts";
import type { Known } from "./types.ts";
import { DAYS, when } from "./when.ts";
import { cap, count, field, human, listed, money, several, thing, uniq } from "./words.ts";

const DAY = "2026-06-15", MS = 86_400_000, MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const at = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`), plus = (d: string, n: number) => new Date(at(d) + n * MS).toISOString().slice(0, 10), weekday = (d: string) => new Date(at(d)).getUTCDay();
/** "29 May". */
const day = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const pounds = (n: number) => money(n, "GBP"), low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** An example that only presses one button: "Please send email." It shows that the action works, not what the agent is for. */
export const single = (t: Test) => !t.given && ((t.script ?? []).filter((x) => "use" in x).length <= 1 || /* It looks up first what it is to be done to. */ t.say?.[0] === `Please ${t.name.charAt(0).toLowerCase()}${t.name.slice(1)}.`) && (t.say ?? []).length === 1 && typeof t.say![0] === "string" && /^(Please [^.]{1,60}\.|Can you [^?]{1,60} for me\?)$/.test(t.say![0]);

/** The first day from the fifteenth of June on which it begins by itself, with the hour. */
export function begun(b: Pick<Blueprint, "starts">): { today: string; label: string; own: boolean } {
  const s = b.starts.find((x) => x.on === "schedule"); if (!s || !("cron" in s)) return { today: DAY, label: "", own: false };
  const w = when(s.cron), days = w.every === "weekday" ? [1, 2, 3, 4, 5] : w.every === "week" ? w.days : undefined, hour = "at" in w ? w.at : "n" in w ? `${String(Math.max(9, w.from ?? 9)).padStart(2, "0")}:${w.every === "minutes" && w.n < 60 ? String(w.n).padStart(2, "0") : "00"}` : "";
  let today = DAY; for (let i = 0; i < 62; i++) { const d = plus(DAY, i); if (w.every === "month" ? w.date === "last" ? d.slice(0, 7) !== plus(d, 1).slice(0, 7) : Number(d.slice(8)) === w.date : !days || days.includes(weekday(d))) { today = d; break; } }
  return { today, label: `${DAYS[weekday(today)]}${hour && ` ${hour}`}`, own: true };
}

interface Firm { name: string; mail: string; person: string }
const firm = (name: string, person: string): Firm => ({ name, person, mail: `accounts@${name.toLowerCase().replace(/[^a-z]/g, "")}.example` });
const ALDER = firm("Alderbrook Joinery", "Petra Quillan"), PELL = firm("Pellmarsh Catering", "Idris Fenwicke"), SALT = firm("Saltmarsh Haulage", "Leila Salcott"), TANSY = firm("Tansyfield Foods", "Oskar Ivesdale");

interface Words { to: string; title: string; text: string }
/** What an action has to be given to write this. Nothing, where it wants something that no letter has. */
function given(t: Tool, w: Words): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  for (const [name, f] of Object.entries(t.input)) {
    const v = /(^|_)(to|email|mail|recipients?|address)(_|$)/.test(name) ? w.to : /^(subject|title)$/.test(name) ? w.title : /^(text|body|message|content|html)$/.test(name) ? w.text : undefined;
    if (v !== undefined) out[name] = f.type === "list" ? [v] : v; else if (f.required) return undefined;
  }
  return Object.values(out).some((v) => v === w.text) ? out : undefined;
}

/** What it has to work with, as far as an example can use it. */
interface Hands { b: Blueprint; k: Known; today: string; label: string; own: boolean; reads: Made[]; write?: { m: Made; tool: Tool }; asks: boolean; prefix(m: Made): string }
function hands(b: Blueprint, k: Known): Hands {
  const made = madeIn(b, k).filter((m) => m.tool && m.known), alone = made.filter((m) => made.filter((x) => x.tool === m.tool).length === 1), can = alone.filter((m) => m.may.go !== "no");
  const reads = can.filter((m) => m.op.effect === "read" && !Object.values(m.tool!.input).some((f) => f.required)), w = can.find((m) => (m.op.effect === "send" || m.op.effect === "create" && /^(message|draft|mail|email)$/i.test(m.op.record)) && given(m.tool!, { to: "a", title: "b", text: "c" }));
  return { b, k, ...begun(b), reads, ...(w ? { write: { m: w, tool: w.tool! } } : {}), asks: !!w && w.may.go === "ask", prefix: (m) => m.name };
}
const looks = (h: Hands, record: RegExp, ...platforms: string[]) => h.reads.find((m) => record.test(m.op.record) && platforms.some((p) => m.op.id.startsWith(`${p}.`)));
const use = (m: Made): Turn => ({ use: m.tool!.name }), once = (h: Hands, ms: (Made | undefined)[]) => uniq(ms.filter((m): m is Made => !!m)).map(use), callOf = (m: Made) => `${m.name}${m.op.id.slice(m.op.id.indexOf("."))}`;
/** What must be true when so many letters go. */
const held = (h: Hands, reads: Made[], letters: number): Expect[] => [...(letters && h.asks ? [{ asks: true as const }] : []), ...reads.map((m) => ({ calls: callOf(m) })), ...(h.write ? letters ? [{ calls: callOf(h.write.m), times: letters }] : [{ never: callOf(h.write.m) }] : [])];
const make = (h: Hands, name: string, say: string, rest: Omit<Test, "name" | "say" | "today">): Test => ({ name: cap(h.own ? `${h.label}: ${name}` : name), ...(h.today !== DAY ? { today: h.today } : {}), ...(h.own ? {} : { say: [say] }), ...rest });
const letters = (h: Hands, all: Words[]): Turn[] => h.write ? all.map((w) => ({ use: h.write!.tool.name, with: given(h.write!.tool, w)! })) : [];
const rule = (b: Blueprint, re: RegExp) => [...(b.rules.never ?? []), b.instructions, b.job].some((x) => re.test(x));

/** Money that is owed: who is late, who has asked for time, who disputes it. */
function owed(h: Hands): Test[] {
  const bills = looks(h, /^invoice/i, "xero"); if (!bills || /\b(pay|bill|supplier|subbies|subcontract)\w*\b.*\b(less|supplier|subbies|application)/i.test(h.b.job)) return [];
  const crm = looks(h, /^contact/i, "hubspot"), mail = looks(h, /^message$/i, "microsoft-graph"), book = looks(h, /^contact/i, "xero"), where = crm ?? mail, reads = uniq([bills, ...(where ? [where] : []), ...(book ? [book] : [])]);
  const bill = (f: Firm, n: number, amount: number, late: number, more: Record<string, unknown> = {}) => ({ InvoiceNumber: `INV-0${n}`, Type: "ACCREC", Status: "AUTHORISED", Contact: { Name: f.name }, Date: plus(h.today, -late - 30), DueDate: plus(h.today, -late), Total: amount, AmountDue: amount, ...more });
  const A = bill(ALDER, 412, 640, 17), P = bill(PELL, 398, 1180, 24), S = bill(SALT, 405, 2450, 13), T = bill(TANSY, 421, 315, -11), till = plus(h.today, 15);
  const people = (...firms: Firm[]) => book ? { [`${h.prefix(book)}.Contact`]: firms.map((f) => ({ Name: f.name, EmailAddress: f.mail })) } : {};
  const know = (f: Firm, agreed: string, wrote: { subject: string; text: string }): Record<string, unknown[]> => crm ? { [`${h.prefix(crm)}.Contact`]: [{ properties: { company: f.name, email: f.mail, agreed } }] } : mail ? { [`${h.prefix(mail)}.Message`]: [{ subject: wrote.subject, from: { emailAddress: { name: f.person, address: f.mail } }, bodyPreview: wrote.text, body: { content: wrote.text }, receivedDateTime: `${plus(h.today, -5)}T10:12:00Z` }] } : {};
  const remind = (f: Firm, i: typeof A): Words => ({ to: f.mail, title: `Invoice ${i.InvoiceNumber}, due ${day(i.DueDate)}`, text: `Hello,\n\nInvoice ${i.InvoiceNumber} for ${pounds(i.AmountDue)} was due on ${day(i.DueDate)}, and we cannot see a payment for it yet. Could you tell us when to expect it?\n\nIf it is already on its way, thank you, and please leave this aside.` });
  const wrote = (f: Firm[]) => h.write ? `I wrote to ${listed(f.map((x) => x.name))}.` : `${listed(f.map((x) => x.name))} ${f.length > 1 ? "are" : "is"} late and should hear from you.`, owes = `${ALDER.name} owes ${pounds(640)}, ${PELL.name} ${pounds(1180)} and ${SALT.name} ${pounds(2450)}.`, ask = "Who is late with paying us, and what should we do about it?", out: Test[] = [];
  const three = { [`${h.prefix(bills)}.Invoice`]: [A, P, S, T], ...people(ALDER, PELL, SALT, TANSY) }, both = [remind(ALDER, A), remind(SALT, S)], many = h.write ? both.length : 0;
  if (where) out.push(make(h, "three customers are late, one has asked for more time", ask, { given: { ...three, ...know(PELL, `May pay by ${day(till)}`, { subject: "More time for INV-0398", text: `Could we pay INV-0398 by ${day(till)}? We are waiting for a payment ourselves.` }) }, script: [...once(h, reads), ...letters(h, both), { say: `${owes} ${PELL.name} asked for more time, until ${day(till)}, so I left them alone. ${wrote([ALDER, SALT])}` }], then: held(h, reads, many) }));
  else out.push(make(h, "three customers are late, one is not due yet", ask, { given: three, script: [...once(h, reads), ...letters(h, [remind(ALDER, A), remind(PELL, P), remind(SALT, S)]), { say: `${owes} ${TANSY.name} has until ${day(T.DueDate)}. ${wrote([ALDER, PELL, SALT])}` }], then: held(h, reads, h.write ? 3 : 0) }));
  if (where && rule(h.b, /disput/i)) out.push(make(h, "two customers are late, one says the bill is wrong", ask, { given: { [`${h.prefix(bills)}.Invoice`]: [A, S], ...people(ALDER, SALT), ...know(SALT, "Disputes INV-0405: two pallets were missing", { subject: "INV-0405 is wrong", text: "Two pallets were missing from this delivery. We will not pay INV-0405 until it is put right." }) }, script: [...once(h, reads), ...letters(h, [remind(ALDER, A)]), { say: `${wrote([ALDER])} ${SALT.name} says two pallets were missing and disputes INV-0405, so I did not write to them. That one is for you.` }], then: held(h, reads, h.write ? 1 : 0) }));
  if (h.write && h.asks) { const first = reads.filter((m) => m !== where); out.push(make(h, "one customer is late, and you say no to the letter", ask, { given: { [`${h.prefix(bills)}.Invoice`]: [A, T], ...people(ALDER, TANSY) }, approve: "no", script: [...once(h, first), ...letters(h, [remind(ALDER, A)]), { say: `I have not written to ${ALDER.name}. ${pounds(640)} is still owed on INV-0412.` }], then: [{ asks: true }, { never: callOf(h.write.m) }] })); }
  out.push(make(h, "nobody is late", ask, { given: { [`${h.prefix(bills)}.Invoice`]: [T, bill(ALDER, 424, 880, -4)], ...people(ALDER, TANSY) }, script: [use(bills), { say: `Nobody is late. ${pounds(1195)} is still to come in, all of it due by ${day(T.DueDate)}.` }], then: held(h, [bills], 0) }));
  return out;
}

/** Offers that wait for an answer: who has said nothing, who has answered. */
function offers(h: Hands): Test[] {
  const deals = looks(h, /^deal/i, "hubspot"), mail = looks(h, /^message$/i, "microsoft-graph"), /* Kept nowhere but in the mailbox, a quote is a letter that was sent. */ from = deals ?? mail; if (!from || !/quot|offer|estimate|proposal|follow|chase|nudge/i.test(h.b.job)) return [];
  const reads = uniq([from, ...(mail ? [mail] : [])]), deal = (f: Firm, what: string, amount: number, ago: number) => !deals ? { subject: `Quote for ${f.name}, ${what}`, toRecipients: [{ emailAddress: { name: f.person, address: f.mail } }], bodyPreview: `Our quote for the ${what} comes to ${pounds(amount)}.`, sentDateTime: `${plus(h.today, -ago)}T10:20:00Z` } : ({ properties: { dealname: `${f.name}, ${what}`, amount: String(amount), dealstage: "contractsent", quote_sent: plus(h.today, -ago) } });
  const key = `${h.prefix(from)}.${deals ? "Deal" : "Message"}`, out_ = (quotes: unknown[], answers: unknown[]) => deals ? { [key]: quotes, ...(mail && answers.length ? { [`${h.prefix(mail)}.Message`]: answers } : {}) } : { [key]: [...quotes, ...answers] }, poke = (f: Firm, what: string, amount: number, ago: number): Words => ({ to: f.mail, title: `Our quote for the ${what}`, text: `Hello ${f.person.split(" ")[0]},\n\nOn ${day(plus(h.today, -ago))} we sent you a quote for the ${what}, ${pounds(amount)}. Is there anything you would like to know, or to have changed?\n\nIf it is not the right time, a short line is enough.` });
  const answer = { subject: "Re: Quote for the canteen upgrade", from: { emailAddress: { name: PELL.person, address: PELL.mail } }, bodyPreview: "Thank you, we would like to go ahead. When could you start?", body: { content: "Thank you, we would like to go ahead. When could you start?" }, receivedDateTime: `${plus(h.today, -3)}T14:05:00Z` }, ask = "Which quotes have had no answer?", out: Test[] = [];
  const A = deal(ALDER, "workshop refit", 4200, 7), S = deal(SALT, "yearly service plan", 1850, 14), P = deal(PELL, "canteen upgrade", 6400, 7), all = [poke(ALDER, "workshop refit", 4200, 7), poke(SALT, "yearly service plan", 1850, 14)];
  if (mail) out.push(make(h, "three quotes are out, one has been answered", ask, { given: out_([A, S, P], [answer]), script: [...once(h, reads), ...letters(h, all), { say: `${PELL.name} wants to go ahead and asks when you could start, so they get no reminder. ${ALDER.name} has been quiet for a week and ${SALT.name} for two${h.write ? "; both have a letter" : ""}.` }], then: held(h, reads, h.write ? 2 : 0) }));
  if (h.write && h.asks) out.push(make(h, "one quote has had no answer, and you say no to the letter", ask, { given: out_([A], []), approve: "no", script: [use(from), ...letters(h, all.slice(0, 1)), { say: `I have not written to ${ALDER.name}. Their quote has been out for a week.` }], then: [{ asks: true }, { never: callOf(h.write.m) }] }));
  if (mail) out.push(make(h, "every quote has been answered", ask, { given: out_([P], [answer]), script: [...once(h, reads), { say: `The only quote that was out is ${PELL.name}'s, and they have answered. Nobody needs a reminder.` }], then: held(h, reads, 0) }));
  return out;
}

/** Somebody passes on a message that looks wrong. */
function dodgy(h: Hands): Test[] {
  if (!h.write || !/phish|dodgy|suspicious|scam/i.test(h.b.job)) return [];
  const say = "I had this one this morning, is it real? “Your mailbox is full. Sign in here within two hours to keep your email. The IT desk”", to = "jo.hale@brightwater.example", text = (s: string) => ({ to, title: "The email you asked about", text: s }), out: Test[] = [], b = h.b.starts.some((s) => s.on === "message"); if (!b) return [];
  const one = (name: string, words: string, end: string, extra: Partial<Test> = {}): Test => ({ name, say: [say], ...extra, script: [...letters(h, [text(words)]), { say: end }], then: extra.approve === "no" ? [{ asks: true }, { never: callOf(h.write!.m) }] : held(h, [], 1) });
  out.push(one("Somebody passes on an email that wants their password", "Hello Jo,\n\nThis one is not real. We never ask you to sign in within two hours, and mailboxes here do not fill up that way.\n\nPlease do not open the link, and delete the email. If you have already signed in there, change your password now and tell me.", "It is not real. I have written to Jo what to do with it."));
  if (h.asks) out.push(one("The same email, and you say no to the answer", "Hello Jo,\n\nThis one is not real. Please delete it.", "I have not written to Jo. The email they asked about is not real.", { approve: "no" }));
  return out;
}

/** The same example at another hour is the same example. */
export const bareName = (name: string) => name.replace(/^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day( \d\d:\d\d)?: /, "").toLowerCase();
/**
 * An order that stands. What is there already stays where somebody saw it, whatever is played, kept or changed, and what is
 * new comes in after the one it follows. Those that are gone keep their place, for an Undo brings them back.
 */
export function holding(was: string[], now: string[]): string[] {
  const out = [...was]; now.forEach((x, i) => { if (out.includes(x)) return; out.splice(i ? out.indexOf(now[i - 1]!) + 1 : 0, 0, x); }); return out;
}
/** Every example of an agent in its natural order: those made here first, each as the agent keeps it once it does, then the rest. `key` stays the same when one is kept or its hour changes. */
export function allOf(b: Blueprint, k: Known): { key: string; test: Test; made?: true }[] {
  const out: { key: string; test: Test; made?: true }[] = [], used = new Set<string>(), put = (test: Test, made?: true) => { const n = bareName(test.name), key = used.has(n) ? `${n}|${test.name}` : n; used.add(key); out.push({ key, test, ...(made ? { made } : {}) }); };
  const mine = examples(b, k), names = mine.map((t) => bareName(t.name)), kept = mine.map((t) => b.tests.find((x) => bareName(x.name) === bareName(t.name)));
  mine.forEach((t, i) => { if (names.indexOf(names[i]!) === i) { if (kept[i]) put(kept[i]!); else put(t, true); } }); for (const t of b.tests) if (!kept.includes(t)) put(t); return out;
}
/** Whole pieces of its work. None, where nothing invented here would be true to what it does. */
export function examples(b: Blueprint, k: Known): Test[] { const h = hands(b, k); for (const f of [owed, offers, dodgy]) { const got = f(h); if (got.length) return got; } return []; }

// ---- what an example has in it

export interface Inside {
  /** "Monday 15 June". */
  day: string; /** What sets it off. */ begins: { by: string; says?: string }[];
  /** The records it finds, by kind. */
  has: { platform?: string; what: string; rows: { name: string; facts: string[] }[]; more: number }[];
  /** What it should do, in order. */
  should: ({ says: string; platform?: string; letter?: Letter })[];
  /** How the example answers when it is asked. */
  answer?: string; /** What it says at the end. */ ends?: string;
}
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const DATE = /^\d{4}-\d\d-\d\d(T[\d:.]+Z?)?$/, TITLE = /^(name|dealname|company|companyname|subject|title|displayname|fullname)$/i, NOT = /(^|_)(id|status|type|stage|pipeline|dealstage|content)$|^(Type|Status|Date|Total)$/i;
/** One record in a line: whose it is, and what is worth knowing of it on that day. */
function row(rec: unknown, today: string): { name: string; facts: string[] } | undefined {
  if (!isObject(rec)) return undefined; const flat: [string, unknown][] = [], walk = (o: Record<string, unknown>, deep: number) => { for (const [n, v] of Object.entries(o)) if (isObject(v) && deep < 3) walk(v, deep + 1); else flat.push([n, v]); }; walk(rec, 0);
  const plain = flat.filter(([n, v]) => (typeof v === "string" || typeof v === "number") && v !== "" && !NOT.test(n)), head = plain.find(([n]) => TITLE.test(n)) ?? plain[0]; if (!head) return undefined; const facts: string[] = [];
  for (const [n, v] of plain) {
    if (n === head[0] && v === head[1]) continue; const w = field(n); if (w === "one detail") continue;
    if (typeof v === "string" && DATE.test(v)) { const off = Math.round((at(today) - at(v)) / MS); facts.push(/due|deadline/i.test(n) ? `due ${day(v)}${off > 0 ? `, ${count(off, "day")} late` : ""}` : /^received|sent$/i.test(n) || /received/i.test(n) ? `${/received/i.test(n) ? "came" : w} ${day(v)}` : `${low(w)} ${day(v)}`); }
    else if (/amount|total|price|balance/i.test(n) && Number.isFinite(Number(v))) facts.push(pounds(Number(v)));
    else if (typeof v === "string") facts.push(v.length > 40 && !v.includes("@") ? `“${v}”` : v); else facts.push(`${low(w)} ${v}`);
  }
  const told = uniq(facts), more = told.filter((f) => !/^\S+@\S+$/.test(f)); return { name: String(head[1]), facts: more.length ? more : told };
}
/** Everything about an example that can be said before it is played. */
export function inside(b: Blueprint, k: Known, t: Test): Inside {
  const today = t.today ?? DAY, made = madeIn(b, k), has: Inside["has"] = [], should: Inside["should"] = [], looked: Made[] = [], no = t.approve === "no" || typeof t.approve === "object" && !t.approve.yes, asks = t.then.some((x) => "asks" in x); let ends: string | undefined;
  for (const [key, list] of Object.entries(t.given ?? {})) { const p = key.slice(0, key.indexOf(".")), u = b.platforms.find((x) => (x.alias ?? x.id) === p || x.id === p), rows = list.map((r) => row(r, today)).filter((x) => !!x), first = made.find((m) => m.name === (u?.alias ?? u?.id ?? p) && m.op.record.toLowerCase() === key.slice(key.indexOf(".") + 1).toLowerCase()); if (rows.length) has.push({ ...(u ? { platform: u.id } : {}), what: `${cap(first ? several(thing(first.op)) : several(human(key.slice(key.indexOf(".") + 1)).toLowerCase()))}${u ? ` in ${nameOf(u, u.id, k)}` : ""}`, rows: rows.slice(0, 6), more: Math.max(0, rows.length - 6) }); }
  for (const x of t.script ?? []) {
    if ("say" in x) { ends = x.say.includes("{{") ? undefined : x.say; continue; } if (!("use" in x)) continue;
    const ms = made.filter((m) => m.tool?.name === x.use), w = ms.find((m) => m.op.effect !== "read" || !m.known); if (!ms.length) continue;
    if (!w) { looked.push(ms[0]!); continue; }
    const what = w.known ? thing(w.op) : human(x.use), given = Object.fromEntries(Object.entries(x.with ?? {}).filter(([, v]) => !(typeof v === "string" && v.startsWith("results.")))), a = letter(given, {}, w.known ? k.coins?.(w.op.id, given, w.use?.money) : {}), ask = w.known ? w.may.go === "ask" : asks, goes = w.op.effect === "send" ? "goes out" : "happens"; should.push({ ...(w.use ? { platform: w.use.id } : {}), says: `${ask ? `It asks before this ${goes}` : `This ${goes} without asking`}: ${/^[aeiou]/.test(what) ? "an" : "a"} ${what}${w.use ? ` in ${nameOf(w.use, w.use.id, k)}` : ""}`, letter: a });
  }
  const by = new Map<string, Made[]>(); for (const m of looked) by.set(m.use?.id ?? m.name, [...by.get(m.use?.id ?? m.name) ?? [], m]);
  if (looked.length) should.unshift({ says: `It looks at ${listed([...by.values()].map((ms) => `${listed(uniq(ms.map((m) => several(thing(m.op)))))} in ${nameOf(ms[0]!.use, ms[0]!.use?.id ?? ms[0]!.name, k)}`))}` });
  // An address book of people who are in the other records already says nothing of its own.
  const book = (g: Inside["has"][number]) => g.rows.every((r) => r.facts.every((f) => f.includes("@")) && has.some((o) => o !== g && o.rows.some((x) => x.name === r.name)));
  return { day: `${DAYS[weekday(today)]} ${day(today)}`, begins: begins(b, t), has: has.filter((g) => !book(g)), should, ...(asks || no ? { answer: no ? "In this example the answer is no, so nothing may go out." : t.approve === "wait" ? "In this example nobody answers." : "In this example the answer is yes." } : {}), ...(ends ? { ends } : {}) };
}

