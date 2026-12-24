// Work that begins by itself: on a timetable, when something happens elsewhere, when a figure passes a line, when something
// that should be there is not. The host calls `tick` every few minutes and hands over events; what to do is decided here.
import type { Start } from "../blueprint/types.ts";
import type { Agent, Turned } from "./agent.ts";
import { nextTime } from "./clock.ts";
import { isObject } from "./calls.ts";
import { clockOf, reader, settingsOf, todayOf } from "./doing.ts";
import type { Missed, RunFull } from "./run.ts";
import { update } from "./stores.ts";
import { evaluate, fill, truthy } from "./values.ts";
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

/** `once`: what tells this event from others, so that one sent twice is done once. Gives nothing when there was no reason to start. */
export async function beginStart(agent: Agent, index: number, given: { event?: unknown; once?: string; signal?: AbortSignal; /** Whatever the line, look at the figure as if it had not been passed before. */ fresh?: boolean } = {}, tell?: Tell): Promise<Turned | undefined> {
  const w = agent.w, s = w.blueprint.starts[index];
  if (!s || s.on === "message" || s.on === "agent") throw new Error(`start ${index + 1} of ${w.blueprint.name} does not begin by itself`);
  if (given.once && !(await w.store.set(`once/${w.blueprint.name}/${index}/${given.once}`, 1, { if: null, keep: 7 * 86400 }))) return undefined;
  const start: RunFull["start"] = { on: s.on, says: startSays(s), ...("platform" in s ? { platform: s.platform } : {}) };
  let result: unknown;
  if (s.on === "nothing" || s.on === "condition") {
    const scope = { person: {}, setting: settingsOf(w), today: todayOf(w), now: new Date(clockOf(w).now()).toISOString() };
    result = await reader(w)(s.call, fill(s.with ?? {}, scope) as Record<string, unknown>);
    if (s.on === "nothing") { if (s.that ? truthy(evaluate(s.that, { ...scope, result })) : some(result)) return undefined; }
    else {
      const n = Number(evaluate(s.figure, { ...scope, result })), past = s.over !== undefined ? n > s.over : n < s.under!;
      if (Number.isNaN(n)) throw new Error(`${s.figure} is not a number in the answer of ${s.call}`);
      let was = false;
      if (!given.fresh) await update<{ past: boolean }>(w.store, `passed/${w.blueprint.name}/${index}`, (b) => { was = !!b?.past; return { past }; });
      if (!past || was) return undefined;
    }
  }
  return agent.begin({ start, do: s.do, ...(given.event !== undefined ? { event: given.event } : {}), ...(result !== undefined ? { result } : {}), ...(given.signal ? { signal: given.signal } : {}) }, tell);
}
const some = (v: unknown): boolean => (Array.isArray(v) ? v.length > 0 : isObject(v) ? Object.values(v).some((x) => (Array.isArray(x) ? x.length > 0 : false)) || (Object.keys(v).length > 0 && !Object.values(v).some(Array.isArray)) : !!v);

const LATE = 10 * 6e4;
const every = (s: string) => { const m = /^(\d+)\s*(minute|hour|day)s?$/.exec(s.trim()); return m ? Number(m[1]) * { minute: 6e4, hour: 36e5, day: 864e5 }[m[2] as "day"] : 36e5; };
/**
 * Starts whatever is due. Two at once are safe: each time is taken by one of them. What came due while nothing was running,
 * and is more than ten minutes late, is not done but told, because work that was meant for the morning may be wrong at night.
 */
export async function tick(agent: Agent, tell?: Tell): Promise<{ ran: Turned[]; missed: Missed[] }> {
  const w = agent.w, now = clockOf(w).now(), ran: Turned[] = [], missed: Missed[] = [];
  for (const [i, s] of w.blueprint.starts.entries()) {
    if (s.on !== "schedule" && s.on !== "nothing" && s.on !== "condition") continue;
    let due: number | undefined, last: number | undefined;
    await update<{ last: number }>(w.store, `due/${w.blueprint.name}/${i}`, (was) => {
      due = undefined; last = was?.last;
      if (!was) return { last: now };
      if (s.on === "condition") { if (now - was.last >= every(s.every)) due = now; }
      else for (let t = nextTime(s.cron, s.zone, was.last); t !== undefined && t <= now; t = nextTime(s.cron, s.zone, t)) due = t;
      return due === undefined ? undefined : { last: due };
    });
    if (due === undefined) continue;
    if (now - due > LATE) { missed.push({ agent: w.blueprint.name, start: i, says: startSays(s), due: new Date(due).toISOString(), ...(last ? { last: new Date(last).toISOString() } : {}), why: "Nothing was running then" }); continue; }
    const r = await beginStart(agent, i, {}, tell);
    if (r) ran.push(r);
  }
  return { ran, missed };
}
