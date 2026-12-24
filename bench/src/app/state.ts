// What the screens outside one agent know, fed by the server's answers and its events.
import type { Home, Waits } from "./api.ts";
import { from } from "./api.ts";
import { fetching } from "./load.ts";
import { live, notice } from "../data/state.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";

const words = (e: unknown) => e instanceof Error ? e.message : String(e);
/** `now`: what an agent is doing, or did last, by name. Kept apart, so one line changes and not the whole bay. */
export interface Doing { busy: boolean; says: string; at: string; bad?: boolean }
export const home = store<{ at: Home | null; bad: string; now: Record<string, Doing> }>({ at: null, bad: "", now: {} });
export const waits = store<{ all: Waits[] | null; bad: string; /** Being answered. */ busy: Record<string, true> }>({ all: null, bad: "", busy: {} });
/** Goes up every minute, for what says how long ago something was. */
export const minute = store({ n: 0 }); if (typeof document !== "undefined") setInterval(() => { if (!document.hidden) minute.set((s) => ({ n: s.n + 1 })); }, 60e3);
/** The company, as Settings has it. */
export const firm = store({ title: "" });
/** The count at Waiting. */
export const waiting = store({ n: 0 });
waits.on(() => { const all = waits.get().all; if (all) waiting.set({ n: all.length }); });

const nowOf = (h: Home): Record<string, Doing> => { const out: Record<string, Doing> = {}; for (const a of h.agents) { const on = h.live.find((r) => r.agent === a.name), last = on ?? a.last; if (last) out[a.name] = { busy: !!on, says: last.says, at: last.ended ?? last.began, ...(last.state === "failed" ? { bad: true } : {}) }; } return out; };
export const loadWaits = () => from.waiting().then((all) => waits.set((s) => ({ all: keepSame(s.all, all), bad: "" })), (e) => waits.set({ bad: words(e) }));
export const loadHome = () => Promise.all([from.home().then((at) => home.set((s) => ({ at: keepSame(s.at, at), bad: "", now: keepSame(s.now, nowOf(at)) })), (e) => home.set({ bad: words(e) })), loadWaits(), firm.get().title ? undefined : from.settings().then((s) => firm.set({ title: s.house.title }), () => {})]).then(() => {});
fetching.set("home", () => void loadHome());

/** One look at the server for many events that come together. */
let due: ReturnType<typeof setTimeout> | undefined; const soon = () => { if (due || !home.get().at) return; due = setTimeout(() => { due = undefined; void loadHome(); }, 400); };
live((e) => {
  if (e.type === "ran") {
    const { run, step } = e, doing = run.state === "running" || run.state === "waiting"; if (step && step.kind !== "call") return;
    const says = step?.title && step.state === "running" ? step.title : run.says; home.set((s) => { const was = s.now[run.agent]; if (was && was.says === says && was.busy === doing) return {}; return { now: { ...s.now, [run.agent]: { busy: doing, says, at: run.ended ?? run.began, ...(run.state === "failed" ? { bad: true } : {}) } } }; });
    if (run.state === "failed") soon();
  } else if (e.type === "waiting" || e.type === "handed") { void loadWaits(); soon(); } else if (e.type === "changed" || e.type === "missed" || e.type === "catalogue" && e.state === "ready") soon();
});

/** Answers one that waits. It goes from every list at once, and comes back if the server says no. */
export async function answer(id: string, body: unknown, said?: string): Promise<boolean> {
  if (waits.get().busy[id]) return false; const free = () => waits.set((s) => { const { [id]: _, ...busy } = s.busy; return { busy }; }); waits.set((s) => ({ busy: { ...s.busy, [id]: true } }));
  try {
    const { waiting: left } = await from.say(id, body); waits.set((s) => ({ all: left ? s.all?.map((w) => w.id === id ? left : w) ?? null : s.all?.filter((w) => w.id !== id) ?? null }));
    if (!left) home.set((s) => ({ at: s.at && { ...s.at, needs: s.at.needs.filter((n) => !(n.kind === "yes" && n.waiting === id || n.kind === "handed" && n.handed === id)) } })); if (said) notice(said); return true;
  } catch (e) { notice(`Not answered. ${words(e)}`, { bad: true }); void loadHome(); return false; } finally { free(); }
}
