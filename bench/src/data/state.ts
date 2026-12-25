// What the page knows. Fed by the server's answers and its stream of events.
import type { Effect } from "../../../src/catalogue/types.ts";
import type { Event, Part } from "../../../src/server/api.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { between, onto } from "../lib/onto.ts";
import { keepSame, merge } from "../lib/patch.ts";
import { go, guideAt, where } from "../lib/route.ts";
import { store } from "../lib/store.ts";
import { follow } from "../lib/stream.ts";
import { api, Refused, type AgentFull, type AgentRow, type Parts, type PlatformRow } from "./api.ts";
import { Left, savedOver, shown } from "./save.ts";

export interface Line { n: number; at: number; run: string; kind: "say" | "command" | "output" | "file" | "error" | "you" | "end"; text: string }
export interface Run { id: string; state: "started" | "done" | "failed" | "stopped"; says?: string; at: number }
export interface Call { id: string; conversation: string; call: string; platform: string; effect: Effect; state: "asking" | "running" | "done" | "refused" | "failed"; send?: unknown; got?: unknown; ms?: number; says?: string; at: number; answered?: boolean }
export type Said = { id: string; at: number; from: "person"; text: string } | { id: string; at: number; from: "agent"; text: string; done: boolean } | { id: string; at: number; from: "agent"; part: Part };
export interface Wrote { path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[]; secrets: { name: string; about: string; where: string }[] }
export interface Talk { conversation: string; said: Said[]; calls: Call[]; tests: Record<string, { state: "running" | "passed" | "failed"; says?: string }>; wrote: Wrote | null; lines: Line[]; run: Run | null }
export interface Notice { id: number; says: string; undo?: () => void; bad?: boolean }
export interface Sketch { blueprint: AgentFull["blueprint"]; /** Pieces whose plugs hang loose. */ loose: string[]; notes?: Record<string, string> }
interface State { platforms: PlatformRow[] | null; platformsBad: string; parts: Parts | null; agents: AgentRow[] | null; agentsBad: string; name: string; agent: AgentFull | null; /** Shown on the board in place of the agent: a plan not taken on yet, or what is known of an agent still being read. */ sketch: Sketch | null; agentBad: { status: number; says: string } | null; saving: number; /** `shut`: the server answers, and refuses this page for want of its key. */ link: "joining" | "up" | "down" | "shut"; talks: Record<string, Talk>; notice: Notice | null; /** Platforms chosen before the agent had a name. */ picked: AgentFull["blueprint"]["platforms"]; /** Changes made here to the agent on show, the last one last, each with the agent before it and after it. */ made: { says: string; was: Blueprint; is: Blueprint }[] }

const NONE: Talk = { conversation: "", said: [], calls: [], tests: {}, wrote: null, lines: [], run: null };
export const data = store<State>({ platforms: null, platformsBad: "", parts: null, agents: null, agentsBad: "", name: "", agent: null, sketch: null, agentBad: null, saving: 0, link: "joining", talks: {}, notice: null, picked: [], made: [] });
export const useTalk = () => data.use((s) => s.talks[s.name] ?? NONE);
let byId: { from: PlatformRow[] | null; map: Map<string, PlatformRow> } = { from: null, map: new Map() };
export const platform = (id: string) => { const from = data.get().platforms; if (byId.from !== from) byId = { from, map: new Map(from?.map((p) => [p.id, p])) }; return byId.map.get(id); };
/** One with no title of its own is said by its address in words: "nursing-regulator" is Nursing regulator. */
export const nameOf = (id: string) => { const name = platform(id)?.name; return name && name !== id ? name : (id.charAt(0).toUpperCase() + id.slice(1).replace(/--\d+$/, "").replace(/[-_]+/g, " ").trim()); };

const words = (e: unknown) => e instanceof Error ? e.message : String(e);
let notices = 0, hush: ReturnType<typeof setTimeout> | undefined;
export function notice(says: string, more: { undo?: () => void; bad?: boolean } = {}) { clearTimeout(hush); data.set({ notice: { id: ++notices, says, ...more } }); hush = setTimeout(() => data.set({ notice: null }), more.undo || more.bad ? 9000 : 4000); }
export const quiet = () => { clearTimeout(hush); data.set({ notice: null }); };

/** What people call it, where the catalogue goes by the vendor's name for the way in. */
const CALLED: Record<string, string> = { "microsoft-graph": "Microsoft 365" };
export const loadPlatforms = () => api.platforms().then((all) => all.map((p) => CALLED[p.id] ? { ...p, name: CALLED[p.id]! } : p)).then((platforms) => data.set({ platforms, platformsBad: "" }), (e) => data.set({ platformsBad: words(e) }));
export const loadParts = (again?: boolean) => api.parts(again).then((parts) => data.set({ parts }), () => {});
export const loadAgents = () => api.agents().then((agents) => data.set((s) => ({ agents: keepSame(s.agents, agents), agentsBad: "" })), (e) => data.set({ agentsBad: words(e) }));
/** What the board shows before an agent has a name of its own. Nothing of it is sent until it is started. */
const draft = (): AgentFull => ({ revision: "", problems: [], files: [], state: { step: "job", problems: 0 }, blueprint: { patchbay: 1, name: "", title: "New agent", job: "", instructions: "", model: { id: "", through: "anthropic" }, starts: [], platforms: [], tools: [], rules: { ask: {} }, fronts: [], host: { id: "" as "local" }, tests: [] } });
export function open(name: string) { if (data.get().name === name && (data.get().agent || !data.get().agentBad) && (name || data.get().agent)) return; data.set({ name, agent: name ? null : draft(), sketch: name ? known(name) : null, agentBad: null, made: [] }); if (name) void refresh(); }
/** What the list of agents already says of one, so the board has it at once. */
function known(name: string): Sketch | null { const a = data.get().agents?.find((x) => x.name === name); return a ? { blueprint: { ...draft().blueprint, name, title: a.title, job: a.job, platforms: a.platforms.map((id) => ({ id, as: "service", auth: "" })), fronts: a.fronts.map((id) => ({ id })), host: { id: a.host } }, loose: [] } : null; }
export async function refresh() {
  const name = data.get().name; if (!name) return;
  try { const agent = await api.agent(name); if (data.get().name === name && !data.get().saving) shown(agent), data.set((s) => ({ agent: keepSame(s.agent, agent), agentBad: null, ...(s.agent ? {} : { sketch: null }) })); }
  catch (e) { if (data.get().name === name) data.set(data.get().agent && (e as Refused).status !== 404 ? {} : { agent: null, agentBad: { status: (e as Refused).status ?? 0, says: words(e) } }); }
}

// Changes. Shown at once, sent in order, put back if the server says no.
let line: Promise<unknown> = Promise.resolve();
/** `says` shows what was done, with a way back. `keeps`: it is told in the list of what can be undone and nowhere else. */
export function change(patch: Record<string, unknown>, says?: string, keeps?: string): void {
  const { agent } = data.get(); if (!agent) return; const it = { says: says ?? keeps ?? "The last change", was: agent.blueprint, is: merge(agent.blueprint, patch) };
  data.set((s) => ({ made: [...s.made.slice(-99), it] })); if (says) notice(says, { undo: () => { undo(it); quiet(); } }); send(patch, it);
}
/** Takes back the last change, or the one given, and nothing else: what was changed since, here or by somebody else, stays. */
export function undo(it = data.get().made.at(-1)): void {
  const now = data.get().agent?.blueprint; if (!it || !now) return; data.set((s) => ({ made: s.made.filter((x) => x !== it) }));
  // Who chose what is the server's own note, and is not taken back.
  const { value, meets } = onto(now, it.is, it.was), { guide: _, ...patch } = between(now, value) as Record<string, unknown>, any = Object.keys(patch).length > 0;
  if (any) send(patch); if (meets.length) notice(any ? "Undone, but for what was changed again since" : "Not undone. It was changed again since.");
}
function send(patch: Record<string, unknown>, it?: State["made"][number]): void {
  const { agent, name } = data.get(); if (!agent) return;
  data.set((s) => ({ agent: { ...agent, blueprint: merge(agent.blueprint, patch) }, saving: s.saving + (name ? 1 : 0) }));
  if (!name) return;
  line = line.then(() => api.patch(name, patch)).then((full) => { const over = it && savedOver(full); if (over) { it.was = over; it.is = full.blueprint; } data.set((s) => ({ saving: s.saving - 1, ...(s.saving === 1 && s.name === name ? { agent: keepSame(s.agent, full) } : {}) })); void loadAgents(); }, (e) => { data.set((s) => ({ saving: s.saving - 1, made: s.made.filter((x) => x !== it) })); if (e instanceof Left) notice("Kept what was there"); else notice(`Not saved. ${words(e)}`, { bad: true }); void refresh(); });
}

// Pieces of work.
export async function say(text: string) { const { name } = data.get(); if (!name || !text.trim()) return; put(name, (t) => ({ lines: [...t.lines, { n: Date.now(), at: Date.now(), run: "", kind: "you", text }] })); try { await api.work(name, text, worker()); } catch (e) { notice(`Not passed on. ${words(e)}`, { bad: true }); } }
export const stop = () => api.stop(data.get().name).catch((e) => notice(`Not stopped. ${words(e)}`, { bad: true }));
export const worker = () => { try { return localStorage.getItem("patchbay.worker") ?? undefined; } catch { return undefined; } };
export async function create(job: string) { const picked = data.get().agent?.blueprint.platforms ?? [], full = await api.create(job); data.set({ name: full.blueprint.name, agent: full, sketch: null, agentBad: null, picked }); void loadAgents(); go(guideAt(full.blueprint.name)); }

// Events.
const put = (name: string, how: (t: Talk) => Partial<Talk>) => data.set((s) => { const t = s.talks[name] ?? NONE; return { talks: { ...s.talks, [name]: { ...t, ...how(t) } } }; });
const heard = new Set<(e: Event) => void>();
/** Hears events as they happen, not those told again after a break. */
export const live = (fn: (e: Event) => void) => { heard.add(fn); return () => void heard.delete(fn); };
/** Something the page knows before the server tells it. */
export const hear = (e: Event) => { take([e]); for (const fn of heard) fn(e); };
let last = 0, lastAt = 0, waitingFor: Event[] = [], due = 0;

function take(events: Event[]) {
  const by = new Map<string, Talk>(); const all = data.get().talks; let fresh = false, list = false, marks = false;
  for (const e of events) {
    const name = e.agent ?? ""; let t = by.get(name); if (!t) by.set(name, t = { ...(all[name] ?? NONE), lines: [...(all[name] ?? NONE).lines] });
    if (e.type === "changed") { list = true; if (name === data.get().name && e.revision !== data.get().agent?.revision) fresh = true; if (!e.paths.length) fresh ||= name === data.get().name; }
    else if (e.type === "line") t.lines.push({ n: e.n, at: e.at, run: e.run, kind: e.kind, text: e.text });
    else if (e.type === "work") { t.run = { id: e.run, state: e.state, at: e.at, ...(e.says ? { says: e.says } : {}) }; if (e.state !== "started") t.lines.push({ n: e.n, at: e.at, run: e.run, kind: "end", text: e.says ?? (e.state === "stopped" ? "Stopped." : e.state === "failed" ? "Failed." : "Finished.") }); }
    else if (e.type === "say") { t.conversation ||= e.conversation; const i = t.said.findIndex((x) => x.id === e.id), it: Said = { id: e.id, at: e.at, from: "agent", text: e.text, done: e.done }; t.said = i < 0 ? [...t.said, it] : t.said.map((x, k) => k === i ? it : x); }
    else if (e.type === "part") t.said = [...t.said, { id: e.id, at: e.at, from: "agent", part: e.part }];
    else if (e.type === "call") { const i = t.calls.findIndex((x) => x.id === e.id); const { n: _, type: __, agent: ___, ...c } = e; t.calls = i < 0 ? [...t.calls, c] : t.calls.map((x, k) => k === i ? { ...x, ...c, at: x.at } : x); }
    // A question stands at the jack of every platform it would write in, until it is answered.
    else if (e.type === "waiting") { const ids = e.waiting.writes.map((_, i) => `${e.waiting.id}.${i}`); t.calls = [...t.calls.filter((x) => !ids.includes(x.id)), ...(e.state === "asked" ? e.waiting.writes.map((w, i) => ({ at: e.at, conversation: e.waiting.conversation ?? "", id: ids[i]!, call: w.call, platform: w.platform, effect: w.effect, state: "asking" as const, send: w.send })) : [])]; }
    else if (e.type === "test") t.tests = { ...t.tests, [e.name]: { state: e.state, ...(e.says ? { says: e.says } : {}) } };
    else if (e.type === "wrote") t.wrote = { path: e.path, files: e.files, next: e.next, secrets: e.secrets };
    else if (e.type === "catalogue" && e.state === "ready") marks = true;
    if (t.lines.length > 4000) t.lines.splice(0, 1000);
  }
  data.set((s) => ({ talks: { ...s.talks, ...Object.fromEntries(by) } }));
  if (fresh) void refresh(); if (list) void loadAgents(); if (marks) void loadPlatforms();
}
function flush() { due = 0; const events = waitingFor; waitingFor = []; if (events.length) take(events); for (const e of events) if (Date.now() - e.at < 3000) for (const fn of heard) fn(e); }

const listen = () => follow({
  name: "patchbay-events", url: (after) => `/api/events?after=${after}`, numbered: ["message"], after: () => last,
  hear: (_, text) => { let e: Event; try { e = JSON.parse(text) as Event; } catch { return; } if (e.n <= last && e.at <= lastAt) return; last = e.n; lastAt = Math.max(lastAt, e.at); waitingFor.push(e); due ||= requestAnimationFrame(flush); },
  link: (up, refused) => { const was = data.get().link; data.set({ link: up ? "up" : refused ? "shut" : "down" }); if (up && (was === "down" || was === "shut")) { void refresh(); void loadAgents(); void loadPlatforms(); void loadParts(); } },
});
export function begin() { void loadPlatforms(); void loadParts(); void loadAgents(); listen(); const follow = () => { const r = where.get().route; if (r.agent) open(r.agent); else if (r.view === "new") open(""); }; where.on(follow); follow(); }
