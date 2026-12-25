// What a sentence says for each thing a tool wants, by rule and without a model. A number means nothing by itself: an amount is
// read only from what is written as money, an id only from what is called that or looks like one, a date only from a whole
// date. Whatever could be two things is not filled in, and the person is asked.
import type { Field } from "../blueprint/types.ts";
import { placesOf } from "../rules/numbers.ts";
import { unitSaid } from "../runtime/money.ts";

/** `amount` is missing where it is money and cannot be told how much: "1.234 €", "£20-30". */
export interface MoneySaid { amount?: number; currency?: string; sign?: string; text: string; at: number; end: number }

const CODES = new Set(Intl.supportedValuesOf("currency").filter((c) => !["ALL", "TOP", "TRY", "CUP"].includes(c)));
const SIGNS: Record<string, string> = { "£": "GBP", "€": "EUR", "¥": "JPY", "₹": "INR", US$: "USD", A$: "AUD", AU$: "AUD", C$: "CAD", CA$: "CAD", NZ$: "NZD", HK$: "HKD", S$: "SGD", R$: "BRL" };
const WORDS: [RegExp, { currency?: string; sign?: string; small?: true }][] = [[/^(pounds?|quid|sterling)$/i, { currency: "GBP" }], [/^euros?$/i, { currency: "EUR" }], [/^yen$/i, { currency: "JPY" }], [/^(dollars?|bucks)$/i, { sign: "$" }], [/^(pence|p)$/i, { currency: "GBP", small: true }], [/^cents?$/i, { small: true }]];
const NUM = String.raw`\d(?:[\d.,]*\d)?`, BIG = String.raw`(?:\s?(?:k|m|bn|thousand|million)(?![\p{L}\d]))?`, SIGN = String.raw`(?:US|AU?|CA?|NZ|HK|S|R)?\$|[£€¥₹]`, CODE = String.raw`[A-Z]{3}|gbp|eur|usd`, WORD = String.raw`pounds?|quid|sterling|euros?|yen|dollars?|bucks|pence|cents?`;
const MONEY = new RegExp(String.raw`(?<![\p{L}\d])(${SIGN}|(?:${CODE})(?=[\s\d]))\s?(${NUM})(${BIG})|(?<![\p{L}\d.,_#-])(${NUM})(${BIG})(?:\s?(${SIGN})(?!\s?\d)|\s?(${CODE})(?![\p{L}\d]|\s\d)|\s?-?(${WORD})(?![\p{L}])|(p)(?![\p{L}\d]))`, "gu");

/** 1,200.50 and 1200.5 are plain. 1.234 and 1,50 are written one way here and another way there. */
export function plain(n: string): number | undefined { return /^(\d{1,3}(,\d{3})+|\d+)(\.\d{1,2})?$/.test(n) ? Number(n.replace(/,/g, "")) : undefined; }

/** Every amount that is written as money: with a sign, a code or the word. */
export function moneyIn(said: string): MoneySaid[] {
  const out: MoneySaid[] = [];
  for (const m of said.matchAll(MONEY)) {
    const [text, before, n1, big1, n2, big2, sign2, code2, word, p] = m, code = [before, code2].find((x) => x && /^[a-z]{3}$/i.test(x))?.toUpperCase(), sign = [before, sign2].find((x) => x && !/^[a-z]{3}$/i.test(x));
    if (code && !CODES.has(code)) continue;
    const at = m.index, after = sign && before ? /^\s?([A-Z]{3})(?![\p{L}\d]|\s\d)/u.exec(said.slice(at + text.length)) : null, told = after && CODES.has(after[1]!) ? after[1]! : undefined, end = at + text.length + (told ? after![0].length : 0), w = WORDS.find(([re]) => re.test(word ?? p ?? ""))?.[1], meant = code ?? (sign ? SIGNS[sign] : w?.currency), currency = meant ?? told, big = (big1 ?? big2 ?? "").trim().toLowerCase();
    let amount = plain((n1 ?? n2)!);
    if (amount !== undefined && big) amount = big === "bn" ? undefined : Number((amount * (big === "k" || big === "thousand" ? 1e3 : 1e6)).toFixed(2));
    if (amount !== undefined && w?.small) amount /= 100;
    if (told && meant && told !== meant) amount = undefined;
    // Part of a longer number, a range, less than nothing, or a weight.
    if ((!before && /\d[\s\u00a0]$/u.test(said.slice(0, at)) || /[-–−]\s?$/u.test(said.slice(0, at))) && !/[\p{L}]\s?[-–−]\s$/u.test(said.slice(0, at)) || /^[\s\u00a0]?\d|^\s?[-–]\s?[£€$¥₹]?\d/u.test(said.slice(end)) || /^pounds?$/i.test(word ?? "") && /^ of\b/i.test(said.slice(end))) amount = undefined;
    out.push({ text: said.slice(at, end).trim(), at, end, ...(amount !== undefined ? { amount } : {}), ...(currency ? { currency } : {}), ...(sign && !currency || w?.sign ? { sign: sign ?? w!.sign! } : {}) });
  }
  return out;
}

/** The answer to a question for an amount: nothing but one amount, where a bare number will do. */
export function amountAnswer(said: string): { amount: number; currency?: string; sign?: string } | undefined {
  const t = said.trim().replace(/[.!]+$/, "").replace(/^(?:(?:it'?s|make it|say|about|around|up to|at most|no more than|max(?:imum)?(?: of)?|not more than|a limit of|limit(?: it)?(?: to)?|over|above|under)\s+)+/i, "").replace(/\s*,?\s*(?:(?:a|per|each|every|in a) day|daily|at most|max(?:imum)?|or less|tops)$/i, "");
  const [m, ...more] = moneyIn(t);
  if (m) return more.length || m.amount === undefined || (t.slice(0, m.at) + t.slice(m.end)).trim() ? undefined : { amount: m.amount, ...(m.currency ? { currency: m.currency } : {}), ...(m.sign ? { sign: m.sign } : {}) };
  const b = /^(\d(?:[\d.,]*\d)?)\s?(k|m|thousand|million)?$/i.exec(t), n = b && plain(b[1]!);
  return n === undefined || n === null ? undefined : { amount: b![2] ? Number((n * (/^[kt]/i.test(b![2]) ? 1e3 : 1e6)).toFixed(2)) : n };
}

// ---- the other things a sentence can hold

interface Bit { is: "money" | "date" | "mail" | "id" | "number" | "percent"; text: string; at: number; end: number; value?: string | number; /** Words before and after it. */ before: string[]; after: string; money?: MoneySaid; taken?: true; /** Said together with another of its kind. */ either?: true }
const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec", MONTH = String.raw`(${MONTHS})[a-z]*\.?`;
const isDay = (y: number, m: number, d: number) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : undefined; };
const words = (s: string) => s.toLowerCase().match(/[\p{L}]+/gu) ?? [];
const root = (w: string) => w.replace(/(?:ies|es|s|y)$/, "");
const FILLER = new Set(["the", "a", "an", "its", "his", "her", "their", "our", "my", "no", "nr", "number", "id", "ref", "reference", "called", "is", "named", "code"]);

function bitsIn(said: string): Bit[] {
  const out: Bit[] = [], free = (at: number, end: number) => !out.some((b) => at < b.end && end > b.at);
  const put = (is: Bit["is"], text: string, at: number, more: Partial<Bit> = {}) => { if (free(at, at + text.length)) out.push({ is, text, at, end: at + text.length, before: words(said.slice(0, at).split(/[\w-]*\d[\w-]*/).at(-1)!).slice(-3).reverse(), after: words(said.slice(at + text.length))[0] ?? "", ...more }); };
  for (const m of said.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) put("mail", m[0], m.index, { value: m[0] });
  for (const m of said.matchAll(/(?<![\w-])(\d{4})-(\d\d)-(\d\d)(?![\w-])/g)) put("date", m[0], m.index, { value: isDay(+m[1]!, +m[2]!, +m[3]!)! });
  for (const m of said.matchAll(new RegExp(String.raw`\b(\d{1,2})(?:st|nd|rd|th)? (?:of )?${MONTH},? (\d{4})\b|\b${MONTH} (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b`, "gi"))) { const mon = (m[2] ?? m[4])!.slice(0, 3).toLowerCase(); put("date", m[0], m.index, { value: isDay(+(m[3] ?? m[6])!, MONTHS.split("|").indexOf(mon) + 1, +(m[1] ?? m[5])!)! }); }
  // A day without its year, or one that is read two ways, is a date and is not known.
  for (const m of said.matchAll(new RegExp(String.raw`(?<![\w-])\d{1,2}[/.]\d{1,2}[/.]\d{2,4}(?![\w-])|\b\d{1,2}(?:st|nd|rd|th)? (?:of )?(?:${MONTHS})(?:[a-z]*)\b|\b(?:${MONTHS})[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?\b|\b\d{1,2}:\d\d\b|\b\d{1,2} ?(?:am|pm)\b`, "gi"))) put("date", m[0], m.index);
  for (const m of moneyIn(said)) put("money", said.slice(m.at, m.end), m.at, { money: m });
  for (const m of said.matchAll(/(?<![\w-])(\d+(?:\.\d+)?)\s?(?:%|per ?cent\b)/gi)) put("percent", m[0], m.index, { value: Number(m[1]) });
  for (const m of said.matchAll(/(?<![\w@./-])#?(?=[\w-]*\d)(?=[\w-]*[\p{L}_-])[\p{L}\d][\w-]*\w(?![\w@-])|(?<![\w])#\d+\b/gu)) if (!/^\d+(?:st|nd|rd|th|x|k|m|am|pm|kg|g|cm|mm|ml|l)$/i.test(m[0])) put("id", m[0], m.index, { value: m[0].replace(/^#/, "") });
  for (const m of said.matchAll(/(?<![\w.,+-])\d(?:[\d.,]*\d)?(?![\w-])/g)) { const n = plain(m[0]); put("number", m[0], m.index, n === undefined ? {} : { value: n }); }
  out.sort((a, b) => a.at - b.at);
  // "ch_1 or ch_2", "£20 and £30": one of them would be left behind without a word, so neither is taken.
  for (let i = 1; i < out.length; i++) { const a = out[i - 1]!, b = out[i]!, between = said.slice(a.end, b.at), alike = a.is === b.is; if (/^\s*,?\s*or\s*$/i.test(between) && (alike || ID.has(a.is) && ID.has(b.is)) || alike && /^\s*(?:,|,?\s*and|&|\/)\s*$/i.test(between)) a.either = b.either = true; }
  return out;
}
const ID = new Set<Bit["is"]>(["id", "number"]);

type Kind = "money" | "percent" | "id" | "mail" | "phone" | "date" | "count" | "name" | "text" | "other";
const named = (n: string) => n.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
function kindOf(name: string, f: Field): Kind {
  const n = named(name), about = f.about ?? "", all = `${n} ${about}`, num = f.type === "number" || f.type === "whole";
  if (f.type === "date") return "date";
  if (!num && f.type !== "text") return "other";
  if (/\b(phone|mobile|telephone)\b/i.test(all)) return "phone";
  if (/per ?cent|%/i.test(all) && num) return "percent";
  if (num && /\b(amounts?|price|sum|cost|fee|money|pounds|pence|cents|euros|dollars|worth|spend|balance|smallest unit|minor units?|how much)\b/i.test(all) && !/\bhow many\b/i.test(about)) return "money";
  if (!num && /\be-?mail\b/i.test(all) && !/\bid\b/i.test(all)) return "mail";
  if (/\b(id|ids|number|no|ref|reference|key|code|sku)$/.test(n) || /\b(id|reference|ref)\b|\b\w+ID\b|(?<!the |a )\bnumber\b(?! of)|\bthe number\b(?! of)/i.test(about) && !/\bhow many\b/i.test(about) || exampleOf(f) !== undefined && /\d/.test(exampleOf(f)!)) return "id";
  if (num) return new RegExp(`\\b(ticket|case|order|invoice|payment|bill|job|record)$`).test(n) ? "id" : "count";
  return /\b(name|customer|supplier|person|contact|assignee|who)\b/i.test(all) ? "name" : "text";
}
const exampleOf = (f: Field): string | undefined => /\b(?:such as|like|e\.g\.|for example)\s+["“]?([\w#-]*[\w])/i.exec(f.about ?? "")?.[1];
/** Whether it is written as the one the field's own words give for an example. */
function shaped(f: Field, v: string): boolean | undefined {
  const e = exampleOf(f); if (e === undefined || !/\d/.test(e)) return undefined;
  if (/^\d+$/.test(e)) return /^\d+$/.test(v) && Math.abs(v.length - e.length) <= 2;
  const head = /^([a-z]+)([-_])/i.exec(e);
  return head ? v.toLowerCase().startsWith(head[0].toLowerCase()) && v.length > head[0].length : /[a-z]/i.test(v) === /[a-z]/i.test(e);
}

/** What the sentence gives for these inputs. `missing`: what has to be asked, in words for a person. `verb`: the words of the tool's own name, which name nothing in the sentence. */
export function filled(input: Record<string, Field>, said: string, verb = ""): { with: Record<string, unknown>; missing?: string } {
  const out: Record<string, unknown> = {}, bits = bitsIn(said), deeds = new Set(words(named(verb)).map(root)), fields = Object.entries(input).map(([name, f]) => ({ name, f, kind: kindOf(name, f) }));
  const quoted = [...said.matchAll(/"([^"]+)"|“([^”]+)”|(?<![\p{L}\d])'([^']+)'(?![\p{L}\d])/gu)].map((m) => (m[1] ?? m[2] ?? m[3])!), of = (k: Kind) => fields.filter((x) => x.kind === k), free = (is: Bit["is"]) => bits.filter((b) => b.is === is && !b.taken);
  /** Words that name a field, less those that only say what is done. */
  const calls = (x: { name: string; f: Field }) => new Set([...words(named(x.name)), ...words(x.f.about ?? "").filter((w) => w.length > 3 && !/^(such|only|this|that|those|their|gives|like|with|from|when|what|about|much|many|full|before|after|above|below|most|least)$/.test(w))].filter((w) => !FILLER.has(w)).map(root));
  const own = (x: { name: string; f: Field }, b: Bit) => { const w = b.before.find((y) => !FILLER.has(y)); return w !== undefined && new Set(words(named(x.name)).filter((y) => !FILLER.has(y)).map(root)).has(root(w)); };
  const by = (x: { name: string; f: Field }, b: Bit) => { const w = b.before.find((y) => !FILLER.has(y)); return w !== undefined && calls(x).has(root(w)); };
  const take = (name: string, b: Bit, v: unknown) => { if (b.either) return; out[name] = v; b.taken = true; };
  /** One that is called by the field's name, else the only one for the only field that must have it. */
  const pick = (x: (typeof fields)[number], from: Bit[], same: (typeof fields)[number][]): Bit | undefined => {
    const mine = from.filter((b) => own(x, b)); if (mine.length) return mine.length === 1 ? mine[0] : undefined;
    const rest = from.filter((b) => !same.some((y) => y !== x && own(y, b))), must = same.filter((y) => y.f.required && out[y.name] === undefined);
    return rest.length === 1 && from.length === 1 && (same.length === 1 || must.length === 1 && must[0] === x) ? rest[0] : undefined;
  };

  for (const x of of("mail")) { const b = pick(x, free("mail"), of("mail")); if (b) take(x.name, b, b.value); }
  for (const x of of("date")) { const b = pick(x, free("date"), of("date")); if (b?.value !== undefined) take(x.name, b, b.value); }
  for (const x of of("percent")) { const b = pick(x, free("percent"), of("percent")); if (b) take(x.name, b, b.value); }
  for (const x of of("money")) {
    const small = unitSaid(x.name, { note: x.f.about ?? "", type: "number" }) === "smallest", code = /\b[A-Z]{3}\b/g, about = [...(x.f.about ?? "").matchAll(code)].map((m) => m[0]).find((c) => CODES.has(c)), b = pick(x, free("money"), of("money")), m = b?.money;
    let n = m?.amount;
    if (m && n !== undefined) { if (ROUGH.test(said.slice(0, m.at)) && !BOUND.test(`${named(x.name)} ${x.f.about}`)) continue; if (about && (m.currency ? m.currency !== about : !!m.sign && !about.endsWith("D"))) continue; if (small) n = Number((n * 10 ** placesOf(m.currency ?? about ?? "")).toFixed(6)); if (x.f.type === "whole" && !Number.isInteger(n)) continue; take(x.name, b!, n); }
    // "Amount 40" is as good as a sign, unless it is counted in pence: then nobody can say which was meant.
    else if (!free("money").length && !small) { const [one, ...more] = free("number").filter((y) => own(x, y) && !/^\s*(?:of|to|or|-|–)\s*\d/.test(said.slice(y.end)) && !deeds.has(root(y.before.find((w) => !FILLER.has(w))!))); if (one?.value !== undefined && !more.length && (x.f.type !== "whole" || Number.isInteger(one.value))) take(x.name, one, one.value); }
  }
  for (const x of of("id")) {
    const num = x.f.type !== "text", all = [...free("id"), ...free("number")].filter((b) => shaped(x.f, String(b.text.replace(/^#/, ""))) !== false && (!num || /^#?\d+$/.test(b.text)));
    // Called by another name, it is the id of something else.
    const mine = all.filter((b) => by(x, b)), loose = all.filter((b) => { const w = b.before.find((y) => !FILLER.has(y)); return (b.is === "id" || shaped(x.f, b.text)) && (w === undefined || deeds.has(root(w)) || LINK.has(w)); }), same = of("id"), must = same.filter((y) => y.f.required && out[y.name] === undefined);
    const b = mine.length === 1 ? mine[0] : !mine.length && loose.length === 1 && (same.length === 1 || must.length === 1 && must[0] === x) ? loose[0] : undefined;
    if (b) take(x.name, b, num ? Number(b.text.replace(/^#/, "")) : b.text.replace(/^#/, ""));
  }
  for (const x of of("count")) {
    const all = free("number").filter((b) => b.value !== undefined && (x.f.type !== "whole" || Number.isInteger(b.value))), mine = all.filter((b) => own(x, b) && !deeds.has(root(b.before[0] ?? "")) || calls(x).has(root(b.after)));
    const things = /\b(quantity|qty|count|how many)\b/i.test(`${named(x.name)} ${x.f.about}`) ? all.filter((b) => /s$|^x$/.test(b.after) && !/^(was|is|has|days?|hours?|weeks?|months?|minutes?|years?)$/.test(b.after)) : [], b = mine.length ? (mine.length === 1 ? mine[0] : undefined) : things.length === 1 ? things[0] : undefined;
    if (b) take(x.name, b, b.value);
  }
  for (const x of of("phone")) { const all = [...said.matchAll(/(?<![\w])\+?\d[\d ()-]{7,}\d\b/g)].map((m) => m[0]); if (all.length === 1) out[x.name] = all[0]; }
  for (const x of of("name")) {
    const at = new RegExp(`\\b${named(x.name).replace(/ /g, "[ _]")}\\b(?: is|:|=)?\\s+(${PERSON})`, "u").exec(said)?.[1] ?? new RegExp(`\\b${named(x.name)}\\b(?: is|:|=)?\\s+(${PERSON})`, "iu").exec(said)?.[1], all = [...new Set([...said.matchAll(new RegExp(PERSON, "gu"))].filter((m) => !starts(said, m.index) || / /.test(m[0])).map((m) => (starts(said, m.index) ? m[0].replace(/^\S+ /, "") : m[0])))].filter((n) => !NOT_NAMES.test(n) && !bits.some((b) => b.text.includes(n)));
    const v = quoted.length === 1 ? quoted.shift() : at && /^\p{Lu}/u.test(at) && !NOT_NAMES.test(at) ? at : all.length === 1 && of("name").filter((y) => y.f.required || y === x).length === 1 ? all[0] : undefined;
    if (v) out[x.name] = v;
  }
  for (const { name, f } of fields) if (f.type === "choice") {
    const low = said.toLowerCase(), hit = (f.choices ?? []).filter((c) => new RegExp(`(?<![\\p{L}\\d])${c.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "u").test(low)), most = hit.filter((c) => !hit.some((d) => d !== c && d.toLowerCase().includes(c.toLowerCase())));
    if (most.length === 1) out[name] = most[0];
  }
  // What stands right after a field's own name is that field's, before any other takes it.
  for (const x of of("text")) {
    const after = new RegExp(`\\b${named(x.name).replace(/ /g, "[ _]")}(?: is|:|=)?\\s+["“']([^"”]+)["”']`, "i").exec(said)?.[1], i = after === undefined ? -1 : quoted.indexOf(after), code = free("id").filter((b) => own(x, b));
    if (i >= 0) { out[x.name] = after; quoted.splice(i, 1); } else if (code.length === 1 && code[0]!.at > 0) take(x.name, code[0]!, code[0]!.value);
  }
  for (const x of of("text")) if (out[x.name] === undefined) {
    const own = new RegExp(`\\b${named(x.name).replace(/ /g, "[ _]")}(?: is|:|=)\\s*(.+)$`, "i").exec(said)?.[1]?.replace(/^["“']|["”'.]+$/g, ""), look = /\b(query|search|words|find|term|currency)\b/i.test(named(x.name));
    if (/^currency/.test(named(x.name))) { const c = [...new Set(bits.flatMap((b) => b.money?.currency ?? []))]; if (c.length === 1) out[x.name] = c[0]; continue; }
    const left = of("text").filter((y) => out[y.name] === undefined), must = left.filter((y) => y.f.required);
    // One text for two that need one: nobody can say whose it is.
    const v = own ?? ((quoted.length === 1 || left.length === 1) && (left.length === 1 || (must.length === 1 ? must[0] === x : !must.length)) ? quoted.shift() : undefined) ?? (look && free("id").length === 1 ? free("id")[0]!.text : undefined);
    if (v) out[x.name] = v;
  }

  if (of("money").length && NOT.test(said)) return { with: out, missing: `what it should do. "${NOT.exec(said)![0]}" may mean that no money is to move, so nothing was done` };
  const lacks = fields.find((x) => x.f.required && out[x.name] === undefined);
  if (lacks) return { with: out, missing: wants(lacks) };
  // An amount or a day was said and went nowhere, or a number that may have been one: doing it without would do something else.
  const open = of("money").find((x) => out[x.name] === undefined), lost = free("money")[0];
  if (open && (lost || free("number").length)) return { with: out, missing: wants(open) };
  if (lost && !Object.values(out).some((v) => typeof v === "string" && v.includes(lost.text))) return { with: out, missing: `whether to go on without "${lost.text}", which this takes no amount for. Leave it out if so` };
  const day = of("date").find((x) => out[x.name] === undefined); if (day && free("date").length) return { with: out, missing: wants(day) };
  return { with: out };
}
/** "Up to £7" is no amount to pay, though it is one to look for. */
const ROUGH = /\b(?:up to|at most|at least|no more than|not more than|more than|less than|not|over|under|above|below|between|about|around|roughly|nearly|almost)\s*$/i, BOUND = /\b(?:over|under|above|below|least|most|min|max|minimum|maximum|limit|more than|less than)\b/i;
const NOT = /\b(?:do not|never|cannot|(?:don|doesn|didn|won|can|shouldn|mustn)['’]?t)\b/i;
const LINK = new Set(["for", "on", "of", "to", "about", "from", "with", "in", "at", "please", "and", "me", "up", "that", "this", "it", "by", "one", "what", "show", "find", "look", "get", "open", "see", "check", "do", "send", "make", "chase", "close", "read"]);
const PERSON = String.raw`\p{Lu}[\p{L}'’-]+(?: (?:(?:&|and|van|von|de|da|del|der|la) )?\p{Lu}[\p{L}'’-]*)*`;
const NOT_NAMES = /^(?:(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)days?|January|February|March|April|May|June|July|August|September|October|November|December|I|[A-Z]{3})$/;
const starts = (s: string, at: number) => /(?:^|[.!?]\s+)$/.test(s.slice(0, at));
function wants({ name, f, kind }: { name: string; f: Field; kind: Kind }): string {
  const what = (f.about || name).replace(/\.$/, "");
  return kind === "money" ? `${what}. Write the amount with its currency, such as £20` : kind === "date" ? `${what}. Write the whole date, such as 5 June 2026` : kind === "id" && !exampleOf(f) ? `${what}. Say what it is of, such as "${named(name).replace(/ (id|number|no|ref|reference|key|code)$/, "")} 1042"` : what;
}
