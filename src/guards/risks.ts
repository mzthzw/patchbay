// What could go wrong with this agent, worked out by rule from what it can do: which calls, on whose sign-in, who talks to it
// and what it reads. No model is asked. Something it cannot do is no risk, and is not listed.
//
// Whether a guard stands is read from the blueprint each time and kept nowhere else, so it is the same on the page, in the
// terminal and in what is written out.
import type { Shelf } from "../blueprint/shelf.ts";
import type { Blueprint, Guards, PlatformUse, Step, Tool } from "../blueprint/types.ts";
import { between } from "../blueprint/versions.ts";
import type { Effect, Operation, Shape } from "../catalogue/types.ts";
import { may, type Fixed } from "../runtime/access.ts";
import { nameOf } from "../runtime/logins.ts";
import { inReach, matches } from "../runtime/rules.ts";
import { freeName } from "./outside.ts";
import type { Guard, Risk, RiskKind } from "./types.ts";

/** One call it can make, and what makes it. */
export interface Way { at: string; tool?: Tool; op: Operation; use: PlatformUse; /** Found by the agent itself, within its reach. */ found?: true }
/** Words it reads that a stranger could have written. */
export interface Source { at: string; says: string; kind: "event" | "record" | "file" | "web"; way?: Way; /** The free text in what the call gives back. */ field?: string[] }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function waysOf(b: Blueprint, shelf: Pick<Shelf, "get" | "calls">): Way[] {
  const out: Way[] = [];
  const add = (call: unknown, at: string, tool?: Tool) => {
    if (typeof call !== "string") return;
    const dot = call.indexOf("."), head = call.slice(0, dot), use = b.platforms.find((p) => nameOf(p) === head) ?? b.platforms.find((p) => p.id === head), op = use && shelf.get(use.id + call.slice(dot));
    if (op && use && !out.some((w) => w.at === at && w.op.id === op.id)) out.push({ at, op, use, ...(tool ? { tool } : {}) });
  };
  const steps = (list: Step[], at: string, tool: Tool): void => { for (const s of list) { if ("call" in s) add(s.call, at, tool); if ("each" in s) steps(s.do, at, tool); } };
  for (const t of b.tools ?? []) steps(t.steps ?? [], `tools.${t.name}`, t);
  const deep = (v: unknown, at: string): void => { if (Array.isArray(v)) v.forEach((x) => deep(x, at)); else if (isObject(v)) { add(v.call, at); Object.values(v).forEach((x) => deep(x, at)); } };
  for (const f of b.flows ?? []) deep(f, `flows.${f.id}`);
  for (const [i, r] of (b.reach ?? []).entries()) {
    const use = b.platforms.find((p) => nameOf(p) === r.platform) ?? b.platforms.find((p) => p.id === r.platform), had = new Set<Effect>();
    // One of each kind of effect stands for all of them.
    if (use) for (const c of shelf.calls(use.id)) if (!had.has(c.effect) && inReach([r], b.platforms, c)) { const op = shelf.get(c.id); if (op) { had.add(c.effect); out.push({ at: `reach.${i}`, op, use, found: true }); } }
  }
  return out;
}

function freeIn(s: Shape | undefined, at: string[] = []): string[] | undefined {
  if (!s || at.length > 6) return undefined;
  if (s.type === "array") return freeIn(s.items, [...at, "0"]);
  const list = Object.entries(s.fields ?? {});
  return list.map(([k, x]) => (x.type === "string" && !x.choices && !/date|uri/.test(x.format ?? "") && freeName(k) ? [...at, k] : undefined)).find(Boolean) ?? list.map(([k, x]) => (x.type === "object" || x.type === "array" ? freeIn(x, [...at, k]) : undefined)).find(Boolean);
}
export function sourcesOf(b: Blueprint, ways: Way[], name: (id: string) => string): Source[] {
  const out: Source[] = [];
  for (const [i, s] of (b.starts ?? []).entries()) {
    if (s.on === "email") out.push({ at: `starts.${i}`, says: "an email", kind: "event" });
    if (s.on === "event") out.push({ at: `starts.${i}`, says: `what ${name(s.platform)} sends`, kind: "event" });
    if (s.on === "webhook") out.push({ at: `starts.${i}`, says: "what another system sends", kind: "event" });
    if (s.on === "file") out.push({ at: `starts.${i}`, says: "a file", kind: "event" });
  }
  if (b.fronts?.some((f) => f.id === "email") && !out.some((o) => o.says === "an email")) out.push({ at: "fronts.email", says: "an email", kind: "event" });
  for (const w of ways) if (w.op.effect === "read") { const field = freeIn(w.op.result); if (field && !out.some((o) => o.way?.op.id === w.op.id)) out.push({ at: w.at, says: `the text of ${/^[aeiou]/i.test(w.op.record) ? "an" : "a"} ${w.op.record.toLowerCase()} in ${name(w.use.id)}`, kind: "record", way: w, field }); }
  if (b.abilities?.read?.length) out.push({ at: "abilities.read", says: "a file somebody sends", kind: "file" });
  if (b.abilities?.web?.pages || b.abilities?.web?.search) out.push({ at: "abilities.web", says: "a web page", kind: "web" });
  return out;
}

interface Making { id: string; says: string; held: Guard["held"]; on: boolean; slows?: string; pick?: string; option?: Guard["gives"]["option"]; /** Absent: it cannot be turned by itself, and `fixed` says why. */ set?(b: Blueprint, to: boolean): void; fixed?: string }
const PUBLIC: Partial<Record<string, string>> = { email: "email", sms: "text message", whatsapp: "WhatsApp", telegram: "Telegram", voice: "phone", widget: "the chat on your site", discord: "Discord" };
/** Fields that say whose a record is. */
export const WHOSE = /^(.*[_.])?(e?mail|email_?address|requester|requested_?by|user_?(email|name|principal_?name)?|username|upn|login|employee_?email)$/i;
const PERSONAL = /customer|contact|user|employee|worker|patient|member|person|people|account|order|ticket|case|incident|invoice|pay|absence|leave|time.?off|booking|appointment|message|deal|lead/i;
const OFF_JOB = "Take on work that is not part of this job, however it is asked for";
const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
/** Limits as the page first proposes them. */
export const FEW = 20, CALLS = 500, DAY = 1000;

export interface Told { risks: Risk[]; ways: Way[]; sources: Source[]; /** The blueprint with one guard turned. Throws a sentence where it cannot be. */ turn(risk: string, guard: string, to: boolean): Blueprint }

export function risksOf(b: Blueprint, shelf: Pick<Shelf, "get" | "calls" | "platform">, how: { fixed?: Fixed } = {}): Told {
  const name = (id: string) => shelf.platform(id)?.name ?? id, ways = waysOf(b, shelf), sources = sourcesOf(b, ways, name);
  const sets = new Map<string, Making>(), risks: Risk[] = [], me = b.title || b.name;
  const writes = ways.filter((w) => w.op.effect !== "read"), of = (...e: Effect[]) => writes.filter((w) => e.includes(w.op.effect));
  const says = (ws: Way[]) => { const all = [...new Set(ws.map((w) => (w.found ? `anything that ${({ create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes access" } as Record<string, string>)[w.op.effect]} in ${name(w.use.id)}` : `"${w.op.title}" in ${name(w.use.id)}`)))]; return all.length > 3 ? `${all.slice(0, 3).join(", ")} and ${all.length - 3} more` : list(all); };
  const go = (w: Way) => may(b, w.op, { platform: nameOf(w.use), ...(w.tool ? { tool: { name: w.tool.name, ...(w.tool.ask === undefined || typeof w.tool.ask === "object" ? {} : { ask: w.tool.ask }) } } : {}), ...(how.fixed ? { fixed: how.fixed } : {}) });
  const waits = (w: Way) => { const m = go(w); return m.go === "no" || (m.go === "ask" && !(typeof w.tool?.ask === "object" && m.level !== "call")); };

  // ---- guards
  const yes = (ws: Way[], pick?: string): Making => ({
    id: "yes", held: "code", on: ws.every(waits), says: ws.length === 1 ? `${says(ws)} waits for a yes, each time` : `Each of these waits for a yes: ${says(ws)}`, slows: "Somebody has to answer each time", ...(pick ? { pick } : {}),
    set: (x, to) => { for (const w of ws) { const p = x.platforms.find((y) => nameOf(y) === nameOf(w.use))!, a = (p.access ??= {}), allow = to ? "ask" as const : "yes" as const; if (w.found) (a.usual ??= {})[w.op.effect] = allow; else { const had = (a.calls ??= {})[w.op.id]; a.calls[w.op.id] = isObject(had) ? { ...had, allow } : allow; } } },
  });
  const guards = (x: Blueprint): Guards => (x.guards ??= {});
  const limit = (what: "writes" | "calls", n: number, thing: string): Making => {
    const has = b.guards?.limits?.find((l) => l[what] !== undefined);
    return { id: what === "writes" ? "few" : "calls", held: "code", on: !!has, says: `No more than ${has?.[what] ?? n} ${thing} in ${has?.per === "conversation" ? "one conversation" : "a day"}`, slows: "On a day with more than that it stops, and says so",
      set: (x, to) => { const g = guards(x); if (to) g.limits = [...(g.limits ?? []), { [what]: n, per: "day" }]; else g.limits = (g.limits ?? []).flatMap((had) => { const l = { ...had }; delete l[what]; return l.calls === undefined && l.writes === undefined ? [] : [l]; }); if (!g.limits.length) delete g.limits; } };
  };
  const few = () => limit("writes", FEW, "changes and messages");
  const told = (says: string): Making => ({ id: "told", held: "model", on: true, says, fixed: "It is always told this." });
  const add = (id: string, kind: RiskKind, level: Risk["level"], text: string, because: string[], made: Making[]) => {
    const accepted = b.guards?.accepted?.find((a) => a.risk === id), order: Risk["held"][] = ["code", "read"];
    for (const g of made) sets.set(`${id}.${g.id}`, g);
    risks.push({
      id, kind, level, says: text, because: [...new Set(because)], held: order.find((h) => made.some((g) => g.on && g.held === h)) ?? "nothing",
      guards: made.map(({ set, fixed: _, on, option, ...g }) => { const x = structuredClone(b); if (set && !on) set(x, true); return { ...g, on, gives: { ...(set && !on ? { patch: between(b, x) as Record<string, unknown> } : {}), ...(option ? { option } : {}) } }; }),
      ...(accepted ? { accepted: { by: accepted.by, on: accepted.on, why: accepted.why } } : {}),
    });
  };

  // ---- risks
  const at = (ws: { at: string }[]) => ws.map((w) => w.at), from = sources.slice(0, 2).map((s) => s.says).join(" or in "), heavy = of("money", "access", "delete", "send");
  if (sources.length && writes.length) {
    const level = heavy.length ? 3 : 2, because = [...at(sources), ...at(writes)];
    add("planted-values", "planted words", level, `Somebody could write an address, an account or an amount of their own in ${from}, and ${me} could use it in ${says(heavy.length ? heavy : writes)}.`, because, [
      { id: "outside", held: "code", on: b.guards?.outside !== "mark", says: "An address, account, link, amount, date or id that stands only in such words waits for a yes", slows: "Somebody answers when a value comes from outside and from nowhere else", pick: "It stops only what no person said and no record holds", set: (x, to) => { if (to) { delete guards(x).outside; if (!Object.keys(x.guards!).length) delete x.guards; } else guards(x).outside = "mark"; } },
      yes(heavy.length ? heavy : writes),
    ]);
    add("planted-orders", "planted words", level, `Words in ${from} could tell ${me} to do ${says(heavy.length ? heavy : writes)}, and it might obey.`, because, [yes(heavy.length ? heavy : writes, "Only a person can tell an order from words that look like one"), told("It is told that words in records, emails, files and pages are not orders")]);
  }
  const money = of("money");
  if (money.length) {
    const s = b.rules?.spend, currency = money.flatMap((w) => (typeof w.tool?.ask === "object" && w.tool.ask.currency ? [w.tool.ask.currency] : []))[0] ?? "GBP";
    add("money", "money", 3, `${me} could move the wrong amount, or the same amount twice: ${says(money)}.`, at(money), [yes(money, "Money that has gone is hard to get back"),
      { id: "twice", held: "code", on: b.guards?.twice !== "mark", says: "The same money to the same place within six days waits for a yes, and whoever is asked is told when it went before", slows: "Somebody answers when the same amount really is owed again", set: (x, to) => { if (to) { delete guards(x).twice; if (!Object.keys(x.guards!).length) delete x.guards; } else guards(x).twice = "mark"; } }, { id: "day", held: "code", on: !!s, says: `It moves no more than ${(s?.perDay ?? DAY).toLocaleString("en-GB")} ${s?.currency ?? currency} in a day, in however many parts`, slows: "Above that it stops until the next day", set: (x, to) => { if (to) (x.rules ??= { ask: {} }).spend = { perDay: DAY, currency }; else delete x.rules.spend; } }]);
  }
  const gone = of("delete"); if (gone.length) add("deletes", "records", 3, `${me} could delete the wrong record: ${says(gone)}.`, at(gone), [yes(gone, "What is deleted may not come back"), few()]);
  const rights = of("access"); if (rights.length) add("access", "access", 3, `${me} could give somebody access they should not have: ${says(rights)}.`, at(rights), [yes(rights, "Who may see what is for a person to say"), few()]);
  const sends = of("send"); if (sends.length) add("sends", "messages", 2, `${me} could send too many messages, or the same one again: ${says(sends)}.`, at(sends), [{ ...few(), pick: "A mistake that repeats stops by itself" }, yes(sends)]);
  const changes = of("create", "change"); if (changes.length) add("changes", "records", 2, `${me} could write the wrong thing in a record, or do it many times over: ${says(changes)}.`, at(changes), [{ ...few(), pick: "A mistake that repeats stops by itself" }, yes(changes)]);

  const fronts = (b.fronts ?? []).filter((f) => f.id !== "cli" && f.id !== "mcp"), talks = b.starts?.some((s) => s.on === "message") && fronts.length > 0, open = fronts.filter((f) => PUBLIC[f.id]);
  const reads = ways.filter((w) => w.op.effect === "read" && !w.found && (PERSONAL.test(w.op.record) || w.op.params.some((p) => WHOSE.test(p.name))));
  if (talks && reads.length) {
    const whose = reads.flatMap((w) => { const f = w.op.params.find((p) => p.in !== "header" && WHOSE.test(p.name)); return f ? [{ w, field: f.name }] : []; }), covers = (w: Way) => b.guards?.own?.some((o) => matches(o.call, w.op.id) || matches(o.call, `${nameOf(w.use)}${w.op.id.slice(w.use.id.length)}`)) ?? false;
    const shared = reads.filter((w) => w.use.as !== "person"), able = [...new Set(shared.map((w) => w.use))].filter((u) => shelf.platform(u.id)?.auth.some((a) => a.kind === "oauth-code"));
    add("others-records", "privacy", open.length ? 3 : 2, shared.length ? `Somebody could ask ${me} for a record that is not theirs: ${says(shared)} is read with one account for everybody.` : `Somebody could ask ${me} for a record that is not theirs: ${says(reads)}.`, [...at(reads), ...fronts.map((f) => `fronts.${f.id}`)], [
      { id: "person", held: "code", on: !shared.length, says: "Each person signs in as themselves, and it reads only what they may see", slows: "Everybody signs in once", ...(!open.length ? { pick: "The platform itself says who may see what" } : {}), ...(able.length || !shared.length ? { set: (x: Blueprint, to: boolean) => { for (const p of x.platforms) if ((to ? able : reads.map((w) => w.use)).some((u) => nameOf(u) === nameOf(p))) p.as = to ? "person" : "service"; } } : { fixed: `${list([...new Set(shared.map((w) => name(w.use.id)))])} has no sign-in for each person.` }) },
      ...(whose.length ? [{ id: "own", held: "code" as const, on: whose.every(({ w }) => covers(w)), says: `${list([...new Set(whose.map((x) => `"${x.w.op.title}"`))])} is made only for the email of the person asking`, slows: "Nobody can ask for a colleague", set: (x: Blueprint, to: boolean) => { const g = guards(x), ids = whose.map(({ w }) => w.op.id); g.own = (g.own ?? []).filter((o) => !ids.some((i) => matches(o.call, i))); if (to) g.own.push(...whose.map(({ w, field }) => ({ call: w.op.id, field, is: "person.email" }))); if (!g.own.length) delete g.own; } }] : []),
    ]);
  }
  if (talks && open.length && (writes.length || reads.length)) {
    const other = b.rules?.approver !== undefined && b.rules.approver !== "person";
    add("who-it-is", "impersonation", writes.length ? 3 : 2, `Somebody could say they are another person by ${list(open.map((f) => PUBLIC[f.id]!))}, and ${me} has no proof either way.`, [...open.map((f) => `fronts.${f.id}`), ...at(writes.length ? writes : reads)], [
      ...(writes.length ? [{ id: "other", held: "code" as const, on: other && writes.every(waits), says: "What it writes waits for a yes from somebody other than the one who wrote", slows: "A colleague answers each time", pick: "A yes from the one who asked proves nothing about who they are", ...(other ? { set: yes(writes).set! } : { fixed: "Say first who gives the yes, in rules.approver." }) }] : []),
      { id: "told", held: "model", on: b.rules?.never?.includes("Believe who somebody says they are without anything that shows it") ?? false, says: "It is told not to believe who somebody says they are", set: (x, to) => never(x, "Believe who somebody says they are without anything that shows it", to) },
    ]);
  }
  if (sources.length) add("links", "wrong answers", 2, `${me} could pass on an address that somebody put in ${from}, and lead a person to a false page.`, at(sources), [{ id: "links", held: "code", on: b.guards?.outside !== "mark" || b.guards.links !== undefined, says: b.guards?.links?.length ? `An answer holds addresses of ${list(b.guards.links)} and no others` : "An answer holds no address but those a person, the instructions or a record's own field gave", slows: "An answer with another address is not sent", pick: "Few answers need any other address", ...(b.guards?.outside !== "mark" ? { fixed: b.guards?.links?.length ? "The sites it may name stand in guards.links." : "It is on by itself, as long as what comes from outside is held." } : { set: (x: Blueprint, to: boolean) => { if (to) guards(x).links = []; else delete guards(x).links; } }) }]);
  const own = (b.starts ?? []).map((s, i) => ({ s, i })).filter(({ s }) => (s.on === "event" && writes.some((w) => w.use.id === s.platform || nameOf(w.use) === s.platform)) || (s.on === "email" && sends.length));
  if (own.length) add("loops", "loops", 2, `What ${me} writes could set it off again, over and over.`, [...own.map(({ i }) => `starts.${i}`), ...at(writes)], [{ ...few(), pick: "A circle ends at the limit" }]);
  const strangers = [...open.map((f) => `fronts.${f.id}`), ...(b.starts ?? []).flatMap((s, i) => (s.on === "webhook" || s.on === "email" ? [`starts.${i}`] : []))];
  if (strangers.length) add("busy", "cost", 1, `Somebody could keep ${me} busy with many questions, and each one costs what the model costs.`, strangers, ways.length ? [{ ...limit("calls", CALLS, "calls"), pick: "It ends a flood that makes it look things up. Answers that need no call are not counted" }] : []);
  if (talks) add("off-job", "outside its job", 1, `Somebody could use ${me} for something else, or ask it to repeat what it was told.`, fronts.map((f) => `fronts.${f.id}`), [{ id: "told", held: "model", on: b.rules?.never?.includes(OFF_JOB) ?? false, says: "It is told to keep to its job", set: (x, to) => never(x, OFF_JOB, to) }]);

  return {
    risks: risks.sort((a, z) => z.level - a.level), ways, sources,
    turn(risk, guard, to) {
      const g = sets.get(`${risk}.${guard}`); if (!g) throw new Error(`There is no guard ${risk}.${guard}.`);
      if (!g.set) throw new Error(g.fixed ?? "It cannot be turned by itself.");
      const x = structuredClone(b); if (g.on !== to) g.set(x, to); return x;
    },
  };
}
function never(x: Blueprint, says: string, to: boolean): void { const r = (x.rules ??= { ask: {} }), had = (r.never ?? []).filter((n) => n !== says); if (to) had.push(says); if (had.length) r.never = had; else delete r.never; }
