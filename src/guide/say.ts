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
  [/\b((?<!\b(a|the|this|that|each|every|which|one|rule|note) )books?|book(ed|ing|ings)|appointments?|slots?|viewings?|re-?schedul\w*|rotas?|shifts?)\b/i, "booking"],
  [/\b(re-?order\w*|run(ning|s)? (low|out))\b/i, "ordering"],
  [/\b(watch\w*|alert\w*|notice\w*|spot(s|ting)? (when|if|any|what|where|who)|keep an eye|goes wrong|if (it|the|a|an) .{0,30}(drops?|falls?|goes|rises?|hits?|stops?))\b/i, "watch"],
  [/\b(check(s|ed|ing)?|audit\w*|review\w*|compar\w*|make sure)\b/i, "checker"],
  [/\b(summar\w*|digest|round ?up|brief\w*|recap|minutes)\b/i, "summary"],
  [/\b(reports?|pack|figures|numbers)\b/i, "report"],
  [/\b(draft\w*|writ(e|es|ing) (?!to\b|back\b|in\b)|rewrit\w*|descriptions?|(blog|social|news|instagram|linkedin|facebook) posts?|newsletters?|proposals?|bids?)\b/i, "writer"],
  [/\b(plan(s|ned|ning)?|put .{0,20}in order|route)\b/i, "planner"],
  [/\b(answer\w*|questions?|ask(s|ing)?|tell(s|ing)? (me|them|people|you)|what('s| is) (the|my|our)|how (do|many|much))\b/i, "answers"],
  [/\b(enter\w*|type\w* (it|them)|key\w* (it|them)|log(s|ged|ging)?|record\w*|fill\w*)\b/i, "entry"],
  [/\b(sign(s|ing)?|get(s|ting)? .{0,30}signed)\b(?! (in|up|off|on)\b)/i, "signing"],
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
/** `within`: the platform it works in, for a wish that names nothing else. */
export function titleOf(text: string, within?: string): string {
  const said = /\b(?:called|named|call it) ["“']?([A-Z][\w'-]*(?: [A-Z][\w'-]*){0,3})/.exec(text)?.[1];
  if (said) return said;
  // A whole desk's work: named by what sets it off, or by what comes up most, and not by one of its many duties.
  const long = text.split(/\s+/).length > 28, cause = long ? happenings(text)[0] : undefined;
  const thing = (cause && thingIn(cause.words, PEOPLE)) ?? (long ? thingIn(text, PEOPLE) : undefined) ?? thingIn(text), fit = DOES.filter(([re]) => re.test(text)), does = long && fit.length >= 4 ? "desk" : fit[0]?.[1];
  if (thing && does) return cap(does === "booking" && /booking$/.test(thing) ? "bookings" : thing === "order" && does === "ordering" ? "ordering" : thing.endsWith(does) ? thing : `${thing} ${does}`);
  if (thing) return cap(`${thing} helper`);
  const other = subjectIn(text); if (does) return other ? cap(`${other} ${does}`) : ({ chaser: "Chaser", desk: "Returns desk", answers: "Questions desk", checker: "Checker", sorter: "Sorting desk", booking: "Booking desk", watch: "Watch", writer: "Writer", planner: "Planner" } as Record<string, string>)[does] ?? cap(does);
  return askedIn(text) ?? doneIn(text) ?? (other ? cap(`${other} helper`) : within ? `${within} helper` : "New agent");
}
/** Words a name neither ends on nor is about. */
const LOOSE = /^(an?|the|and|or|but|so|of|to|in|on|at|by|for|from|with|my|our|their|your|his|her|its|this|that|these|those|which|who|what|if|when|is|are|was|were|be|it|i|we|they|you|he|she|me|us|him|them|as|not|just|up|out|every|each|has|have|had|can|will|says?|through|there's|actually|really|below|before|after|ahead|away|back|again|early|later|ago|once|glance|any|some|all|both|more|most|same|other|others|else|own|usual|new|old|first|second|third|fourth|fifth|last|next|right|wrong|good|bad|whole|only|one|two|three|four|five|six|seven|eight|nine|ten|half|lot|bit|time|times|day|days|week|weeks|month|months|year|years|morning|evening|night|today|tomorrow|spring|summer|autumn|winter|hour|minute|thing|things|something|anything|nothing|everything|someone|somebody|anyone|anybody|everyone|everybody|nobody|people|person|man|men|woman|women|way|end|start|rest|kind|sort|point|stuff|place|places|problem|reason|(mon|tues|wednes|thurs|fri|satur|sun)days?|january|february|march|april|may|june|july|august|september|october|november|december|christmas|easter|\d.*)$/i;
const ENDS = String.raw`[^,.;:!?()\n\u2013\u2014\u2026]`;
/** What somebody wants to know, whole, as they put it: "Who owes what". One that points at something said before, "who uses it", names nothing. */
function askedIn(text: string): string | undefined {
  const all_ = [...text.matchAll(new RegExp(String.raw`(?:\b(?:know|knows|knowing|see|seeing|tell me|find out|finding out|work(?:s|ing)? out|remember|forget|sure|check|say|says|list|track of|idea)|^) ?((?:who|which|what|whose|how (?:many|much))(?:'s|\u2019s)? ${ENDS}{3,60})`, "gi"))].map((m) => m[1]!.trim().replace(/ (each|every) \w+$/i, ""));
  const name = all_.filter((s) => { const w = s.split(/\s+/); return w.length <= 5 && w.length > 1 && !/^(which|what) is\b/i.test(s) && !/\b(it|them|him|her|that|this|there|here|of|to|for|with|in|on|a|the|my|our)$/i.test(s); }).at(-1); return name && cap(cut(name, 40));
}
/** The thing done, where somebody says that they do it or that it should: "Move floors", "Read last night's errors". */
function doneIn(text: string): string | undefined {
  for (const m of text.matchAll(new RegExp(String.raw`(?:^|[.!?;:,\n] *|\b(?:and|then|to|please|i|we|you|it should|can you) )(gather|move|read|collect|pay for|count|swap|publish|translate|post|sell|rent|hire|share|clean|test|measure|price|pack|print|scan|label|archive|back up|copy|merge|close|open|shut|register|track|tidy|list|group|hand over|onboard|train|allocate|assign|collate|compile|file|update|calculate|convert|write down|look up|put together) ((?:${ENDS})+)`, "gi"))) {
    const words: string[] = []; for (const w of m[2]!.trim().split(/\s+/)) { if (words.length === 3 || /^(in|on|at|to|for|from|with|by|into|of|and|or|but|so|if|when|that|who|which|what|where|why|how|before|after|because|as|until|than|is|are|was|were|has|have|had|it|them|him|her|me|us|i|we|they|you|he|she|per|through|without|off|up|out|down|away|there|here|over)$/i.test(w)) break; words.push(w); }
    while (words.length && /^(an?|the|my|our|their|your|his|its|this|these|those|all|any|some|every|each)$/i.test(words[0]!)) words.shift();
    if (words.length && !LOOSE.test(words.at(-1)!.replace(/['\u2019]s?$/, "")) && !/ly$/.test(words.at(-1)!)) return cap(cut(`${m[1]!.toLowerCase()} ${words.join(" ")}`, 40));
  }
  return undefined;
}
/** Words that follow "the" and say what kind, not what: "the usual", "a red one". */
const KIND = /(ous|ful|ive|able|ible|ish|less|ical|ial|ual|ing|ed|est|ly)$|^(big|small|little|long|short|late|early|busy|free|quick|slow|local|main|full|empty|red|green|blue|black|white|wild|hot|cold|real|true|different|single|double|general|current|final|proper|certain|few|many|much|several|such|very|too|own|senior|junior|public|private|young|poor|rich|safe|clear|plain|simple|hard|easy|high|low|national|international)$/i;
/** Further things work is about. They name it only where none of THINGS is in the wish, since most of them come up in passing. */
const ALSO = "trustee funder franchisee member branch contractor trademark copyright appraisal renewal changeover class trip move update bot comment evidence deduction rollover balance deposit saving warranty voucher animal cow calf herd crop harvest field fridge till wifi network server laptop software database backup changelog release bug error log export spreadsheet record register form letter document file folder note photo video recording transcript transcription survey review application question message email call visitor teacher librarian solicitor installer developer panel search shortlist history painting copy translation protocol method experiment sample result scanner finding vulnerability rule condition advert threshold tender haulier picker box carton pallet yard gate slot floor building wall branch shop site film song episode podcast".split(" ");
const OTHERS = ALSO.map((w) => ({ w, re: new RegExp(`\\b${many(w)}\\b`, "gi") }));
/** After a noun comes a stop, or one of these. After "the front" comes "desk", so "front" is none. */
const PAST = String.raw`(?=\s*$|\s*[,.;:!?()\n\u2013\u2014\u2026]|\s+-\s|\s+(?:is|are|was|were|has|have|had|hasn['\u2019]t|isn['\u2019]t|can|could|will|would|should|must|does|do|and|or|but|so|if|when|that|which|who|where|because|as|until|than|then|to|in|on|at|by|for|from|with|without|into|over|under|before|after|about|against|through|per|i|we|they|he|she|it|you)\b)`;
const FAMILY = /^(aider|lad|lass|dad|mum|mom|gran|brother|sister|wife|husband|son|daughter|kid|family|friend|boss|name|number|case|part|side|area|idea|job|work|team|company|business|firm|office|desk|board|country|world|list|figure|option|chance|trouble|mess|book|answer|question|call|email|message|line|page|front|back|top|bottom|middle)$/;
function subjectIn(text: string): string | undefined {
  const known = OTHERS.flatMap(({ w, re }) => { const hits = [...text.matchAll(re)]; return hits.length ? [{ w, score: hits.length * 1.5 + 2 * (1 - hits[0]!.index / Math.max(1, text.length)) }] : []; }).sort((a, b) => b.score - a.score)[0]?.w; if (known) return known;
  const found = new Map<string, number>();
  for (const m of text.matchAll(new RegExp(String.raw`\b(?:the|an?|my|our|each|every|these|those) (?:[A-Za-z-]+ )?([A-Za-z-]{3,})(?:['\u2019]s)?${PAST}`, "gi"))) {
    const w = m[1]!.toLowerCase(), one = w.replace(/([^aeiou])ies$/, "$1y").replace(/(ch|sh|x|ss)es$/, "$1").replace(/([^su'i])s$/, "$1"); if (LOOSE.test(w) || LOOSE.test(one) || KIND.test(w) || FAMILY.test(one)) continue; found.set(one, (found.get(one) ?? 0) + 1);
  }
  return [...found].sort((a, b) => b[1] - a[1])[0]?.[0] ?? /^([a-z]{3,}ing) (?!is|was|are)/i.exec(text)?.[1]?.toLowerCase();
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
