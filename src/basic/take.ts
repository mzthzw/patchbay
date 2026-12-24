// Take it away: where it could live, what is different there, and a page for whoever sets it up. Everything about a target
// comes from its exporter (src/exports); here it is put in words for somebody who has never set one up.
import type { Blueprint } from "../blueprint/types.ts";
import type { Carry, Login, Out, OutId, Written } from "../exports/types.ts";
import { sentenceOf } from "./pages.ts";
import { tell } from "./sentences.ts";
import { text, type About, type Known, type Sentence } from "./types.ts";
import { cap, count, host, human, listed, open as bare, PLATFORM, technical, uniq } from "./words.ts";

const plat = (k: Known, id: string) => PLATFORM[id] ?? k.platform(id) ?? cap(human(id));

export type HomeId = "people" | "tool" | "agents" | "phone";
export interface Home { id: HomeId; says: string; about: string; outs: OutId[] }
/** Kits that a programmer builds with. What they come to is a project, and which kit it is made with is a matter for Advanced. */
const KITS = new Set<OutId>(["langgraph", "openai-agents", "claude-agent", "crewai"]);

/** The places somebody can choose between without knowing how any of them works. */
export function homes(b: Blueprint, outs: Pick<Out, "id" | "kind" | "name">[]): Home[] {
  const ids = (kind: Out["kind"]) => outs.filter((o) => o.kind === kind && !KITS.has(o.id)).map((o) => o.id), named = (all: OutId[]) => { const n = all.map((i) => outs.find((o) => o.id === i)!.name); return n.length > 3 ? `${n.slice(0, 3).join(", ")} or another` : listed(n, "or"); };
  const all: Home[] = [
    { id: "people", says: "With whoever looks after your computers", about: `They get a finished program with all it needs${b.host && b.host.id !== "local" ? `, made to run on ${host(b.host.id)}` : ""}.`, outs: ids("project") },
    { id: "tool", says: "In a tool for automatic work that you have already", about: `Such as ${named(ids("automation"))}. It is brought in there from files.`, outs: ids("automation") },
    { id: "agents", says: "In a tool for assistants that you have already", about: `Such as ${named(ids("agent"))}.`, outs: ids("agent") },
    ...(b.fronts.some((f) => f.id === "voice") ? [{ id: "phone" as const, says: "On the telephone", about: `With ${named(ids("voice"))}, which answers and makes the calls.`, outs: ids("voice") }] : []),
  ];
  return all.filter((h) => h.outs.length);
}
/** Where it was written for last, and else the program. */
export function usual(outs: { id: OutId; written?: { at: string } | undefined; cannot?: string }[], all: Home[]): OutId | undefined {
  const can = new Set(all.flatMap((h) => h.outs)), last = outs.filter((o) => o.written && can.has(o.id)).sort((x, y) => y.written!.at.localeCompare(x.written!.at))[0]; return last?.id ?? all.flatMap((h) => h.outs).find((id) => !outs.find((o) => o.id === id)?.cannot) ?? all[0]?.outs[0];
}
/** What a target is called in a sentence. A program has no name of its own. */
export const placeName = (b: Blueprint, o: Pick<Out, "kind" | "name">) => o.kind === "project" ? b.host && b.host.id !== "local" ? host(b.host.id) : "a computer of your own" : o.name;

const day = (iso: string) => { const d = new Date(iso); return Number.isNaN(+d) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); };
/** How far it has been shown to work there, and what follows from that. */
export function proved(o: Pick<Out, "proved" | "kind">): string {
  const dated = /^\d{4}-\d\d-\d\d/.test(o.proved.on), last = dated ? `, last on ${day(o.proved.on)}` : "", on = dated ? ` on ${day(o.proved.on)}` : "", first = "Whoever sets it up should play its examples there before anybody uses it.";
  // A program was run on a computer of ours, which says nothing yet of the place it is made for.
  if (o.proved.level === "run") return o.kind === "project" ? `The program Patchbay writes was run on made-up records${last}. Whoever sets it up should play its examples where it is to live, before anybody uses it.` : `What Patchbay writes for this was run there on made-up records${last}.`;
  if (o.proved.level === "opened") return `What Patchbay writes for this was taken in there${on}, but not run. ${first}`;
  return `What Patchbay writes for this follows the maker’s own description. It has not been tried there. ${first}`;
}

/** Why it cannot be written there, where that can be said without words from the inside. */
export const cannot = (why: string): string | undefined => own(why);

export interface Differs { id: string; says: string; so?: string }
const PART: Record<string, string> = { model: "Which model does its thinking", instructions: "What it is told", starts: "One way it starts", fronts: "One place where people meet it", platforms: "One of its systems", tools: "One thing it does", knowledge: "What it looks up", flows: "Work that takes several steps", rules: "One of its rules", guards: "One of its limits", team: "Another agent it works with", tests: "Its examples", handover: "Handing over to a person", watch: "Telling somebody when it fails", spend: "The limit on what its thinking may cost", settings: "Something about your account" };
/** The sentence that speaks of just this part. */
const about = (at: string, said: Sentence[]) => { const s = at.startsWith("tests.") ? undefined : sentenceOf(said, at); return s && (s.id === at || s.at.some((a) => a === at || at.startsWith(`${a}.`))) ? s : undefined; };
const own = (s: string | undefined, place = "") => { const w = s && bare(s); return w && !technical(w).length ? `${place && w.startsWith(place) ? w : cap(w)}.` : undefined; };
/** A step of a part that is not there as a whole has been said with the part. */
const whole = (carries: Carry[]) => { const gone = carries.filter((c) => c.how === "not" && !c.at.endsWith(".rights")).map((c) => `${c.at}.`); return carries.filter((c) => !gone.some((g) => c.at.startsWith(g))); };
/** Whose rights it works with there. What is said of its own parts counts before what is said of the place as a whole. */
const signs = (o: Out, carries: Carry[]): Out["each"]["how"] => { const r = carries.filter((c) => c.at.endsWith(".rights")); return r.some((c) => c.how === "not") ? "not" : r.some((c) => c.how === "back") ? "back" : r.length ? "own" : o.each.how; };
/** What will not be there as it is here: whose rights it works with first, then each thing that place cannot do. */
export function differs(b: Blueprint, k: Known, o: Out, carries: Carry[], said = tell(b, k)): Differs[] {
  const out: Differs[] = [], n = placeName(b, o), each = b.platforms.filter((p) => p.as === "person"), how = signs(o, carries), names = listed(uniq(each.map((p) => plat(k, p.id))));
  if (each.length && how === "not") out.push({ id: "each", says: `There is one sign-in for everybody in ${n}.`, so: `Here it works in ${names} as whoever is using it. There, everybody who uses it can see and do what that one account can, so give it an account that may do very little.` });
  if (each.length && how === "back") out.push({ id: "each", says: `People cannot each sign in as themselves in ${n}.`, so: `So a small second program is written with it, where they can. It has to run as well, on a computer that can be reached from there.` });
  const asks = said.some((s) => s.id === "approver");
  for (const c of whole(carries)) {
    // It asks there as well, and who can say yes is another matter: the one thing that works and still has to be known.
    if (c.at === "rules.ask" && c.how !== "not" && c.so && asks) { out.push({ id: c.at, says: "Who can say yes when it asks.", so: own(c.so, o.name) ?? "It is another way there. Whoever sets it up can read how on their page." }); continue; }
    if (c.how !== "not" || c.at.endsWith(".rights")) continue;
    if (c.at.startsWith("tests.")) { out.push({ id: "tests", says: "Its examples.", so: "They cannot be played there. Play them here after a change, and write it out again." }); continue; }
    const s = about(c.at, said);
    out.push({ id: c.at, says: s ? text(s) : `${PART[c.at.split(".")[0]!] ?? "One part of it"}.`, so: o.kind !== "project" && /\bas a project\b/.test(c.so ?? "") ? `It is left out in ${n}. The finished program, for whoever looks after your computers, has it.` : own(c.so, o.name) ?? own(c.says, o.name) ?? `It cannot be done there. Whoever sets it up can read why on their page.` });
  }
  // Several of the same are one line: an action in four steps that cannot be done is one action.
  const by = new Map<string, Differs>(); for (const d of out) { const key = `${d.says}|${d.so}`; if (!by.has(key)) by.set(key, d); } return [...by.values()];
}

/** What goes along and what stays, as it is for this agent and this place. */
export function along(b: Blueprint, carries: Pick<Carry, "at" | "how">[]): string[] {
  const goes = (at: string) => { const c = carries.filter((x) => x.at === at || x.at.startsWith(`${at}.`)); return c.length > 0 && c.some((x) => x.how !== "not"); }, asks = goes("rules"), n = b.tests.filter((t) => carries.some((c) => c.at === `tests.${t.name}` && c.how !== "not")).length;
  return [
    `What it is told and what it can do${asks ? ", and the rules for when it asks and what it never does" : ""}.`,
    ...(goes("knowledge") ? ["The documents it looks things up in."] : []),
    ...(n ? [`Its ${n === 1 ? "example" : `${n} examples`}, to be played again there after a change.`] : []),
    "Not your sign-ins. They stay on this computer, and it is signed in anew where it lives.",
  ];
}

export interface Paper { title: string; parts: { id: string; says: string; lines: string[]; steps?: true }[]; text: string }
/** A login can also be for something that is no company's system. */
const SIGNS: Record<string, string> = { model: "The model that does its thinking", service: "The sign-in service", teams: "Microsoft Teams", slack: "Slack", email: "Email" }, KIND: Record<string, string> = { "oauth-code": "Sign-in with a code (OAuth 2)", key: "Key" };
const TELLS: About[] = ["when", "who", "reads", "does", "knows", "work"];
/**
 * The page for whoever sets it up: what it is, what it needs, what to do, what is different there, and what must stay true.
 * It is written for them, so it may use the words of the place. Nothing secret is on it.
 */
export function paper(b: Blueprint, k: Known, o: Out, from: { carries: Carry[]; logins: Login[]; next?: Written["next"]; files?: { path: string }[] }, said: Sentence[] = tell(b, k)): Paper {
  const title = b.title || cap(human(b.name)), n = placeName(b, o), lines = (of: About[]) => said.filter((s) => of.includes(s.about)).map(text), asks = said.some((s) => s.id === "approver"), different = whole(from.carries).filter((c) => c.how === "not" || c.so && (c.at.endsWith(".rights") || c.at === "rules.ask" && asks)), untried = b.tests.length > 0 && b.tests.every((t) => from.carries.some((c) => c.at === `tests.${t.name}` && c.how === "not")), gone = new Set(from.carries.flatMap((c) => c.how === "not" && /^flows\.[^.]+$/.test(c.at) ? [c.at] : []));
  const parts: Paper["parts"] = [
    { id: "what", says: "What it is", lines: [bare(b.job) + ".", ...lines(TELLS)] },
    { id: "where", says: "Where it goes", lines: [`It is written for ${o.name}${o.for && o.for !== o.name ? ` (${o.for})` : ""}.`, ...o.taken.map((t) => `${bare(t.says)}: ${t.page}`), proved(o)] },
    { id: "signs", says: "What it signs in to", lines: from.logins.length ? [...from.logins.map((l) => `${(b.platforms.some((p) => p.id === l.platform) ? undefined : SIGNS[l.platform]) ?? plat(k, l.platform)}: a sign-in named “${l.name}”. Where: ${bare(l.where)}. Kind: ${KIND[l.kind] ?? l.kind}. ${l.whose === "each person" ? "Each person signs in as themselves" : "One account for everybody"}.${l.scopes.length ? ` Rights: ${l.scopes.join(", ")}.` : ""}`), "No password or key is in the files or on this page."] : ["Nothing."] },
    ...(from.next?.length ? [{ id: "do", says: "What to do", steps: true as const, lines: from.next.map((s) => `${bare(s.says)}.${s.command ? `\n   ${s.command}` : ""}${s.page ? `\n   ${s.page}` : ""}`) }] : []),
    ...(different.length ? [{ id: "not", says: `What is different in ${n}`, lines: uniq(different.map((c) => { const s = about(c.at, said); return `${c.at.endsWith(".rights") && c.platform ? `${plat(k, c.platform)}: ` : c.at.startsWith("tests.") ? "Its examples: " : s && c.how === "not" ? `${text(s)} ` : ""}${bare(c.says)}.${c.so ? ` ${bare(c.so)}.` : ""}`; })) }] : []),
    { id: "true", says: "What has to stay true", lines: [...said.filter((s) => s.about === "limits" && ![s.id, ...s.at].some((a) => gone.has(a.split(".").slice(0, 2).join(".")))).map(text), ...(asks ? ["If it asks and nobody answers, nothing is done."] : []), ...(b.reach?.length ? [] : ["It does nothing that is not on this page."])] },
    ...(said.some((s) => s.id === "watch") ? [] : [{ id: "open", says: "Still to be settled", lines: ["Who hears of it when it fails, or does not start when it should."] }]),
    ...(b.tests.length ? [{ id: "try", says: "Before anybody uses it", lines: [`${untried ? `Go through its ${count(b.tests.length, "example")} by hand in ${n}, with accounts in which nothing can go wrong` : `Play its ${count(b.tests.length, "example")} there`}: ${b.tests.map((t) => `“${t.name}”`).join(", ")}.`] }] : []),
  ];
  const body = parts.map((p) => `${p.says}\n\n${p.lines.map((l, i) => p.steps ? `${i + 1}. ${l}` : p.id === "what" && i === 0 ? l : `- ${l}`).join("\n")}`).join("\n\n");
  return { title: `Setting up “${title}”`, parts, text: `Setting up “${title}”\n\n${body}\n` };
}
