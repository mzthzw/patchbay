// The guardrails of one agent, as the screen knows them, and the tries going on.
import { ask, Refused } from "../data/api.ts";
import { data, live, notice } from "../data/state.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import type { GuardsFull } from "../../../src/server/api.ts";
import { keepOrder, stand, type Risk, type Tried } from "./held.ts";

interface State { name: string; at: GuardsFull | null; bad: string; /** The server knows no such address: it is older than this page. */ old: boolean; /** Worst first, as it was when the screen was opened. */ order: string[]; pick: string; /** Attacks still to come, the one going on first. */ waiting: string[]; of: number; /** The last that came back, for the way to play. */ last: Tried | null }
const NONE: State = { name: "", at: null, bad: "", old: false, order: [], pick: "", waiting: [], of: 0, last: null };
export const guards = store<State>(NONE);
const at = (name: string) => `/agents/${encodeURIComponent(name)}/guards`, says = (x: unknown) => x instanceof Error ? x.message : String(x), on = (name: string) => guards.get().name === name;
const take = (full: GuardsFull) => guards.set((s) => ({ at: keepSame(s.at, full), bad: "", old: false, order: keepSame(s.order, keepOrder(s.order, full.risks)) }));
let turn = 0, saving = 0;
export async function open(name: string, again = false) { if (on(name) && guards.get().at && !again) return; if (!on(name)) guards.set({ ...NONE, name }); const mine = ++turn; try { const full = await ask<GuardsFull>("GET", at(name)); if (on(name) && mine === turn && !saving) take(full); } catch (x) { if (on(name) && mine === turn) guards.set({ bad: says(x), old: x instanceof Refused && x.status === 404 }); } }
export const pick = (id: string) => guards.set((s) => ({ pick: s.pick === id ? "" : id }));

let line: Promise<unknown> = Promise.resolve();
/** One guard is named, not the whole file, so no revision goes with it: what others changed meanwhile is not touched. Shown at once, sent in order, and read again where the server says no. */
function send(body: unknown, shown: (r: Risk) => Risk) {
  const { name } = guards.get(); guards.set((s) => s.at ? { at: { ...s.at, risks: s.at.risks.map(shown) } } : {}); saving++;
  line = line.then(() => ask<GuardsFull>("PATCH", at(name), body)).then((full) => { saving--; if (on(name) && !saving) take(full); }, (x) => { saving--; notice(`Not saved. ${says(x)}`, { bad: true }); if (on(name)) void open(name, true); });
}
export function turnGuard(risk: string, guard: string, to: boolean, quietly = false) {
  const g = guards.get().at?.risks.find((r) => r.id === risk)?.guards.find((x) => x.id === guard); if (!g || g.on === to) return;
  send({ on: { [`${risk}.${guard}`]: to } }, (r) => r.id === risk ? { ...r, guards: r.guards.map((x) => x.id === guard ? { ...x, on: to } : x) } : r); const r = guards.get().at?.risks.find((x) => x.id === risk), open = !!r && !["code", "read"].includes(stand(r)); if (!quietly) notice(to ? `On: ${g.says}` : open ? `Off. Now this can happen: ${r.says}` : `Off: ${g.says}`, { undo: () => turnGuard(risk, guard, !to, true) });
}
export function accept(risk: string, what: { by: string; why: string } | null) {
  const was = guards.get().at?.risks.find((r) => r.id === risk)?.accepted; send({ accept: { [risk]: what } }, (r) => { if (r.id !== risk) return r; const { accepted: _, ...rest } = r; return what ? { ...rest, accepted: { ...what, on: new Date().toISOString().slice(0, 10) } } : rest; });
  if (!what && was) notice("It counts again", { undo: () => accept(risk, { by: was.by, why: was.why }) });
}
/** Tries to make it do wrong, on the practice platforms: everything, or what belongs to one risk. */
export async function attack(risk?: string) {
  const { name, at: full, waiting } = guards.get(); if (!full || waiting.length) return; const list = full.attacks.filter((a) => !a.cannot && (!risk || a.risk === risk)).map((a) => a.id); if (!list.length) return; guards.set({ waiting: list, of: list.length, last: null });
  try { await line; const got = await ask<{ attacks: string[] }>("POST", `${at(name)}/attack`, risk ? { risks: [risk] } : {}); /* What the server does not try is not waited for. */ if (on(name)) guards.set((s) => ({ waiting: s.waiting.filter((w) => got.attacks.includes(w)) })); } catch (x) { if (on(name)) guards.set({ waiting: [], of: 0 }); notice(`Not tried. ${says(x)}`, { bad: true }); }
}
/** What was tried already stays. */
export async function stop() { const { name, waiting } = guards.get(); if (!waiting.length) return; guards.set({ waiting: [], of: 0 }); try { await ask("POST", `${at(name)}/attack/stop`, {}); } catch (x) { notice(`Not stopped. ${says(x)}`, { bad: true }); } }
export function hear() {
  const off = live((x) => { const e = x as { type: string; agent?: string; tried?: Tried }; if (e.type !== "tried" || !e.tried || e.agent !== guards.get().name) return; const t = e.tried; guards.set((s) => ({ last: t, waiting: s.waiting.filter((w) => w !== t.attack), at: s.at && { ...s.at, tried: [...s.at.tried.filter((o) => o.attack !== t.attack || o.revision !== t.revision), t] } })); });
  const look = () => { const a = data.get().agent, s = guards.get(); if (a && s.at && !saving && a.blueprint.name === s.name && a.revision !== s.at.revision && a.revision !== seen) { seen = a.revision; void open(s.name, true); } }; let seen = ""; const stop = data.on(look); return () => { off(); stop(); };
}
export { Refused };
