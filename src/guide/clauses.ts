// A long wish taken apart. Somebody who asks for a whole desk's work says several things in one breath: what sets it off, who
// has to agree, what it waits for, what it goes by. Each is a part of the sentence with a place of its own in an agent, and
// whatever finds no place is named, so that nothing is lost without a word.
import { cap, cut, lead, telling, uniq } from "./words.ts";

/** A stretch of what was asked, between two stops. `at`: where it stands in the text. */
export interface Clause { words: string; at: [number, number]; /** Which sentence it belongs to. */ sentence: number }

const LEAD = "and|or|but|then|so|also|plus|because|while";
/** Verbs that begin a new thing to do after "and": "and work out which customers are owed". */
const DO = "contact|sample|level|take|have|train|appoint|rebuild|reorder|gather|sit|say|learn|clean|tidy|merge|refuse|add|agree|alert|allocate|answer|apply|arrange|ask|assign|balance|book|build|bring|call|cancel|capture|catch|change|chase|check|claim|close|collect|compare|confirm|copy|count|create|decide|deliver|do|draft|email|enter|escalate|explain|file|fill|find|fix|flag|follow|gather|get|give|go|handle|hand|help|hold|invite|invoice|issue|keep|launch|let|line|link|list|log|look|make|manage|mark|match|measure|move|notice|notify|offer|open|order|organise|organize|pass|pay|pick|plan|post|prepare|print|produce|promise|prove|publish|pull|put|raise|read|rebook|reconcile|record|refund|register|release|remind|renew|replan|reply|report|request|reschedule|review|ring|route|run|schedule|score|screen|send|serve|set|settle|share|show|sort|split|spot|start|stop|submit|substitute|suggest|summarise|summarize|tell|test|text|track|triage|turn|update|verify|wait|warn|watch|work|write";
const STOP = new RegExp(`[.!?;:\\n]+(?=\\s|$)|\\s[-–—]+\\s|,\\s*|\\s(?=(?:and|then|or|but)\\s+(?:then\\s+|also\\s+|never\\s+|only\\s+)?(?:${DO})s?\\b)`, "gi");

export function clausesOf(text: string): Clause[] {
  const out: Clause[] = []; let from = 0, sentence = 0;
  const put = (to: number) => {
    let a = from, words = text.slice(from, to);
    const head = new RegExp(`^\\s*(?:(?:${LEAD})\\s+)*`, "i").exec(words)?.[0].length ?? 0; a += head; words = words.slice(head).replace(/[\s,;:.!?]+$/, "");
    if (/[\p{L}\p{N}]/u.test(words)) out.push({ words, at: [a, a + words.length], sentence });
  };
  for (const m of text.matchAll(STOP)) {
    // "£1,500" and "Dr. Okafor" are not the end of anything.
    if (/^,$/.test(m[0]) && /\d/.test(text[m.index - 1] ?? "") && /\d/.test(text[m.index + 1] ?? "")) continue;
    if (/^\./.test(m[0]) && /\b(mr|mrs|ms|dr|st|no|vs|etc|e\.g|i\.e|approx|ltd|inc|co)$/i.test(text.slice(0, m.index))) continue;
    put(m.index); from = m.index + m[0].length; if (/[.!?;\n]/.test(m[0])) sentence++;
  }
  put(text.length); return out;
}
/** Where words stand in a text, every time they do. */
export function spots(text: string, words: string | RegExp): [number, number][] {
  if (typeof words !== "string") return [...text.matchAll(new RegExp(words.source, words.flags.includes("g") ? words.flags : words.flags + "g"))].filter((m) => m[0]).map((m) => [m.index, m.index + m[0].length]);
  const all: [number, number][] = [], low = text.toLowerCase(), w = words.trim().toLowerCase(); if (!w) return all;
  for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + w.length)) if (!/[\p{L}\p{N}]/u.test(low[i - 1] ?? "") && !/[\p{L}\p{N}]/u.test(low[i + w.length] ?? "")) all.push([i, i + w.length]);
  return all;
}

// ---- things that happen
export interface Happening { words: string; at: [number, number]; /** "a P1 ticket", "Fresh orders". */ thing: string; /** created, changed, paid, signed, cancelled, failed, late… */ did: string }

const SETS = /^(?:so |and )?(?:(?:when|if)ever|when|as soon as|each time|every time|any ?time|the (?:moment|minute|second)|once|if|after)\b\s*/i;
const DID: [RegExp, string][] = [
  [/\b(sign(s|ed)|countersign\w*)\b/i, "signed"], [/\b(pays?|paid|settles?|payments? (lands?|arrives?|comes? in))\b/i, "paid"], [/\b(cancels?|cancelled|canceled|pulls? out|drops? out)\b/i, "cancelled"],
  [/\b(fails?|failed|breaks?|broke|down|bounces?|goes wrong|falls? over|stops? working)\b/i, "failed"], [/\b(approves?|approved|agreed?)\b/i, "approved"], [/\b(closes?|closed|resolved?|finish(es|ed)?|completes?d?|ends?)\b/i, "closed"],
  [/\b(expires?|lapses?|runs? out|due|overdue|late)\b/i, "due"], [/\b(changes?|changed|updates?d?|moves?d?|edits?|edited)\b/i, "updated"], [/\b(leaves?|left|resigns?|hands? in)\b/i, "left"],
  [/\b(comes?|arrives?|lands?|gets?|raises?d?|opens?|joins?|starts?|books?|orders?|submits?|sends?|reports?|fires?|goes off|turns? up|appears?|creates?d?|added|adds?|signs? up|applies|asks?|rings?|says?|e-?mails?|writes?|messages?|texts?|complains?|tells?|hits?|new|makes?|places?|is|are|drops?|logs?)\b/i, "created"],
];
/** Whether words tell of something that happens, and not of a condition within the work: "when it is over", "if you are unsure". */
const ABOUT_ITSELF = /^(?:it|they|that|this|you|we|i|he|she|there|nobody|no one|nothing|everything|all|done|finished|ready|in doubt|unsure|possible|needed|asked|i'm|it's|they're|you're|we're)\b/i;

/** Each thing that sets work off, out of "when a ticket comes in to X or Y raises an alert". */
export function happenings(text: string, clauses = clausesOf(text)): Happening[] {
  const out: Happening[] = [];
  const put = (words: string, at: [number, number], firm: boolean, what?: string) => {
    const said = words.replace(SETS, "").trim(); if (!said || telling(said).length < 2 && !/\b(sale|order|ticket|alert|call)s?\b/i.test(said)) return;
    if (ABOUT_ITSELF.test(said) && !(firm && /^(we|i|they) (get|receive|have|are sent)\b/i.test(said))) return;
    if (/\b(hasn'?t|haven'?t|has not|have not|doesn'?t|don'?t|didn'?t|not|never|nobody|no one)\b/i.test(said)) return;
    const did = DID.find(([re]) => re.test(said)); if (!did) return;
    const verb = did[0].exec(said)!; const thing = what || (verb.index > 2 ? said.slice(0, verb.index) : said.slice(verb.index + verb[0].length)).replace(/\b(has|have|is|are|gets?|been|just|a)\b\s*$/i, "").trim() || said;
    out.push({ words: cut(words, 140), at, thing, did: did[1] });
  };
  clauses.forEach((c, i) => {
    const m = SETS.exec(c.words), opens = i === 0 || clauses[i - 1]!.sentence !== c.sentence;
    // "if" opens the wish, or stands beside another cause. Within the work it is a branch.
    if (m && (/^(so |and )?if\b/i.test(m[0]) ? opens : !/^(once|after)\b/i.test(m[0]) || opens)) {
      let from = 0; const parts = c.words.split(/\s+or\s+(?=(?:an?|the|our|new|somebody|someone|[A-Z][\w-]+)\s)/);
      for (const p of parts) { const a = c.words.indexOf(p, from); from = a + p.length; put(p, [c.at[0] + a, c.at[0] + from], !/^if\b/i.test(m[0])); }
      const next = clauses[i + 1]; // "or", after a comma or before a verb, goes on with the cause.
      if (next && next.sentence === c.sentence && /\bor\s+$/i.test(text.slice(c.at[1], next.at[0]))) put(next.words, next.at, true);
      return;
    }
    const comes = /\b((?:new |an? )?[\w'-]+(?: [\w'-]+){0,3}?) (come|comes|coming|arrive|arrives|land|lands) (in|by|through|via|from|on|into|to|as)\b/i.exec(c.words);
    if (comes && !/\b(half|some|many|most|few|all|they|it|nobody)$/i.test(comes[1]!) && !/\b(until|before|unless)\b/i.test(c.words.slice(0, comes.index))) put(c.words, c.at, true, comes[1]!.trim());
  });
  return uniq(out, (x) => x.words);
}

// ---- who has to agree
export interface Approval { who: string; what: string; words: string; at: [number, number] }
const ROLE = "manager|director|head(?: ?teacher| of [\\w ]{3,18})?|governors?|doctor|consultant|clinician|nurse|matron|pharmacist|solicitor|lawyer|counsel|board|trustees?|owner|partner|finance|legal|quality|editor|committee|boss|supervisor|surveyor|engineer|vet|accountant|controller|officer|lead|chair(?:man|woman|person)?|council(?:lors?)?|secretary|treasurer|bursar|principal|registrar|architect|producer|judge|auditor|underwriter|planner|foreman|steward|coordinator|captain|chef|client|customer|parents?|landlord|person|human|somebody|someone|two (?:people|directors|partners|councillors|signatures|of us)|both of us";
const WHO = `(?:(?:the|our|my|their|a|an|its|his|her|then|and|whole) )*(?:[\\w'-]+ ){0,2}?(?:${ROLE})(?: (?:${ROLE})\\b)?|\\bI|\\bme|\\bwe|[A-Z][a-z]+(?: [A-Z][a-z]+)?`;
const YES = "approv(?:es?|al|ed|ing)|sign(?:s|ed|ing)?(?: it| them| this)? ?off|sign(?:s|ed)? (?:it|them|this)|say(?:s)? (?:yes|so|ok)|agree(?:s|d)? (?:to|it|the|them)?|okays?|authori[sz]es?|decides?|rules? on|has the (?:last|final) (?:say|word)|clears? (?:it|them)";
const YESES: RegExp[] = [
  new RegExp(`(?<who>${WHO}) (?:must |has to |have to |needs? to |should |will |can |always |then |to )*(?:${YES})\\b(?<what>[^.;]*)`, "g"),
  new RegExp(`(?<what>[^.;,]*?)\\b(?:needs?|requires?|wants?|with|gets?|without|until|after|waits? for) (?<who>${WHO})(?:'s|s')? ?(?:approval|sign-?off|signature|yes|ok|say-so|agreement|permission|to (?:approve|sign|agree|say yes|decide))\\b`, "g"),
  new RegExp(`(?<what>[^.;,]*?\\b(?:over|above|more than) (?:£|\\$|€)?[\\d,.]+k?[^.;,]*?)\\bneeds? (?<who>${WHO})\\b`, "g"),
  new RegExp(`(?<what>[^.;]*?)\\bapproved by (?<who>${WHO})\\b`, "g"),
  new RegExp(`(?<who>${WHO})(?:'s|s') (?:yes|ok|okay|approval|sign-?off|signature|say-so|agreement|permission)\\b(?<what>)`, "g"),
  /(?<what>[^.;,]*?)\b(?:run|runs|check|checks) (?:it|them|this|that|everything) (?:past|by|with) (?<who>[\w' -]{2,30}?)(?= first| before|[.,;]|$)/g,
  /\b(?:let|show|ask) (?<who>me)\b(?: see| check| look| first| before| approve| read)+(?<what>[^.;,]*)/g,
];
/** A long text in pieces that end where a sentence does, or a line, or else a word: these patterns take far longer the longer the text. */
function* pieces(text: string, most = 1200): Generator<[at: number, piece: string]> {
  for (let at = 0; at < text.length; ) { const w = text.slice(at, at + most), end = w.length < most ? w.length : Math.max(w.lastIndexOf(". "), w.lastIndexOf("\n")) + 1 || w.lastIndexOf(" ") + 1 || most; yield [at, w.slice(0, end)]; at += end; }
}
export function approvalsIn(text: string): Approval[] {
  const out: Approval[] = [], parts = [...pieces(text)];
  for (const re of YESES) for (const [from, part] of parts) for (const m of part.matchAll(re)) {
    const g = m.groups as { who: string; what?: string }, who = g.who.trim().replace(/^(?:(?:and|then|with|by|from|until|the|our|my|its|their|his|her|whole|an?) )+/i, ""), words = m[0].trim();
    // "I decide to", "we agree the rate": something people do between themselves is no gate.
    if (/^(i|we)$/i.test(who) && !/\b(approv|sign|say (yes|so)|ok)/i.test(words) || /^(it|they|who|that|this|nobody|if|when|and|but|the|then)$/i.test(who) || out.some((o) => o.at[0] < from + m.index + m[0].length && from + m.index < o.at[1])) continue;
    out.push({ who: /^(i|me|we)$/i.test(who) ? "you" : who, what: (g.what ?? "").trim().replace(/^(the|for|on|that|it|them|first|before)\b\s*/i, "").replace(/\s+(and|or|but)$/i, ""), words: cut(words, 120), at: [from + m.index, from + m.index + m[0].length] });
  }
  return uniq(out, (x) => x.who.toLowerCase()).slice(0, 6);
}

// ---- what it goes by
/** Papers that say how the work is done, by the name they were given: "the franchisor's rule book". */
const PAPER = /\b((?:[\w'’-]+ ){0,2}?)(rule ?books?|hand ?books?|manuals?|polic(?:y|ies)|procedures?|protocols?|guidelines?|guidance|playbooks?|run ?books?|standing orders|standards?|specs?|specifications?|brand (?:kit|book|guide|rules)|style guides?|codes? of practice|price (?:lists?|books?)|rate cards?|terms(?: and conditions)?|contracts?|leases?|agreements?|licen[cs]es?|planning conditions|covenants?|regulations?|checklists?|templates?|faqs?|criteria|formular(?:y|ies)|recipes?|the rules)\b/gi;
const SAYS_HOW = /\b(under|per|by|against|says?|said|within|meets?|follow\w*|according|allow\w*|breach\w*|rules?|must|check\w*|compar\w*|owed|what|terms|response times?|different(ly)?|own|each|every|keep(ing)? to|percentages?|conditions|limits?|version|current)\b/i;
export function papersIn(text: string, clauses = clausesOf(text)): { name: string; words: string; at: [number, number] }[] {
  const out: { name: string; words: string; at: [number, number] }[] = [];
  for (const c of clauses) for (const m of c.words.matchAll(PAPER)) {
    // A contract to be signed is work. One that says what is owed is something to go by.
    const thing = m[2]!.toLowerCase(), paper = /^(contract|lease|agreement|licen|template|checklist)/.test(thing);
    if (paper && !SAYS_HOW.test(c.words.replace(m[0], ""))) continue;
    const near = m[1]!.trim().split(/\s+/).filter((w) => /^[\p{L}-]{3,}$/u.test(w) && !/^(the|and|our|their|its|your|his|her|under|per|against|with|from|each|every|every|own|for|all|any|out|into|has|have|had|get|gets|keep|check|read|pull|pulls|follow|which|what|that|this|than|own|new|right|says?|said|both|only|about|write|make|made|use|uses|using|different|within|across|until|before|after|always|never|must|then|sign|signs|send|sort|sorts|on|of|to|in|is|by|when|who|a)$/i.test(w)).slice(-1);
    const name = [...near, thing].join(" ").replace(/^the /, ""); if (!out.some((o) => o.name.endsWith(thing.replace(/s$/, "")) || o.name.replace(/s$/, "").endsWith(thing.replace(/s$/, "")))) out.push({ name, words: cut(c.words, 90), at: [c.at[0] + m.index, c.at[0] + m.index + m[0].length] });
  }
  return out.slice(0, 5);
}

// ---- the work, in the order it was told
export interface Told_ { is: "do" | "ask" | "wait" | "again"; says: string; words: string; at: [number, number]; /** ask: who. */ who?: string; /** wait, again: "2 days", "30 minutes". */ long?: string }
const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fourteen: 14, twenty: 20, thirty: 30, half: 0.5 };
export function howLong(text: string): string | undefined {
  if (/\bevery half (an )?hour|half[- ]hourly\b/i.test(text)) return "30 minutes"; if (/\bhourly\b/i.test(text)) return "1 hour"; if (/\bfortnight(ly)?\b/i.test(text)) return "14 days";
  const m = /\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen|twenty|thirty)[- ](working days?|minutes?|mins?|hours?|days?|weeks?|months?)\b/i.exec(text) ?? /\bevery()? (minute|hour|day|week|month)\b/i.exec(text); if (!m) return undefined;
  const n = m[1] ? Number(m[1]) || NUMBERS[m[1].toLowerCase()]! : 1, unit = m[2]!.toLowerCase().replace(/^min(ute)?s?$/, "minute").replace(/s$/, ""); return `${n} ${unit}${n === 1 ? "" : "s"}`;
}
export const DEED = new RegExp(`^(?:please |to |first |i (?:want|need) (?:it|you|this|to)(?: to)? |it (?:should|must|has to|needs to) |we (?:have|need) to |also |always |just )*(${DO})(?:s|es|d|ed|ing)?\\b`, "i");
const INSIDE = new RegExp(`\\b(?:i|we) (?:want|need|have) (?:it |you |this |someone |somebody |something )?(?:\\w+ ){0,3}?(?:who |that |to )(?:then |always |also )?(${DO})(?:s|es)?\\b|\\b(?:should|must|has to|have to|needs to) (?:always |then |also )?(${DO})\\b`, "i");

const GOES = /^(?:please |only )*(send|e-?mail|post|publish|pay|refund|submit|release|file|book|order|issue|transfer|delete|remove|cancel|update|change|create|raise|close|reply|write)\b/i;
/** What is to be done, one after the other. The causes and the bans are told elsewhere. */
export function stepsIn(text: string, clauses: Clause[], seen: { causes: Happening[]; approvals: Approval[] }): Told_[] {
  const out: Told_[] = [], over = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
  for (const c of clauses) {
    if (seen.causes.some((h) => h.at[0] === c.at[0] || over(h.at, c.at) && h.at[1] - h.at[0] > (c.at[1] - c.at[0]) * 0.6)) continue;
    const yes = seen.approvals.find((a) => over(a.at, c.at)); if (yes) { if (!out.some((s) => s.is === "ask" && s.who === yes.who)) out.push({ is: "ask", who: yes.who, says: `${cap(yes.who)} ${yes.who === "you" ? "say" : "says"} yes first${yes.what ? `: ${cut(yes.what, 70)}` : ""}`, words: yes.words, at: c.at });
      // "Send it once I say yes": what the yes is to is a step as well, after it.
      const deed = c.words.replace(/^(?:and |then )+/i, ""), bare = deed.replace(/\s*,?\s*\b(?:once|when|if|after|as soon as|unless|only)\b.*$/i, ""); if (GOES.test(bare)) out.push({ is: "do", says: cap(cut(bare, 90)), words: bare, at: c.at });
      continue; }
    if (/\b(never|nothing|nobody|no one|don'?t|do not|not to|must not|mustn'?t|can'?t|without)\b/i.test(c.words)) continue;
    const long = howLong(c.words);
    if (/^(?:then |it )?waits?\b|\bafter (?:\d+|a|two|three|four|five|six|seven|ten) (?:working )?(?:minutes?|hours?|days?|weeks?|months?)\b/i.test(c.words) && long) { out.push({ is: "wait", long, says: `Wait ${long}`, words: c.words, at: c.at }); if (/^(?:then |it )?waits?\b/i.test(c.words)) continue; }
    const does = DEED.test(c.words) || INSIDE.test(c.words); if (!does || telling(c.words).length < 2 && !/^(?:then |and )?(?:write to|e-?mail|text|ring|call|tell|pay|refund|remind|chase|message|reply to|answer) (?:them|him|her|each|everyone|everybody)\b/i.test(c.words)) continue;
    const says = cap(cut(lead(c.words.replace(/^(please |also |just |to |(i|we) (want|need|have|got|'ve got) (?:it|you|this|someone|somebody|something|an? \w+)(?: on it| there| here)? (?:who|that|to)( will| can| then)? |i (want|need) (it|you|this|to)( to)? |it (should|must|has to|needs to) |we (have|need) to )+/i, "")), 90));
    if (/\buntil\b/i.test(c.words) && long || seen.causes.length && /\bevery (?:half (?:an )?|\d+ |few )?(?:hours?|minutes?)\b|\b(?:half-)?hourly\b/i.test(c.words) || /\b(every|each) (half |\d+ )?(hours?|minutes?|day|week|month)\b.*\buntil\b/i.test(c.words)) out.push({ is: "again", long: long ?? "1 day", says, words: c.words, at: c.at }); else out.push({ is: "do", says, words: c.words, at: c.at });
  }
  return inOrder(out, seen.approvals);
}
/** Kinds of deed that a yes and a step can both speak of, each in words of its own: "write to them" and "the letters". */
const DEEDS = [/\b(writ\w+|send\w*|sent|letters?|e-?mails?|messages?|texts?|posts?|replies|reply|answers?|notif\w+|remind\w*|chase\w*|notices?|goes out|go out|gets? out|wording|tell)\b/i, /\b(pay\w*|paid|refund\w*|money|transfers?|credit(ed|s)?|spend\w*|charg\w+)\b/i, /\b(delet\w+|remov\w+|clos\w+|cancel\w*)\b/i, /\b(chang\w+|updat\w+|amend\w*|edit\w*)\b/i, /\b(publish\w*|post(s|ed|ing)?|goes live|releas\w+)\b/i, /\b(orders?|ordering|buy\w*|purchas\w+)\b/i, /\b(book\w*)\b/i];
/** Whether a yes is for this step, by the kind of deed or by a word they share. */
export const isFor = (yes: string, step: string) => DEEDS.some((d) => d.test(yes) && d.test(step)) || telling(yes).some((w) => w.length > 4 && !/^(before|first|approv|signs?$|agree|every|after)/.test(w) && telling(step).includes(w));
/**
 * A yes stands before what it is a yes to, however it was told: "Write to each of them. If it is over 2,000, ask me first." What it
 * is for is the first step it speaks of that others would see; where it speaks of none, the next such step, and with none after it all of them.
 */
export function inOrder(told: Told_[], approvals: Approval[] = []): Told_[] {
  const out = [...told];
  for (const yes of told.filter((x) => x.is === "ask")) {
    const from = out.indexOf(yes), words = `${yes.words} ${approvals.find((a) => a.who === yes.who)?.what ?? ""}`, first = out.findIndex((s) => leaves(s) && isFor(words, s.words)), to = first >= 0 ? first : out.slice(from + 1).some(leaves) ? from : out.findIndex(leaves);
    if (to >= 0 && to < from) { out.splice(from, 1); out.splice(to, 0, yes); }
  }
  return out;
}
/** Whether a step puts something where others see it or changes what is kept, and so could need a yes. A draft does not, and "the order" is a thing. */
export const leaves = (s: Pick<Told_, "is" | "words">) => (s.is === "do" || s.is === "again") && /(?<!\b(?:the|an?|our|my|your|their|his|her|its|each|every|any|this|that|last|next|new|old|which|what|by|of) )\b(write|send|e-?mail|text|pay|refund|post|publish|reply|answer|respond|tell|let|notify|remind|chase|update|change|delete|remove|close|create|open|raise|file|book|order|cancel|transfer|move|ring|call|message|charge|issue|approve|sign|submit|release)(s|es)?\b/i.test(s.words) && !/\b(drafts?|prepare|propose|suggest|(tell|send|e-?mail|text|message|ring|call|let|remind) (me|us))\b/i.test(s.words);
