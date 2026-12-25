// A path worked out from a blueprint. Code that runs in a fixed order becomes stations one after another. What a model may
// choose from hangs off the station where it chooses, with what has to come before what, and no order that nobody set.
import type { Blueprint, Rules, Start, Step, Tool } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import { straight } from "../flows/parts.ts";
import type { Flow, FlowStep, Team } from "../flows/types.ts";
import type { Handover, Spend, Watch } from "../live/types.ts";
import type { Rule, RuleBook, Table, Who } from "../rules/types.ts";
import { shelf, type Holding } from "../rules/holding.ts";
import { fits, readOn, watches, type On, type Place } from "../rules/place.ts";
import { may, type May } from "../runtime/access.ts";
import { isPattern, matches } from "../runtime/rules.ts";
import { expressions } from "../runtime/values.ts";
import { uses as names } from "./holds.ts";
import { shorten, usually } from "./usual.ts";
import type { After, Hold, Kind, Known, KnownCall, Line, Loose, Path, Station } from "./types.ts";
import { begunWords, brief, condition, filled, frontName, human, listed, shortly, many, nameOf, plain, some, span, startWords, upper, waitsFor, whoWords } from "./words.ts";

/** Parts of a blueprint that live elsewhere in the types until they are taken up in it. */
type Whole = Blueprint & { handover?: Handover; watch?: Watch; spend?: Spend };
/** A way on that has not met its next station yet. */
interface Next { from: string; kind: Line["kind"]; when?: string | undefined; if?: string | undefined; free?: true }
type Pend = Next[];
type CallStep = Extract<Step, { call: string }>;
/** Where work stands: which agent, inside what, and what becomes of each way out. */
interface Cx {
  b: Whole; agent?: string; pre: string; in?: string; by: "fixed" | "free"; tool?: Tool; asked?: { yes: boolean };
  /** Stations by the step names a value may use. */
  steps: Map<string, string>; input?: string | undefined; item?: string; at: string;
  out(from: string, kind: Line["kind"], when?: string, test?: string): void;
}
interface Call { platform: string; known: KnownCall & { id: string }; may?: May }

const RANK: Effect[] = ["read", "create", "change", "send", "delete", "access", "money"];
export const strongest = (all: Effect[]): Effect => all.reduce((a, b) => RANK.indexOf(b) > RANK.indexOf(a) ? b : a, "read" as Effect);
export const kindOf = (e: Effect): Kind => e === "read" ? "read" : e === "send" ? "send" : e === "money" ? "money" : "write";
/** What a call does, told from its name where nothing more is known of it. */
function guess(id: string): Effect {
  const last = plain(id.split(".").at(-1) ?? ""), of = plain(id.split(".").at(-2) ?? "");
  if (/^(payment|refund|payout|transfer|charge)s?$/.test(of) && /^(create|capture|send|make)\b/.test(last)) return "money";
  if (/^reports?$/.test(of)) return "read";
  return /^(list|latest|get|find|search|read|query|look|count|export|download|check)\b/.test(last) ? "read" : /\b(pay|refund|transfer|charge|capture|payout)\b/.test(last) ? "money" : /^(send|reply|post|notify|publish)\b/.test(last) ? "send" : /^(delete|remove|void|cancel)\b/.test(last) ? "delete" : /^(create|add|open|raise|book|upload)\b/.test(last) ? "create" : /\b(grant|invite|revoke|role|permission)\b/.test(last) ? "access" : "change";
}
/** "xero.accounting.quotes.create" as somebody would say it: "Create quotes". */
function spoken(id: string): string { const [what = "", does = ""] = id.split(".").slice(-2).map(plain); return upper(id.split(".").length < 3 || does.includes(" ") ? does : `${does} ${what}`); }
/** Agents are taken into the picture of the one that leads them this deep. */
const DEEP = 2;

export function path(blueprint: Blueprint, known: Known = {}): Path {
  const top = blueprint as Whole, stations = new Map<string, Station>(), lines = new Map<string, Line>(), loose: Loose[] = [], flowIn = new Map<string, string>(), flowWaits: { from: string; flow: string; kind: Line["kind"]; when?: string; free?: true }[] = [];
  const met = new Set<string>(), shelves = new Map<RuleBook, ReturnType<typeof shelf> | null>();
  /** What is always sent settles some rules before anything runs: one that cannot hold is not drawn, one that always does has no "when". */
  const settled = (book: RuleBook, place: Place, given: unknown): ((id: string) => "never" | "always" | undefined) => {
    if (!given || typeof given !== "object") return () => undefined;
    let s = shelves.get(book); if (s === undefined) { try { s = shelf([book]); } catch { s = null; } shelves.set(book, s); } if (!s) return () => undefined;
    try { const all = new Set(s.at(place).map((h) => h.id)), here = new Map(s.at(place, { given: given as Record<string, unknown> }).map((h): [string, Holding] => [h.id, h])); return (id) => !all.has(id) ? undefined : !here.has(id) ? "never" : here.get(id)!.always ? "always" : undefined; } catch { return () => undefined; }
  };

  // ---- putting down stations and lines
  const put = (s: Omit<Station, "takes" | "gives" | "holds"> & Partial<Pick<Station, "takes" | "gives" | "holds">>, cx?: Cx): Station => {
    let id = s.id; for (let n = 2; stations.has(id); n++) id = `${s.id}~${n}`;
    const made: Station = { takes: [], gives: [], holds: [], ...s, id, ...(cx?.agent ? { agent: cx.agent } : {}), ...(s.in ?? cx?.in ? { in: s.in ?? cx!.in! } : {}) };
    stations.set(id, made); return made;
  };
  const join = (from: string, to: string, kind: Line["kind"] = "usual", when?: string, free?: true, test?: string): Line => {
    const base = `${from}>${to}${kind === "usual" ? "" : `:${kind}`}`; let id = base;
    for (let n = 2; lines.has(id); n++) { const had = lines.get(id)!; if (had.when === when || !when) return had; if (!had.when) { had.when = when; return had; } id = `${base}:${n}`; }
    const made: Line = { id, from, to, kind, ...(when ? { when } : {}), ...(test ? { if: test } : {}), ...(free ? { free } : {}) }; lines.set(id, made); return made;
  };
  const meet = (pend: Pend, to: string) => { for (const p of pend) join(p.from, to, p.kind, p.when, p.free, p.if); };
  const on = (from: string, when?: string, test?: string): Pend => [{ from, kind: "usual", when, ...(test ? { if: test } : {}) }];
  const tell = (l: Omit<Loose, "level"> & { level?: Loose["level"] }) => { if (!loose.some((x) => x.at === l.at && x.says === l.says)) loose.push({ level: "note", ...l }); };

  // ---- ends
  const end = (id: string, title: string, bad = false): string => { if (!stations.has(id)) put({ id, kind: "end", title, at: "", by: "fixed", ...(bad ? { bad: true as const } : {}) }); return id; };
  const done = () => end("end", "Done"), idle = () => end("end.nothing", "Nothing is done"), person = () => end("end.person", "A person has it"), bad = () => end("end.bad", "Ends badly", true);
  /** Whether somebody is there while the agent's own part runs. */
  const talks = top.starts?.some((s) => s.on === "message" || s.on === "email") ?? false, alone = top.starts?.some((s) => s.on !== "message") ?? false;
  const placed = (cx: Cx, way: string) => (cx.pre + way).replace(/^\./, "");

  // ---- calls
  const homeOf = (b: Whole, id: string) => { const head = id.split(".")[0]!, use = b.platforms?.find((p) => (p.alias ?? p.id) === head) ?? b.platforms?.find((p) => p.id === head); return { use, head, home: use?.id ?? head }; };
  function look(cx: Pick<Cx, "b" | "tool">, id: string, usual?: Effect): Call {
    const { use, head, home } = homeOf(cx.b, id), own = home + id.slice(head.length), k = known.calls?.[id] ?? known.calls?.[own], effect = k?.effect ?? usual ?? guess(id);
    const about = { id: own, title: k?.title ?? spoken(id), effect, record: k?.record ?? human(id.split(".").at(-2) ?? ""), ...(k?.finds ? { finds: k.finds } : {}) };
    let m: May | undefined; if (use) try { m = may({ platforms: cx.b.platforms, rules: cx.b.rules ?? { ask: {} }, ...(cx.b.reach ? { reach: cx.b.reach } : {}) }, { id: own, effect, record: about.record }, { platform: head, ...(cx.tool ? { tool: cx.tool } : {}) }); } catch { /* a broken blueprint still has a path */ }
    return { platform: use?.alias ?? home, known: about, ...(m ? { may: m } : {}) };
  }
  const books = (known.books ?? []).map((book) => ({ book, rules: (book.rules ?? []).map((rule) => ({ rule, on: [rule.on].flat().filter((x) => typeof x === "string").map(readOn) })) }));
  const booksOf = (b: Whole) => books.filter((x) => b.rules?.books?.includes(x.book.name));
  const tableOf = (book: RuleBook, id: string): Table | undefined => book.tables?.find((t) => t.id === id);
  /** Why it is stopped, where several rules may: the first, and how many more. */
  const stopped = (stops: string[]) => stops.length === 1 ? stops[0]! : `${stops[0]}, or ${many(stops.length - 1, "other rule")}`;
  /** The people a table can name. */
  const named = (book: RuleBook) => (id: string): string[] | undefined => { const [name, column = "who"] = id.split("."), t = tableOf(book, name!); if (!t) return undefined; const all = t.rows.map((r) => r.then[column]).filter((x) => x !== undefined && x !== null && x !== ""); return [...new Set(all.map((x) => typeof x === "string" ? plain(x) : whoWords(x as Who)))]; };

  function heldBy(r: Rule, book: RuleBook): Hold {
    const act = r.then, open = `books.${book.name}.rules.${r.id}`, when = r.when ? condition(r.when) : "", tb = act.do === "look" ? tableOf(book, act.table) : undefined;
    const does: Hold["does"] = act.do === "stop" ? "stops" : act.do === "ask" ? "asks" : act.do === "need" || act.do === "look" ? "checks" : act.do === "limit" ? "limits" : act.do === "set" ? "sets" : act.do === "hide" || act.do === "only" ? "hides" : act.do === "allow" ? "lets" : "tells";
    const what = act.do === "limit" ? `${act.of === "calls" ? many(act.most, "time") : `${act.most.toLocaleString("en-GB")}${act.currency ? ` ${act.currency}` : ""}`} a ${[act.per].flat().join(" and ")}` : act.do === "need" ? `${plain(act.call.split(".").slice(-2).join(" "))} first` : act.do === "set" ? plain(act.field) : act.do === "hide" ? some(act.fields.map((x) => plain(x))) : act.do === "only" ? `${plain(act.list)} where ${condition(act.where)}` : act.do === "look" ? tb?.about ? shortly(tb.about, 40) : `table ${plain(act.table)}` : "";
    // A sum or a day is said as the condition has it, "over 5,000 GBP"; any other condition is for a machine, and the rule's own words are for people.
    const figure = when.length <= 40 && /\d|\b(?:over|under|before|after|least|most)\b/.test(when) && !/\b(?:and|or|any|all|no|not|in|has|have)\b/.test(when), own = does === "limits" || does === "checks" ? what : figure && does !== "sets" && does !== "hides" ? when : "";
    return { id: r.id, says: r.says, short: own && own.length <= 48 ? own : shortly(r.says || own || when), ...(when ? { when } : {}), does, open };
  }
  /** What a call must have read for its rules to be worked out. */
  function factReads(book: RuleBook, r: Rule, place: Place, b: Whole): NonNullable<Station["finds"]> {
    const text = [r.when, r.then.do === "need" ? r.then.that : undefined, r.then.do === "look" ? tableOf(book, r.then.table)?.in.map((c) => c.is ?? c.name).join(" ") : undefined].filter(Boolean).join(" "); if (!text) return [];
    return Object.entries(book.facts ?? {}).flatMap(([name, f]) => { if (!f.read || !new RegExp(`(?<![\\w.])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`).test(text)) return []; const all = "call" in f.read && typeof f.read.call === "string" ? [f.read as { call: string }] : Object.entries(f.read as Record<string, { call: string }>).filter(([on]) => watches(readOn(on), place)).map(([, v]) => v); return all.map((x) => ({ call: x.call, platform: homeOf(b, x.call).use?.alias ?? homeOf(b, x.call).home, for: plain(name) })); });
  }
  const finder = (w: Who | undefined | Rules["approver"], b: Whole): NonNullable<Station["finds"]> => { if (!w || typeof w === "string") return []; if (Array.isArray(w)) return w.flatMap((x) => finder(x, b)); return "call" in w ? [{ call: w.call, platform: homeOf(b, w.call).use?.alias ?? homeOf(b, w.call).home, for: "who says yes" }] : []; };

  /** People asked one after another. Gives the ways on once all have said yes. */
  function people(cx: Cx, id: string, at: string, w: Who | undefined, pend: Pend, more: { title?: string; says?: string; hold?: Hold; within?: string | undefined; book?: RuleBook; late?: (from: string, when: string) => void; no?: (from: string) => void; finds?: Station["finds"]; gives?: string[]; takes?: Station["takes"] }): { first: string; pend: Pend; all: string[] } {
    const each = Array.isArray(w) ? w : [w], all: string[] = []; let first = "";
    each.forEach((one, i) => {
      const who = whoWords(one, more.book ? named(more.book) : undefined), finds = [...finder(one, cx.b), ...(i ? [] : more.finds ?? [])];
      const s = put({ id: i ? `${id}.${i + 1}` : id, kind: "ask", title: more.title ?? `Asks ${who}`, at, by: "fixed", who, ...(more.says ? { says: more.says } : {}), ...(finds.length ? { finds } : {}), holds: more.hold ? [more.hold] : [], gives: more.gives ?? [], takes: i ? [] : more.takes ?? [] }, cx);
      meet(i ? on(all.at(-1)!, "yes") : pend, s.id); first ||= s.id; all.push(s.id);
      if (more.no) more.no(s.id); else cx.out(s.id, "no", "the answer is no");
      (more.late ?? ((from, when) => cx.out(from, "late", when)))(s.id, more.within ? `no answer in ${span(more.within)}` : "nobody answers");
    });
    return { first, pend: on(all.at(-1)!, "yes"), all };
  }
  const approver = (b: Whole): Who => (b.rules?.approver as Who | undefined) ?? "person";

  /** Fields a value is made of, with the station each came from. */
  function taken(cx: Cx, given: unknown): Station["takes"] {
    const out = new Map<string, Station["takes"][number]>();
    try {
      for (const e of expressions(given)) for (const p of names(e.source)) {
        const [root, name] = p; let from: string | undefined, label = plain(e.at[0] ?? p.at(-1)!);
        if (root === "steps" && name) from = cx.steps.get(name); else if (root === "input") { from = cx.input; label = plain(name ?? "input"); } else if (root === "setting" && name && stations.has(placed(cx, `settings.${name}`))) from = placed(cx, `settings.${name}`); else if (root === "item") from = cx.item;
        if (label && !out.has(label)) out.set(label, { name: label, ...(from ? { from } : {}) });
      }
    } catch { /* said by the checker */ }
    return [...out.values()];
  }

  /** One call with everything that stands in front of it: who is asked, which rules hold, and each way it can go wrong. */
  function call(cx: Cx, id: string, at: string, title: string | undefined, callId: string, given: unknown, pend: Pend, more: { says?: string; gives?: string[]; free?: boolean; covered?: boolean; atTool?: string; in?: string; effect?: Effect } = {}): { id: string; first: string; pend: Pend } {
    const c = look(cx, callId, more.effect), holds: Hold[] = [], finds: NonNullable<Station["finds"]> = [], effect = c.known.effect, m = c.may, stops: string[] = [], access = (k: string, short: string, does: Hold["does"], says = short) => holds.push({ id: `access.${k}`, says, short, does, open: m!.from.includes(".access") ? m!.from : `platforms.${c.platform}.access` });
    const place: Place = { call: c.known.id, platform: c.known.id.split(".")[0]!, record: c.known.record ?? "", effect };
    if (m?.go === "no") { holds.push({ id: "access", says: upper(m.says), short: shortly(m.says), does: "stops", open: m.from || "rules" }); stops.push("it may not make this call"); tell({ station: id, at, says: `${upper(title ?? c.known.title)} is always stopped: ${m.says}`, level: "stop" }); }
    if (m?.when) { access("when", condition(m.when), "limits", `Only when ${condition(m.when)}`); stops.push(`not when ${condition(m.when)}`); }
    if (m?.most) { access("most", `${many(m.most.n, "time")} a ${m.most.per}`, "limits"); stops.push(`more than ${many(m.most.n, "time")} a ${m.most.per}`); }
    if (m?.who) { access("who", `only ${listed(m.who.map(plain), "or")}`, "limits"); stops.push(`not in ${listed(m.who.map(plain), "or")}`); }
    if (m?.see?.never?.length || m?.see?.only?.length) access("see", m.see.only ? `only ${some(m.see.only.map(plain))} seen` : `${some(m.see.never!.map(plain))} hidden`, "hides");
    if (m?.send?.fixed) access("fixed", some(Object.keys(m.send.fixed).map(plain)), "sets", `${upper(listed(Object.keys(m.send.fixed).map(plain)))} set by code`);
    if (m?.send?.never?.length || m?.send?.only?.length) access("send", m.send.only ? `only ${some(m.send.only.map(plain))}` : `never ${some(m.send.never!.map(plain))}`, "limits");
    for (const [i, o] of (cx.b.guards?.own ?? []).entries()) if (matches(o.call, c.known.id) || matches(o.call, callId)) holds.push({ id: `guards.own.${i}`, says: `${upper(plain(o.field))} must be ${condition(o.is)}`, short: `only ${condition(o.is).replace(/^the /, "")}`, does: "limits", open: "guards.own" });
    if (effect === "money" && cx.b.rules?.spend) holds.push({ id: "rules.spend", says: `No more than ${cx.b.rules.spend.perDay.toLocaleString("en-GB")} ${cx.b.rules.spend.currency} a day`, short: `${cx.b.rules.spend.perDay.toLocaleString("en-GB")} ${cx.b.rules.spend.currency} a day`, does: "limits", open: "rules.spend" }), stops.push("over the day's limit");

    // Rules of the company's own, in the order of the books.
    const asks: { rule: Rule; book: RuleBook; who: Who; hold: Hold; when: string; if?: string | undefined; within?: string | undefined; late?: Who }[] = [];
    for (const { book, rules } of booksOf(cx.b)) { const known_ = settled(book, place, given); for (const { rule, on: ons } of rules) {
      const direct = ons.some((o) => watches(o, place)), byTool = more.atTool !== undefined && ons.some((o) => watches(o, { tool: more.atTool! })); if (!direct && !byTool) continue;
      const sure = direct ? known_(rule.id) : undefined; if (sure === "never" && !byTool) { met.add(book.name); continue; }
      met.add(book.name); const hold = heldBy(rule, book), reads = factReads(book, rule, place, cx.b); for (const f of reads) if (!finds.some((x) => x.call === f.call)) finds.push(f);
      holds.push(hold); const act = rule.then;
      if (act.do === "stop") stops.push(hold.short); else if (act.do === "limit") stops.push(`over ${hold.short}`); else if (act.do === "need") stops.push(`not without ${hold.short}`);
      else if (act.do === "ask") asks.push({ rule, book, who: act.who, hold, when: rule.when && sure !== "always" ? condition(rule.when) : "", if: sure === "always" ? undefined : rule.when, within: act.within, ...(act.late?.do === "ask" ? { late: act.late.who } : {}) });
      else if (act.do === "look") { const t = tableOf(book, act.table); if (t?.rows.some((r) => r.then.stop)) stops.push(`${hold.short} says no`); if (t?.rows.some((r) => r.then.ask)) { const whos = [...new Set(t.rows.map((r) => r.then.ask).filter(Boolean).map((x) => typeof x === "string" ? plain(x) : whoWords(x as Who, named(book))))]; asks.push({ rule, book, who: { group: listed(whos, "or") }, hold, when: `${hold.short} names somebody` }); } }
    } }

    let first = "", way = pend; const inside = more.in ? { ...cx, in: more.in } : cx;
    // The agent's own asking. A rule that lets it through, with nothing left to ask, takes its place.
    const lets = booksOf(cx.b).some(({ rules }) => rules.some(({ rule, on: ons }) => rule.then.do === "allow" && !rule.when && ons.some((o) => watches(o, place))));
    const own = m?.go === "ask" && !lets && !(more.covered && m.level !== "call");
    const over = own && cx.tool && typeof cx.tool.ask === "object" ? cx.tool.ask : undefined, every = asks.find((a) => !a.when);
    const skip: Pend = []; let gates: Pend = [];
    const ask = (key: string, who: Who, when: string, o: { if?: string | undefined; hold?: Hold; book?: RuleBook; within?: string | undefined; at: string; late?: Who }) => {
      const from = way.map((p) => ({ ...p, ...(when ? { when: p.when && p.when !== "otherwise" ? `${p.when}, ${when}` : when, ...(o.if ? { if: o.if } : {}), kind: p.kind === "usual" ? "else" as const : p.kind } : {}) }));
      const r = people(inside, `${id}.${key}`, o.at, who, from, { says: `${title ?? c.known.title}?`, ...(o.hold ? { hold: o.hold } : {}), ...(o.book ? { book: o.book } : {}), within: o.within, ...(o.late ? { late: (f: string, w: string) => { const n = people(inside, `${id}.${key}.late`, o.at, o.late, [{ from: f, kind: "late", when: w }], { says: `${title ?? c.known.title}?` }); gates.push(...n.pend); } } : {}) });
      first ||= r.first; gates.push(...r.pend); return r;
    };
    for (const a of asks.filter((x) => x.when)) ask(`rule.${a.rule.id}`, a.who, a.when, { if: a.if, hold: a.hold, book: a.book, within: a.within, at: a.hold.open, ...(a.late ? { late: a.late } : {}) });
    if (every) ask(`rule.${every.rule.id}`, every.who, "", { hold: every.hold, book: every.book, within: every.within, at: every.hold.open, ...(every.late ? { late: every.late } : {}) });
    else if (own) ask("yes", approver(cx.b), over ? `over ${over.over.toLocaleString("en-GB")}${over.currency ? ` ${over.currency}` : ""}` : "", { at: m!.from || `rules.ask.${effect}`, ...(over ? { if: `input.${over.field} > ${over.over}` } : {}) });
    else skip.push(...way);
    if (over) skip.push(...way.map((p) => ({ ...p })));
    if (skip.length && gates.length) for (const p of skip) p.when ??= "otherwise";
    way = [...skip, ...gates]; gates = [];
    if (own && cx.asked) cx.asked.yes = true;

    const s = put({ id, kind: kindOf(effect), title: title ?? c.known.title, at, by: more.free ? "free" : "fixed", platform: c.platform, call: callId, effect, ...(more.says ? { says: more.says } : {}), ...(finds.length ? { finds } : {}), takes: taken(cx, given), gives: more.gives ?? (c.known.record ? [plain(c.known.record)] : []), holds }, inside);
    meet(way, s.id); first ||= s.id;
    if (stops.length) cx.out(s.id, "refused", stopped(stops));
    cx.out(s.id, "failed", `${nameOf(c.platform, known)} does not answer or says no`);
    return { id: s.id, first, pend: on(s.id) };
  }

  // ---- steps that code runs one after another
  /** A step that only runs when something holds: the way divides in front of it. */
  function when(cx: Cx, id: string, at: string, test: string | undefined, pend: Pend): { pend: Pend; past: Pend; first?: string } {
    if (!test) return { pend, past: [] };
    const s = put({ id: `${id}.when`, kind: "choose", title: upper(condition(test)), at: `${at}.when`, by: "fixed", takes: taken(cx, `= ${test}`) }, cx); meet(pend, s.id);
    return { pend: on(s.id, "yes", test), past: [{ from: s.id, kind: "else", when: "otherwise" }], first: s.id };
  }
  const uses = (given: unknown, step: string) => { try { return expressions(given).some((e) => names(e.source).some((p) => p[0] === "steps" && p[1] === step)); } catch { return false; } };
  const mentions = (source: string | undefined, step: string) => !!source && names(source).some((p) => p[0] === "steps" && p[1] === step);

  function steps(cx: Cx, all: Step[], base: string, baseAt: string, pend: Pend, titles?: string): Pend {
    for (const [i, s] of (Array.isArray(all) ? all : []).entries()) {
      if (!s || typeof s !== "object") continue; const sid = s.id ?? String(i), id = `${base}.${sid}`, at = `${baseAt}.${sid}`, g = "stop" in s ? { pend, past: [] as Pend } : when(cx, id, at, s.when, pend);
      if ("call" in s) {
        const r = call(cx, id, at, titles, s.call, s.with, g.pend, { covered: cx.asked?.yes ?? false, ...(cx.tool ? { atTool: cx.tool.name } : {}) }); cx.steps.set(sid, r.id); pend = [...r.pend, ...g.past];
        // A read whose answer the next call needs, with nothing in between to say what happens when there is none.
        const rest = all.slice(i + 1), st = stations.get(r.id)!, next = rest.findIndex((x) => "call" in x && uses(x.with, sid)), told = rest.slice(0, next < 0 ? undefined : next + 1).some((x) => ("stop" in x && mentions(x.when, sid)) || (!("stop" in x) && mentions(x.when, sid)));
        if (st.effect === "read" && next >= 0 && !told) cx.out(r.id, "empty", `no ${st.gives[0] ?? "answer"} found`);
      } else if ("each" in s) {
        const e = put({ id, kind: "each", title: `Each of ${condition(s.each)}`, at, by: "fixed", takes: taken(cx, `= ${s.each}`), holds: s.most ? [{ id: "most", says: `At most ${s.most}`, short: `at most ${s.most}`, does: "limits", open: `${at}.most` }] : [] }, cx); meet(g.pend, e.id); cx.steps.set(sid, e.id);
        const inner: Cx = { ...cx, in: e.id, item: e.id, steps: new Map(cx.steps) }; const last = steps(inner, s.do, `${id}.do`, `${at}.do`, on(e.id, "for each")); if (last.some((p) => p.from !== e.id)) meet(last.map((p) => ({ ...p, kind: "back", when: "the next" })), e.id);
        pend = [...on(e.id, "when all are done"), ...g.past];
      } else if ("stop" in s) {
        const c = condition(s.when), e = put({ id, kind: "choose", title: upper(c), at, by: "fixed", takes: taken(cx, `= ${s.when}`), says: filled(s.stop) }, cx); meet(pend, e.id); cx.steps.set(sid, e.id);
        cx.out(e.id, /^no /.test(c) ? "empty" : "else", brief(filled(s.stop), 60), s.when); pend = on(e.id, "otherwise");
      } else if ("code" in s) {
        const e = put({ id, kind: "work out", title: human(sid), says: s.code, at, by: "fixed", gives: [plain(sid)] }, cx); meet(g.pend, e.id); cx.steps.set(sid, e.id); cx.out(e.id, "failed", "it cannot be worked out"); pend = [...on(e.id), ...g.past];
      }
    }
    return pend;
  }

  // ---- what a model may choose from
  function tool(cx: Cx, head: string, t: Tool): string {
    const id = placed(cx, `tools.${t.name}`), at = `tools.${t.name}`, all = Array.isArray(t.steps) ? t.steps : [], one = all.length === 1 && "call" in all[0]! && !all[0]!.when ? all[0] as CallStep : undefined;
    const back = (from: string, kind: Line["kind"], when?: string, test?: string) => { join(from, head, kind === "usual" ? "back" : kind, when, undefined, test); };
    const inner: Cx = { ...cx, in: head, tool: t, steps: new Map(), input: head, at, out: back, asked: { yes: false } }, from: Pend = [{ from: head, kind: "usual", free: true }], gives = Object.keys(t.give ?? {}).map(plain);
    if (one) { const r = call(inner, id, at, human(t.name), one.call, one.with, from, { says: t.use, free: true, atTool: t.name, ...(gives.length ? { gives } : {}) }); back(r.id, "usual"); const s = stations.get(r.id)!; if (s.effect === "read") back(r.id, "empty", `no ${s.gives[0] ?? "answer"} found`); return r.id; }
    const effects = [...new Set(callsIn(all).map((c) => look(inner, c).known.effect))], holds: Hold[] = [];
    for (const { book, rules } of booksOf(cx.b)) for (const { rule, on: ons } of rules) if (ons.some((o) => watches(o, { tool: t.name }))) { met.add(book.name); holds.push(heldBy(rule, book)); }
    const s = put({ id, kind: all.some((x) => "call" in x || "each" in x) || !all.length ? kindOf(strongest(effects)) : "work out", title: human(t.name), says: t.use, at, by: "free", effect: strongest(effects), holds, takes: Object.keys(t.input ?? {}).map((x) => ({ name: plain(x) })), gives }, { ...inner });
    meet(from, s.id); const last = steps({ ...inner, in: s.id, input: s.id }, all, `${id}.steps`, `${at}.steps`, on(s.id));
    for (const p of last) join(p.from, head, "back", p.when);
    return s.id;
  }

  function middle(cx: Cx, head: string, only?: { tools?: string[] | undefined; bases?: string[] | undefined }): void {
    const b = cx.b, own = { ...cx, in: head }, back = (from: string, kind: Line["kind"] = "back", when?: string) => { join(from, head, kind, when); }, made: string[] = [];
    const free = (s: Parameters<typeof put>[0]) => { const x = put(s, own); join(head, x.id, "usual", undefined, true); made.push(x.id); return x; };
    for (const k of b.knowledge ?? []) if (!only || only.bases?.includes(k.base)) { const x = free({ id: placed(cx, `knowledge.${k.base}`), kind: "look up", title: `Looks in ${known.bases?.[k.base] ?? human(k.base)}`, ...(k.when ? { says: k.when } : {}), at: `knowledge.${k.base}`, by: "free", base: k.base, gives: ["pages"] }); back(x.id); back(x.id, "empty", "it does not say"); }
    for (const t of b.tools ?? []) if (t && typeof t.name === "string" && (!only || only.tools?.includes(t.name))) made.push(tool(own, head, t));
    if (!only) {
      for (const [i, r] of (b.reach ?? []).entries()) reach(own, head, r, i, back);
      for (const m of b.memory ?? []) { const what = m.about === "person" ? "the person" : m.about === "team" ? "the team" : m.about === "case" ? m.of ? `the ${plain(m.of.split(".").at(-1)!)}` : "the case" : "what was put right"; const x = free({ id: placed(cx, `memory.${m.about}`), kind: "look up", title: `Remembers ${what}`, says: m.keep, at: `memory.${m.about}`, by: "free", holds: [{ id: "days", says: `Kept for ${many(m.days, "day")}`, short: many(m.days, "day"), does: "limits", open: `memory.${m.about}.days` }] }); back(x.id); }
      const a = b.abilities ?? {}, can = (key: string, kind: Kind, title: string, holds: Hold[] = []) => { const x = free({ id: placed(cx, `abilities.${key}`), kind, title, at: `abilities.${key}`, by: "free", holds }); back(x.id); back(x.id, "failed", "it does not work"); };
      if (a.web?.search || a.web?.pages) can("web", "read", a.web.search ? "Searches the web" : "Reads web pages", [...(a.web.only?.length ? [{ id: "only", says: `Only ${listed(a.web.only)}`, short: `only ${some(a.web.only)}`, does: "limits" as const, open: "abilities.web.only" }] : []), ...(a.web.never?.length ? [{ id: "never", says: `Never ${listed(a.web.never)}`, short: `never ${some(a.web.never)}`, does: "stops" as const, open: "abilities.web.never" }] : []), ...(a.web.most ? [{ id: "most", says: `At most ${a.web.most} in one go`, short: `at most ${a.web.most}`, does: "limits" as const, open: "abilities.web.most" }] : [])]);
      if (a.code) can("code", "work out", "Works out sums");
      if (a.make?.length) can("make", "work out", `Makes ${listed(a.make.map((x) => x === "pdf" ? "PDFs" : `${x}s`.replace("slidess", "slides")))}`);
      for (const [i, s] of (a.screens ?? []).entries()) can(`screens.${i}`, "write", brief(`Works a screen: ${s.for}`, 40), [{ id: "at", says: `Only ${listed(s.at)}`, short: `only ${some(s.at)}`, does: "limits", open: `abilities.screens.${i}.at` }]);
    }
    order(cx, head, made);
  }

  function reach(cx: Cx, head: string, r: NonNullable<Blueprint["reach"]>[number], i: number, back: (from: string, kind?: Line["kind"], when?: string) => void): void {
    const b = cx.b, { use, home } = homeOf(b, `${r.platform}.x`), key = use?.alias ?? home, twice = (b.reach ?? []).slice(0, i).some((x) => x.platform === r.platform), id = placed(cx, `reach.${r.platform}${twice ? `.${i}` : ""}`), effects = r.effects ?? [], e = strongest(effects), name = nameOf(key, known), holds: Hold[] = [], stops: string[] = [];
    if (r.only?.length) holds.push({ id: "only", says: `Only ${listed(r.only)}`, short: `only ${some(r.only.map((x) => plain(x.split(".").slice(1).join(" ").replace(/\*/g, "")) || x))}`, does: "limits", open: `reach.${i}.only` });
    if (r.except?.length) holds.push({ id: "except", says: `Never ${listed(r.except)}`, short: `never ${some(r.except.map((x) => plain(x.split(".").slice(1).join(" ").replace(/\*/g, "")) || x))}`, does: "stops", open: `reach.${i}.except` }), stops.push("it is outside what it may do");
    const could = (o: On) => o.kind === "any" || (o.kind === "effect" && o.effects.some((x) => effects.includes(x))) || (o.kind === "call" && (o.pattern.startsWith("*") || o.pattern.split(".")[0] === home || o.pattern.split(".")[0] === key));
    const asks: Rule[] = []; for (const { book, rules } of booksOf(b)) for (const { rule, on: ons } of rules) if (ons.some(could)) { met.add(book.name); const h = heldBy(rule, book); holds.push(h); if (h.does === "stops" || h.does === "limits") stops.push(h.short); if (rule.then.do === "ask") asks.push(rule); }
    for (const n of b.rules?.never ?? []) if (isPattern(n) && (n.startsWith("*") || [home, key].includes(n.split(".")[0]!))) holds.push({ id: `never.${n}`, says: `Never ${plain(n.split(".").slice(1).join(" ").replace(/\*/g, ""))}`, short: `never ${plain(n.split(".").slice(-2).join(" ").replace(/\*/g, ""))}`, does: "stops", open: "rules.never" }), stops.push(holds.at(-1)!.short);
    const needs = effects.filter((x) => x !== "read" && (use?.access?.usual?.[x] ?? (b.rules?.ask?.[x] === "never" ? "yes" : "ask")) === "ask"), from: Pend = [{ from: head, kind: "usual", free: true }]; let gate: Pend = [];
    if (needs.length || asks.length) gate = people(cx, `${id}.yes`, "rules.ask", asks.length && !needs.length ? (asks[0]!.then as { who: Who }).who : approver(b), needs.length === effects.length ? from : from.map((p) => ({ ...p, kind: "else", when: `it ${listed([...new Set(needs.map((x) => ({ read: "reads", create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes access" })[x]))], "or")}` })), { says: "The call it found, before it is made?" }).pend;
    const x = put({ id, kind: kindOf(e), title: `Finds its own way in ${name}`, says: `Any call that ${listed(effects.map((f) => ({ read: "reads", create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes access" })[f]), "or")}`, at: `reach.${i}`, by: "free", platform: key, effect: e, holds }, cx); meet([...(needs.length === effects.length && needs.length ? [] : from), ...gate], x.id); back(x.id);
    back(x.id, "empty", "it finds nothing"); back(x.id, "failed", `${name} does not answer or says no`); if (stops.length) back(x.id, "refused", stops[0]);
  }

  /** Every call among some steps, those that put things right again too. */
  function callsIn(all: unknown): string[] { if (Array.isArray(all)) return all.flatMap(callsIn); if (!all || typeof all !== "object") return []; const s = all as Record<string, unknown>; return [...(typeof s.call === "string" ? [s.call] : []), ...["do", "steps", "undo", "together"].flatMap((k) => callsIn(s[k]))]; }

  /** What has to come first among things a model picks from. Only what the blueprint, the catalogue and the rules bear out. */
  function order(cx: Cx, head: string, ids: string[]): void {
    const mine = (cx.b.tools ?? []).filter((t) => ids.includes(placed(cx, `tools.${t.name}`))), at = (t: Tool) => placed(cx, `tools.${t.name}`), root = (s: string) => plain(s).replace(/\b(id|ids|number|no|ref|reference|key|code|name|list|internal|external)\b/g, "").replace(/(\w{3,})s\b/g, "$1").replace(/\s+/g, " ").trim();
    const calls = new Map(mine.map((t) => [t, callsIn(t.steps).map((c) => look(cx, c))])), reads = (t: Tool) => calls.get(t)!.every((c) => c.known.effect === "read"), comes = new Map<string, Set<string>>();
    const reaches = (a: string, b: string, been = new Set<string>()): boolean => a === b || [...(comes.get(a) ?? [])].some((x) => !been.has(x) && (been.add(x), reaches(x, b, been)));
    const add = (to: string, a: After) => { const s = stations.get(to); if (!s || to === a.station || reaches(a.station, to) || s.after?.some((x) => x.station === a.station)) return; (s.after ??= []).push(a); (comes.get(to) ?? comes.set(to, new Set()).get(to)!).add(a.station); };
    const said = (t: Tool) => new Set(Object.keys(t.give ?? {}).map(root).filter(Boolean)), wants = (t: Tool, w: string) => Object.entries(t.input ?? {}).some(([k, f]) => f?.required && root(k) === w), gives = new Map(mine.map((t) => { const out = said(t); for (const c of calls.get(t)!) if (c.known.record && (c.known.effect === "create" || c.known.effect === "read" && reads(t))) out.add(root(c.known.record)); out.delete(""); return [t, out]; }));
    // Rules first: they are held to by code.
    for (const { book, rules } of booksOf(cx.b)) for (const { rule, on: ons } of rules) if (rule.then.do === "need") {
      const act = rule.then, first = mine.find((t) => calls.get(t)!.some((c) => fits(act.call, c.known.id))), base = (cx.b.reach ?? []).find((r) => r.effects?.includes("read") && homeOf(cx.b, `${r.platform}.x`).home === act.call.split(".")[0]);
      for (const t of mine) { const hit = calls.get(t)!.some((c) => ons.some((o) => watches(o, { call: c.known.id, platform: c.known.id.split(".")[0]!, record: c.known.record ?? "", effect: c.known.effect }))) || ons.some((o) => watches(o, { tool: t.name })); if (!hit) continue;
        const says = `${rule.id} wants ${plain(act.call.split(".").slice(-2).join(" "))} first`;
        if (first && first !== t) add(at(t), { station: at(first), says, kind: "rule" }); else if (!first && base) add(at(t), { station: placed(cx, `reach.${base.platform}`), says, kind: "rule" });
        else if (!first) tell({ station: at(t), at: `tools.${t.name}`, says: `${human(t.name)} is stopped${rule.when ? ` when ${condition(rule.when)}` : ""}: rule ${rule.id} in ${book.title} wants ${act.call} done first, and nothing here does it`, level: rule.when ? "note" : "stop" }); }
    }
    // Where any tool of the agent says by name that it gives a thing, only such tools are its source; else one that reads or makes such records. A read before a write, and nothing gives what it has to be told itself.
    const giver = (t: Tool, want: string) => { if (!want) return undefined; const named = (cx.b.tools ?? []).filter((o) => o !== t && said(o).has(want) && !wants(o, want)), all = named.length ? mine.filter((o) => named.includes(o)) : mine.filter((o) => o !== t && gives.get(o)!.has(want) && !wants(o, want)); return all.find(reads) ?? (reads(t) ? undefined : all[0]); };
    for (const t of mine) {
      const given = JSON.stringify(t.steps ?? []);
      for (const [name, f] of Object.entries(t.input ?? {})) {
        // A menu read from a call, a value a read gives by the same name, or the read the catalogue knows for this field.
        const want = root(name), needed = f?.required ?? false; if (!needed && !f?.from) continue;
        const fields = calls.get(t)!.flatMap((c) => Object.entries(c.known.finds ?? {})).filter(([k]) => given.includes(`"${k.split(".").at(-1)}":"input.${name}"`) || given.includes(`"${k.split(".").at(-1)}":"= input.${name}"`)).map(([, v]) => v);
        const from = mine.find((o) => o !== t && calls.get(o)!.some((c) => c.known.id === f?.from || fields.includes(c.known.id))) ?? giver(t, want);
        if (from) { add(at(t), { station: at(from), says: `needs the ${plain(name)}`, kind: "value" }); const s = stations.get(at(t))!, x = s.takes.find((y) => y.name === plain(name)); if (x) x.from = at(from); }
      }
    }
    void head;
  }

  // ---- other agents
  function team(cx: Cx, head: string, t: Team, deep: number, been: string[]): Pend | undefined {
    const member = (m: Team["members"][number], from: Pend, inside: string, after: (id: string) => void) => {
      const b = known.agents?.[m.agent] as Whole | undefined, holds: Hold[] = m.most ? [{ id: "most", says: listed([...(m.most.calls ? [many(m.most.calls, "call")] : []), ...(m.most.minutes ? [many(m.most.minutes, "minute")] : [])]), short: listed([...(m.most.calls ? [many(m.most.calls, "call")] : []), ...(m.most.minutes ? [many(m.most.minutes, "minute")] : [])]), does: "limits", open: `team.members.${m.agent}.most` }] : [];
      const s = put({ id: placed(cx, `team.${m.agent}`), kind: "agent", title: b?.title ?? human(m.agent), says: m.when, at: `team.members.${m.agent}`, by: t.how === "side" ? "fixed" : "free", gives: Object.keys(m.gives ?? {}).map(plain), holds }, { ...cx, in: inside }); meet(from, s.id);
      if (b && deep < DEEP && !been.includes(m.agent)) { const inner: Cx = { ...cx, b, agent: m.agent, pre: `${s.id}.`, steps: new Map(), at: "" }; middle(inner, s.id); if (b.team) team(inner, s.id, b.team, deep + 1, [...been, m.agent]); }
      after(s.id); return s.id;
    };
    if (t.how === "side") {
      const g = put({ id: placed(cx, "team"), kind: "together", title: "All work at once", at: "team", by: "fixed" }, { ...cx, in: head }); join(head, g.id); const e = put({ id: placed(cx, "team.join"), kind: "together", title: "When all are done", at: "team", by: "fixed" }, { ...cx, in: g.id });
      for (const m of t.members) member(m, on(g.id), g.id, (id) => { join(id, e.id); join(id, e.id, "failed", "it cannot do its part"); }); join(e.id, head, "back", "puts it together"); return undefined;
    }
    const out: Pend = []; for (const m of t.members) member(m, [{ from: head, kind: t.how === "pass" ? "handed" : "usual", when: t.how === "pass" ? brief(m.when, 44) : undefined, free: true }], head, (id) => { if (t.how === "pass") out.push({ from: id, kind: "usual" }); else join(id, head, "back"); join(id, head, "failed", "it cannot do its part"); });
    return out.length ? out : undefined;
  }

  // ---- work with a run of its own
  function flow(cx0: Cx, f: Flow, i: number, headed: boolean): void {
    const base = placed(cx0, `flows.${f.id ?? i}`), all = Array.isArray(f.steps) ? f.steps : [], entries = new Map<string, string>(), jumps: { from: string; to: string; kind: Line["kind"]; when?: string | undefined; if?: string }[] = [], order = new Map<string, number>(), holds: Hold[] = [], fails: { from: string; kind: Line["kind"]; when?: string | undefined; if?: string; step: number; says?: string }[] = [], unput: { from: string; kind: Line["kind"]; when: string; step: number }[] = [], undos: { step: number; first: string; last: string[] }[] = []; let stuck: string | undefined, now = 0;
    if (f.most?.days) holds.push({ id: "most.days", says: `Stops after ${many(f.most.days, "day")}`, short: `up to ${many(f.most.days, "day")}`, does: "limits", open: `flows.${f.id}.most.days` });
    if (f.most?.calls) holds.push({ id: "most.calls", says: `Stops after ${many(f.most.calls, "call")}`, short: `up to ${many(f.most.calls, "call")}`, does: "limits", open: `flows.${f.id}.most.calls` });
    if (f.most?.spend) holds.push({ id: "most.spend", says: `Stops at ${f.most.spend.amount} ${f.most.spend.currency}`, short: `up to ${f.most.spend.amount.toLocaleString("en-GB")} ${f.most.spend.currency}`, does: "limits", open: `flows.${f.id}.most.spend` });
    if (f.one) holds.push({ id: "one", says: `One run at a time for each ${condition(f.one)}`, short: `one for each ${condition(f.one)}`, does: "limits", open: `flows.${f.id}.one` });
    const head = headed ? put({ id: base, kind: "flow", title: f.title ?? human(f.id ?? "work"), ...(f.about ? { says: f.about } : {}), ...(f.id ? { begun: begunWords(f, known, flows) } : {}), at: `flows.${f.id ?? i}`, by: "fixed", holds, takes: Object.keys(f.input ?? {}).map((x) => ({ name: plain(x) })) }, cx0).id : undefined;
    const isStuck = (): string => { if (stuck) return stuck; const who = whoWords(f.stuck), finds = finder(f.stuck, cx0.b), s = put({ id: `${base}.stuck`, kind: "hand over", title: f.stuck ? `Tells ${who}` : "Nobody is told", says: "It cannot go on, and says how far it got.", at: `flows.${f.id ?? i}.stuck`, by: "fixed", who, ...(finds.length ? { finds } : {}), ...(f.stuck ? {} : { bad: true as const }) }, { ...cx0, ...(head ? { in: head } : {}) }); join(s.id, f.stuck ? person() : bad()); return stuck = s.id; };
    let texts: string[] | undefined; const gather = (v: unknown, out: string[]): string[] => { if (typeof v === "string") { if (v.includes("steps.")) out.push(v); } else if (v && typeof v === "object") for (const x of Array.isArray(v) ? v : Object.values(v)) gather(x, out); return out; }, answers = (id: string) => { const said = new RegExp(`steps\\.${id}(?:\\.(?:yes|answer)\\b|\\b(?!\\.))`); return (texts ??= gather(all, [])).some((v) => said.test(v)); };
    const reads = (id: string, after: FlowStep[]) => { const deep = (v: unknown, test: boolean): boolean => typeof v === "string" ? test && mentions(v.replace(/^=\s*/, ""), id) : Array.isArray(v) ? v.some((x) => deep(x, test)) : !!v && typeof v === "object" && Object.entries(v).some(([k, x]) => k === "think" ? typeof x === "string" && x.includes(`steps.${id}`) : deep(x, test || k === "when" || k === "each")); return deep(after, false); };
    const late = (from: string, say: string, at: string, title: string) => { if (f.most?.days) { join(from, isStuck(), "late", `${many(f.most.days, "day")} have gone by`); return; } const l = join(from, bad(), "late", say); tell({ line: l.id, station: from, at, says: `"${title}" waits for ever: say how long, and what happens then`, fixes: [] }); };

    function run(cx: Cx, list: FlowStep[], baseAt: string, pend: Pend): Pend {
      const ends: Pend = [], begun = jumps.length;
      for (const [n, s] of (Array.isArray(list) ? list : []).entries()) {
        if (!s || typeof s !== "object") continue; const sid = s.id ?? String(n), id = `${base}.steps.${sid}`, at = `${baseAt}.${sid}`, title = s.title ?? human(sid), mine = now++; order.set(sid, mine);
        const cxs: Cx = { ...cx, at, out: (from, kind, w, test) => { fails.push({ from, kind, when: w, step: mine, ...(test ? { if: test } : {}) }); } };
        const g = when(cxs, id, at, s.when, pend); if (g.first) entries.set(sid, g.first);
        const enter = (x: string) => { if (!entries.has(sid)) entries.set(sid, x); cx.steps.set(sid, x); }, again = s.again ? [{ id: "again", says: `Tried ${many(s.again.times, "time")}, ${s.again.wait} apart`, short: `${s.again.times} tries, ${s.again.wait} apart`, does: "checks" as const, open: `${at}.again` }] : [];
        const free = (x: string, w?: string) => { cxs.out(x, "failed", w ?? "it cannot go on"); };
        if ("do" in s) {
          const parts = Array.isArray(s.do) ? s.do : [], one = parts.length === 1 && "call" in parts[0]! && !parts[0]!.when ? parts[0] as CallStep : undefined;
          if (one) {
            const r = call(cxs, id, at, title, one.call, one.with, g.pend); enter(r.first); cx.steps.set(sid, r.id); stations.get(r.id)!.holds.push(...again); pend = [...r.pend, ...g.past];
            // What is said about it after it has been used comes too late.
            const st = stations.get(r.id)!, rest = list.slice(n + 1), first = rest.findIndex((x) => uses(callsWith(x), sid)); if (st.effect === "read" && first >= 0 && !reads(sid, rest.slice(0, first + 1))) { fails.push({ from: r.id, kind: "empty", when: `no ${st.gives[0] ?? "answer"} found`, step: mine, says: `Nothing says what happens when "${title}" finds nothing` }); }
          } else {
            const inner = [...new Set(callsIn(parts).map((c) => look(cxs, c).known.effect))], e = put({ id, kind: inner.length ? kindOf(strongest(inner)) : "work out", title, at, by: "fixed", ...(inner.length ? { effect: strongest(inner) } : {}), holds: again }, cxs); meet(g.pend, e.id); enter(e.id);
            pend = [...steps({ ...cxs, in: e.id, steps: new Map(cx.steps), asked: { yes: false } }, parts, id, `${at}.do`, on(e.id)), ...g.past];
          }
        } else if ("think" in s) {
          const e = put({ id, kind: s.agent ? "agent" : "think", title, says: brief(filled(s.think), 160), at, by: "fixed", ...(s.agent ? { who: human(s.agent) } : {}), takes: taken(cx, s.think), gives: Object.keys(s.gives ?? {}).map(plain), holds: again }, cxs); meet(g.pend, e.id); enter(e.id);
          if (s.agent) mentioned.add(s.agent);
          if (s.tools?.length || s.bases?.length) middle({ ...cxs, pre: `${id}/`, in: e.id, steps: new Map(cx.steps) }, e.id, { tools: s.tools, bases: s.bases });
          free(e.id, "it cannot give what is asked for"); pend = [...on(e.id), ...g.past];
        } else if ("ask" in s || "hand" in s) {
          const hands = "hand" in s, asks = hands ? s.say : s.ask, whom = hands ? s.to : s.who, fills = !!s.form && Object.keys(s.form).length > 0, hears = answers(sid) || fills, no: string[] = [], passed: Pend = [];
          const said = (from: string) => { no.push(from); }, gives = s.form ? Object.keys(s.form).map(plain) : [];
          const tooLate = (from: string, w: string) => {
            if (!s.within) return late(from, "nobody answers", at, title);
            if (!s.late) { fails.push({ from, kind: "late", when: w, step: mine, says: `Nothing says what happens when nobody answers "${title}" in ${span(s.within)}` }); return; }
            if ("go" in s.late) jumps.push({ from, to: s.late.go, kind: "late", when: w });
            else if ("stop" in s.late) { const e = put({ id: `${id}.late`, kind: "end", title: brief(filled(s.late.stop)), says: filled(s.late.stop), at: `${at}.late`, by: "fixed" }, cxs); join(from, e.id, "late", w); }
            else { const r = people(cxs, `${id}.late`, `${at}.late`, s.late.ask, [{ from, kind: "late", when: w }], { title: `Asks ${whoWords(s.late.ask)}`, says: filled(asks), no: said, gives, late: (x) => late(x, "nobody answers", `${at}.late`, title) }); passed.push(...r.pend); }
          };
          const r = people(cxs, id, at, whom, g.pend, { title, says: filled(asks), within: s.within, no: said, late: tooLate, gives, takes: taken(cx, hands ? [s.hand, s.say, s.from] : s.ask) }); enter(r.first); const st = stations.get(r.first)!;
          if (s.remind?.length) st.holds.push({ id: "remind", says: `Reminds after ${listed(s.remind)}`, short: `reminds after ${listed(s.remind)}`, does: "tells", open: `${at}.remind` });
          // A no that a later step reads goes on. One that nothing reads ends there, and nobody planned for it.
          const planned = s.no; if (hands) st.holds.push({ id: "hand", says: `${whoWords(whom)} says they have it. If somebody else had it, the work stops.`, short: "says they have it", does: "checks", open: `${at}.hand` });
          if (planned) for (const x of no) { if ("go" in planned) jumps.push({ from: x, to: planned.go, kind: "no", when: "the answer is no" }); else { const e = put({ id: `${id}.no`, kind: "end", title: brief(filled(planned.stop)), says: filled(planned.stop), at: `${at}.no`, by: "fixed" }, cxs); join(x, e.id, "no", "the answer is no"); } }
          else if (hears) { for (const l of r.pend) if (fills) l.when = "filled in"; else delete l.when; for (const x of [...passed]) if (!fills) delete x.when; }
          else for (const x of no) { fails.push({ from: x, kind: "no", when: "the answer is no", step: mine, says: `Nothing says what happens when the answer to "${title}" is no` }); }
          pend = [...r.pend, ...passed, ...g.past];
        } else if ("wait" in s && s.wait && typeof s.wait === "object") {
          const w = s.wait, home = "event" in w && w.event.includes(".") ? homeOf(cx.b, w.event) : undefined, t = "for" in w ? `Waits ${w.for}` : "until" in w ? `Waits until ${condition(w.until)}` : waitsFor(w.event, known, !!home?.use);
          const e = put({ id, kind: "wait", title: s.title ?? t, says: `${t}${"that" in w && w.that ? `, where ${condition(w.that)}` : ""}.`, at, by: "fixed", ...(home?.use ? { platform: home.use.alias ?? home.use.id } : {}) }, cxs); meet(g.pend, e.id); enter(e.id);
          if ("event" in w) { const say = w.within ? `not in ${span(w.within)}` : "it never comes"; if (w.within && w.late) jumps.push({ from: e.id, to: w.late.go, kind: "late", when: say }); else if (w.within) { fails.push({ from: e.id, kind: "late", when: say, step: mine, says: `Nothing says what happens when "${title}" takes longer than ${span(w.within)}` }); } else late(e.id, say, at, title); }
          pend = [...on(e.id), ...g.past];
        } else if ("choose" in s) {
          const e = put({ id, kind: "choose", title, at, by: "fixed", takes: (s.choose ?? []).flatMap((c) => taken(cx, `= ${c.when}`)).filter((x, k, l) => l.findIndex((y) => y.name === x.name) === k) }, cxs); meet(g.pend, e.id); enter(e.id);
          for (const c of s.choose ?? []) { const w = condition(c.when); jumps.push({ from: e.id, to: c.go, kind: /answer is no$/.test(w) ? "no" : /^no /.test(w) ? "empty" : "else", when: w, if: c.when }); }
          jumps.push({ from: e.id, to: s.else, kind: "usual", when: "otherwise" }); pend = g.past;
        } else if ("together" in s) {
          const lanes = (s.together ?? []).filter(Array.isArray), need = s.need === "all" ? "When all are done" : s.need === "any" ? "When the first is done" : `When ${s.need} of ${lanes.length} are done`;
          const e = put({ id, kind: "together", title, at, by: "fixed", holds: again }, cxs); meet(g.pend, e.id); enter(e.id); const j = put({ id: `${id}.join`, kind: "together", title: need, at: `${at}.need`, by: "fixed" }, { ...cxs, in: e.id });
          lanes.forEach((lane, k) => { const last = run({ ...cx, in: e.id }, lane, `${at}.together.${k}`, on(e.id)); meet(last, j.id); }); if (!lanes.length) join(e.id, j.id); pend = [...on(j.id), ...g.past];
        } else if ("each" in s) {
          const e = put({ id, kind: "each", title, says: `Each of ${condition(s.each)}.`, at, by: "fixed", takes: taken(cx, `= ${s.each}`), holds: [...(s.most ? [{ id: "most", says: `At most ${s.most}`, short: `at most ${s.most}`, does: "limits" as const, open: `${at}.most` }] : []), ...(s.at ? [{ id: "at", says: `${s.at} at a time`, short: `${s.at} at a time`, does: "limits" as const, open: `${at}.at` }] : []), ...again] }, cxs); meet(g.pend, e.id); enter(e.id);
          const last = run({ ...cx, in: e.id, item: e.id, steps: new Map(cx.steps) }, s.steps, `${at}.steps`, on(e.id, "for each")).filter((p) => p.from !== e.id); meet(last.map((p) => ({ ...p, kind: "back" as const, when: "the next" })), e.id);
          pend = [...on(e.id, "when all are done"), ...g.past];
        } else if ("run" in s) {
          const e = put({ id, kind: "flow", title, says: `Starts ${titled(s.run)}${s.ends ? " and waits for it to end" : ""}.`, at, by: "fixed", takes: taken(cx, s.with ?? {}) }, cxs); meet(g.pend, e.id); enter(e.id); flowWaits.push({ from: e.id, flow: s.run, kind: "usual", when: "starts it" }); free(e.id, "it cannot be started"); pend = [...on(e.id, s.ends ? "when it has ended" : "goes on"), ...g.past];
        } else if ("clock" in s) {
          const c = f.clocks?.[s.clock], name = c?.about ?? human(s.clock), out = c?.out, tells = out && "tell" in out ? [{ id: "out", says: `Tells ${whoWords(out.tell)} when it runs out`, short: `tells ${whoWords(out.tell)} when it runs out`, does: "tells" as const, open: `flows.${f.id}.clocks.${s.clock}.out` }] : [];
          const e = put({ id, kind: "wait", title, says: s.set === "start" ? `${name}: ${c ? span(c.lasts) : "no time is said"}, counted from here.` : `${name}: ${s.set === "pause" ? "stands still" : s.set === "stop" ? "is over" : "goes on"}.`, at, by: "fixed", holds: s.set === "start" ? tells : [] }, cxs); meet(g.pend, e.id); enter(e.id);
          if (s.set === "start" && out) { const w = `${span(c!.lasts)} have gone by`; if ("go" in out) jumps.push({ from: e.id, to: out.go, kind: "late", when: w }); else if ("stop" in out) { const x = put({ id: `${id}.out`, kind: "end", title: brief(filled(out.stop)), says: filled(out.stop), at: `flows.${f.id}.clocks.${s.clock}.out`, by: "fixed" }, cxs); join(e.id, x.id, "late", w); } }
          pend = [...on(e.id), ...g.past];
        } else if ("stop" in s) {
          const e = put({ id, kind: "end", title: s.title ?? brief(filled(s.stop)), says: filled(s.stop), at, by: "fixed" }, cxs); meet(g.pend, e.id); enter(e.id); pend = g.past;
        }
        // Where it says what comes after it, that is so for one passed over too.
        if (s.then && !("stop" in s)) { if (s.then === "end") ends.push(...pend); else for (const x of pend) jumps.push({ from: x.from, to: s.then, kind: x.kind, when: x.when, ...(x.if ? { if: x.if } : {}) }); pend = []; }
        if (Array.isArray(s.undo) && s.undo.length) {
          const cu: Cx = { ...cxs, steps: new Map(cx.steps), asked: { yes: true }, out: (from, kind) => { if (kind === "failed" || kind === "refused") unput.push({ from, kind, when: kind === "failed" ? "it cannot be put right" : "a rule stops it", step: mine }); else join(from, isStuck(), kind, kind === "no" ? "the answer is no" : undefined); } };
          const before = stations.size, last = steps(cu, s.undo, `${id}.undo`, `${at}.undo`, []), first = [...stations.keys()].slice(before).find((x) => x.startsWith(`${id}.undo`)); if (first) undos.push({ step: mine, first, last: last.map((p) => p.from) });
        }
      }
      // "end" is the end of the list it stands in.
      for (let k = begun; k < jumps.length;) if (jumps[k]!.to === "end") { const [j] = jumps.splice(k, 1); ends.push({ from: j!.from, kind: j!.kind, when: j!.when, if: j!.if }); } else k++;
      return [...pend, ...ends];
    }
    const titled = (id: string) => { const g = cx0.b.flows?.find((x) => x.id === id); return g ? `"${g.title}"` : `"${id}"`; };
    const from: Pend = head ? on(head) : [], cx: Cx = { ...cx0, ...(head ? { in: head } : {}), steps: new Map(), input: head, at: base }, before = stations.size, last = run(cx, all, `flows.${f.id ?? i}.steps`, from);
    const first = head ?? [...stations.keys()].slice(before).find((x) => x.startsWith(base) && !entered(x)) ?? [...stations.keys()][before];
    if (first) { flowIn.set(f.id, first); if (!head && holds.length) stations.get(first)!.holds.push(...holds); }
    if (last.length) meet(last, done());
    if (!all.length) { tell({ station: head ?? "", at: `flows.${f.id ?? i}.steps`, says: `"${f.title ?? f.id}" has no steps yet`, level: "stop" }); if (head) join(head, bad(), "failed", "there are no steps"); }
    for (const j of jumps) { const to = entries.get(j.to), a = [...entries].find(([, v]) => v === j.from)?.[0]; if (to) join(j.from, to, a !== undefined && (order.get(j.to) ?? 0) <= (order.get(a) ?? 0) && j.kind === "usual" ? "back" : j.kind, j.when, undefined, j.if); else { join(j.from, bad(), j.kind, j.when); tell({ station: j.from, at: stations.get(j.from)!.at, says: `It goes to a step called "${j.to}", and there is none`, level: "stop" }); } }
    // What fails for good puts right what came before it, the last first, and then a person hears.
    undos.sort((a, b) => a.step - b.step);
    undos.forEach((u, k) => { for (const x of u.last) join(x, k ? undos[k - 1]!.first : isStuck()); });
    // One that cannot be put right does not keep the others from it.
    for (const x of unput) { const u = undos.findLast((y) => y.step < x.step); join(x.from, u ? u.first : isStuck(), x.kind, x.when); }
    for (const x of fails) { const u = undos.findLast((y) => y.step < x.step), l = join(x.from, u ? u.first : isStuck(), x.kind, x.when, undefined, x.if); if (x.says) tell({ line: l.id, station: x.from, at: stations.get(x.from)!.at, says: x.says }); }
    if (f.stuck === undefined && stuck) tell({ station: stuck, at: `flows.${f.id ?? i}`, says: `Nobody hears when "${f.title ?? f.id}" cannot go on`, level: "stop" });
  }
  const sent = new WeakMap<object, unknown[]>(), callsWith = (v: unknown): unknown[] => { if (!v || typeof v !== "object") return []; let l = sent.get(v); if (!l) sent.set(v, l = sentBy(v)); return l; };
  const sentBy = (v: object): unknown[] => Array.isArray(v) ? v.flatMap(callsWith) : [...("call" in v && "with" in v ? [(v as { with: unknown }).with] : []), ...Object.values(v).flatMap(callsWith)];
  const entered = (id: string) => [...lines.values()].some((l) => l.to === id);
  const mentioned = new Set<string>();

  // ---- putting it together
  const main: Cx = { b: top, pre: "", by: "free", steps: new Map(), at: "", out: () => {} };
  const flows = (Array.isArray(top.flows) ? top.flows : []).filter((f) => f && typeof f === "object"), starts = (Array.isArray(top.starts) ? top.starts : []).filter((s) => s && typeof s === "object"), hasMain = starts.length > 0 || !flows.length, headed = hasMain || flows.length > 1;

  function start(s: Start, id: string, at: string): Pend {
    const w = startWords(s, known), cx: Cx = { ...main, out: (from, kind, say) => { alarm(from, kind, say); } };
    const st = put({ id, kind: "start", on: s.on, title: w.title, ...(w.says ? { says: w.says } : {}), at, by: "fixed", ...(s.on === "event" ? { platform: homeOf(top, `${s.platform}.x`).use?.alias ?? s.platform } : {}), ...(s.on === "message" && top.fronts?.length ? { fronts: top.fronts.map((f) => f.id) } : s.on === "email" && top.fronts?.some((f) => f.id === "email") ? { fronts: ["email"] } : {}), gives: s.on === "message" ? ["what they wrote"] : s.on === "email" ? ["the mail"] : s.on === "file" ? ["the file"] : s.on === "event" || s.on === "webhook" ? [plain(s.on === "event" ? s.event : "what was sent")] : [] });
    const stops: string[] = []; for (const { book, rules } of booksOf(top)) for (const { rule, on: ons } of rules) if (ons.some((o) => o.kind === "start")) { met.add(book.name); st.holds.push(heldBy(rule, book)); if (rule.then.do === "stop") stops.push(st.holds.at(-1)!.short); }
    if (stops.length) join(st.id, idle(), "refused", stopped(stops));
    if (s.on !== "nothing" && s.on !== "condition") return on(st.id);
    const r = call(cx, `${id}.read`, at, undefined, s.call, s.with, on(st.id), { effect: "read" });
    const over = s.on === "condition" ? `${condition(s.figure)} ${s.over !== undefined ? `over ${s.over.toLocaleString("en-GB")}` : `under ${(s.under ?? 0).toLocaleString("en-GB")}`}` : undefined, that = s.on === "nothing" && s.that ? condition(s.that) : undefined;
    join(r.id, idle(), "else", s.on === "condition" ? `not ${over}` : that ?? "it is there"); return [{ from: r.id, kind: "usual", when: over ?? (that ? `not so: ${that}` : "nothing is there") }];
  }
  /** Something went wrong with nobody there to see it. */
  function alarm(from: string, kind: Line["kind"], say?: string): void {
    const w = top.watch, to = w ? `${upper(plain(w.tell.who))} is told` : undefined;
    if (kind === "failed" || kind === "refused" || kind === "late") { if (to) { join(from, end("end.told", to), kind, say); return; } const l = join(from, bad(), kind, say); tell({ line: l.id, station: from, at: "watch", says: "Nobody hears when it cannot go on" }); return; }
    join(from, idle(), kind, say);
  }

  const settings = Object.entries(top.settings ?? {}).filter(([, s]) => s?.call);
  let think: string | undefined, setup: { first: string; last: Pend } | undefined;
  if (hasMain) think = put({ id: "think", kind: "think", title: flows.length || top.team ? "Decides what to do" : "Works out what to do", ...(top.job ? { says: top.job } : {}), at: "instructions", by: "free", takes: (top.abilities?.read ?? []).map((x) => ({ name: x })) }).id;
  if (settings.length) {
    let pend: Pend = [], first = "";
    for (const [name, s] of settings) { const r = call({ ...main, out: (from, kind, say) => alarm(from, kind, say) }, `settings.${name}`, `settings.${name}`, `Looks up ${brief(s.about || plain(name), 34).replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}`, s.call!, s.with, pend, { gives: [plain(name)], effect: "read" }); first ||= r.first; pend = r.pend; }
    setup = { first, last: pend };
  }
  const begin = (pend: Pend, to: string) => { if (setup) { for (const p of pend) join(p.from, setup.first, "else", "the first time it runs"); for (const p of setup.last) join(p.from, to); } meet(pend, to); };

  if (!starts.length && (hasMain || !flows.some((f) => f.starts?.length))) {
    const s = put({ id: "starts", kind: "start", title: "Nothing sets it going yet", at: "starts", by: "fixed", bad: true }); tell({ station: s.id, at: "starts", says: "Nothing sets it going", level: "stop" }); if (think) begin(on(s.id), think); else flowWaits.push(...flows.slice(0, 1).map((f) => ({ from: s.id, flow: f.id, kind: "usual" as const })));
  }
  const before = [...starts.entries()].map(([i, s]) => ({ pend: start(s, `starts.${i}`, `starts.${i}`), talks: s.on === "message" || s.on === "email" }));
  if (think) for (const x of before) begin(x.pend, think);

  const flowStarts = flows.map((f, i) => (Array.isArray(f.starts) ? f.starts : []).map((s, n) => start(s, `flows.${f.id ?? i}.starts.${n}`, `flows.${f.id ?? i}.starts.${n}`)));

  if (think) {
    const T = stations.get(think)!, away = (from: string, kind: Line["kind"], when?: string) => { join(from, think!, kind, when); };
    middle({ ...main, in: think, out: away }, think);
    let passed: Pend | undefined; if (top.team) passed = team({ ...main, out: away }, think, top.team, 1, [top.name]);
    general(T);
    let out: Pend = on(think);
    if (top.handover) {
      const h = top.handover, who = [...new Set((h.to ?? []).map((d) => plain(d.who).replace("person manager", "the person's manager")))], why = [...new Set(["asked", ...(h.on ?? [])])].map((r) => ({ asked: "they ask for a person", rule: "a rule stops it", unsure: "it is not sure", upset: "they are upset", "failed twice": "it failed twice", topic: h.topics?.length ? `the topic is ${listed(h.topics.map((t) => plain(t.name)), "or")}` : "of what it is about", amount: h.over ? `more than ${h.over.amount.toLocaleString("en-GB")}${h.over.currency ? ` ${h.over.currency}` : ""}` : "of the amount", "no right to it": "they have no right to it" } as Record<string, string>)[r] ?? r);
      const desk = h.to?.map((d) => d.where).find((x) => "platform" in x) as { platform: string; tool: string } | undefined, front = h.to?.map((d) => d.where).find((x) => "front" in x) as { front: string } | undefined;
      const s = put({ id: "handover", kind: "hand over", title: `Hands over to ${listed(who, "or") || "a person"}`, says: `When ${listed(why, "or")}.`, at: "handover", by: "fixed", who: listed(who, "or"), ...(desk ? { platform: homeOf(top, `${desk.platform}.x`).use?.alias ?? desk.platform } : {}), ...(front ? { fronts: [front.front] } : {}), holds: (h.after ?? []).map((a, i) => ({ id: `after.${i}`, says: `After ${many(a.minutes, "minute")} with nobody there: ${a.then}`, short: `${a.minutes} minutes, then ${a.then === "next" ? "the next" : a.then}`, does: "limits", open: `handover.after.${i}` })) });
      join(think, s.id, "handed", why[0]); join(s.id, person()); join(s.id, think, "back", "given back");
    } else if (talks) { const l = join(think, end("end.nobody", "Nobody to hand over to", true), "handed", "they ask for a person"); tell({ line: l.id, station: think, at: "handover", says: "Whoever asks for a person gets none: nothing says who takes over" }); }
    if (top.fronts?.length || talks) {
      const a = put({ id: "answer", kind: "answer", title: top.fronts?.length ? `Answers in ${some(top.fronts.map((f) => frontName(f.id, known)), 2)}` : "Answers", at: "fronts", by: "fixed", ...(top.fronts?.length ? { fronts: top.fronts.map((f) => f.id) } : {}) });
      if (top.guards?.links?.length) a.holds.push({ id: "guards.links", says: `Only links to ${listed(top.guards.links)}`, short: `links to ${some(top.guards.links)}`, does: "limits", open: "guards.links" });
      const stops: string[] = []; for (const { book, rules } of booksOf(top)) for (const { rule, on: ons } of rules) if (ons.some((o) => o.kind === "answer" || o.kind === "any")) {
        met.add(book.name); const h = heldBy(rule, book); a.holds.push(h); if (h.does === "stops") stops.push(h.short);
        if (rule.then.do === "ask") { const r = people({ ...main, out: (from, kind, w) => { if (kind === "late") join(from, idle(), kind, w); else away(from, kind, w); } }, `answer.rule.${rule.id}`, h.open, rule.then.who, on(think).map((p) => ({ ...p, kind: "else" as const, when: h.short })), { hold: h, book, within: rule.then.within, says: "Before this is said?" }); meet(r.pend, a.id); }
      }
      if (stops.length) join(a.id, think, "refused", stopped(stops));
      meet([...out, ...(passed ?? [])], a.id); out = on(a.id);
    } else if (passed) out.push(...passed);
    meet(out, done());
    // It can run out of what it is allowed, or the model does not answer.
    const says = "it reaches a limit or the model does not answer"; if (talks && !alone) join(think, end("end.says", "It says it cannot go on"), "failed", says); else alarm(think, "failed", says);
    // Somebody has to be there to say yes.
    const asked = [...stations.values()].filter((s) => s.kind === "ask" && s.who === "the person asking" && !s.id.startsWith("flows."));
    if (asked.length && !talks && !top.rules?.approver) tell({ station: asked[0]!.id, at: "rules.approver", says: "It asks before it writes, and nobody is talking to it when it runs: say who is asked" });
  }

  flows.forEach((f, i) => flow(main, f, i, headed));
  flows.forEach((f, i) => { const to = flowIn.get(f.id); if (!to) { for (const p of flowStarts[i]!) meet(p.map((x) => ({ ...x, kind: "failed" as const, when: "there are no steps" })), bad()); return; } for (const [n, p] of flowStarts[i]!.entries()) { const s = f.starts[n]!; begin(p, think && s.on !== "message" && s.on !== "agent" && !straight(f, s) ? think : to); } if (think) join(think, to, "usual", undefined, true); });
  for (const w of flowWaits) { const to = flowIn.get(w.flow); if (to) join(w.from, to, w.kind, w.when, w.free); else { join(w.from, bad(), w.kind, w.when); tell({ station: w.from, at: stations.get(w.from)!.at, says: `It starts "${w.flow}", and there is no such work`, level: "stop" }); } }
  if (!think && flows[0]) { const f = flowIn.get(flows[0].id); if (f) general(stations.get(f)!); if (top.team) { const lone = { ...top.team, members: top.team.members.filter((m) => !mentioned.has(m.agent)) }; if (lone.members.length && f) tell({ station: f, at: "team", says: `${some(lone.members.map((m) => human(m.agent)))} in its team ${lone.members.length === 1 ? "is" : "are"} given nothing to do` }); } }

  /** What holds over all of it. */
  function general(s: Station): void {
    const r = top.rules, g = top.guards;
    for (const n of r?.never ?? []) if (typeof n === "string") s.holds.push(isPattern(n) ? { id: `never.${n}`, says: `Never ${plain(n.split(".").slice(1).join(" ").replace(/\*/g, ""))} in ${n.startsWith("*") ? "any platform" : nameOf(n.split(".")[0]!, known)}`, short: `never ${plain(n.split(".").slice(-2).join(" ").replace(/\*/g, "")) || "that"}`, does: "stops", open: "rules.never" } : { id: `never.${n}`, says: n, short: shortly(n), does: "tells", open: "rules.never" });
    if (r?.spend && !s.holds.some((h) => h.id === "rules.spend") && ![...stations.values()].some((x) => x.holds.some((h) => h.id === "rules.spend"))) s.holds.push({ id: "rules.spend", says: `No more than ${r.spend.perDay.toLocaleString("en-GB")} ${r.spend.currency} a day`, short: `${r.spend.perDay.toLocaleString("en-GB")} ${r.spend.currency} a day`, does: "limits", open: "rules.spend" });
    if (r?.hide?.length) s.holds.push({ id: "rules.hide", says: `${upper(listed(r.hide.map(plain)))} kept out of the log`, short: `${some(r.hide.map(plain))} not logged`, does: "hides", open: "rules.hide" });
    for (const [i, l] of (g?.limits ?? []).entries()) { const what = listed([...(l.calls ? [many(l.calls, "call")] : []), ...(l.writes ? [many(l.writes, "write")] : [])]); s.holds.push({ id: `guards.limits.${i}`, says: `No more than ${what} a ${l.per}`, short: `${what} a ${l.per}`, does: "limits", open: `guards.limits.${i}` }); }
    if (g?.outside) s.holds.push({ id: "guards.outside", says: g.outside === "hold" ? "A write that uses a value from outside asks a person" : "It is told which values came from outside", short: "values from outside", does: g.outside === "hold" ? "asks" : "tells", open: "guards.outside" });
    if (top.spend) { const one = top.spend, u = one.in === "tokens" ? "tokens" : one.in, all = [...(one.run ? [`${one.run.toLocaleString("en-GB")} ${u} a run`] : []), ...(one.day ? [`${one.day.toLocaleString("en-GB")} ${u} a day`] : []), ...(one.person ? [`${one.person.toLocaleString("en-GB")} ${u} a person a day`] : [])]; if (all.length) s.holds.push({ id: "spend", says: `The model may use ${listed(all)}`, short: all[0]!, does: "limits", open: "spend" }); }
    for (const { book, rules } of booksOf(top)) for (const { on: ons } of rules) if (ons.some((o) => o.kind === "tool" && flows.some((f) => fits(o.name, f.id)))) met.add(book.name);
  }

  // ---- what does not hold together
  for (const { book, rules } of booksOf(top)) if (rules.length && !met.has(book.name)) tell({ station: think ?? [...stations.keys()][0]!, at: "rules.books", says: `Nothing it does is covered by the rules in "${book.title}"` });
  const used = new Set([...stations.values()].flatMap((s) => [s.platform, ...(s.finds ?? []).map((f) => f.platform)]));
  for (const p of top.platforms ?? []) if (p && !used.has(p.alias ?? p.id)) tell({ station: think ?? [...stations.keys()][0]!, at: `platforms.${p.alias ?? p.id}`, says: `${nameOf(p.alias ?? p.id, known)} is connected and nothing uses it` });
  const list = [...stations.values()];
  const led = new Set([...lines.values()].map((l) => l.to)); for (const x of list) if (x.kind !== "start" && !led.has(x.id)) tell({ station: x.id, at: x.at, says: `Nothing leads to "${x.title}"`, level: "stop" }), (x.wrong ??= []).push("Nothing leads to it");
  const astray: string[] = [], whereIs = (at: string) => { const [, id, , step] = at.split("."), f = at.startsWith("flows.") ? flows.find((x, i) => String(x.id ?? i) === id) : undefined; return f ? [f.title ?? f.id, step && at.includes(".steps.") ? step.replace(/_/g, " ") : ""].filter(Boolean).join(", ") : at.startsWith("tools.") && id ? human(id) : ""; };
  for (const p of known.problems ?? []) if (p.level === "stop") { const s = list.filter((x) => x.at && !x.agent && (p.at === x.at || p.at.startsWith(`${x.at}.`))).sort((a, b) => b.at.length - a.at.length)[0]; if (s) { if (!s.wrong?.includes(p.says)) (s.wrong ??= []).push(p.says); } else if (!/^(?:platforms|fronts|host|model|tests)\b/.test(p.at)) { const w = whereIs(p.at), says = p.at === "agent.yaml" ? `Its file ${p.says}` : `${w ? `${w}: ` : ""}${p.says}`; if (!astray.includes(says)) astray.push(says); } }

  const out: Path = { agent: top.name, title: top.title, revision: known.revision ?? "", stations: sorted(list), lines: [...lines.values()], short: [], usual: [], loose, ...(astray.length ? { astray } : {}) };
  out.usual = usually(out, top); out.short = shorten(out); return out;
}

/** Starts first and ends last; between them, as the blueprint has them, with what is inside a thing right after it. */
function sorted(all: Station[]): Station[] {
  const within = new Map<string | undefined, Station[]>(); for (const s of all) { const k = s.in && all.some((x) => x.id === s.in) ? s.in : undefined; (within.get(k) ?? within.set(k, []).get(k)!).push(s); }
  const place = (s: Station) => s.kind === "start" ? 0 : s.id.startsWith("starts.") ? 1 : s.id.startsWith("settings.") ? 2 : s.id === "think" ? 3 : s.id.startsWith("answer.") ? 5 : s.id === "answer" ? 6 : s.kind === "end" && !s.in ? 9 : s.id === "handover" ? 7 : 8;
  // Inside a thing: where side by side work meets again is last, and what puts things right comes after what it puts right.
  const inner = (s: Station) => s.id.endsWith(".join") ? 1 : s.id.includes(".undo.") ? 2 : s.id.endsWith(".stuck") ? 3 : 0;
  const walk = (k: string | undefined): Station[] => { const own = within.get(k) ?? []; return own.toSorted(k === undefined ? (a, b) => place(a) - place(b) : (a, b) => inner(a) - inner(b)).flatMap((s) => [s, ...walk(s.id)]); };
  return walk(undefined);
}
