// Says something to somebody by code, without the model: in a channel of a front end, or through one of the agent's own tools.
// `watch` hears of what went wrong this way, and `handover` finds a person. The model may be what is not there, so nothing
// here asks it anything.
import { randomUUID } from "node:crypto";
import type { Blueprint, Tool } from "../blueprint/types.ts";
import { type Working, worked } from "../flows/time.ts";
import type { About, Notice, Place, Watch } from "../live/types.ts";
import { plainly } from "../guards/outside.ts";
import { loosePlace } from "../live/place.ts";
import { clockOf, settingsOf, todayOf, type Scene, type Stopped } from "./doing.ts";
import { hider } from "./hide.ts";
import type { Person } from "./ports.ts";
import { Recorder, runId } from "./record.ts";
import { nothingYet, runSteps } from "./steps.ts";
import { update } from "./stores.ts";
import { empty, fill } from "./values.ts";
import type { World } from "./world.ts";

/** What is said. `text` has everything in it, for a place that takes one text. */
export interface Message { id: string; about: "watch" | "handover"; title: string; text: string; who: string; /** As the blueprint names them, where that was looked up. */ whose?: string; says: string; /** Of the conversation at that place. */ thread?: string }

const NAMED: [RegExp, (m: Message) => string][] = [
  [/^(title|subject|summary|name|headline|short_?description)$/i, (m) => m.title],
  [/^(text|message|body|says|say|description|comment|note|notes|details|content|reason|what|say_what)$/i, (m) => m.text],
  [/^(who|to|channel|recipient|assignee|email|person|group|team)$/i, (m) => m.who],
  [/^(id|key|reference|dedup_?key)$/i, (m) => m.id],
];
/** "{title}" and the like, which only stand for something here. */
const put = (v: unknown, m: Message): unknown => typeof v === "string" ? v.replace(/\{(title|text|says|who|id|about|thread)\}/g, (_, k: keyof Message) => String(m[k] ?? "")) : Array.isArray(v) ? v.map((x) => put(x, m)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, put(x, m)])) : v;
/** What a tool is given to carry a message, or which of its inputs nothing fills. */
export function inputFor(tool: Tool, message: Message, with_?: Record<string, unknown>, setting: Record<string, unknown> = {}): { input: Record<string, unknown>; lacks: string[] } {
  const own = with_ ? put(fill(with_, { ...message, setting }), message) as Record<string, unknown> : {}, input: Record<string, unknown> = { ...own };
  for (const [k, f] of Object.entries(tool.input ?? {})) if (input[k] === undefined && (!f.type || f.type === "text")) { const v = NAMED.find(([re]) => re.test(k))?.[1](message); if (v !== undefined && !with_) input[k] = v; }
  return { input, lacks: Object.entries(tool.input ?? {}).filter(([k, f]) => f.required && empty(input[k])).map(([k]) => k) };
}
export const placeSays = (p: Place): string => ("front" in p ? p.channel : "tool" in p ? p.tool : "its own page");

/** Two in the same moment keep their order. */
let said = 0;
/** One message that was said by code, kept for whoever looks: who, where, and the words. */
export interface ToldOf { id: string; about: Message["about"]; who: string; where: Place; at: string; title: string; text: string }
export async function toldBy(w: Pick<World, "store" | "blueprint">): Promise<ToldOf[]> { const out: ToldOf[] = []; for (const k of (await w.store.list(`told/${w.blueprint.name}/`)).sort()) { const v = (await w.store.get(k))?.value as ToldOf | undefined; if (v) out.push(v); } return out.sort((a, b) => a.at.localeCompare(b.at)); }

/** Takes a message to a place. Throws a sentence where it cannot be said there. `live`: what they answer there comes back into the conversation. */
export async function deliver(w: World, place: Place, message: Message, rec?: Recorder, /** Whose sign-in a tool uses, where somebody is there. */ person?: Person): Promise<{ thread?: string; live?: true }> {
  // What others wrote stands in it, and whoever reads it trusts it.
  if (w.blueprint.guards?.outside !== "mark") { const sites = w.blueprint.guards?.links; message = { ...message, title: plainly(message.title, sites), text: plainly(message.text, sites), says: plainly(message.says, sites) }; }
  const got = await carried(w, place, message, rec, person), at = new Date(clockOf(w).now()).toISOString();
  if (!("bench" in place)) await w.store.set(`told/${w.blueprint.name}/${String(++said).padStart(9, "0")}.${randomUUID().slice(0, 8)}`, { id: message.id, about: message.about, who: message.who, where: place, at, title: message.title, text: message.text } satisfies ToldOf, { keep: 30 * 86400 });
  return got;
}
async function carried(w: World, place: Place, message: Message, rec?: Recorder, person?: Person): Promise<{ thread?: string; live?: true }> {
  if ("bench" in place) return {};
  if ("front" in place) { if (!w.post) throw new Error(`nothing here can write to "${place.channel}" in ${place.front}`); return w.post({ front: place.front, channel: place.channel }, message.text, { title: message.title, ...(message.thread ? { thread: message.thread } : {}) }); }
  const tool = w.blueprint.tools.find((t) => t.name === place.tool);
  if (!tool) throw new Error(`there is no tool "${place.tool}"`);
  const { input, lacks } = inputFor(tool, message, place.with, settingsOf(w));
  if (lacks.length) throw new Error(`"${place.tool}" also needs ${lacks.join(" and ")}, and nothing gives it`);
  if (place.always) { const [bad] = loosePlace(tool, place, message.whose ?? message.who, (c) => w.calls.get(c)?.effect); if (bad) throw new Error(`"${place.tool}" was not run: where it goes (${bad.at}) comes from ${bad.from}, and a message that goes without a yes goes only to a place that is written out`); }
  const own = rec ?? recorder(w, "It had something to tell"), now = new Date(clockOf(w).now()).toISOString(), step = own.step({ kind: "tool", tool: tool.name, step: `tools.${tool.name}`, state: "running", send: input, says: `Tells ${message.who}` });
  // Nobody is there to say yes. The blueprint says so with `always`; what a rule book asks still stands.
  const scene: Scene = { w, rec: own, talk: `told/${message.id}`, today: todayOf(w), settings: settingsOf(w), before: [], known: { said: Object.values(input).map(String), read: [] }, shut: [], signal: undefined, person, told: place.always ? "always" : true };
  try {
    const ran = await runSteps(scene, { steps: tool.steps, scope: { input, steps: {}, person: person ?? {}, today: scene.today, now, setting: scene.settings, memory: {} }, tool: place.always ? { ...tool, ask: "never" } : tool, key: `${w.blueprint.name}/told/${message.id}`, kept: nothingYet(), place: `tools.${tool.name}.steps`, in: step });
    if ("ask" in ran) throw new Error(`"${tool.name}" waits for a yes (${ran.ask.flatMap((x) => x.asks).map((a) => a.says).join("; ")}), and nobody is there to give it`);
    if (ran.stop !== undefined) throw new Error(ran.stop);
    own.more(step, { state: "done", got: ran.steps });
    return {};
  } catch (e) { own.more(step, { state: "failed", says: (e as Error).message }); throw e; } finally { if (!rec) { own.end(own.run.writes ? "done" : "failed", `Told ${message.who}: ${message.says}`); await own.save(); } }
}
function recorder(w: World, says: string): Recorder {
  const now = clockOf(w).now(), b = w.blueprint;
  return new Recorder({ id: runId(now), agent: b.name, title: b.title, start: { on: "nothing", says }, on: w.on, state: "running", says: "", began: new Date(now).toISOString(), calls: 0, writes: 0, asked: 0, version: w.version, steps: [], changed: [] }, { store: w.store, hider: hiderOf(w), now: () => clockOf(w).now(), tell: (t) => w.tell?.({ type: "run", ...t }) });
}
export const hiderOf = (w: World) => w.hider ?? hider({ names: w.blueprint.rules?.hide, secrets: { [Symbol.iterator]: () => w.logins.secrets()[Symbol.iterator]() } });

// ---- when somebody is there

/** The next moment in these hours, or now. */
export function openAt(at: number, w: Working): number | undefined {
  const there = (t: number) => worked(t, t + 60_000, w) > 0;
  if (there(at)) return at;
  for (let t = Math.ceil(at / 9e5) * 9e5, end = at + 40 * 864e5; t < end; t += 9e5) if (there(t)) return t;
  return undefined;
}
/** Between two times of the day, over midnight as well. Gives when that ends. */
function quietUntil(q: NonNullable<Watch["quiet"]>, now: number): number | undefined {
  const at = (t: number) => new Intl.DateTimeFormat("en-GB", { timeZone: q.zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t), inside = (t: number) => { const s = at(t); return q.from < q.to ? s >= q.from && s < q.to : s >= q.from || s < q.to; };
  if (!inside(now)) return undefined;
  let t = Math.floor(now / 60_000) * 60_000;
  while (inside(t)) t += 60_000;
  return t;
}

// ---- hearing about it

const DAY = 1440, KEEP = 3 * 86400, PRESSING: About[] = ["failed", "unsure", "limit"];
export interface Heard { about: About; /** What makes two the same. */ same: string; says: string; next?: string; run?: string }
const isOn = (w: Watch, about: About) => w.about?.[about] !== false;
const keyOf = (b: Pick<Blueprint, "name">, same: string) => `notice/${b.name}/${same}`;

/** Something is not well. Whoever `watch` names is told now, or later together with the same again. Never throws. */
export async function hear(w: World, h: Heard, rec?: Recorder): Promise<void> {
  const watch = w.blueprint.watch;
  if (!watch || !isOn(watch, h.about)) return;
  const now = clockOf(w).now(), iso = new Date(now).toISOString(), quiet = watch.quiet && !PRESSING.includes(h.about) ? quietUntil(watch.quiet, now) : undefined;
  let send = false;
  const kept = await update<Notice>(w.store, keyOf(w.blueprint, h.same), (was) => {
    send = false;
    const more = { says: h.says, ...(h.next ? { next: h.next } : {}), last: iso, runs: [...(was?.runs ?? []), ...(h.run ? [h.run] : [])].slice(-20) };
    if (was && now < Date.parse(was.due)) return { ...was, ...more, times: was.times + 1, first: was.times ? was.first : iso };
    if (quiet !== undefined) return { id: was?.id ?? randomUUID(), agent: w.blueprint.name, about: h.about, same: h.same, wait: 0, ...was, ...more, times: (was?.times ?? 0) + 1, first: was?.times ? was.first : iso, due: new Date(quiet).toISOString() };
    send = true;
    return taken({ id: was?.id ?? randomUUID(), agent: w.blueprint.name, about: h.about, same: h.same, wait: 0, due: iso, ...was, ...more, times: (was?.times ?? 0) + 1, first: was?.times ? was.first : iso }, watch, now);
  }, KEEP);
  if (send && kept) await say(w, watch, kept, rec);
}
/** This copy of the agent tells it, so that no other does. The wait doubles while it goes on, and begins anew after a day in which it did not happen. */
const taken = (n: Notice, watch: Watch, now: number): Notice => { const every = watch.every ?? 60, wait = n.wait ? Math.min(n.wait * 2, Math.max(DAY, every)) : every; return { ...n, wait, due: new Date(now + wait * 60_000).toISOString() }; };

async function say(w: World, watch: Watch, n: Notice, rec?: Recorder): Promise<void> {
  const b = w.blueprint, clock = (s: string) => `${s.slice(0, 10)} ${s.slice(11, 16)} UTC`, title = `${b.title}: ${n.says.split(/(?<=[.!?])\s/)[0]!.replace(/[.]$/, "").slice(0, 120)}`;
  const text = [`${b.title}: ${n.says}`, ...(n.next ? [n.next] : []), n.times > 1 ? `${n.times} times since ${clock(n.first)}, last at ${clock(n.last)}.` : `At ${clock(n.last)}.`, ...(n.runs.length ? [`In its record: ${n.runs.slice(-3).join(", ")}`] : [])].join("\n");
  const { who, where, or } = watch.tell, message: Message = { about: "watch", id: `${n.id}.${Date.parse(n.last).toString(36)}`, title, text, who, says: n.says }, failed: string[] = [];
  let told: Notice["told"];
  for (const place of [where, ...(or ? [or] : [])]) {
    try { const { thread } = await deliver(w, place, hidden(w, message), rec); told = { who, where: place, at: new Date(clockOf(w).now()).toISOString(), ...(thread ? { thread } : {}) }; break; } catch (e) { failed.push(`${placeSays(place)}: ${(e as Error).message}`); }
  }
  rec?.step({ kind: "told", state: told ? "done" : "failed", says: told ? `Told ${who} in ${placeSays(told.where)}: ${n.says}` : `${who} could not be told. ${failed.join(". ")}` });
  await update<Notice>(w.store, keyOf(b, n.same), (was) => {
    if (!was) return undefined;
    if (told) { const { failed: _, ...rest } = was; return { ...rest, times: Math.max(0, was.times - n.times), told }; }
    // Tried again in five minutes, for as long as it is kept.
    return { ...was, failed: failed.join(". "), wait: 0, due: new Date(clockOf(w).now() + 5 * 60_000).toISOString() };
  }, KEEP);
  w.tell?.({ type: "told", notice: { ...n, ...(told ? { told } : { failed: failed.join(". ") }) } });
}
const hidden = (w: World, m: Message): Message => { const h = hiderOf(w); return { ...m, title: h.scrub(m.title), text: h.scrub(m.text), says: h.scrub(m.says) }; };

/** What was put off and is due now. */
export async function tellWaiting(w: World): Promise<void> {
  const watch = w.blueprint.watch, now = clockOf(w).now();
  if (!watch) return;
  for (const n of await notices(w)) if (n.times && Date.parse(n.due) <= now) {
    let mine = false;
    const got = await update<Notice>(w.store, keyOf(w.blueprint, n.same), (was) => { mine = !!was?.times && Date.parse(was.due) <= now; return mine ? taken(was!, watch, now) : undefined; }, KEEP);
    if (mine && got) await say(w, watch, got);
  }
}
export async function notices(w: World): Promise<Notice[]> { const out: Notice[] = []; for (const k of await w.store.list(`notice/${w.blueprint.name}/`)) { const v = (await w.store.get(k))?.value as Notice | undefined; if (v) out.push(v); } return out; }

/** A call came to nothing. What of it somebody should hear. */
export async function heardOf(scene: Scene, e: Stopped, title: string, platform: string, name: string): Promise<void> {
  const { w, rec, person } = scene;
  if (scene.told || !w.blueprint.watch) return;
  const run = rec?.run.id, h = (about: About, same: string, says: string, next?: string) => hear(w, { about, same, says, ...(next ? { next } : {}), ...(run ? { run } : {}) }, rec);
  if (e.kind === "not known") await h("unsure", `unsure/${platform}/${title}/${run}`, `It is not known whether "${title}" was done in ${name}.`, `Look in ${name} whether it is there. It is not sent again by itself.`);
  if ((e.status === 0 || (e.status ?? 0) >= 500 || e.status === 429) && (e.kind === "failed" || e.kind === "not known")) await h("down", `down/${platform}`, e.status === 429 ? `${name} is taking no more calls for now.` : `${name} ${e.status ? `is not working (${e.status})` : "does not answer"}.`);
  if (e.kind === "sign in" && !person) await h("signin", `signin/${platform}`, `Nobody is signed in to ${name} for work that begins by itself.`, `Connect ${name} again.`);
  if (e.kind === "limit") await h("limit", `limit/${title}`, e.message.replace(/ Tell the person\.$/, ""));
}
