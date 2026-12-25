// Trying the agent that is open: the talks kept with it, and the one that goes on now, step by step as the engine tells it.
// Everything is played by the server on this machine; what a platform is tried on is chosen under Connect.
import type { Test } from "../../../src/blueprint/types.ts";
import type { RunRow } from "../../../src/runtime/run.ts";
import type { Part } from "../../../src/runtime/parts.ts";
import type { Event, TryFull, TryRow } from "../../../src/server/api.ts";
import { withStep, type Going } from "../lib/thread.ts";
import { store } from "../lib/store.ts";
import { ask } from "./api.ts";
import { hear, live } from "./state.ts";

const e = encodeURIComponent, words = (x: unknown) => x instanceof Error ? x.message : String(x), at = (name: string) => `/agents/${e(name)}`;
/** What goes on now. `says`: what was said, until the engine's record of it is there. */
export interface Now { conversation: string; says?: string; runs: Going[]; saying: string; parts: { id: string; part: Part }[] }
interface State { name: string; rows: TryRow[] | null; bad: string; full: Record<string, TryFull>; now: Now | null; /** What went wrong with the last thing asked for, in the conversation it was asked in. */ fault: { conversation: string; says: string } | null; playing: string[] }
const NONE: State = { name: "", rows: null, bad: "", full: {}, now: null, fault: null, playing: [] };
export const tries = store<State>(NONE);
const mine = (name: string) => tries.get().name === name;

export async function loadTries(name: string) {
  if (!mine(name)) tries.set({ ...NONE, name });
  try { const rows = await ask<TryRow[]>("GET", `${at(name)}/tries?limit=100`); if (mine(name)) tries.set({ rows, bad: "" }); } catch (x) { if (mine(name)) tries.set({ bad: words(x) }); }
}
/** Every try of one conversation, or the one test, with its steps. One that is there already is not asked for again. */
export async function openTalk(name: string, conversation: string, fresh = false) {
  const want = (tries.get().rows ?? []).filter((r) => r.conversation === conversation && (fresh || tries.get().full[r.id]?.at !== r.at));
  try { const got = await Promise.all(want.map((r) => ask<TryFull>("GET", `${at(name)}/tries/${e(r.id)}`))); if (mine(name) && got.length) tries.set((s) => ({ full: { ...s.full, ...Object.fromEntries(got.map((f) => [f.id, f])) } })); } catch (x) { if (mine(name)) tries.set({ fault: { conversation, says: words(x) } }); }
}

/** One thing asked of it. The answer comes when the turn has ended; what goes on until then comes as events. Gives the conversation. */
async function go(name: string, path: "say" | "start", body: Record<string, unknown>, says?: string): Promise<string | undefined> {
  const conversation = String(body.conversation ?? ""); if (tries.get().now) return undefined;
  tries.set({ now: { conversation, runs: [], saying: "", parts: [], ...(says ? { says } : {}) }, fault: null });
  let to = conversation, fault: State["fault"] = null;
  try { const r = await ask<{ conversation: string; run: string } | { says: string }>("POST", `${at(name)}/${path}`, body); if ("conversation" in r) to = r.conversation; else fault = { conversation, says: r.says }; }
  catch (x) { to = tries.get().now?.conversation || conversation; fault = { conversation: to, says: words(x) }; }
  if (!mine(name)) return to || undefined;
  await loadTries(name); if (to) await openTalk(name, to, true); if (mine(name)) tries.set({ now: null, fault }); return to || undefined;
}
export const say = (name: string, conversation: string, text: string) => go(name, "say", { ...(conversation ? { conversation } : {}), text }, text);
export async function answer(name: string, w: { id: string; conversation: string }, yes: boolean, more: { says?: string; form?: Record<string, unknown> } = {}) {
  const it = Object.values(tries.get().full).flatMap((f) => f.waiting).find((x) => x.id === w.id); const to = await go(name, "say", { conversation: w.conversation, approve: w.id, yes, ...more }, undefined);
  if (it && !tries.get().fault) hear({ n: 0, at: Date.now(), agent: name, type: "waiting", waiting: it, state: yes ? "yes" : "no" }); return to;
}
/** What the colleague does it was handed to. `text`: what they write, or their word on giving it back or closing it. */
export type Did = "take" | "say" | "back" | "close";
export const colleague = (name: string, conversation: string, handed: string, act: Did, by: string, text: string) => go(name, "say", { conversation, handed, act, by, ...(text ? { text } : {}) });
/** Time goes by there, for whatever waits for it. */
export const pass = (name: string, conversation: string, span: string) => go(name, "say", { conversation, after: span });
export const begin = (name: string, start: number | string) => go(name, "start", { start });
export async function halt(name: string) { const c = tries.get().now?.conversation; if (c) try { await ask("POST", `${at(name)}/say`, { conversation: c, stop: true }); } catch { /* It ended by itself in the meantime. */ } }
export async function forget(name: string, conversation: string) { for (const r of (tries.get().rows ?? []).filter((x) => x.conversation === conversation)) await ask("DELETE", `${at(name)}/tries/${e(r.id)}`); await loadTries(name); }
/** The test that holds it to what came of a try. It is put in like any other change. */
export const testOf = (name: string, id: string, as: string) => ask<Test>("GET", `${at(name)}/tries/${e(id)}/test?name=${e(as)}`);
export async function playTests(name: string, tests?: string[]) {
  try { await ask("POST", `${at(name)}/test`, tests ? { tests } : {}); } catch (x) { if (mine(name)) tries.set({ fault: { conversation: "", says: words(x) }, playing: [] }); }
  await loadTries(name);
}

function step(run: RunRow, one: Going["steps"][number] | undefined) {
  tries.set((s) => {
    if (!s.now) return {}; const had = s.now.runs.find((r) => r.id === run.id), kept = had ? undefined : Object.values(s.full).flatMap((f) => f.runs).find((r) => r.id === run.id);
    const next: Going = { ...(had ?? kept ?? { steps: [] }), ...run, steps: one ? withStep((had ?? kept)?.steps ?? [], one) : (had ?? kept)?.steps ?? [] };
    return { now: { ...s.now, runs: had ? s.now.runs.map((r) => r === had ? next : r) : [...s.now.runs, next], ...(one?.kind === "agent" ? { saying: "" } : {}) } };
  });
}
/** A turn of this agent that goes on in this conversation, or in one that has only just begun. */
const here = (x: Event & { conversation?: string }) => { const s = tries.get(); if (!s.now || x.agent !== s.name) return false; if (s.now.conversation) return !x.conversation || x.conversation === s.now.conversation; if (x.conversation) tries.set({ now: { ...s.now, conversation: x.conversation } }); return true; };
live((x) => {
  if (x.type === "test") { const s = tries.get(); if (x.agent === s.name) tries.set({ playing: x.state === "running" ? [...s.playing.filter((n) => n !== x.name), x.name] : s.playing.filter((n) => n !== x.name) }); return; }
  if (x.type === "ran") { if (here(x) && x.run.start.on !== "test") step(x.run, x.step); }
  else if (x.type === "say") { if (here(x)) tries.set((s) => ({ now: { ...s.now!, saying: x.done ? s.now!.saying && x.text : x.text } })); }
  else if (x.type === "part" && x.part.kind !== "approval" && here(x)) tries.set((s) => ({ now: { ...s.now!, parts: [...s.now!.parts, { id: x.id, part: x.part }] } }));
  else if (x.type === "call") here(x);
});
