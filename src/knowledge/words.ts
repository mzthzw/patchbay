// From text to the words it is found by. The same steps are taken for a document and for a question.
import { stem, type Language } from "./stem.ts";

export interface Word { word: string; /** Its place; a joined form shares the place of its first part. */ at: number }

/** Carry nothing by themselves, so they are not kept in the index. */
const EMPTY = new Set(("a an the and or but if of to in on at by for from with as is are was were be been being it its this that these those there here " +
  "i you he she we they me him her us them my your his our their who whom which what when where why how " +
  "do does did done has have had having will would shall should can could may might must not no nor so than then too very " +
  "s t re ve ll d don doesn didn isn aren wasn weren won wouldn couldn shouldn hasn haven hadn cannot").split(" "));
/** Said in a question and seldom in the answer. */
const ASKED = new Set(("much many long get got gets getting need needs want wants please tell know find show give explain happen happens mean means " +
  "about any some someone somebody anyone anybody something anything thing things just also like really actually hi hello thanks thank " +
  "question wondering wonder hey ok okay go goes going let lets make sure right now up out into per able allowed allow us use using take takes " +
  "take have say says work works there else ever still yet does").split(" "));

const stems = new Map<Language, Map<string, string>>();
const PLAIN = /^[\x00-\x7f]*$/;
const RUN = /[\p{L}\p{N}\p{M}]+(?:[.,'’\-‐‑_/&@:+]?[\p{L}\p{N}\p{M}]+)*[+#%]*/gu;
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;

/** One form for characters that are written several ways, without accents. */
export const fold = (s: string): string => PLAIN.test(s) ? s.toLowerCase() : s.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/ß/g, "ss").replace(/æ/g, "ae").replace(/ø/g, "o").replace(/ł/g, "l").replace(/đ/g, "d");

/** Characters nobody sees, which can hide text from the person who checked a document and show it to a model. */
export const visible = (s: string): string => PLAIN.test(s) ? s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "") : s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f­\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\ufff9-\ufffb\u{e0000}-\u{e007f}\u{fe00}-\u{fe0f}]/gu, "");

/** Every word kept in the index, stemmed. */
export function wordsOf(text: string, language: Language = "en", all = false): Word[] {
  const out: Word[] = [];
  let at = 0;
  const known = stems.get(language) ?? stems.set(language, new Map()).get(language)!;
  if (known.size > 200_000) known.clear();
  const stemmed = (word: string) => { let s = known.get(word); if (s === undefined) known.set(word, (s = stem(word, language))); return s; };
  const put = (word: string, place: number) => { if (all || !EMPTY.has(word)) out.push({ word: stemmed(word), at: place }); };
  // Where a link leads is not something the text says.
  let entering = false;
  for (const [found] of fold(text.includes("](") ? text.replace(/\]\([^)\s]*\)/g, "] ") : text).matchAll(RUN)) {
    if (!/[^a-z]/.test(found)) {
      if (language === "en") {
        // "Sign in", "logged on" and "login" are one thing, and "in" alone would be lost.
        if (entering && /^(?:in|on|off|out)$/.test(found)) out.push({ word: /^o[uf]/.test(found) ? "logout" : "login", at: at - 1 });
        entering = /^(?:sign|log)(?:s|g?ed|g?ing)?$/.test(found);
        if (/^(?:sign|log)(?:in|on)s?$/.test(found)) { out.push({ word: "login", at: at++ }); continue; }
        if (/^(?:sign|log)(?:out|off)$/.test(found)) { out.push({ word: "logout", at: at++ }); continue; }
      }
      put(found, at++);
      continue;
    }
    entering = false;
    if (NO_SPACES.test(found)) {
      // Written without spaces: every two letters side by side.
      const letters = [...found];
      if (letters.length === 1) put(found, at++);
      for (let i = 0; i + 1 < letters.length; i++) put(letters[i]! + letters[i + 1]!, at++);
      continue;
    }
    const run = found.replace(/[’]/g, "'").replace(/'s$/, "").replace(/[%+#]+$/, (m) => (/^[a-z]{1,2}[+#]/.test(found) ? m : ""));
    const number = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^\d+\.\d+$/.test(run);
    if (number) { put(plainNumber(run), at++); continue; }
    if (/^[\p{L}\p{N}+#]+$/u.test(run)) {
      put(run, at);
      // "20mb", "30min", "2fa": the number is a word too.
      const mixed = /^(\d+)([a-z]{1,4})$/.exec(run);
      if (mixed) put(mixed[1]!, at);
      at++;
      continue;
    }
    if (/^\p{L}+'\p{L}+$/u.test(run)) { put(run.replace("'", ""), at); const [a, b] = run.split("'"); if (a!.length > 2) put(a!, at); else if (b) put(b, at); at++; continue; }
    const parts = run.split(/[^\p{L}\p{N}+#]+/u).filter(Boolean);
    const first = at;
    for (const p of parts) put(p, at++);
    // "sign-in" is also "signin", "E-102" also "e102", "v2.3" also "v2.3".
    const joined = parts.join("");
    if (language === "en" && /^(?:sign|log)(?:in|on)$/.test(joined)) { out.push({ word: "login", at: first }); continue; }
    if (parts.length <= 4 && joined.length <= 24 && !run.includes("/") && !run.includes("@")) put(/\d\.\d/.test(run) ? run : joined, first);
  }
  return out;
}
const plainNumber = (s: string) => { const n = s.replace(/,/g, ""); return n.includes(".") ? n.replace(/\.?0+$/, "") : n; };

export const isEmpty = (word: string) => EMPTY.has(word) || ASKED.has(word);

/** One thing a question asks about, and the other ways to say it. */
export interface Idea { /** Ways to say it; the first is the one used. Each is one or more stems. */ ways: { words: string[]; weight: number }[] }

/** What people say in different words at work. Each line is one meaning. Only used to find more, and always below the word itself. */
const SAME: string[][] = `
holiday, annual leave, vacation, time off, pto
sick, sickness, illness, ill, unwell
sick pay, ssp
maternity, pregnant, pregnancy, expecting
paternity, new father
bereavement, compassionate leave, funeral, death in the family
resign, quit, hand in my notice, leaving the company, resignation
notice period, notice
trial period, probation, probationary period
salary, pay, wage, wages, remuneration
raise, pay rise, pay increase, salary review, pay review
bonus, incentive
overtime, extra hours, additional hours
work from home, remote working, home working, wfh, remotely, hybrid working
expenses, expense claim, reimbursement, reimburse, claim back
receipt, proof of purchase
mileage, driving my own car, own car
taxi, cab
flight, fly, air travel, plane
train, rail
hotel, accommodation, overnight stay
meal, food, dinner, lunch, subsistence
per diem, daily allowance
credit card, company card, corporate card
invoice, bill
supplier, vendor
customer, client
purchase order, po
approve, approval, sign off, authorise, authorize, authorisation
manager, line manager, boss, supervisor
employee, staff, worker, team member, colleague
contractor, freelancer, consultant
hire, recruit, recruitment, onboard
new starter, new hire, new joiner, joiner
dismiss, dismissal, fire, terminate, termination, sack
redundancy, laid off, layoff
grievance, complaint, complain
disciplinary, misconduct
bully, bullying, harassment, harass
laptop, computer, machine
phone, mobile, cell phone, smartphone
password, passcode
two factor, 2fa, mfa, multi factor, two step
reset, forgot, forgotten
delete, remove, erase
cancel, cancellation, stop
refund, money back, give back
return, send back
delivery, shipping, shipment, dispatch
broken, faulty, defective, damaged, not working
error, fault, problem, issue, trouble
connect, pair, pairing, link
wifi, wi-fi, wireless, network
battery, charge, charging
price, cost, fee, charge, how much
discount, reduction, money off
subscription, plan, membership
upgrade, move up
downgrade, move down
trial, free trial
warranty, guarantee
deadline, due date, cut off, last day, by when
start, begin, commence
end, finish, stop
change, update, amend, edit, modify
buy, purchase, order
car park, parking
pension, retirement
insurance, cover
child, children, kids, childcare
doctor, gp, medical, fit note, sick note
training, course, learning
conflict of interest, outside work, second job
gift, hospitality, present
confidential, secret, private
personal data, personal information, gdpr, data protection
security breach, data breach, hacked, compromised
lost, stolen, missing
abroad, overseas, another country, foreign
exchange rate, currency
vat, sales tax
threshold, limit, maximum, cap
minimum, at least
faq, common questions
contact, get in touch, reach
opening hours, business hours, office hours
`.trim().split("\n").map((l) => l.split(",").map((w) => w.trim()));

/** "How long" and "how soon" are answered by a time, and "long" is seldom in the answer. */
const TIMES = ["minute", "hour", "day", "week", "month", "year"].map((w) => stem(w, "en"));

/** From each way of saying something, as stems, to the other ways. */
type Meanings = Map<string, { way: string[]; others: string[][] }[]>;
function meanings(language: Language, own?: string[][]): Meanings {
  const out: Meanings = new Map();
  for (const line of [...(own ?? []), ...(language === "en" ? SAME : [])]) {
    const ways: string[][] = [];
    for (const said of line) {
      const all = wordsOf(said, language, true), kept = wordsOf(said, language);
      const way = kept.filter((x, i) => i === 0 || x.at !== kept[i - 1]!.at).map((x) => x.word);
      // "Not working" without its "not" is another matter.
      if (!way.length || (all.length > kept.length && way.length < 2) || ways.some((w) => same(w, way))) continue;
      ways.push(way);
    }
    for (const way of ways) { const list = out.get(way[0]!) ?? []; list.push({ way, others: ways.filter((w) => w !== way) }); out.set(way[0]!, list); }
  }
  return out;
}
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
const OWN = new WeakMap<object, Meanings>(), COMMON = new Map<Language, Meanings>(), ASKEDS = new Map<Language, Set<string>>();

/**
 * What a question asks about, one for each word that carries something, in order. Where words together mean something that
 * is also said another way, each of them can be met by that other way.
 */
export function ideasOf(question: string, language: Language = "en", own?: string[][]): Idea[] {
  let table = own ? OWN.get(own) : COMMON.get(language);
  if (!table) { table = meanings(language, own); if (own) OWN.set(own, table); else COMMON.set(language, table); }
  let asked = ASKEDS.get(language);
  if (!asked) ASKEDS.set(language, (asked = new Set(language === "en" ? [...ASKED].map((w) => stem(w, language)) : [])));
  const all = wordsOf(question, language), places: { word: string; at: number; joined?: string }[] = [];
  all.forEach((w, i) => {
    if (all.findIndex((x) => x.at === w.at) !== i) return;
    const twin = all.find((x, n) => n > i && x.at === w.at);
    places.push({ word: w.word, at: w.at, ...(twin ? { joined: twin.word } : {}) });
  });
  const plain = language === "en" ? wordsOf(question, language, true) : [], timed = new Set(plain.filter((w, i) => /^(?:long|soon|quick|quickli|fast)$/.test(w.word) && plain[i - 1]?.word === "how").map((w) => w.at));
  const kept = places.filter((p) => !asked!.has(p.word) || p.joined || timed.has(p.at)), use = kept.length ? kept : places;
  const out: Idea[] = use.map((p) => ({ ways: [{ words: [p.word], weight: 1 }] }));
  const add = (i: number, words: string[], weight: number) => { const w = out[i]!.ways; if (!w.some((x) => same(x.words, words)) && !words.includes(use[i]!.word)) w.push({ words, weight }); };
  use.forEach((p, i) => {
    if (p.joined) add(i, [p.joined], 1);
    if (timed.has(p.at)) for (const t of TIMES) add(i, [t], 0.6);
    // One word here and two there, or the other way round.
    const next = use[i + 1];
    if (next?.at === p.at + 1 && !/\d/.test(p.word + next.word)) { const one = stem(p.word + next.word, language); add(i, [one], 0.9); add(i + 1, [one], 0.9); }
    for (const { way, others } of table.get(p.word) ?? []) if (way.every((w, n) => use[i + n]?.word === w && use[i + n]!.at - p.at <= n + 1)) for (const o of others) way.forEach((_, n) => add(i + n, o, 0.6));
  });
  // The same thing said twice counts once.
  return out.filter((x, i) => out.findIndex((y) => y.ways[0]!.words[0] === x.ways[0]!.words[0]) === i);
}

const NUMBERS: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000 };
/** A number as figures or as a word up to ninety-nine. */
export function numberIn(word: string): number | undefined {
  const w = word.toLowerCase();
  if (/^\d[\d,]*(?:\.\d+)?$/.test(w)) return Number(w.replace(/,/g, ""));
  if (Object.hasOwn(NUMBERS, w)) return NUMBERS[w];
  const two = /^([a-z]+)-([a-z]+)$/.exec(w);
  return two && NUMBERS[two[1]!]! >= 20 && NUMBERS[two[1]!]! < 100 && NUMBERS[two[2]!]! < 10 ? NUMBERS[two[1]!]! + NUMBERS[two[2]!]! : undefined;
}

/** Sentences, and lines that stand alone. Not cut after "e.g.", "No." or a figure. */
export function sentencesOf(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\n+/)) {
    let from = 0;
    for (const m of line.matchAll(/[.!?](?:["')\]]*)\s+(?=["'(\[]?[\p{Lu}\d])/gu)) {
      const so = line.slice(from, m.index + 1);
      if (/(?:\b(?:e\.g|i\.e|etc|vs|no|mr|mrs|ms|dr|approx|inc|ltd|st|fig|sec|art)|\b[A-Z])\.$/i.test(so)) continue;
      out.push(line.slice(from, m.index + m[0].length).trim());
      from = m.index + m[0].length;
    }
    const rest = line.slice(from).trim();
    if (rest) out.push(rest);
  }
  return out;
}

/** The words of a text with those that mean the same put as one, for telling whether two places speak of one matter. */
export function senses(text: string, language: Language = "en", own?: string[][]): Set<string> {
  let table = own ? OWN.get(own) : COMMON.get(language);
  if (!table) { table = meanings(language, own); if (own) OWN.set(own, table); else COMMON.set(language, table); }
  const all = wordsOf(text, language), words = all.filter((w, i) => i === 0 || w.at !== all[i - 1]!.at).map((w) => w.word), out = new Set<string>();
  for (let i = 0; i < words.length; ) {
    const best = (table.get(words[i]!) ?? []).filter(({ way }) => way.every((w, n) => words[i + n] === w)).sort((a, b) => b.way.length - a.way.length)[0];
    if (best) { out.add([best.way.join(" "), ...best.others.map((o) => o.join(" "))].sort()[0]!); i += best.way.length; }
    else out.add(words[i++]!);
  }
  return out;
}
