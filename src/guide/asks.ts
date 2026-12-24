// The questions, each with when it matters, what stands now, what the guide would pick, and what an answer changes. A
// question is only here while its answer would change something for this agent.
import { patched } from "../blueprint/file.ts";
import { BLUEPRINT } from "../blueprint/schema.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Allow, Blueprint, Front, FrontId, HostId, PlatformUse, Start, Tool } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Handover, Place, Watch } from "../live/types.ts";
import { EXACT, FRONTS, frontFace, HOSTS, hostFace, NAMES, platformName, system, SYSTEMS, type SystemId, WORK } from "./known.ts";
import { alone, asking, callOf, followUp, joined, lay, outside, rights, talked, toolOf, useOf, whole, withCalls, without as drop } from "./lay.ts";
import { companyOf, weekCron } from "../options/company.ts";
import { added, keep } from "./parts.ts";
import { actionsIn, homeOf, plan, platformsIn, type Meant } from "./plan.ts";
import { read, timesIn, untimed, type Reading } from "./read.ts";
import { jobOf, titleOf } from "./say.ts";
import type { Ask, Choice, Done, Seen } from "./types.ts";
import { all, cap, cut, lead, plural, spaced, uniq } from "./words.ts";
/** The part of a limit on use that is asked for here; whatever else stands beside it is left as it is. */
interface Spend { day?: number; in: string; zone?: string }

export interface Question {
  ask: Ask;
  /** Earlier ones settle more. */
  order: number;
  /** Asked beside others of the same group. */
  group: string;
  /** What stands in the blueprint. */
  now?: unknown;
  /** Settled without asking, and by what. */
  known?: string;
  did(value: unknown): string;
  /** The agent with the answer in it. Throws `Unfit` for an answer that cannot be used. */
  set(value: unknown): Blueprint;
  run?(value: unknown): Done["run"];
}
export class Unfit extends Error {}

const WRITES: Effect[] = ["create", "change", "delete", "send", "money", "access"];
const place = (key: string) => key in BLUEPRINT.properties!;
const DAILY = 2_000_000;

/** What follows from the words alone, kept while they stay the same: the same questions are worked out several times for one answer. */
const KEPT = new WeakMap<Shelf, Map<string, unknown>>();
function once<T>(shelf: Shelf, key: string, make: () => T): T {
  let m = KEPT.get(shelf); if (!m) KEPT.set(shelf, (m = new Map()));
  if (!m.has(key)) { if (m.size > 400) m.clear(); m.set(key, make()); }
  return m.get(key) as T;
}

export function questions(seen: Seen, shelf: Shelf): Question[] {
  const b = whole(seen.blueprint), out: Question[] = [];
  const text = b.asked || b.job, r = once(shelf, `read ${text}`, () => read(text, shelf.platforms()));
  const firm = companyOf(seen.house), zone = firm.zone ?? seen.zone ?? "UTC", now = new Date().toISOString();
  const uses = uniq([...(seen.uses ?? []), ...(firm.platforms ?? [])]), week = weekCron(firm);
  const lone = alone(b), talks = talked(b), out_ = outside(b.fronts);
  const name = (id: string) => platformName(shelf, id);
  const effect = (t: Tool): Effect[] => t.steps.flatMap(function go(s): Effect[] { return "call" in s ? [shelf.get(s.call)?.effect ?? "read"] : "do" in s ? s.do.flatMap(go) : []; });
  const at = (t: Tool) => uniq(t.steps.flatMap(function go(s): string[] { return "call" in s ? [s.call.split(".")[0]!] : "do" in s ? s.do.flatMap(go) : []; }));
  const does = new Set([...b.tools.flatMap(effect), ...(b.reach ?? []).flatMap((x) => x.effects)]);
  const q = (ask: Omit<Ask, "level"> & { level?: Ask["level"] }, order: number, rest: Omit<Question, "ask" | "order" | "group"> & { group?: string }) => out.push({ ask: { level: "basic", ...ask }, order, group: rest.group ?? ask.step, ...rest });
  const copy = () => structuredClone(b);
  const one = (value: unknown, choices: Choice[] | undefined, id: string) => { const v = String(value ?? ""); if (!choices?.some((c) => c.id === v)) throw new Unfit(`"${v}" is not one of the answers to ${id}: ${choices?.map((c) => c.id).join(", ")}`); return v; };

  // ---- the job
  const thin = !b.job || b.job.split(/\s+/).length < 3;
  q({ id: "job", step: "job", ask: "What should it do?", why: "Everything else follows from this. Say it as you would to a new colleague.", kind: "words", long: true, like: "Every morning, find invoices in Xero more than 14 days late and draft a polite reminder from me in Outlook.", before: "try" }, 10,
    { now: b.job || undefined, ...(thin ? {} : { known: "It is what you wrote" }), did: () => "The job is written down", set: (v) => { const s = String(v ?? "").trim(); if (!s) throw new Unfit("Say what it should do."); const x = copy(); x.job = jobOf(s); x.asked ??= s; x.title ||= titleOf(s); return x; } });
  if (thin && !b.tools.length) return out;

  // ---- which systems
  const meant = once(shelf, `meant ${uses.join()} ${text}`, () => platformsIn(r, shelf, uses));
  const adding = (x: Blueprint, id: string, systems: SystemId[]): Blueprint => {
    if (!shelf.platform(id)) return x;
    // As if it had been there from the start: its limits and its part in work that lasts come with it.
    const p = plan(text, shelf, { uses: [id, ...uses], zone }), mine = p.platforms.filter((y) => y.platform === id);
    if (mine.length) return askAll(patched(x, lay({ ...(({ host: _, ...rest }) => rest)(p), platforms: mine, actions: p.actions.filter((a) => a.platform === id), starts: [], fronts: [], knowledge: [], kept: [] }, shelf, { base: x, zone, now })) as Blueprint);
    const next = joined(structuredClone(x), id, shelf);
    const m: Meant = { id, platform: id, name: name(id), sure: "said", why: "", systems };
    return askAll(withCalls(next, actionsIn(r, [m], shelf, lone && out_).map((a) => ({ call: a.call, says: a.says })), shelf, zone));
  };
  const without = (x: Blueprint, id: string, systems: SystemId[]): Blueprint => {
    const calls = new Set(actionsIn(r, [{ id, platform: id, name: id, sure: "said", why: "", systems }], shelf, false).map((a) => a.call));
    const mine = x.tools.filter((t) => at(t).length === 1 && at(t)[0] === id), off = mine.filter((t) => { const c = callOf(t); return c && calls.has(c); });
    const gone = off.length >= mine.length ? [`platforms.${id}`] : off.map((t) => `tools.${t.name}`);
    return gone.length ? drop(x, gone, shelf).blueprint : x;
  };
  const askAll = (x: Blueprint) => asking(x, shelf);
  const need = (id: string) => shelf.platform(id) && !shelf.count(id);
  const pull = (id: string) => ({ command: `pull ${id}`, says: `Gets ${name(id)}'s calls onto this machine`, again: true as const });

  if (!meant.length && !b.platforms.length && !b.knowledge?.length) {
    const some = uniq([...uses, "microsoft-graph", "gmail", "slack", "hubspot", "xero", "shopify", "google-drive"]).filter((id) => shelf.platform(id)).slice(0, 8);
    q({ id: "platforms", step: "platforms", ask: "Which systems does it work in?", why: "What it can look up and do comes from them. None were named in the job.", kind: "many", choices: [...some.map((id) => ({ id, label: name(id), about: shelf.platform(id)!.does, logo: id })), { id: "none", label: "None", about: "It answers from what it is given" }], other: "Another system", pick: { value: ["none"], why: "None was named. One can be added at any time" }, before: "try" }, 20,
      { now: undefined, did: (v) => (chosen(v).length ? `Works in ${all(chosen(v).map(name))}` : "Works in no system"), set: (v) => chosen(v).reduce((x, id) => { if (!shelf.platform(id)) throw new Unfit(`${id} is not in the catalogue. \`patchbay add <address or file>\` brings it in.`); return need(id) ? x : adding(x, id, []); }, copy()), run: (v) => { const id = chosen(v).find(need); return id ? pull(id) : undefined; } });
  }
  function chosen(v: unknown): string[] { return (Array.isArray(v) ? v : [v]).map((x) => idOf(String(x), shelf)).filter((x) => x && x !== "none"); }
  for (const m of meant) {
    const here = m.platform && b.platforms.some((p) => p.id === m.platform) ? m.platform : undefined;
    if (m.sure === "said" && here) continue;
    if (m.sure === "said") {
      // Named, and its calls are not on this machine, or it is in no catalogue.
      const id = m.platform!, get = need(id);
      if (!get && shelf.platform(id)) continue; // Taken out since, by somebody who meant it.
      q({ id: `platforms.${id}`, step: "platforms", ask: get ? `Get what ${m.name} can do onto this machine?` : `${m.name} is not in the catalogue. Leave it out for now?`, why: get ? "It is fetched once from the vendor's own description. No login is needed." : `Its API description brings it in: \`patchbay add <address or file>\`. The rest can be built first.`, kind: "one", choices: get ? [{ id: "get", label: "Get it", leads: "What it can do there is laid out next" }, { id: "none", label: `Leave ${m.name} out` }] : [{ id: "none", label: "Leave it out for now" }], pick: { value: get ? "get" : "none", why: get ? m.why : "Everything else can be built without it" }, before: "try", plain: { ask: get ? `It needs to learn what ${m.name} can do. Get that now?` : `${m.name} is new to this program. Go on without it for now?`, why: get ? "It takes a minute or two and you sign in to nothing." : "Somebody technical can add it later." } }, 18,
        { now: undefined, did: (v) => (v === "get" ? `Works in ${m.name}` : `${m.name} is left out for now`), set: (v) => (v === "get" && !need(id) && shelf.platform(id) ? adding(copy(), id, m.systems) : copy()), run: (v) => (v === "get" && need(id) ? pull(id) : undefined) });
      continue;
    }
    const s = system(m.id as SystemId); if (!s) continue;
    const serving = b.platforms.find((p) => s.from.includes(p.id))?.id;
    const choices: Choice[] = [...uniq([...(serving ? [serving] : []), ...s.from.filter((id) => uses.includes(id)), ...s.from]).map((id) => ({ id, label: shelf.platform(id) ? name(id) : NAMES.find((n) => n.id === id)?.name ?? cap(spaced(id)), logo: id, ...(shelf.platform(id) ? (need(id) ? { about: "Has to be fetched first" } : {}) : { about: "Not in the catalogue yet" }) })), { id: "none", label: "It does not need one" }].slice(0, 9);
    const pick = serving ?? (m.platform && shelf.platform(m.platform) ? m.platform : "none");
    q({ id: `platforms.${m.id}`, step: "platforms", ask: s.ask, why: serving ? `${m.why}. ${name(serving)} is a guess.` : pick !== "none" ? `${m.why}. ${name(pick)} is a guess, and is fetched first.` : m.why, kind: "one", choices, other: "Another one", pick: { value: pick, why: serving ? "The likeliest of those that can be used now" : pick !== "none" ? "The one most often used for this" : "None of them can be used yet" }, before: "try" }, 20,
      { now: serving, ...(serving && uses.includes(serving) ? { known: `You use ${name(serving)}` } : {}), did: (v) => { const id = idOf(String(v), shelf); return id === "none" ? `Goes without ${s.name}` : shelf.platform(id) ? `Uses ${name(id)} as ${s.name}` : `${cap(id)} is not in the catalogue, so it goes without for now`; },
        set: (v) => { const id = idOf(String(v), shelf); if (id === serving) return copy(); let x = copy(); const told = b.starts.filter((y): y is Extract<Start, { on: "event" }> => y.on === "event" && y.platform === serving); if (serving) x = without(x, serving, [s.id]); if (id === "none" || !shelf.platform(id) || need(id)) return x; x = adding(x, id, [s.id]);
          // What it was told from the one is told from the other, where that one tells of things at all.
          if (shelf.facts(id)?.events && x.platforms.some((p) => p.id === id)) for (const y of told) if (!x.starts.some((z) => z.on === "event" && z.event === y.event)) x.starts.unshift({ ...y, platform: id }); return x; }, run: (v) => { const id = idOf(String(v), shelf); return shelf.platform(id) && need(id) ? pull(id) : undefined; } });
  }

  // ---- what it does there, and how freely
  for (const p of b.platforms) {
    const id = p.alias ?? p.id, tools = b.tools.filter((t) => at(t).includes(id) || at(t).includes(p.id)), simple = tools.flatMap((t) => { const c = callOf(t); return c ? [c] : []; });
    const m = meant.find((x) => x.platform === p.id), acts = once(shelf, `acts ${p.id} ${shelf.count(p.id)} ${lone && out_} ${m?.systems.join()} ${text}`, () => actionsIn(r, [m ?? { id: p.id, platform: p.id, name: name(p.id), sure: "said", why: "", systems: SYSTEMS.filter((s) => s.from.includes(p.id)).map((s) => s.id) }], shelf, lone && out_));
    if (shelf.count(p.id)) {
      const offer = uniq([...simple, ...acts.flatMap((a) => [a.call, ...a.or])]).slice(0, 12), label = (c: string) => { const t = toolOf(b, c), a = acts.find((x) => x.call === c); return a?.says ?? usual.find((x) => x.call === c)?.says ?? (t ? cap(spaced(t.name)) : shelf.get(c)?.title ?? c); };
      const empty = !tools.length && !(b.reach ?? []).some((x) => x.platform === id);
      // The everyday work of such a system comes after what was spoken of.
      const kinds = SYSTEMS.filter((s) => s.from.includes(p.id) || NAMES.find((n) => n.id === p.id)?.systems.includes(s.id)).map((s) => s.id), usual = WORK.filter((w) => kinds.includes(w.in)).flatMap((w) => { const c = EXACT[p.id]?.[w.find]; return c && shelf.get(`${p.id}.${c}`) ? [{ call: `${p.id}.${c}`, says: w.says }] : []; });
      const plenty = uniq([...offer, ...usual.map((u) => u.call), ...(offer.length + usual.length ? [] : shelf.find(b.job, { platforms: [p.id], limit: 8 }).map((h) => h.id))]).slice(0, 14);
      q({ id: `actions.${id}`, step: "actions", ask: `What should it do in ${name(p.id)}?`, why: empty ? "Nothing in the job says what it does there." : "It can do these and nothing else.", kind: "many", choices: plenty.map((c) => ({ id: c, label: label(c), about: `${cap(VERB[shelf.get(c)?.effect ?? "read"])} · ${shelf.get(c)?.title ?? ""}` })), other: "Find another action", pick: { value: empty ? plenty.filter((c) => shelf.get(c)?.effect === "read").slice(0, 2) : simple, why: empty ? "Reading comes first. More can be added" : "They follow from the job" }, before: "try", plain: { choices: Object.fromEntries(plenty.map((c) => [c, { label: label(c), about: cap(VERB[shelf.get(c)?.effect ?? "read"]) }])) } }, 30,
        { now: simple.length ? simple : undefined, ...(empty ? {} : { known: "They follow from the job" }), did: (v) => { const n = list(v).length; return n ? `Does ${plural(n, "thing")} in ${name(p.id)}` : `Does nothing in ${name(p.id)}`; },
          set: (v) => { const want = list(v).map((c) => { const op = shelf.get(c); if (!op) { const near = shelf.near(c, { limit: 3 }); throw new Unfit(`There is no action "${c}".${near.length ? ` Nearest: ${near.join(", ")}.` : ""}`); } return op.id; }); const cut_ = tools.filter((t) => { const c = callOf(t); return c && !want.includes(c); }).map((t) => `tools.${t.name}`); const x = cut_.length ? drop(b, cut_, shelf).blueprint : copy(); return askAll(withCalls(x, want.map((call) => ({ call, says: acts.find((a) => a.call === call)?.says })), shelf, zone)); } });
    }
    const did = uniq(tools.flatMap((t) => effect(t))), writes = WRITES.filter((e) => did.includes(e) || b.reach?.some((x) => x.platform === id && x.effects.includes(e)));
    if (writes.length) {
      const heavy: Effect[] = writes.filter((e) => e === "money" || e === "delete" || e === "access"), light = writes.filter((e) => !heavy.includes(e)), a = p.access;
      const is = a?.all === "read" ? "read" : a?.calls || a?.records ? "deep" : light.length && light.every((e) => (a?.usual?.[e] ?? (b.rules.ask[e] === "never" ? "yes" : "ask")) === "yes") ? "free" : "ask";
      const what = all(writes.map((e) => VERB[e]), "or");
      const access = (usual: Partial<Record<Effect, Allow>> | undefined, all?: "read") => { const x = copy(), u = x.platforms.find((y) => (y.alias ?? y.id) === id)!; if (!usual && !all) { if (u.access) { delete u.access.all; delete u.access.usual; if (!Object.keys(u.access).length) delete u.access; } } else u.access = { ...(all ? {} : u.access), ...(all ? { all } : {}), ...(usual ? { usual } : {}) }; return x; };
      q({ id: `access.${id}`, step: "rules", ask: `How freely may it work in ${name(p.id)}?`, why: `It can ${what} there.`, kind: "one", choices: [
        { id: "ask", label: "Ask before each change", about: "It reads freely, shows what it is about to do, and waits for a yes" }, { id: "read", label: "Only read", about: `It cannot ${what}` },
        ...(light.length ? [{ id: "free", label: heavy.length ? `Go ahead, and ask before it can ${all(heavy.map((e) => VERB[e]), "or")}` : "Go ahead without asking", about: "For work where a mistake is easily put right" }] : []), { id: "deep", label: "Go through it", about: "Set each kind of record, action and field" }],
        pick: { value: is === "deep" ? "deep" : "ask", why: is === "deep" ? "It has been set in detail" : "Nothing leaves or changes until somebody has seen it. It can be loosened once you trust it" }, before: "try" }, 40,
        { now: is, group: "access", did: (v) => ({ ask: `Asks before each change in ${name(p.id)}`, read: `Only reads in ${name(p.id)}`, free: `Goes ahead in ${name(p.id)}${heavy.length ? `, and asks before it can ${all(heavy.map((e) => VERB[e]), "or")}` : ""}`, deep: `What it may do in ${name(p.id)} is set action by action` })[String(v)] ?? "", set: (v) => {
          const k = one(v, out.find((x) => x.ask.id === `access.${id}`)?.ask.choices, `access.${id}`);
          if (k === "read") { const gone = b.tools.filter((t) => at(t).some((y) => y === id || y === p.id) && effect(t).some((e) => e !== "read")).map((t) => `tools.${t.name}`), x = access(undefined, "read"); return gone.length ? drop(x, gone, shelf).blueprint : x; }
          if (k === "free") return access({ ...Object.fromEntries(light.map((e) => [e, "yes"])), ...Object.fromEntries(heavy.map((e) => [e, "ask"])) });
          return k === "ask" ? access(undefined) : copy(); } });
    }
  }

  // ---- whose rights
  const both = b.platforms.filter((p) => { const k = shelf.platform(p.id)?.auth.map((a) => a.kind) ?? []; return k.includes("oauth-code") && k.some((x) => x !== "oauth-code"); });
  if (both.length && talks) {
    const now_ = both.some((p) => p.as === "person") ? "person" : "service";
    q({ id: "rights", step: "connect", level: "advanced", ask: "Whose rights does it work with?", why: `It decides what each person can see and change through it in ${all(both.map((p) => name(p.id)))}.`, kind: "one", choices: [{ id: "person", label: "Each person signs in as themselves", about: "It can do there only what they can" }, { id: "service", label: "One account for everybody", about: "Whoever talks to it has that account's rights" }], pick: { value: out_ ? "service" : "person", why: out_ ? "People outside have no account there to sign in with" : "Nobody gets at more through it than they could by themselves" }, before: "live" }, 72,
      { now: now_, group: "rights", known: out_ ? "People outside have no account there to sign in with" : "Each person has their own rights, which is the safe one", did: (v) => (v === "service" ? "One account is used for everybody" : "Each person signs in as themselves"), set: (v) => { const k = one(v, [{ id: "person", label: "" }, { id: "service", label: "" }], "rights"); const x = copy(); x.platforms = x.platforms.map((p) => (both.some((y) => y.id === p.id) ? useAs(p, k as "person" | "service") : p)); return x; } });
  }
  function useAs(p: PlatformUse, k: "person" | "service"): PlatformUse { const { alone: _, ...rest } = p, u = useOf(shelf.platform(p.id)!, { alone: lone, talked: true, outside: k === "service" }); return { ...rest, as: u.as, auth: u.auth, ...(u.alone ? { alone: u.alone } : {}) }; }

  // ---- money
  if (does.has("money") || r.limits.some((l) => l.who && !/^(me|myself|i)$/i.test(l.who))) {
    const who = approvers(b, shelf), is = b.rules.approver === undefined || b.rules.approver === "person" ? "person" : who.find((w) => JSON.stringify(w.is) === JSON.stringify(b.rules.approver))?.id ?? "else";
    const over = r.limits.find((l) => l.who), signs = typeof firm.signs === "object" && is === "person" && does.has("money") && lookup(b, shelf, firm.signs.email) ? firm.signs : undefined;
    q({ id: "rules.approver", step: "rules", ask: does.has("money") ? "Who says yes to money?" : "Who says yes when the person asking may not?", why: over ? `You said “${cut(over.from, 60)}”.` : "It can move money, and waits for this person each time.", kind: "one", choices: [{ id: "person", label: "Whoever is talking to it" }, ...who.map((w) => ({ id: w.id, label: w.label, about: w.about }))], ...(who.some((w) => w.id === "manager") || lookup(b, shelf, "x") ? { other: "Somebody by email address" } : {}), pick: signs ? { value: signs.email, why: `${signs.name} says yes to money in your company` } : { value: is === "else" ? "person" : is, why: "It can be somebody else as soon as you name them" }, before: "write" }, 45,
      { now: is === "else" ? b.rules.approver : is, group: "money", ...(b.rules.approver && b.rules.approver !== "person" ? { known: "It is set" } : {}), did: (v) => (v === "person" ? "Whoever is talking to it says yes" : `${who.find((w) => w.id === v)?.label ?? String(v)} says yes`), set: (v) => { const x = copy(), k = String(v); const w = who.find((y) => y.id === k); if (k === "person") x.rules.approver = "person"; else if (w) x.rules.approver = w.is; else { const l = lookup(b, shelf, k); if (!l) throw new Unfit(`"${k}" is no email address, or none of its systems can look one up.`); x.rules.approver = l; } return x; } });
  }
  if (does.has("money")) {
    const choices = ["500", "1000", "5000", "none"].map((id) => ({ id, label: id === "none" ? "No limit" : `${Number(id).toLocaleString("en-GB")} ${money({ ...r, ...firm })}` }));
    q({ id: "rules.spend", step: "rules", ask: "What is the most it may move in a day?", why: "It stops there, whatever it is told.", kind: "one", choices, other: "Another amount", pick: { value: "1000", why: "Low enough that a mistake can be put right. Raise it when you know what a day comes to" }, before: "write" }, 46,
      { now: b.rules.spend ? String(b.rules.spend.perDay) : undefined, group: "money", did: (v) => (v === "none" ? "No daily limit on money" : `Moves at most ${amount(v, { ...r, ...firm }).says} a day`), set: (v) => { const x = copy(); if (v === "none") delete x.rules.spend; else { const a = amount(v, { ...r, ...firm }); x.rules.spend = { perDay: a.n, currency: a.currency }; } return x; } });
  }

  // ---- when
  const timed = b.starts.find((s): s is Extract<Start, { on: "schedule" }> => s.on === "schedule"), other = b.starts.some((s) => s.on !== "schedule" && s.on !== "message");
  if (timed || (!other && !r.needs.has("start:message") && b.tools.length)) {
    const said = timed && r.times.find((t) => t.cron === timed.cron), usual = timed ? sayCron(timed.cron) : "";
    const choices: Choice[] = uniq([...(timed ? [{ id: timed.cron, label: usual }] : []), { id: "message", label: "Only when somebody writes to it" }, { id: "*/15 * * * *", label: "Every 15 minutes" }, { id: "0 * * * *", label: "Every hour" }, { id: "0 8 * * 1-5", label: "Every weekday at 08:00" }, ...(week === "1-5" ? [] : [{ id: `0 8 * * ${week}`, label: `Every working day at 08:00` }]), { id: "0 9 * * 1", label: "Every Monday at 09:00" }], (c) => c.id);
    q({ id: "starts", step: "job", ask: "When should it start?", why: timed ? (said ? `You said “${cut(said.from, 50)}”, and no hour.` : "Nothing in the job says how often.") : "Nothing in the job says what sets it going.", kind: "one", choices, other: "Say it in words: every Friday at 4pm", pick: { value: timed?.cron ?? "message", why: timed ? "Early enough to be done before the day begins. Change it if not" : "Nothing happens unless somebody asks" }, before: "write" }, 50,
      { now: timed ? timed.cron : "message", ...(said?.hour ? { known: `You said “${cut(said.from, 50)}”` } : {}), did: (v) => (v === "message" ? "Starts when somebody writes to it" : `Starts ${lead(sayCron(cronOf(v)))}`), set: (v) => {
        const x = copy(); x.starts = x.starts.filter((s) => s !== undefined && s.on !== "schedule");
        if (v === "message") { if (!x.starts.some((s) => s.on === "message")) x.starts.push({ on: "message" }); } else x.starts.unshift({ on: "schedule", cron: cronOf(v), zone: timed?.zone ?? zone, do: timed?.do ?? `Do the work that is due: ${lead(cut(untimed(b.job), 180))}` });
        return rights(x, shelf); } });
  }
  function cronOf(v: unknown): string { const s = String(v).trim(); if (/^\S+ \S+ \S+ \S+ \S+$/.test(s) && /^[\d*/,\- A-Za-z]+$/.test(s) && /\d|\*/.test(s.split(" ")[0]!)) return s; const [t] = timesIn(s); if (!t) throw new Unfit(`"${s}" is no time I can read. Try "every weekday at 8" or "every 15 minutes".`); return t.cron; }

  // ---- work that goes on for days
  const chase = b.flows?.find((f) => f.id === "follow_up");
  if (chase) {
    const wait = chase.steps.flatMap((s) => ("wait" in s && "for" in s.wait ? [s.wait.for] : []))[0] ?? "5 days";
    q({ id: "flow.wait", step: "flow", ask: "How long should it wait before it reminds somebody again?", why: "It writes twice, then gives it to a person.", kind: "one", choices: ["2 days", "3 days", "5 days", "7 days", "14 days"].map((id) => ({ id, label: cap(id) })), other: "Another time", pick: { value: "5 days", why: "Long enough for somebody to be away over a weekend" }, before: "write" }, 55,
      { now: wait, did: (v) => `Waits ${v} between reminders`, set: (v) => { const s = String(v).trim().toLowerCase(); if (!/^\d+ ?(hours?|days?|weeks?|working days?)$/.test(s)) throw new Unfit(`"${v}" is no length of time. Try "4 days".`); const x = copy(), f = followUp(x, shelf, s); if (f) x.flows = x.flows!.map((y) => (y.id === "follow_up" ? { ...f, starts: y.starts } : y)); return x; } });
  }

  // ---- where people are
  if (b.starts.some((s) => s.on === "message") || !b.fronts.length) {
    const is = b.fronts.map((f) => f.id), first = uniq<FrontId>([...is, ...FRONTS.filter((f) => f.on && b.platforms.some((p) => p.id === f.on)).map((f) => f.id), ...r.fronts.map((f) => f.front.id), ...(r.outside ? (["widget", "email", "whatsapp", "voice"] as FrontId[]) : (["web", "teams", "slack"] as FrontId[])), ...FRONTS.map((f) => f.id)]);
    q({ id: "front", step: "front", ask: "Where do people talk to it?", why: lone ? "It also asks for a yes there." : "It lives where they already are.", kind: "many", choices: first.map((id) => { const f = frontFace(id); return { id, label: f.name, about: f.does, logo: id, ...(f.needs.length ? { leads: `Needs ${all(f.needs.map(lead))}` } : {}) }; }), pick: { value: is.length ? is : ["web"], why: is.length && b.platforms.some((p) => p.id === frontFace(is[0]!).on) ? "People are there already" : "A page of its own works for anybody" }, before: "write" }, 60,
      { now: is.length ? is : undefined, did: (v) => `People reach it by ${all(list(v).map((x) => frontFace(x as FrontId)?.name ?? x))}`, set: (v) => { const ids = list(v); for (const id of ids) if (!frontFace(id as FrontId)) throw new Unfit(`"${id}" is no front end. There is ${FRONTS.map((f) => f.id).join(", ")}.`); if (!ids.length) throw new Unfit("Choose one at least."); const x = copy(); x.fronts = ids.map((id) => x.fronts.find((f) => f.id === id) ?? ({ id } as Front)); if (!x.starts.some((s) => s.on === "message")) x.starts.push({ on: "message" }); return rights(x, shelf); } });
  }

  // ---- what it answers from
  const know = r.needs.get("know:base") ?? r.needs.get("know:many"), bases = seen.there?.bases ?? [];
  if (know || b.knowledge?.length) q({ id: "knowledge", step: "knowledge", ask: "What should it answer from?", why: know ? `You said “${cut(know, 60)}”.` : "It says where each answer stands.", kind: bases.length ? "one" : "file", choices: [...bases.map((x) => ({ id: x.name, label: x.title ?? cap(spaced(x.name)) })), { id: "none", label: "Nothing for now", about: "It says when it does not know" }], other: "A folder or files on this machine", ...(b.knowledge?.length ? { pick: { value: b.knowledge[0]!.base, why: "It is there already" } } : bases.length === 1 ? { pick: { value: bases[0]!.name, why: "It is the only one there is" } } : { pick: { value: "none", why: "It says when it does not know. A folder can be added at any time" } }), before: "write" }, 65,
    { now: b.knowledge?.[0]?.base, did: (v) => (v === "none" ? "Answers without documents" : `Answers from ${bases.find((x) => x.name === v)?.title ?? v}`), set: (v) => { const x = copy(), k = String(v); if (k === "none") { delete x.knowledge; return x; } if (!bases.some((y) => y.name === k)) return x; x.knowledge = [...(x.knowledge ?? []).filter((y) => y.base !== k), { base: k }]; return x; }, run: (v) => { const k = String(v); return k === "none" || bases.some((y) => y.name === k) ? undefined : { command: `kb add ${JSON.stringify(k)}`, says: "Reads the files and makes them ready to be looked up", again: true as const }; } });

  // ---- what only they know
  for (const [key, s] of Object.entries(b.settings ?? {})) if (s.value === undefined && !s.call) q({ id: `settings.${key}`, step: "connect", ask: `${cap(s.about.replace(/[.?]$/, ""))}?`, why: "Only your own account can say.", kind: "words", like: key, before: "live", ...(/\b(id|key|code|tenant|client)\b/i.test(s.about) ? { administrator: true as const } : {}) }, 70,
    { now: s.value, did: (v) => `${cap(spaced(key))} is ${JSON.stringify(v)}`, set: (v) => { if (v === "" || v === undefined || v === null) throw new Unfit("It cannot be empty."); const x = copy(); x.settings![key] = { ...s, value: s.type === "number" || s.type === "whole" ? Number(v) : v }; return x; } });
  for (const p of b.platforms) {
    const id = p.alias ?? p.id, mine = seen.connections?.filter((c) => c.platform === id || c.platform === p.id) ?? [], got = mine.find((c) => c.state === "connected"), ways = mine[0]?.ways ?? [], press = ways.find((w) => w.kind === "mcp" || w.kind === "public" || w.kind === "device");
    const oauth = shelf.platform(p.id)?.auth.some((a) => a.kind === "oauth-code"), chose = b.guide?.[`connect.${id}`]?.value;
    if (seen.connections && !got && (chose === "sign-in" || chose === "keys")) {
      q({ id: `connect.${id}.wait`, step: "connect", ask: chose === "keys" ? `Put in your keys for ${name(p.id)}` : `Finish signing in to ${name(p.id)}`, why: "It goes on by itself once you are in. Until then it is tried on practice.", kind: "wait", before: "live", ...(ways.length && !press ? { administrator: true as const } : {}) }, 76, { now: undefined, group: "connect", did: () => `Signed in to ${name(p.id)}`, set: copy });
      continue;
    }
    q({ id: `connect.${id}`, step: "connect", ask: `How should it get into ${name(p.id)}?`, why: "It can be built and tried without. A login shows whether it holds in your own account.", kind: "one", choices: [{ id: "practice", label: "Without a login for now", about: "Tried on a practice copy that keeps to the vendor's rules" }, ...(press || oauth ? [{ id: "sign-in", label: "Sign in with the browser", about: press ? "Nothing to set up first" : "An app is registered there first, step by step" }] : []), { id: "keys", label: "With keys of my own", about: "Typed in here and kept in this machine's keychain" }], pick: { value: "practice", why: "Nothing is needed for it, and signing in can come at any time" }, before: "live", plain: { ask: `Sign in to ${name(p.id)} now?`, why: "It can be tried without. Signing in lets it work with your own records.", choices: { practice: { label: "Later", about: "It is tried on made-up records first" }, "sign-in": { label: "Sign in", about: "In your browser, as you do every day" }, keys: { label: "Somebody technical will do it", about: "The request is written out for them" } } } }, 75,
      { now: p.on === "practice" ? "practice" : p.on ? "sign-in" : undefined, ...(got ? { known: `Signed in${got.account ? ` to ${got.account}` : ""}` } : {}), did: (v) => (v === "practice" ? `Uses a practice copy of ${name(p.id)}` : `${name(p.id)} is to be connected`), set: (v) => { const x = copy(), u = x.platforms.find((y) => (y.alias ?? y.id) === id)!; if (v === "practice") u.on = "practice"; else if (u.on === "practice") delete u.on; return x; } });
  }

  // ---- in use
  const spots = places(b, shelf), spot = (v: unknown) => spots.find((s) => s.id === v) ?? typed(String(v), b);
  if (place("handover") && talks) {
    const h = (b as { handover?: Handover }).handover, is = h && spots.find((s) => JSON.stringify(s.at) === JSON.stringify(h.to[0]?.where))?.id;
    q({ id: "handover", step: "guards", ask: "Who takes over when it cannot go on?", why: "Whoever asks for a person gets one. They see what was wanted, what was done and every word.", kind: "one", choices: spots.map((s) => ({ id: s.id, label: s.label, about: s.about })), other: "A channel or an email address", pick: { value: spots[0]!.id, why: spots[0]!.why }, before: "write" }, 80,
      { now: is, group: "use", did: (v) => `Hands over to ${lead(spot(v).label)}`, set: (v) => { const s = spot(v), x = copy() as Blueprint & { handover?: Handover }; x.handover = { to: [{ who: s.who, where: s.at }], on: h?.on ?? ["asked", "unsure", "failed twice", "no right to it"], meanwhile: h?.meanwhile ?? "silent" }; return x; } });
  }
  if (place("watch") && lone) {
    const w = (b as { watch?: Watch }).watch, is = w && spots.find((s) => JSON.stringify(s.at) === JSON.stringify(w.tell.where))?.id, by = spots.filter((s) => !("tool" in s.at));
    q({ id: "watch", step: "guards", ask: "Who is told when it is not well?", why: "It works with nobody watching. This person hears when a run fails, does nothing, or never starts.", kind: "one", choices: by.map((s) => ({ id: s.id, label: s.label, about: s.about })), other: "A channel or an email address", pick: { value: by[0]!.id, why: by[0]!.why }, before: "write" }, 81,
      { now: is, group: "use", did: (v) => `Tells ${lead(spot(v).label)} when something is wrong`, set: (v) => { const s = spot(v), x = copy() as Blueprint & { watch?: Watch }; x.watch = { ...w, about: w?.about ?? {}, tell: { who: s.who, where: s.at } }; return x; } });
  }
  if (place("spend")) {
    const s = (b as { spend?: Spend }).spend;
    q({ id: "spend", step: "guards", level: "advanced", ask: "What is the most it may use in a day?", why: "Models are paid for by what they read and write, counted in tokens. It stops at the limit and says so.", kind: "one", choices: [500_000, DAILY, 10_000_000].map((n) => ({ id: String(n), label: `${(n / 1e6).toLocaleString("en-GB")} million tokens`, about: `${(n / 20_000).toLocaleString("en-GB")} answers of 20,000 tokens` })).concat([{ id: "none", label: "No limit", about: "A mistake that repeats goes on until somebody sees it" }]), other: "Another number of tokens", pick: { value: String(DAILY), why: `Room for ${DAILY / 20_000} answers of 20,000 tokens a day, and an end to a mistake that repeats` }, before: "write" }, 82,
      { now: s?.day ? String(s.day) : undefined, group: "use", did: (v) => (v === "none" ? "No daily limit on what the model uses" : `Stops at ${Number(v).toLocaleString("en-GB")} tokens a day`), set: (v) => { const x = copy() as Blueprint & { spend?: Spend }; if (v === "none") { delete x.spend; return x; } const n = Number(String(v).replace(/[,\s]/g, "").replace(/m(illion)?$/i, "e6").replace(/k$/i, "e3")); if (!(n >= 1000)) throw new Unfit("Give a number of tokens, a thousand at least."); x.spend = { ...s, day: n, in: "tokens", zone: s?.zone ?? zone }; return x; } });
  }

  // ---- risks, worst first
  for (const [i, k] of (seen.risks ?? []).entries()) {
    if (k.accepted || !k.guards.length) continue;
    const pick = k.guards.find((g) => g.pick) ?? k.guards[0]!, on = k.guards.filter((g) => g.on);
    q({ id: `guards.${k.id}`, step: "guards", level: k.level === 3 ? "basic" : "advanced", ask: k.says, why: "Pick what should hold it back.", kind: "one", choices: [...k.guards.map((g) => ({ id: g.id, label: g.says, about: [g.held === "code" ? "Held by code" : g.held === "read" ? "A second reader checks" : "Told to the model, no more", g.slows].filter(Boolean).join(". ") })), { id: "leave", label: "Leave it", about: "Written down as seen and accepted" }], pick: { value: pick.id, why: pick.pick ?? "The strongest that is there" }, before: k.level === 3 ? "write" : "never", plain: { choices: Object.fromEntries(k.guards.map((g) => [g.id, { label: g.says, about: g.slows ?? "" }])) } }, 85 + i / 100,
      { now: on[0]?.id, ...(on.some((g) => g.held === "code") ? { known: on.find((g) => g.held === "code")!.says } : {}), did: (v) => (v === "leave" ? `Left as it is: ${lead(k.says)}` : k.guards.find((g) => g.id === v)?.says ?? ""), set: (v) => { const x = copy(); if (v === "leave") { x.guards = { ...x.guards, accepted: [...(x.guards?.accepted ?? []).filter((y) => y.risk !== k.id), { risk: k.id, by: "person", on: now.slice(0, 10), why: "Seen and left" }] }; return x; } const g = k.guards.find((y) => y.id === one(v, k.guards.map((z) => ({ id: z.id, label: z.says })), `guards.${k.id}`))!; return g.gives.patch ? (patched(x, g.gives.patch) as Blueprint) : x; } });
  }
  if (seen.risks?.length) q({ id: "guards.attack", step: "guards", ask: "Try to make it do wrong before it goes out?", why: "Each risk is tried on the practice platforms: planted words, false claims, somebody pushing.", kind: "yes/no", pick: { value: true, why: "It touches nothing real, and shows what holds" }, before: "write", plain: { why: "People who mean harm are played against it, on made-up records." } }, 90, { now: undefined, did: (v) => (v === true || v === "yes" ? "Tried against its risks" : "Not tried against its risks"), set: copy, run: (v) => (v === true || v === "yes" ? { command: `guards ${b.name} --attack`, says: "Tries each risk on the practice platforms" } : undefined) });

  // ---- what nobody asked for
  const extra = added(b).filter((a) => a.at !== "host" && !a.at.startsWith("starts.message"));
  if (extra.length) q({ id: "added", step: "write", ask: `${plural(extra.length, "part")} went in without you asking. Keep ${extra.length === 1 ? "it" : "them"}?`, why: "Each has its reason. Whatever you take off is taken out, with what hangs on it.", kind: "many", choices: extra.map((a) => ({ id: a.at, label: a.says, about: a.why ?? "" })), pick: { value: extra.map((a) => a.at), why: "Each was put in for a reason given beside it" }, before: "write" }, 88,
    { now: undefined, did: (v) => { const n = extra.length - list(v).length; return n ? `${plural(n, "part")} taken out` : "Everything it put in stays"; }, set: (v) => { const stay = list(v).filter((x) => extra.some((a) => a.at === x)), go = extra.map((a) => a.at).filter((x) => !stay.includes(x)); let x = patched(b, keep(b, stay, now)) as Blueprint; if (go.length) x = drop(x, go, shelf).blueprint; return x; } });

  // ---- where it lives, last
  const chosenOut = b.guide?.out?.value as string | undefined, home = homeOf(b.platforms.map((p) => p.id), b.fronts.map((f) => f.id)), outs = (seen.outs ?? []).filter((o) => o.out.id !== "project" && ["automation", "agent", "voice"].includes(o.out.kind));
  const lost = (o: NonNullable<Seen["outs"]>[number]) => { const l = (o.carries ?? []).filter((c) => c.how === "not"); return l.length ? { leads: `Would not carry ${lead(all(uniq(l.map((c) => c.says)).slice(0, 3)))}${l.length > 3 ? ` and ${l.length - 3} more` : ""}` } : {}; };
  const byUse = (x: { id: HostId; cloud: string }) => (x.id === b.host.id ? 0 : x.id === home ? 1 : x.cloud === hostFace(home).cloud ? 2 : 3);
  q({ id: "out", step: "write", level: "advanced", ask: "Where should it live?", why: "It is written out for that place, whole. It can be written for another later.", kind: "one", choices: [...[...HOSTS].filter((x) => !lone || x.alone).sort((a, c) => byUse(a) - byUse(c)).map((x) => ({ id: x.id, label: x.name, about: x.does, logo: x.id, ...(x.needs.length ? { leads: `Needs ${all(x.needs.map(lead))}` } : {}) })), ...outs.map((o) => ({ id: o.out.id, label: o.out.name, about: o.out.for, logo: o.out.id, ...lost(o) }))], pick: { value: chosenOut ?? b.host.id, why: b.host.id === home && home !== "docker" ? `It fits the ${home.startsWith("azure") ? "Microsoft" : "Google"} account you have` : "It runs anywhere, and can be moved without a change to the agent" }, before: "write" }, 95,
    { now: chosenOut ?? b.host.id, ...(r.host && b.host.id === r.host.host.id ? { known: `You said “${r.host.from}”` } : {}), did: (v) => `Lives on ${hostFace(v as HostId)?.name ?? outs.find((o) => o.out.id === v)?.out.name ?? v}`, set: (v) => { const x = copy(), k = String(v); if (hostFace(k as HostId)) { x.host = x.host.id === k ? x.host : { id: k as HostId }; return x; } if (!outs.some((o) => o.out.id === k)) throw new Unfit(`"${k}" is no place it can be written for.`); return x; } });
  return out.sort((a, c) => a.order - c.order);
}

export const VERB: Record<Effect, string> = { read: "read", create: "add records", change: "change records", delete: "delete records", send: "send messages", money: "move money", access: "change who has access" };
const list = (v: unknown): string[] => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v.map(String) : String(v).split(",").map((x) => x.trim()).filter(Boolean));

/** A platform's id from what somebody typed. */
export function idOf(typed: string, shelf: Shelf): string {
  const s = typed.trim(); if (shelf.platform(s) || s === "none") return s;
  const n = NAMES.find((x) => x.says.test(s) || x.name.toLowerCase() === s.toLowerCase()); if (n) return n.id;
  return shelf.platforms().find((p) => p.name.toLowerCase() === s.toLowerCase())?.id ?? s;
}
const money = (r: Reading & { currency?: string }) => r.limits[0]?.currency ?? r.currency ?? "GBP";
function amount(v: unknown, r: Reading & { currency?: string }): { n: number; currency: string; says: string } {
  const s = String(v), n = Number(s.replace(/[^\d.]/g, "")), currency = /€|eur/i.test(s) ? "EUR" : /\$|usd/i.test(s) ? "USD" : /£|gbp/i.test(s) ? "GBP" : /\b([A-Z]{3})\b/.exec(s)?.[1] ?? money(r);
  if (!(n > 0)) throw new Unfit(`"${s}" is no amount. Try "2000 GBP".`);
  return { n, currency, says: `${n.toLocaleString("en-GB")} ${currency}` };
}

type Approver = Exclude<NonNullable<Blueprint["rules"]["approver"]>, "person">;
const MANAGER: Record<string, Approver> = { "microsoft-graph": { platform: "microsoft-graph", call: "microsoft-graph.users.manager.get", with: { "user-id": "person.email" }, field: "mail" } };
const PERSON: Record<string, (email: string) => Approver> = {
  "microsoft-graph": (email) => ({ platform: "microsoft-graph", call: "microsoft-graph.users.get", with: { "user-id": email }, field: "mail" }),
  slack: (email) => ({ platform: "slack", call: "slack.users.lookup-by-email", with: { email }, field: "user.profile.email" }),
};
function approvers(b: Blueprint, shelf: Shelf): { id: string; label: string; about: string; is: Approver }[] {
  return b.platforms.flatMap((p) => { const m = MANAGER[p.id]; return m && shelf.get(m.call) ? [{ id: "manager", label: "Their manager", about: `As ${platformName(shelf, p.id)} has it`, is: m }] : []; });
}
function lookup(b: Blueprint, shelf: Shelf, email: string): Approver | undefined {
  if (email !== "x" && !/^\S+@\S+\.\S+$/.test(email)) return undefined;
  for (const p of b.platforms) { const m = PERSON[p.id]?.(email); if (m && shelf.get(m.call)) return m; }
  return undefined;
}

interface Spot { id: string; label: string; about: string; why: string; who: string; at: Place }
const CHANNELS: FrontId[] = ["teams", "slack", "google-chat", "webex", "discord", "zoom"];
/** Where a person can be told, from what this agent has. */
function places(b: Blueprint, shelf: Shelf): Spot[] {
  const out: Spot[] = [];
  for (const t of b.tools) { const c = callOf(t), op = c && shelf.get(c); if (op && op.effect === "create" && /ticket|incident|conversation/i.test(op.record)) out.push({ id: `ticket.${t.name}`, label: `A ticket in ${platformName(shelf, op.id.split(".")[0]!)}`, about: "Opened with everything in it, and answered there", why: "Your team works from there already", who: "team", at: { platform: op.id.split(".")[0]!, tool: t.name } }); }
  out.push({ id: "bench", label: "Whoever looks after it, on its own page", about: "It waits under What needs you until somebody takes it", why: "It works from the first day. Name a channel when you have one", who: "owner", at: { bench: true } });
  return out;
}
function typed(s: string, b: Blueprint): Spot {
  const v = s.trim(), front = b.fronts.find((f) => CHANNELS.includes(f.id))?.id, mail = b.fronts.some((f) => f.id === "email");
  if (/^\S+@\S+\.\S+$/.test(v)) return { id: v, label: v, about: "", why: "", who: v, at: mail ? { front: "email", channel: v } : { bench: true } };
  if (/^#?[\w. -]{2,80}$/.test(v) && front) return { id: v, label: v, about: "", why: "", who: v, at: { front, channel: v.replace(/^#/, "") } };
  throw new Unfit(front ? `"${s}" is neither a channel nor an email address.` : "None of its front ends has channels. Give an email address, or choose its own page.");
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
/** "Every weekday at 08:00". */
export function sayCron(cron: string): string {
  const [m = "", h = "", d = "", mo = "", w = ""] = cron.split(/\s+/), at = /^\d+$/.test(h) && /^\d+$/.test(m) ? ` at ${h.padStart(2, "0")}:${m.padStart(2, "0")}` : "";
  if (h === "*" && d === "*" && w === "*") return m === "*" ? "Every minute" : /^\*\/\d+$/.test(m) ? `Every ${m.slice(2)} minutes` : "Every hour";
  if (/^\*\/\d+$/.test(h)) return `Every ${h.slice(2)} hours`;
  if (!at) return `On the timetable ${cron}`;
  if (d === "*" && mo === "*") { if (w === "*") return `Every day${at}`; if (w === "1-5") return `Every weekday${at}`; const days = w.split(",").map((x) => DAYS[Number(x)]).filter(Boolean) as string[]; if (days.length) return `Every ${all(days)}${at}`; }
  if (/^\d+$/.test(d) && w === "*") return `On day ${d} of ${mo === "*" ? "every month" : `month ${mo}`}${at}`;
  return `On the timetable ${cron}`;
}
