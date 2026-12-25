// Work that begins by itself: on a timetable, when something happens elsewhere, when a figure passes a line, when something
// that should be there is not. The host calls `tick` every few minutes and hands over events; what to do is decided here.
import type { Blueprint, Start } from "../blueprint/types.ts";
import { after, working } from "../flows/time.ts";
import { straight as itself } from "../flows/parts.ts";
import type { Flow, FlowStart } from "../flows/types.ts";
import type { Agent, Turned } from "./agent.ts";
import { nextTime } from "./clock.ts";
import { isObject } from "./calls.ts";
import { clockOf, reader, settingsOf, todayOf } from "./doing.ts";
import type { Missed, RunFull } from "./run.ts";
import { update } from "./stores.ts";
import { hear } from "./telling.ts";
import { empty, evaluate, fill, truthy } from "./values.ts";
import type { Tell } from "./world.ts";

export type ByItself = Exclude<Start, { on: "message" } | { on: "agent" }>;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** A timetable in words, where it is a plain one. */
export function cronSays(cron: string): string {
  const [m, h, d, mo, w] = cron.trim().split(/\s+/), two = (s: string) => s.padStart(2, "0");
  if (!/^\d+$/.test(m ?? "") || !/^\d+$/.test(h ?? "") || mo !== "*") return `on the timetable ${cron}`;
  const at = `at ${two(h!)}:${two(m!)}`;
  if (d === "*" && w === "*") return `every day ${at}`;
  if (d === "*" && w === "1-5") return `every weekday ${at}`;
  if (d === "*" && /^[0-7]$/.test(w ?? "")) return `every ${DAYS[Number(w) % 7]} ${at}`;
  if (w === "*" && /^\d+$/.test(d ?? "")) return `on day ${d} of the month ${at}`;
  return `on the timetable ${cron}`;
}
export function startSays(s: Start): string {
  switch (s.on) {
    case "message": return "Somebody wrote to it";
    case "schedule": return cronSays(s.cron).replace(/^./, (c) => c.toUpperCase());
    case "event": return `${s.event} in ${s.platform}`;
    case "webhook": return `Something was sent to ${s.path}`;
    case "email": return `An email to ${s.address}`;
    case "file": return `A file in ${s.where}`;
    case "nothing": return `${s.call} was looked at ${cronSays(s.cron)}`;
    case "condition": return `${s.figure} went ${s.over !== undefined ? `over ${s.over}` : `under ${s.under}`}`;
    case "agent": return "Another agent asked";
  }
}

/** One way in: a start of the agent, or of one of its flows. `key` names it: "2", or "hire.0". */
export interface WayIn { key: string; i: number; start: FlowStart; flow?: Flow }
export const startsOf = (b: Blueprint): WayIn[] => [...b.starts.map((start, i) => ({ key: String(i), i, start })), ...(b.flows ?? []).flatMap((flow) => (flow.starts ?? []).map((start, i) => ({ key: `${flow.id}.${i}`, i, start, flow })))];

/** `once`: what tells this event from others, so that one sent twice is done once. Gives nothing when there was no reason to start. */
export async function beginStart(agent: Agent, which: number | string, given: { event?: unknown; once?: string; signal?: AbortSignal; /** Whatever the line, look at the figure as if it had not been passed before. */ fresh?: boolean } = {}, tell?: Tell): Promise<Turned | undefined> {
  const w = agent.w, way = startsOf(w.blueprint).find((x) => x.key === String(which)), s = way?.start, index = way?.key;
  if (!way || !s || s.on === "message" || s.on === "agent") throw new Error(typeof which === "number" ? `start ${which + 1} of ${w.blueprint.name} does not begin by itself` : `"${which}" is no start of ${w.blueprint.name} that begins by itself`);
  if (given.once && !(await w.store.set(`once/${w.blueprint.name}/${index}/${given.once}`, 1, { if: null, keep: 7 * 86400 }))) return undefined;
  const start: RunFull["start"] = { on: s.on, says: startSays(s), ...("platform" in s ? { platform: s.platform } : {}) };
  let result: unknown;
  if (s.on === "nothing" || s.on === "condition") {
    const scope = { person: {}, setting: settingsOf(w), today: todayOf(w), now: new Date(clockOf(w).now()).toISOString() };
    result = await reader(w)(s.call, fill(s.with ?? {}, scope) as Record<string, unknown>);
    if (s.on === "nothing") { if (s.that ? truthy(evaluate(s.that, { ...scope, result })) : some(result)) return undefined; }
    else {
      const seen = evaluate(s.figure, { ...scope, result }), n = empty(seen) ? NaN : Number(seen), past = s.over !== undefined ? n > s.over : n < s.under!;
      if (Number.isNaN(n)) throw new Error(`${s.figure} is not a number in the answer of ${s.call}`);
      let was = false;
      if (!given.fresh) await update<{ past: boolean }>(w.store, `passed/${w.blueprint.name}/${index}`, (b) => { was = !!b?.past; return { past }; });
      if (!past || was) return undefined;
    }
  }
  // A flow that is told what it takes, or takes nothing, is started as it is. Otherwise the agent reads what came, and starts it.
  if (way.flow && straight(way)) {
    const scope = { event: given.event, result, person: {}, setting: settingsOf(w), today: todayOf(w), now: new Date(clockOf(w).now()).toISOString() };
    return agent.startFlow(way.flow.id, fill(s.input ?? {}, scope) as Record<string, unknown>, { start, ...(given.event !== undefined ? { event: given.event } : {}), ...(given.once ? { once: given.once } : {}) }, tell);
  }
  return agent.begin({ start, do: s.do, ...(given.event !== undefined ? { event: given.event } : {}), ...(result !== undefined ? { result } : {}), ...(given.signal ? { signal: given.signal } : {}) }, tell);
}
const some = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : isObject(v) ? Object.values(v).some((x) => (Array.isArray(x) ? x.length > 0 : false)) || (Object.keys(v).length > 0 && !Object.values(v).some(Array.isArray)) : !!v);

const LATE = 10 * 6e4;
/**
 * Starts whatever is due. Two at once are safe: each time is taken by one of them. What came due while nothing was running,
 * and is more than ten minutes late, is not done but told, because work that was meant for the morning may be wrong at night.
 * Everything else that hangs on the clock is done here as well: flows, questions nobody answered, handovers nobody took, and
 * the word to whoever `watch` names.
 */
export async function tick(agent: Agent, tell?: Tell): Promise<{ ran: Turned[]; missed: Missed[] }> {
  const w = agent.w, now = clockOf(w).now(), beat = `beat/${w.blueprint.name}`, last = (await w.store.get(beat))?.value as number | undefined;
  await w.store.set(beat, now, { keep: 40 * 86400 });
  // Read before anything is gone on with, because afterwards it is no longer due.
  const past = last !== undefined && now - last > LATE ? await overdue(agent, now) : [];
  const { ran, missed } = await begun(agent, tell), got = { ran, missed }, bad: unknown[] = [];
  if (past.length || got.missed.length) {
    const at = (ms: number) => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;
    await hear(w, { about: "missed", same: "missed", says: `Nothing was running ${last === undefined ? "for a while" : `from ${at(last)} to ${at(now)}`}. ${[...got.missed.map((m) => `${m.says} was due at ${at(Date.parse(m.due))} and was not done.`), ...past].join(" ")}` });
  }
  for (const go of [() => agent.goOn(tell), async () => { got.ran.push(...await agent.late(tell)); }, async () => { got.ran.push(...await agent.lookAfter(tell)); }]) try { await go(); } catch (e) { bad.push(e); }
  if (bad.length) throw bad[0];
  return got;
}
/** What ran out while nothing was running, and is only dealt with now. */
async function overdue(agent: Agent, now: number): Promise<string[]> {
  const late = (iso?: string) => !!iso && Date.parse(iso) < now - LATE, at = (iso: string) => `${iso.slice(0, 16).replace("T", " ")} UTC`, out: string[] = [];
  for (const x of await agent.waiting()) if (x.agent === agent.w.blueprint.name && !x.flow && late(x.until)) out.push(`The time ${x.who} had for an answer ran out at ${at(x.until!)}: ${x.says}`);
  for (const a of await agent.all()) if (a.w.blueprint.flows?.length) for (const r of await a.flows().keeper.runs()) if ((r.state === "waiting" || r.state === "running") && late(r.next)) out.push(`Something in "${a.w.blueprint.flows.find((f) => f.id === r.flow)?.title ?? r.flow}" was due at ${at(r.next!)} and is done only now.`);
  return out;
}
/** Only what starts by the clock, without the runs that wait. `only`: of these. */
export async function begun(agent: Agent, tell?: Tell, only: (way: WayIn) => boolean = () => true): Promise<{ ran: Turned[]; missed: Missed[]; /** Those that began. */ ways: WayIn[] }> {
  const w = agent.w, now = clockOf(w).now(), ran: Turned[] = [], missed: Missed[] = [], ways: WayIn[] = [];
  let bad: unknown;
  for (const way of startsOf(w.blueprint)) {
    const { key, i, start: s, flow } = way;
    if (!timed(s) || !only(way)) continue;
    let due: number | undefined, last: number | undefined;
    await update<{ last: number }>(w.store, `due/${w.blueprint.name}/${key}`, (was) => {
      due = undefined; last = was?.last;
      if (!was) return { last: now };
      if (s.on === "condition") { if (now >= after(was.last, s.every, working())) due = now; }
      else for (let t = nextTime(s.cron, s.zone, was.last); t !== undefined && t <= now; t = nextTime(s.cron, s.zone, t)) due = t;
      return due === undefined ? undefined : { last: due };
    });
    if (due === undefined) continue;
    if (now - due > LATE) { missed.push({ agent: w.blueprint.name, ...(flow ? { flow: flow.id } : {}), start: i, says: startSays(s), due: new Date(due).toISOString(), ...(last ? { last: new Date(last).toISOString() } : {}), why: "Nothing was running then" }); continue; }
    // One that cannot begin keeps none of the others back.
    try { const r = await beginStart(agent, key, {}, tell); if (r) { ran.push(r); ways.push(way); } } catch (e) { bad ??= e; await hear(w, { about: "failed", same: `start/${key}`, says: `What begins by itself (${startSays(s)}) could not begin: ${(e as Error).message}` }); }
  }
  if (bad) throw bad;
  return { ran, missed, ways };
}
/** Whether it would begin by the clock between these two moments. */
export function fallsDue({ start: s }: WayIn, from: number, to: number): boolean {
  return timed(s) && (s.on === "condition" ? after(from, s.every, working()) : nextTime(s.cron, s.zone, from) ?? Infinity) <= to;
}
const timed = (s: FlowStart): s is Extract<Start, { on: "schedule" | "nothing" | "condition" }> => s.on === "schedule" || s.on === "nothing" || s.on === "condition";
/** When the next of them falls due, once `begun` has seen them; Infinity where none does. */
export async function nextStart(agent: Agent, only: (way: WayIn) => boolean = () => true): Promise<number> {
  const w = agent.w, all = await Promise.all(startsOf(w.blueprint).filter((x) => timed(x.start) && only(x)).map(async ({ key, start: s }) => {
    const last = ((await w.store.get(`due/${w.blueprint.name}/${key}`))?.value as { last: number } | undefined)?.last;
    return last === undefined || !timed(s) ? Infinity : s.on === "condition" ? after(last, s.every, working()) : nextTime(s.cron, s.zone, last) ?? Infinity;
  }));
  return Math.min(Infinity, ...all);
}
/** A start that runs its flow as it is, with nothing for the model to read first. */
export const straight = (way: WayIn): boolean => !!way.flow && itself(way.flow, way.start);
/** Something happened in a platform: what starts on it begins, and runs that wait for it go on. `platform`: its name in the blueprint. `once` as above. */
export async function happened(agent: Agent, platform: string, event: string, body: unknown, once?: string, tell?: Tell): Promise<Turned[]> {
  const ran: Turned[] = [], bare = event.startsWith(`${platform}.`) ? event.slice(platform.length + 1) : event;
  for (const { key, start: s } of startsOf(agent.w.blueprint)) if (s.on === "event" && s.platform === platform && (s.event === bare || s.event === `${platform}.${bare}`)) { const r = await beginStart(agent, key, { event: body, ...(once ? { once } : {}) }, tell); if (r) ran.push(r); }
  await agent.heard(platform, bare, body, tell);
  return ran;
}
