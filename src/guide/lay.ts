// Puts a plan into an agent. Everything that comes out of here passes the checker as far as it can without the customer's own
// account, and carries the name of whoever put it in.
import type { Blueprint, Front, PlatformUse, Start, Step, Test, Tool } from "../blueprint/types.ts";
import type { Flow, FlowStep } from "../flows/types.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { patched } from "../blueprint/file.ts";
import { between } from "../blueprint/versions.ts";
import type { Platform, Unit } from "../catalogue/types.ts";
import { frontFace, HINTS, platformName, SYSTEMS, WORK } from "./known.ts";
import { leaveOut, partsOf } from "./parts.ts";
import { jobTests } from "./jobs.ts";
import { refused, settleTool, testFor, toolFor, type Made } from "./tools.ts";
import type { Item, Plan, Settled } from "./types.ts";
import { cap, cut, uniq } from "./words.ts";

export const EMPTY = { patchbay: 1, title: "", job: "", instructions: "", model: { id: "claude-opus-5-6", through: "anthropic" }, starts: [], platforms: [], tools: [], rules: { ask: {} }, fronts: [], host: { id: "docker" }, tests: [] } as unknown as Blueprint;
/** Whatever somebody has begun, with the parts every agent has. */
export const whole = (b: Partial<Blueprint> | undefined): Blueprint => ({ ...structuredClone(EMPTY), ...b, rules: { ...b?.rules, ask: b?.rules?.ask ?? {} } }) as Blueprint;

const ALONE = new Set<Start["on"]>(["schedule", "event", "webhook", "email", "file", "nothing", "condition"]);
/** Starts by itself, with nobody there. */
export const alone = (b: Pick<Blueprint, "starts" | "flows">) => [...(b.starts ?? []), ...(b.flows ?? []).flatMap((f) => f.starts ?? [])].some((s) => ALONE.has(s.on));
export const talked = (b: Pick<Blueprint, "starts" | "fronts">) => (b.fronts ?? []).length > 0 && (b.starts ?? []).some((s) => s.on === "message");
/** People outside the company write to it. */
export const outside = (fronts: Pick<Front, "id">[]) => fronts.some((f) => frontFace(f.id)?.outside);

const OWN = ["oauth-client", "jwt", "key", "basic", "signed"];
/** How it signs in: each person as themselves where the platform has that and colleagues use it, and an account of its own for work nobody is there for. */
export function useOf(p: Pick<Platform, "id" | "auth">, who: { alone: boolean; talked: boolean; outside: boolean }): PlatformUse {
  const kinds = uniq(p.auth.map((a) => a.kind as string)), own = OWN.find((k) => kinds.includes(k)) ?? kinds[0] ?? "key";
  if (!kinds.includes("oauth-code") || who.outside || !who.talked) return { id: p.id, as: "service", auth: own };
  return { id: p.id, as: "person", auth: "oauth-code", ...(who.alone ? { alone: { auth: own === "oauth-code" ? "oauth-code" : own } } : {}) };
}
/** The same agent with each platform's sign-in fitted to how it starts and who is there. What a person chose stays. */
export function rights(b: Blueprint, shelf: Shelf, changed: (id: string) => boolean = () => true): Blueprint {
  const who = { alone: alone(b), talked: talked(b), outside: outside(b.fronts) };
  return { ...b, platforms: b.platforms.map((u) => {
    const p = shelf.platform(u.id), name = u.alias ?? u.id;
    if (!p || !changed(name)) return u;
    const { alone: _, ...rest } = u, fit = useOf(p, who);
    // One account for everybody was somebody's choice; only the account for work alone follows the starts.
    if (b.guide?.rights?.by === "person") return u.as === "service" ? rest : { ...rest, ...(who.alone ? { alone: u.alone ?? useOf(p, { alone: true, talked: true, outside: false }).alone } : {}) } as PlatformUse;
    return { ...rest, ...fit };
  }) };
}

const single = (t: Tool) => (t.steps.length === 1 && "call" in t.steps[0]! ? t.steps[0].call : undefined);
export const toolOf = (b: Blueprint, call: string) => b.tools.find((t) => single(t) === call);
export const callOf = single;

/** Adds a tool and a test for each call that has none. */
export function withCalls(b: Blueprint, calls: (string | { call: string; says?: string | undefined })[], shelf: Shelf, zone?: string, currency?: string): Blueprint {
  const out = structuredClone(b), made: Made[] = [], old: Made[] = out.tools.flatMap((tool) => { const id = single(tool), op = id && shelf.get(id); return op ? [{ tool, op }] : []; });
  for (const want of calls) {
    const { call: id, says } = typeof want === "string" ? { call: want, says: undefined } : want, op = shelf.get(id);
    if (!op || toolOf(out, op.id) || made.some((m) => m.op.id === op.id)) continue;
    const use = out.platforms.find((p) => p.id === op.id.split(".")[0]);
    if (!use) continue;
    const taken = [...out.tools.map((t) => t.name), ...(out.flows ?? []).map((f) => f.id)];
    const tool = settleTool(toolFor(op, shelf, { taken, says, head: use.alias, zone, currency, money: use.money, platform: platformName(shelf, use.id) }), use, shelf);
    out.tools.push(tool); made.push({ tool, op, ...(says ? { says } : {}) });
  }
  const names = new Set(out.tests.map((t) => t.name));
  const add = (t: Test) => { let n = t.name, i = 2; while (names.has(n)) n = `${t.name} ${i++}`; names.add(n); out.tests.push({ ...t, name: n }); };
  for (const m of made) add(testFor(m.tool, m.op, [...old, ...made], shelf, m.says));
  // One no is enough to show that a no is kept.
  const write = made.find((m) => m.op.effect !== "read");
  if (write && !out.tests.some((t) => t.approve === "no")) add(refused(testFor(write.tool, write.op, [...old, ...made], shelf, write.says), write.op.id));
  return out;
}

/** Whatever it can now do to records waits for a yes, unless somebody has said otherwise. */
export function asking(b: Blueprint, shelf: Shelf): Blueprint {
  const effects = (steps: Step[]): string[] => steps.flatMap((s) => ("call" in s ? [shelf.get(s.call)?.effect ?? "read"] : "do" in s ? effects(s.do) : []));
  const e = uniq(b.tools.flatMap((t) => effects(t.steps))).filter((k) => k !== "read" && !b.rules.ask[k as keyof typeof b.rules.ask]);
  return e.length ? { ...b, rules: { ...b.rules, ask: { ...b.rules.ask, ...Object.fromEntries(e.map((k) => [k, "always" as const])) } } } : b;
}
/** Adds a platform, signed in to as suits who uses the agent. */
export function joined(b: Blueprint, id: string, shelf: Shelf): Blueprint {
  const found = shelf.platform(id); if (!found || b.platforms.some((p) => p.id === id)) return b;
  return { ...b, platforms: [...b.platforms, useOf(found, { alone: alone(b), talked: talked(b), outside: outside(b.fronts) })] };
}

const TIMES = ["never", "once", "twice", "three times", "four times", "five times", "six times"], NTH = ["", "first", "second", "third", "fourth", "fifth", "sixth"], COUNT = ["No", "One", "Two", "Three", "Four", "Five", "Six"];
const inDays = (s: string) => { const n = parseInt(s, 10); return /month/.test(s) ? n * 31 : /week/.test(s) ? n * 7 : /working/.test(s) ? n * 1.6 : /day/.test(s) ? n : 1; };
/** Reminds, waits, looks whether it is settled, and after the last time gives it to a person. `waits`: how long each time, and whether somebody sends the first one themselves, so that it waits before it writes. */
export function followUp(b: Blueprint, shelf: Shelf, waits: { for: string[]; sent?: boolean } = { for: [] }): Flow | undefined {
  const with_ = (want: (e: string) => boolean) => b.tools.filter((t) => { const id = single(t), op = id && shelf.get(id); return op && want(op.effect); });
  const reads = with_((e) => e === "read").map((t) => t.name).slice(0, 4), sends = [...with_((e) => e === "send"), ...with_((e) => e === "create" || e === "change")].map((t) => t.name).slice(0, 2);
  if (!reads.length || !sends.length) return undefined;
  const long = [...waits.for]; while (long.length < 2) long.push(long[0] ?? "5 days");
  const writes = waits.sent ? long.length - 1 : long.length, id = (of: string, i: number) => (i === 0 ? of : i === 1 ? (of === "still_open" ? "still_open_now" : `${of}_again`) : `${of}_${i + 1}`), nth = (n: number) => (n === 1 ? "first" : n === 2 ? "again" : `again_${n}`);
  const how = (n: number) => (n > 1 ? `It is the ${NTH[n]} time. Be plainer, and stay polite.` : waits.sent ? "It was sent already and nothing has come back. Remind them of it kindly." : "Say what is wanted and by when.");
  const write = (n: number) => ({ id: nth(n), title: `Write the ${NTH[n]} time`, think: `Write to {input.who} about {input.about}. ${how(n)}`, tools: uniq([...reads, ...sends]), gives: { said: { type: "text", about: "What was sent", required: true } } });
  const steps: object[] = waits.sent ? [] : [write(1)];
  for (const [i, wait] of long.entries()) {
    const n = i + (waits.sent ? 1 : 2), last = i === long.length - 1;
    steps.push({ id: id("pause", i), title: `Wait ${wait}`, wait: { for: wait } },
      { id: id("look", i), title: "See whether it is settled", think: "Look up {input.about} as it stands now. Say whether it is settled, and what is still open.", tools: [...reads], gives: { settled: { type: "yes/no", about: "Whether nothing more is needed", required: true }, open: { type: "text", about: "What is still open" } } },
      { id: id("still_open", i), title: i ? "Is it still open now?" : "Is it still open?", choose: [{ when: `steps.${id("look", i)}.settled`, go: "done" }], else: last ? "hand_over" : nth(n) });
    if (!last) steps.push(write(n));
  }
  return {
    id: "follow_up", title: "Follow up until it is settled", about: `Reminds ${TIMES[writes]}, looks before each time whether it is still needed, and then gives it to a person`,
    starts: [], input: { about: { type: "text", about: "What it is about, with its number or name", required: true }, who: { type: "text", about: "Who has to do something", required: true } }, one: "input.about",
    steps: [...steps,
      { id: "hand_over", title: "Give it to a person", ask: `${COUNT[writes]} ${writes === 1 ? "reminder" : "reminders"} about {input.about} went to {input.who} and it is still open: {steps.${id("look", long.length - 1)}.open}. Will you take it from here?`, who: "person" },
      { id: "done", title: "Settled", stop: "Nothing more is needed" },
    ] as Flow["steps"],
    most: { days: Math.max(60, Math.ceil(long.reduce((n, w) => n + inDays(w), 0)) + 30) }, stuck: "person",
  };
}
/** The waits of a follow-up as it stands. */
export const pausesOf = (f: Flow): { for: string[]; sent: boolean } => ({ for: f.steps.flatMap((s) => ("wait" in s && "for" in s.wait ? [s.wait.for] : [])), sent: !!f.steps[0] && "wait" in f.steps[0] });

export const DEADLINE = "deadline";
/** Holds how long each piece of work may take, warns before it is over and says when it is. On the work's own flow where there is one, and else on one that waits for a yes. */
export function deadline(b: Blueprint, lasts: string | undefined): Blueprint {
  const x = structuredClone(b), bare = (f: Flow): Flow => { const { clocks, ...rest } = f, { [DEADLINE]: _, ...others } = clocks ?? {}; return { ...rest, steps: f.steps.filter((s) => !("clock" in s && s.clock === DEADLINE)), ...(Object.keys(others).length ? { clocks: others } : {}) }; };
  const flows = (x.flows ?? []).filter((f) => f.id !== DEADLINE).map(bare);
  if (lasts) {
    const [n, unit] = [Number(/^\d+/.exec(lasts)![0]), lasts.replace(/^\d+ /, "").replace(/s$/, "")], small = unit === "hour" ? `${Math.max(1, Math.round(n * 15))} minutes` : n > 1 ? `1 ${unit === "week" ? "day" : unit}` : "4 hours";
    const clock = { about: `Has to be done within ${lasts}`, lasts, warn: { before: [small], who: "person" as const }, out: { tell: "person" as const } }, start = { id: "time_starts", title: `The ${lasts} begin`, clock: DEADLINE, set: "start" as const };
    if (flows[0]) flows[0] = { ...flows[0], steps: [start, ...flows[0].steps], clocks: { ...flows[0].clocks, [DEADLINE]: clock } };
    else flows.push({ id: DEADLINE, title: "Keep the deadline", about: "Counts the time each piece of work may take, warns before it is over, and says when it is", starts: [], input: { about: { type: "text", about: "What has to be done, with its number or name", required: true } }, one: "input.about", clocks: { [DEADLINE]: clock },
      steps: [start, { id: "is_done", title: "Until it is done", ask: `{input.about} has to be done within ${lasts}. Say yes once it is.`, who: "person", no: { stop: "The person said it will not be done" } }, { id: "done", title: "Done", stop: "It is done" }] as Flow["steps"], most: { days: 90 }, stuck: "person" });
  }
  if (flows.length) x.flows = flows; else delete x.flows;
  return x;
}

type Laid = NonNullable<Plan["flow"]>[number];
/** The steps somebody told, in their order: what it does, who says yes on the way, what it waits for, and what it does again until it is over. */
export function theWork(b: Blueprint, told: Laid[], actions: Plan["actions"], title: string, shelf: Shelf): Flow | undefined {
  const tools = b.tools.flatMap((tool) => { const call = single(tool), op = call && shelf.get(call), a = actions.find((x) => x.call === call); return op ? [{ name: tool.name, op, words: a?.says ?? "" }] : []; });
  const reads = tools.filter((t) => t.op.effect === "read"); if (!tools.length) return undefined;
  const fitting = (words: string) => {
    const kinds = SYSTEMS.filter((s) => s.when.test(words) || HINTS[s.id]?.test(words)).flatMap((s) => s.from), does = tools.filter((t) => WORK.some((w) => w.says === t.words && w.when.source !== "." && w.when.test(words)));
    const near = reads.filter((t) => kinds.includes(t.op.id.split(".")[0]!)), sends = /\b(write|send|tell|text|email|e-mail|ring|call|reply|answer|notify|update|remind|chase|warn|let)\w*\b/i.test(words) ? tools.filter((t) => t.op.effect === "send") : [];
    const all_ = uniq([...does, ...sends, ...near].map((t) => t.name)).slice(0, 6); return all_.length ? all_ : (reads.length ? reads : tools).slice(0, 4).map((t) => t.name);
  };
  const steps: FlowStep[] = [], ids = told.map((t, i) => `${t.step!.is === "ask" ? "yes" : t.step!.is === "wait" ? "wait" : "step"}_${i + 1}`);
  const about = "This is about {input.about}.";
  told.forEach((t, i) => {
    const s = t.step!, id = ids[i]!, name = cut(t.says.replace(/, again and again$/, ""), 80);
    if (s.is === "ask") steps.push({ id, title: name, ask: `${name}. It is about {input.about}. Shall it go on?`, who: "person", no: { stop: `${cap(s.who && s.who !== "you" ? s.who : "The person asked")} said no` } });
    else if (s.is === "wait") steps.push({ id, title: name, wait: { for: s.long ?? "1 day" } });
    else {
      const again = s.is === "again";
      steps.push({ id, title: name, think: `${about} Do this part, and no other: ${s.words}.${again ? " Then say whether it is over, so that it need not be done again." : ""}`, tools: fitting(s.words), gives: { did: { type: "text", about: "What was done and found", required: true }, ...(again ? { over: { type: "yes/no", about: "Whether it is over and need not be done again", required: true } } : {}) } });
      if (again) steps.push({ id: `${id}_over`, title: "Is it over?", choose: [{ when: `steps.${id}.over`, go: ids[i + 1] ?? "finished" }], else: `${id}_pause` }, { id: `${id}_pause`, title: `Wait ${s.long ?? "1 day"}`, wait: { for: s.long ?? "1 day" }, then: id });
    }
  });
  steps.push({ id: "finished", title: "Finished", stop: "Every step is done" });
  return { id: "the_work", title: `${title}, step by step`, about: "The steps that were told, in their order", starts: [], input: { about: { type: "text", about: "What it is about, with its number or name", required: true } }, one: "input.about", steps, most: { days: 60 }, stuck: "person" };
}

/** The agent with parts taken out. Reminders that only lost one of their tools go on with the others. */
export function without(b: Blueprint, ids: string[], shelf: Shelf): { blueprint: Blueprint; also: string[] } {
  const { patch, also } = leaveOut(b, ids), x = patched(b, patch) as Blueprint, had = b.flows?.find((f) => f.id === "follow_up");
  if (!had || ids.includes("flows.follow_up") || x.flows?.some((f) => f.id === "follow_up")) return { blueprint: x, also };
  const again = followUp(x, shelf, pausesOf(had));
  if (!again) { if (x.flows && !x.flows.length) delete x.flows; return { blueprint: x, also }; }
  const mark = b.guide?.["flows.follow_up"];
  return { blueprint: { ...x, flows: [...(x.flows ?? []), { ...again, starts: had.starts }], ...(mark ? { guide: { ...x.guide, "flows.follow_up": mark } } : {}) }, also: also.filter((a) => !a.includes(had.title ?? "follow_up")) };
}

export interface LayOptions {
  base?: Partial<Blueprint>; without?: string[];
  /** person: they saw the plan and took off what they did not want, so nothing in it has to be looked at again. */
  by?: "person" | "agent";
  bases?: string[]; zone?: string; now?: string;
}

/** Says how a platform counts money. A tool that was made without knowing is made again; one that somebody has changed stays as it is. */
export function counting(b: Blueprint, id: string, unit: Unit, shelf: Shelf, zone?: string, currency?: string): Blueprint {
  const out = structuredClone(b), use = out.platforms.find((p) => (p.alias ?? p.id) === id)!, was = use.money, like = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  use.money = unit;
  out.tools = out.tools.map((t) => {
    const s = t.steps.length === 1 && "call" in t.steps[0]! ? t.steps[0].call : undefined, op = s && s.split(".")[0] === id ? shelf.get(use.id + s.slice(id.length)) : undefined;
    if (!op) return t;
    const made = (money: Unit | undefined) => settleTool(toolFor(op, shelf, { head: use.alias, zone, currency, money, platform: platformName(shelf, use.id) }), use, shelf), old = made(was), now = made(unit);
    return like(t.input, old.input) && like(t.steps, old.steps) ? { ...t, input: now.input, steps: now.steps } : t;
  });
  return out;
}

/** The change that puts a plan into an agent, as a merge patch. */
export function lay(plan: Plan, shelf: Shelf, options: LayOptions = {}): Record<string, unknown> {
  const base = whole(options.base), off = new Set(options.without), on = <T extends Item>(list: T[] | undefined): T[] => (list ?? []).filter((x) => !off.has(x.id));
  const by: Record<string, Item> = {}, note = (id: string, item: Item) => { by[id] ??= item; };
  let b = structuredClone(base);
  if (plan.asked && !b.asked) b.asked = plan.asked;
  b.title ||= plan.title; b.job ||= plan.job;
  if (!b.instructions) b.instructions = plan.instructions;

  // ---- what sets it going, and where people are
  // Nothing can be told by a platform that is not there.
  const works = new Set([...b.platforms.map((p) => p.id), ...on(plan.platforms).filter((p) => !p.missing && shelf.platform(p.platform) && shelf.count(p.platform)).map((p) => p.platform)]);
  const starts = on(plan.starts).filter((s) => s.start.on !== "event" || works.has(s.start.platform)), fronts = on(plan.fronts);
  for (const s of starts) if (!b.starts.some((x) => JSON.stringify(x) === JSON.stringify(s.start)) && !(s.start.on === "message" && !fronts.length && !b.fronts.length)) b.starts.push(s.start);
  for (const f of fronts) if (!b.fronts.some((x) => x.id === f.front.id)) { b.fronts.push(f.front); note(`fronts.${f.front.id}`, f); }
  if (!b.starts.length) b.starts.push({ on: "message" });
  if (b.starts.some((s) => s.on === "message") && !b.fronts.length) b.fronts.push({ id: "web" });
  if (plan.host && !off.has("host") && (!base.guide?.host || base.host.id === "docker")) { b.host = plan.host.host; note("host", plan.host); }

  // ---- platforms, and what it does there
  const who = { alone: alone(b), talked: talked(b), outside: outside(b.fronts) };
  for (const p of on(plan.platforms)) { const found = !p.missing && shelf.platform(p.platform); if (!found || !shelf.count(p.platform)) continue; note(`platforms.${p.platform}`, p); if (!b.platforms.some((x) => x.id === p.platform)) b.platforms.push(useOf(found, who)); }
  const actions = on(plan.actions).filter((a) => b.platforms.some((p) => p.id === a.platform));
  b = withCalls(b, actions.map((a) => ({ call: a.call, says: a.says })), shelf, options.zone, plan.currency);
  for (const a of actions) { const t = toolOf(b, a.call); if (t) note(`tools.${t.name}`, a); }

  // ---- rules
  const said: string[] = [], does = new Set(b.tools.flatMap((t) => { const id = single(t), op = id && shelf.get(id); return op ? [op.effect as string] : []; }));
  for (const r of on(plan.rules)) {
    if (r.set) {
      const set = structuredClone(r.set) as { rules?: { ask?: Record<string, string>; never?: string[] } };
      if (set.rules?.ask) for (const e of Object.keys(set.rules.ask)) { if (!does.has(e)) delete set.rules.ask[e]; else note(`rules.ask.${e}`, r); }
      if (set.rules?.never) { set.rules.never = uniq([...(b.rules.never ?? []), ...set.rules.never]); }
      b = patched(b, set) as Blueprint;
      if (r.set.rules && (r.set.rules as any).never) for (const p of partsOf(b)) if (p.id.startsWith("rules.never.")) note(p.id, r);
    }
    if (r.over) { const with_ = b.tools.filter((t) => t.input.amount && t.steps.some((s) => "call" in s && shelf.get(s.call)?.effect !== "read")); for (const t of with_) t.ask = { over: r.over.amount, field: "input.amount", currency: r.over.currency }; if (!with_.length) said.push(r.says); }
  }

  // ---- knowledge, only what is there: the rest is asked for
  for (const k of on(plan.knowledge)) if (options.bases?.includes(k.base) && !b.knowledge?.some((x) => x.base === k.base)) { b.knowledge = [...(b.knowledge ?? []), { base: k.base }]; note(`knowledge.${k.base}`, k); }
  // ---- work that lasts
  const flow = on(plan.flow), told = flow.filter((f) => f.step);
  if (told.length > 1 && !b.flows?.length) { const f = theWork(b, told, actions, plan.title, shelf); if (f) { b.flows = [f]; note(`flows.${f.id}`, { ...told[0]!, why: "The steps you told, in their order" }); const how = `Work that takes several steps goes through “${f.title}”, started once for each thing it is about.`; if (!b.instructions.includes(how)) b.instructions = `${b.instructions.trimEnd()}\n- ${how}\n`; } }
  else if (flow.length && !told.length && !b.flows?.some((f) => f.id === "follow_up")) { const f = followUp(b, shelf, flow.find((x) => x.waits)?.waits); if (f) { b.flows = [...(b.flows ?? []), f]; note("flows.follow_up", flow[0]!); } }
  for (const [name, s] of Object.entries(plan.settings)) if (!b.settings?.[name]) b.settings = { ...b.settings, [name]: s };
  // ---- what was kept from files
  for (const k of on(plan.kept)) { const was = new Set(partsOf(b).map((p) => p.id)); b = patched(b, lists(b, k.patch)) as Blueprint; for (const p of partsOf(b)) if (!was.has(p.id)) note(p.id, k); }
  if (said.length && !said.every((s) => b.instructions.includes(s))) b.instructions = `${b.instructions.trimEnd()}\n${said.map((s) => `- ${s}.`).join("\n")}\n`;

  // ---- the whole job, tried from its start to its end
  if (!base.tests.length && b.tools.length) { const whole_ = jobTests(b, shelf), names = new Set(whole_.map((t) => t.name)); b.tests = [...uniq(whole_, (t) => t.name), ...b.tests.filter((t) => !names.has(t.name))]; }

  // ---- who put it in
  const was = new Set(partsOf(options.base ?? {}).map((p) => p.id)), guide: Record<string, Settled> = { ...(base.guide as Record<string, Settled> | undefined) };
  const start = new Map(starts.map((s) => [JSON.stringify(s.start), s]));
  for (const p of partsOf(b)) {
    if (was.has(p.id) && guide[p.id]) continue;
    if (was.has(p.id)) continue;
    const item = by[p.id] ?? (p.id.startsWith("starts.") ? start.get(JSON.stringify(p.value)) : undefined);
    const why = item?.why ?? "An agent needs one to run";
    guide[p.id] = item?.sure === "said" ? { by: "known", why } : { by: options.by === "agent" && /coding agent/.test(why) ? "agent" : "guide", why, ...(options.now ? { since: options.now } : {}), ...(options.by === "person" && options.now ? { kept: options.now } : {}) };
  }
  // Questions that were answered by what was said.
  const settle = (id: string, item: Item | undefined) => { if (item?.sure === "said") guide[id] ??= { by: "known", why: item.why }; };
  settle("starts", starts.find((s) => s.start.on !== "message")); if (fronts.every((f) => f.sure === "said")) settle("front", fronts[0]);
  b.guide = guide as NonNullable<Blueprint["guide"]>;
  return between(options.base ?? {}, b) as Record<string, unknown>;
}
/** Lists of named things in a patch, where the agent has no such list yet. */
function lists(b: Blueprint, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...patch };
  for (const k of ["tests", "tools", "flows", "knowledge", "memory"] as const) if (out[k] && !Array.isArray(out[k]) && !Array.isArray(b[k])) out[k] = Object.values(out[k] as object);
  if (Array.isArray((patch.rules as any)?.never)) out.rules = { ...(patch.rules as object), never: uniq([...(b.rules.never ?? []), ...(patch.rules as any).never]) };
  return out;
}
