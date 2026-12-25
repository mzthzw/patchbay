// How long it waits between one time and the next, as somebody said it: "a week later, then two weeks later", "after 3 working
// days", "every 5 days until they answer". A length that says which ones are meant, "older than 30 days", is no wait.
import { all, cut, plural, uniq } from "./words.ts";

export interface Waits {
  /** In the order they were said. */
  lengths: { for: string; from: string }[];
  /** One length, said for every time. */ each: boolean;
  /** Somebody sends the first one themselves, so it waits before it writes at all. */ sent: boolean;
  /** How many times it should write, where that was said. */ times?: number;
  /** Lengths nothing can be made of, and why. */ lost: { words: string; why: string }[];
  /** The days were counted from the start: "after 3, 7 and 14 days". */ counted?: string;
}
const NUMBER: Record<string, number> = { a: 1, an: 1, one: 1, another: 1, "a further": 1, "a couple of": 2, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fourteen: 14, twenty: 20, "twenty-one": 21, thirty: 30 };
const N = String.raw`(?:\d+(?:[.,]\d+)?|a couple of|a further|twenty-one|an?|another|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen|twenty|thirty)`, UNIT = String.raw`(?:(?:working|business|clear) days?|minutes?|hours?|days?|weeks?|months?|fortnights?)`, SPAN = String.raw`${N}[ -]${UNIT}`, VAGUE = String.raw`(?:a few|some|several|a number of|many) (?:working )?(?:minutes?|hours?|days?|weeks?|months?)|a (?:little |good )?(?:while|bit)|some time|half an? (?:day|week|month)`;
const CHASE = /\b(chas\w+|remind\w*|nudg\w+|nag\w*|prod\w*|follow\w*[- ]?up|ask(s|ing)? again|write again|until (they|he|she|someone|somebody|it))\b/i;
/** Before "after 30 days" these say which ones are meant. */
const STATE = /\b(unpaid|overdue|outstanding|late|open|old|expired|unsold|not (been )?paid|unused|inactive)\s*$/i;
const WAITED = new RegExp(String.raw`\b(?<list>(?:after|at) \d+(?:, ?\d+)*,? (?:and|then) \d+ (?<unit>working days?|days?|weeks?))\b|\b(?:(?:then |and |only |again )*(?:after|waits?(?: for)?|waiting|leaves? (?:it|them) (?:for )?|gives? (?:it|them|him|her|people)) (?<a>${SPAN}|${VAGUE}))\b(?! (?:old|overdue|late)\b)|\b(?<b>${SPAN}|${VAGUE}) (?:later(?! than)|afterwards|apart|between|in between|after that|without (?:an? )?(?:answer|reply|word))\b|\bevery (?<c>${N} ${UNIT}|other day|few days|day|week|month)\b`, "gi");

function spanOf(said: string): string | undefined {
  const m = new RegExp(String.raw`^(${N})[ -](${UNIT})$`, "i").exec(said.trim()); if (!m) return undefined;
  const n = /^\d/.test(m[1]!) ? Number(m[1]!.replace(",", ".")) : NUMBER[m[1]!.toLowerCase()]!, unit = m[2]!.toLowerCase().replace(/s$/, "").replace(/^(business|clear) /, "working "); if (!Number.isInteger(n) || n < 1) return undefined;
  return unit === "week" ? plural(n * 7, "day") : unit === "fortnight" ? plural(n * 14, "day") : plural(n, unit);
}

export function waitsIn(text: string): Waits {
  const lengths: Waits["lengths"] = [], lost: Waits["lost"] = []; let each = false, first: number | undefined, counted: string | undefined;
  for (const m of text.matchAll(WAITED)) {
    const g = m.groups!, words = m[0].replace(/^(?:then |and |only |again )+/i, ""), from = Math.max(text.lastIndexOf(".", m.index), text.lastIndexOf("\n", m.index)) + 1, end = text.slice(m.index).search(/[.\n]/), sentence = text.slice(from, end < 0 ? undefined : m.index + end), said = (g.a ?? g.b ?? g.c)!;
    if (/^after|^at/i.test(words) && STATE.test(text.slice(from, m.index))) { lost.push({ words, why: "It says which ones are meant, and no wait was made of it. The model is told, in your words" }); continue; }
    if (g.list) {
      const days = [...g.list.matchAll(/\d+/g)].map((x) => Number(x[0])), up = days.every((d, i) => d > (days[i - 1] ?? 0)); if (/^at/i.test(words) && !CHASE.test(sentence)) continue;
      first ??= m.index; if (up) counted = words; for (const [i, d] of days.entries()) lengths.push({ for: spanOf(`${up ? d - (days[i - 1] ?? 0) : d} ${g.unit}`)!, from: words }); continue;
    }
    if (g.c) {
      // "Every week, look for late invoices" is when it starts. "Every 5 days until they pay" is how long it waits.
      if (!CHASE.test(sentence) || /^(day|week|month)$/i.test(said) && !/\buntil\b/i.test(sentence)) continue;
      const span = /^other day$/i.test(said) ? "2 days" : spanOf(/^(day|week|month)$/i.test(said) ? `1 ${said}` : said); if (span) { each = true; first ??= m.index; lengths.push({ for: span, from: words }); } else lost.push({ words, why: "It gives no number, so how long is a guess" }); continue;
    }
    const span = spanOf(said); if (!span) { lost.push({ words, why: /\d|^half/i.test(said) ? "It waits whole hours, days or months" : "It gives no number, so how long is a guess" }); continue; }
    first ??= m.index; lengths.push({ for: span, from: words }); if (/\b(apart|between)\b/i.test(words) || /^\s*(each|every) time\b/i.test(text.slice(m.index + m[0].length))) each = true;
  }
  if (lengths.length > 6) for (const l of lengths.splice(6)) lost.push({ words: l.from, why: "It waits six times at most" });
  const many = /\b(?:remind|chase|nudge|write|ask|prod)\w*\b[^.\n]{0,40}?\b(twice|(?:two|three|four|five) times)\b|\b(two|three|four|five) (?:\w+ )?reminders\b/i.exec(text), times = many ? (/^twice$/i.test(many[1] ?? "") ? 2 : NUMBER[(many[1] ?? many[2])!.toLowerCase().split(" ")[0]!]) : undefined;
  return { lengths, each: each && uniq(lengths.map((l) => l.for)).length === 1, lost, sent: first !== undefined && /\b(?:i|we)(?:'ve|’ve| have| just| always| usually| often)* (?:sen[dt]|e-?mail(?:ed)?|post(?:ed)?|issued?|gave|give|hand(?:ed)?) /i.test(text.slice(0, first)), ...(times ? { times } : {}), ...(counted ? { counted } : {}) };
}

/** The waits of a follow-up, one for each time, and what had to be assumed. */
export function waitsFor(w: Waits): { for: string[]; sent: boolean; assumed?: string } {
  if (!w.lengths.length) return { for: [], sent: false };
  const said = w.lengths.map((l) => l.for), more = w.sent ? 1 : 0, long = Math.min(6, Math.max(2, said.length + (w.each ? 0 : more), (w.times ?? 0) + (w.times ? more : 0))), full = [...said]; while (full.length < long) full.push(said.at(-1)!);
  const short = long - said.length, assumed = [w.counted ? `The days in “${cut(w.counted, 50)}” are counted from the start` : "", w.each || !short ? "" : `${said.length === 1 ? "One length was said" : `${said.length} lengths were said`} for ${long} waits, so ${short === 1 ? "the last" : `the last ${short}`} is taken to be ${said.at(-1)} as well`].filter(Boolean).join(". ");
  return { for: full, sent: w.sent, ...(assumed ? { assumed } : {}) };
}
/** "7 days, then 14 days". */
export const inTurn = (l: string[]) => (new Set(l).size < 2 ? l[0] ?? "" : l.join(", then "));
/** What somebody typed for the question: one length, or several one after the other. */
export function typedWaits(v: unknown): string[] | undefined {
  const parts = String(v).trim().split(/\s*,\s*(?:and |then )*|\s+(?:and then|then|and)\s+/i).filter(Boolean).map((p) => spanOf(p.replace(/^after |later$/gi, "").trim()) ?? (/^(a )?fortnight$/i.test(p) ? "14 days" : undefined)); return parts.length && parts.length <= 6 && parts.every(Boolean) ? parts as string[] : undefined;
}
export const saidWaits = (w: Waits) => all(uniq(w.lengths.map((l) => `“${cut(l.from, 50)}”`)));
