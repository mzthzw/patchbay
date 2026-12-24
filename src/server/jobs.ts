// Jobs to start from. For a sentence, only those really near it: rare words count for more than common ones, a platform
// named in both counts for more than a word, and a job that shares little is left out, even if that leaves none.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { JobRow, Jobs } from "./api.ts";

const ASKS = fileURLToPath(new URL("../../trials/asks/", import.meta.url));
interface Kept { j: JobRow; words: Set<string>; /** What it is about, as its id says. */ about: Set<string> }
interface Told { id: string; area: string; ask: string; who: string; size: string; platforms: { id: string }[] }
let asks: Kept[] | undefined, rare = new Map<string, number>();

const SMALL = new Set("the and for with when are our you them they their from that this not any all each every out has have had was were will would can could should into onto over then than but who what which where there here only just want need needs like dont don get got make made one two some it's its i'd i'm she her his him your yours about after before more most very also same thing things person people find check read look list send tell put keep work open add book create save update save email ask let ring call answer write daily weekly monthly every each morning evening night day days week weeks month months year monday tuesday wednesday thursday friday saturday sunday time times new next last back team sheet file files list way thing when always never them someone somebody".split(" "));
/** Words that mean the same in this kind of work. */
const SAME: Record<string, string> = { bill: "invoice", bills: "invoice", unpaid: "late", overdue: "late", chase: "remind", nudge: "remind", reminder: "remind", client: "customer", guest: "customer", supplier: "vendor", appointment: "booking", reservation: "booking", rota: "shift", roster: "shift", joiner: "starter", hire: "starter", mail: "email", inbox: "email", quote: "estimate", stock: "inventory", ticket: "ticket", pay: "paid", paying: "paid", payment: "paid" };
export const stem = (w: string) => { const s = SAME[w] ?? w; const cut = s.replace(/(ings?|ies|ied|ers?|es|s|ed|e)$/, ""); const t = cut.length > 2 ? cut : s; return SAME[t] ?? t; };
export const stems = (s: string) => new Set(s.toLowerCase().replaceAll("\u2019", "'").split(/[^a-z0-9']+/).filter((w) => w.length > 2 && !SMALL.has(w)).map(stem));

function all(): Kept[] {
  if (asks) return asks; const read = readdirSync(ASKS).filter((f) => f.endsWith(".json")).flatMap((f) => { const d = JSON.parse(readFileSync(join(ASKS, f), "utf8")) as Told[] | { asks?: Told[] }; return Array.isArray(d) ? d : d.asks ?? []; });
  const got: Kept[] = read.map((a) => ({ j: { id: a.id, area: a.area, ask: a.ask, who: a.who, platforms: a.platforms.map((p) => p.id), size: a.size as JobRow["size"] }, words: stems(`${a.ask} ${a.id.split("/")[1]!.replaceAll("-", " ")}`), about: stems(a.id.split("/")[1]!.replaceAll("-", " ")) })); const n = new Map<string, number>(); for (const a of got) for (const w of a.words) n.set(w, (n.get(w) ?? 0) + 1);
  rare = new Map([...n].map(([w, k]) => [w, Math.log(got.length / k)])); return (asks = got);
}
/** What a person new to this sees first: everyday work from many kinds of place. */
const FIRST = "very-small-firms/freelance-invoices customer-service/members-only-tickets very-small-firms/new-starter shops-and-ecommerce/oversell-watch people/cant-make-it software-teams/standup sales/quote-nudge recruiting/interview-times marketing/local-reviews finance/timesheet-emails property/certificate-renewals logistics-and-ports/freight-invoice-check it-and-security/renewal-dates manufacturing/shortage-chase science-and-labs/instrument-booking legal/board-minutes".split(" ");
/** Work that belongs in the library and not at the top of it. */
const HARD = /\b(died|dead|death|dying|funeral|bereave\w*|suicid\w*|abus\w*|cancer|hospital|ambulance|assault\w*|violen\w*|refuge|hospice|killed|stillb\w*|overdose|self.harm|tears|scam\w*|safeguard\w*|evict\w*|homeless\w*|prison|flood\w*|fire|injur\w*|attack\w*)\b/i;
/** One from each area in turn, so that no kind of work fills the page. */
function mixed(list: JobRow[]): JobRow[] { const by = new Map<string, JobRow[]>(); for (const j of list) by.set(j.area, [...by.get(j.area) ?? [], j]); const out: JobRow[] = []; for (let i = 0; out.length < list.length; i++) for (const some of by.values()) if (some[i]) out.push(some[i]!); return out; }
export function shelf(): JobRow[] { const list = all().map((a) => a.j), first = FIRST.flatMap((id) => list.find((j) => j.id === id) ?? []), rest = list.filter((j) => !first.includes(j)); return [...first, ...mixed(rest.filter((j) => !HARD.test(j.ask))), ...mixed(rest.filter((j) => HARD.test(j.ask)))]; }

/** How near a job is to a sentence, 0 to about 1.5: the share of what the sentence is about that the job is about too. */
export function near(words: Set<string>, platforms: string[], a: Kept): number {
  let whole = 0, both = 0, n = 0; for (const w of words) { const r = Math.min(4.5, rare.get(w) ?? 3); whole += r; if (a.words.has(w)) { both += r * (a.about.has(w) ? 1.6 : 1); n++; } }
  const same = platforms.filter((p) => a.j.platforms.includes(p)).length; if (n < 2 && !(n && [...words].some((w) => a.about.has(w))) && !(n && same)) return 0; return both / Math.max(whole, 7) + (platforms.length ? .25 * same / platforms.length : 0) - Math.min(.1, a.j.ask.length / 4000);
}
/** Under this it is another kind of work. The best also sets the bar: what is little more than half as near is left out. */
export const NEAR = .5;
export function like(sentence: string, platforms: string[], limit = 6): JobRow[] { const words = stems(sentence); if (!words.size) return []; const got = all().map((a) => ({ j: a.j, n: near(words, platforms, a) })).sort((a, b) => b.n - a.n), bar = Math.max(NEAR, (got[0]?.n ?? 0) * .62); return got.filter((x) => x.n >= bar).slice(0, limit).map((x) => x.j); }

export function library(q: string, area: string, limit: number): Jobs {
  const n = new Map<string, number>(); for (const { j } of all()) n.set(j.area, (n.get(j.area) ?? 0) + 1); const areas = [...n].map(([id, k]) => ({ id, n: k })), want = [...stems(q)]; if (!want.length) return { jobs: shelf().filter((j) => !area || j.area === area).slice(0, limit), areas, of: 0 };
  const got = all().filter((a) => !area || a.j.area === area).map((a) => ({ j: a.j, n: want.reduce((s, w) => s + ([...a.words].some((x) => x === w || (w.length > 3 && x.startsWith(w))) ? rare.get(w) ?? 3 : a.j.platforms.some((p) => p.includes(w)) || a.j.who.toLowerCase().includes(w) ? 2 : 0), 0) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.j); return { jobs: got.slice(0, limit), areas, of: got.length };
}
export const job = (id: string) => all().find((a) => a.j.id === id)?.j;
