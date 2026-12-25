// A name, a job and working instructions out of what somebody asked for. The words of the person are kept whole and come
// first; what is added are the habits that go with this kind of work.
import type { Effect } from "../catalogue/types.ts";
import { happenings } from "./clauses.ts";
import type { Reading } from "./read.ts";
import { all, cap, cut, sentences, uniq } from "./words.ts";

/** What it does, as a name for whoever does it. The first that fits wins, so the more telling come first. */
const DOES: [RegExp, string][] = [
  [/\bchas(e|es|ing)\b|\bnag\w*|\bstill (not |un)?(paid|signed|back)|\b(owes?|owed|owing|overdue) us?\b|\b(late|overdue|unpaid|not paid|hasn'?t paid|haven'?t paid)\b[^.]{0,160}\b(writ\w*|e-?mail\w*|texts?|ring|remind\w*|letters?)\b/i, "chaser"],
  [/\b(refund|return)s?\b/i, "desk"],
  [/\b(who('s| is)|find|get|sort) .{0,30}\bcover\b|\bre-?cover\w*/i, "cover"],
  [/\b(match(es|ing)?|reconcil\w*|marry up|line up)\b/i, "matcher"],
  [/\b(rout\w*|triage\w*|sort(s|ed|ing)? (them|it|the|out)|right (person|team|people|place))\b/i, "sorter"],
  [/\b(remind\w*|don'?t forget|renew\w*|runs? out|expir\w*)\b/i, "reminders"],
  [/\b(book(s|ed|ing|ings)?|appointments?|slots?|viewings?|re-?schedul\w*|rotas?|shifts?)\b/i, "booking"],
  [/\b(re-?order\w*|run(ning|s)? (low|out))\b/i, "ordering"],
  [/\b(watch\w*|alert\w*|notice\w*|spot\w*|keep an eye|goes wrong|if (it|the|a|an) .{0,30}(drops?|falls?|goes|rises?|hits?|stops?))\b/i, "watch"],
  [/\b(check(s|ed|ing)?|audit\w*|review\w*|compar\w*|make sure)\b/i, "checker"],
  [/\b(summar\w*|digest|round ?up|brief\w*|recap|minutes)\b/i, "summary"],
  [/\b(reports?|pack|figures|numbers)\b/i, "report"],
  [/\b(draft\w*|writ(e|es|ing) (?!to\b|back\b|in\b)|rewrit\w*|descriptions?|(blog|social|news|instagram|linkedin|facebook) posts?|newsletters?|proposals?|bids?)\b/i, "writer"],
  [/\b(plan(s|ned|ning)?|put .{0,20}in order|route)\b/i, "planner"],
  [/\b(answer\w*|questions?|ask(s|ing)?|tell(s|ing)? (me|them|people|you)|what('s| is) (the|my|our)|how (do|many|much))\b/i, "answers"],
  [/\b(enter\w*|type\w* (it|them)|key\w* (it|them)|log(s|ged|ging)?|record\w*|fill\w*)\b/i, "entry"],
  [/\b(sign(s|ed|ing)?|contracts?)\b/i, "signing"],
];
/** Things work is about, most telling first: a noun near the start counts for more than one near the end. */
const THINGS = "invoice bill payment refund expense receipt timesheet payslip payroll budget journal bank-statement supplier purchase-order quote contract lease agreement licence certificate insurance claim policy order parcel delivery stock return product price listing basket subscription membership donation grant gift-aid lead deal prospect customer client complaint ticket incident fault repair password account access starter leaver holiday absence sickness rota shift interview applicant candidate vacancy job-advert appointment patient prescription referral bed ward visit viewing tenant rent property meter reading boiler vehicle van fleet driver route load shipment container customs permit planning-application inspection safety drawing snag site programme meeting minutes action agenda newsletter post campaign event ticket booking room table menu recipe allergy lesson pupil parent homework marking trip exhibit loan artwork script footage call-sheet crew location sample experiment machine sensor calibration batch recipe audit risk vendor change release build bug pull-request issue alert certificate server backup report figures spreadsheet form letter email inbox call voicemail message review survey translation research paper tender bid proposal case file document photo calendar diary task project team school council charity farm harvest animal herd field crop weather energy bill meter outage leak water gauge laptop phone-number request question sponsor guest visa gown tool part drawing certificate volunteer grade exam club hall key room lead-time quotation deposit wage tax return-form audit-trail".split(" ").map((w) => w.replace(/-/g, " "));
const many = (w: string) => (/(s|x|ch|sh)$/.test(w) ? `${w}(es)?` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}(y|ies)` : `${w}s?`);
const FINDERS = uniq(THINGS).map((w) => ({ w, re: new RegExp(`\\b${many(w)}\\b`, "gi") }));

export function thingIn(text: string, not?: Set<string>): string | undefined {
  let best: { w: string; score: number } | undefined;
  for (const { w, re } of FINDERS) {
    if (not?.has(w)) continue;
    const hits = [...text.matchAll(re)];
    if (!hits.length) continue;
    const score = hits.length * 1.5 + 2 * (1 - hits[0]!.index / Math.max(1, text.length)) + (w.includes(" ") ? 1 : 0);
    if (!best || score > best.score) best = { w, score };
  }
  return best?.w;
}

/** People the work is for. They name a job only where nothing else does: "invoice chaser", not "customer chaser". */
const PEOPLE = new Set("supplier prospect customer client starter leaver applicant candidate patient tenant driver crew pupil parent guest team school council volunteer sponsor lead visitor".split(" "));
export function titleOf(text: string): string {
  const said = /\b(?:called|named|call it) ["“']?([A-Z][\w'-]*(?: [A-Z][\w'-]*){0,3})/.exec(text)?.[1];
  if (said) return said;
  // A whole desk's work: named by what sets it off, or by what comes up most, and not by one of its many duties.
  const long = text.split(/\s+/).length > 28, cause = long ? happenings(text)[0] : undefined;
  const thing = (cause && thingIn(cause.words, PEOPLE)) ?? (long ? thingIn(text, PEOPLE) : undefined) ?? thingIn(text), fit = DOES.filter(([re]) => re.test(text)), does = long && fit.length >= 4 ? "desk" : fit[0]?.[1];
  if (thing && does) return cap(thing.endsWith(does) || does === "booking" && thing === "appointment" ? thing + (does === "booking" ? " booking" : "") : `${thing} ${does}`);
  if (thing) return cap(`${thing} helper`);
  // Better a plain name than two words picked out of a sentence.
  return does ? ({ chaser: "Chaser", desk: "Returns desk", answers: "Questions desk", checker: "Checker", sorter: "Sorting desk", booking: "Booking desk", watch: "Watch", writer: "Writer", planner: "Planner" } as Record<string, string>)[does] ?? cap(does) : wishName(text) ?? "New agent";
}
/** Words a name does not end on. */
const LOOSE = /^(an?|the|and|or|but|so|of|to|in|on|at|by|for|from|with|my|our|their|your|his|her|its|this|that|which|who|if|when|is|are|was|were|be|it|i|we|they|you|as|not|just|up|out|every|each|has|have|had|can|will|says?|through|there's)$/i;
/** A name out of the wish itself, where no work and no thing in it is known: what somebody wants to know, "Who owes what", or else its first few words. */
function wishName(text: string): string | undefined {
  const asked = [...text.matchAll(/\b(?:know|knows|knowing|see|seeing|tell me|find out|finding out|work(?:s|ing)? out|remember|forget|sure|check|say|says|list|track of|idea) ((?:who|which|what|whose|how (?:many|much)) [^,.;:!?()\n\u2013\u2014]{3,60})/gi)].map((m) => m[1]!.trim()).filter((s) => s.split(/\s+/).length <= 6).at(-1);
  const words = (asked ?? jobOf(text).split(/[,.;:!?()\n\u2013\u2014\u2026]/)[0]!.replace(/^((i|we)( ha(ve|d)|'ve|\u2019ve)?( got)?( (need|want) to( know)?)?|(to know|got|if)|there('s| is| are)|please|the|an?|my|our) /i, "")).trim().replace(/ (each|every) \w+$/i, "").split(/\s+/).slice(0, asked ? 6 : 4);
  while (words.length && LOOSE.test(words.at(-1)!)) words.pop();
  const name = words.join(" "); return /[a-z]{3}/i.test(name) ? cap(cut(name, 40)) : undefined;
}

/** The first sentence or two, without "I'd like an agent that". */
export function jobOf(text: string): string {
  const parts = sentences(text);
  let job = parts[0] ?? text;
  // A first line of a few words sets a scene; the wish comes after it.
  for (let i = 1; job.length < 60 && parts[i]; i++) job = `${job} ${parts[i]}`;
  job = job.replace(/^(hi|hello|hey)[,!. ]+/i, "").replace(/^(can|could|would) (you|we|someone|somebody|it) (please )?((build|make|create|set up|give|get) (me|us)? ?)?/i, "").replace(/^(i|we)( would|'d|’d)? ?(really )?(want|need|like|love)s? (to (have|get|build|make) )?/i, "").replace(/^(an?|one|some) (ai )?(agent|assistant|bot|tool|thing|helper)s? (that|which|who|to|for)( can| will| would)? /i, "").replace(/^(something|someone|somebody|it) (that|which|who|to)( can| will| would)? /i, "").replace(/\?$/, "").trim();
  return cap(cut(job || text, 240)).replace(/([^.!…])$/, "$1.");
}

const HABITS: { when: (r: Reading, does: Set<Effect>) => boolean; says: string }[] = [
  { when: (_, d) => [...d].some((e) => e !== "read"), says: "Look before you change anything. Read the record as it is now, and work from that, never from memory." },
  { when: () => true, says: "Say only what you have read. Where something cannot be found, say so, and say where you looked." },
  { when: (r) => r.needs.has("think:match"), says: "Match on more than one thing: a number, a name, a date, an amount. Where two could be meant, show both and ask." },
  { when: (r) => r.needs.has("think:sort") || r.needs.has("think:score"), says: "Give the reason with every choice, in a few words, and put what is unclear in front of a person." },
  { when: (r) => r.needs.has("think:pull") || r.needs.has("read:scans"), says: "When you take figures or names out of a document, copy them exactly. Where one cannot be read, leave it empty and say so." },
  { when: (r) => r.needs.has("think:draft"), says: "Write as the people here write. Take earlier examples as the pattern for tone and length." },
  { when: (r) => r.needs.has("think:forecast") || r.needs.has("do:code"), says: "Do sums with the figures you read, step by step, and show what they are based on." },
  { when: (r) => r.needs.has("last:chase"), says: "Before a reminder, check that it is still needed: somebody may have answered or paid since. Be polite the first time, plainer each time after, and stop when there is an answer." },
  { when: (r) => r.needs.has("know:base"), says: "Go by the company's documents and name the one you used. Where they do not cover it, say so and do not fill the gap." },
  { when: (r) => r.needs.has("with:handover"), says: "Pass it to a person when it is upset, unusual or beyond what you may do. Tell them what was asked, what you found and what is left." },
  { when: (r) => !!r.outside, says: "People outside the company read what you send. Promise nothing that has not been agreed, and tell nobody about anybody else." },
  { when: (r) => r.needs.has("hold:private") || r.needs.has("hold:law"), says: "Use personal details only for the matter in hand, and repeat no more of them than is needed." },
  { when: (r) => r.needs.has("think:notice") || r.needs.has("last:always") || r.needs.has("start:condition"), says: "When nothing is wrong, stay quiet. When something is, say what, since when, and what could be done." },
  { when: (r) => r.languages.length > 0 || r.needs.has("with:languages"), says: "Answer in the language you were written to." },
  { when: (_, d) => d.has("send"), says: "Show what you are about to send, and to whom, before it goes." },
];

/** What the model is told. The wish in the person's own words, then how to go about it. */
export function instructionsOf(r: Reading, does: Set<Effect>, extra: string[] = []): string {
  const lines = uniq([...HABITS.filter((h) => h.when(r, does)).map((h) => h.says), ...extra]);
  return `What was asked for, word for word:\n${r.text.trim()}\n\nHow to go about it:\n${lines.map((l) => `- ${l}`).join("\n")}\n`;
}
/** "Read and send in Xero and Gmail": what an agent does, for a line in a list. */
export const doing = (effects: Effect[], names: string[]) => `${cap(all(uniq(effects).map((e) => ({ read: "read", create: "create", change: "change", delete: "delete", send: "send", money: "move money", access: "change access" })[e])))} in ${all(names)}`;
