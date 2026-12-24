// The guide: the plan laid out from the first sentence, then one question at a time. The server works out what to ask; this
// keeps what is on show and puts the plan on the board.
import type { Ask, Plan, Where } from "../../../src/guide/types.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { placedPatch, placesOf } from "../app/plan/placed.ts";
import { keepSame } from "../lib/patch.ts";
import { many } from "../lib/words.ts";
import { store } from "../lib/store.ts";
import { api } from "./api.ts";
import { Left } from "./save.ts";
import { data, loadAgents, nameOf, notice, refresh } from "./state.ts";

export type { Ask, Plan, Where };
interface G { name: string; plan: Plan | null; /** Ids of what was taken off, or not taken on. */ off: string[]; /** How many pieces of the plan are on the board so far. */ laid: number; where: Where | null; bad: string; /** Waiting for an answer to be taken. */ busy: boolean; /** An answer being looked at again. */ again: string; /** Settling all that is left. */ rest: "" | "going" | "done" }
const EMPTY: G = { name: "", plan: null, off: [], laid: 0, where: null, bad: "", busy: false, again: "", rest: "" };
export const guide = store<G>(EMPTY);
const words = (e: unknown) => e instanceof Error ? e.message : String(e);

/** Platforms, front ends and the host, in the order they reach the board. */
export const pieces = (p: Plan) => [...p.platforms.map((x) => ({ id: x.id, key: x.platform, x })), ...p.fronts.map((x) => ({ id: x.id, key: `front:${x.front.id}`, x })), ...(p.host ? [{ id: p.host.id, key: `host:${p.host.host.id}`, x: p.host }] : [])];

/** Nothing decided and nothing on the board: the plan comes first. */
export const planFirst = (b: Blueprint | undefined, w: Where | null) => !!b && !!b.job && !b.platforms.length && !w?.settled.some((s) => s.by !== "known");

let asked = 0;
export async function look(name: string, step?: string) {
  if (guide.get().name !== name) guide.set({ ...EMPTY, name }); const me = ++asked;
  try { const where = await api.where(name, step); if (me === asked) guide.set((g) => ({ where: keepSame(g.where, where), bad: "" })); } catch (e) { if (me === asked) guide.set({ bad: words(e) }); }
}
export async function lay(name: string) {
  if (guide.get().plan && guide.get().name === name) return;
  try { const plan = await api.plan(name); if (guide.get().name !== name) return; const picked = data.get().picked;
    if (picked.length) plan.platforms = [...plan.platforms.map((p) => picked.some((x) => x.id === p.platform) ? { ...p, sure: "said" as const, why: "Picked by you" } : p), ...picked.filter((x) => !plan.platforms.some((p) => p.platform === x.id)).map((x) => ({ id: `platforms.${x.id}`, platform: x.id, name: nameOf(x.id), says: nameOf(x.id), why: "Picked by you", sure: "said" as const }))]; guide.set({ plan, laid: 0, bad: "", off: everything(plan).filter((i) => i.sure === "guess").map((i) => i.id) }); } catch (e) { guide.set({ bad: words(e) }); }
}
export const everything = (p: Plan) => [...p.platforms, ...p.actions, ...p.knowledge, ...p.rules, ...(p.flow ?? []), ...(p.team ?? []), ...p.fronts, ...(p.host ? [p.host] : []), ...p.starts];
export function put(id: string, on: boolean) {
  const { plan, off } = guide.get(); if (!plan) return; const own = plan.platforms.find((p) => p.id === id), with_ = own ? plan.actions.filter((a) => a.platform === own.platform).map((a) => a.id) : [], those = new Set([id, ...with_]);
  // An action needs its platform, so taking one on brings the other back.
  if (on) { const a = plan.actions.find((x) => x.id === id), p = a && plan.platforms.find((x) => x.platform === a.platform); if (p) those.add(p.id); }
  guide.set({ off: on ? off.filter((x) => !those.has(x)) : [...new Set([...off, ...those])] });
}
/** From the board: the piece's key. */
export function putPiece(key: string, on?: boolean) { const { plan, off } = guide.get(); const it = plan && pieces(plan).find((p) => p.key === key); if (it) put(it.id, on ?? off.includes(it.id)); }

/** The plan as the board shows it. */
export function sketchOf(plan: Plan, off: string[], laid: number, base: Blueprint) {
  const all = pieces(plan).slice(0, laid), gone = new Set(off), notes: Record<string, string> = {}, loose: string[] = [];
  for (const { id, key, x } of all) { if (gone.has(id)) { loose.push(key); notes[key] = x.sure === "guess" ? "A guess" : "Off"; } else if ("platform" in x) { const n = plan.actions.filter((a) => a.platform === x.platform && !gone.has(a.id)).length; notes[key] = n ? many(n, "action") : ""; } }
  const has = new Set(all.map((a) => a.id));
  return { blueprint: { ...base, title: plan.title || base.title, job: plan.job || base.job, platforms: plan.platforms.filter((p) => has.has(p.id)).map((p) => ({ id: p.platform, as: "service" as const, auth: "" })), fronts: plan.fronts.filter((f) => has.has(f.id)).map((f) => f.front), host: plan.host && has.has(plan.host.id) ? plan.host.host : { id: "" as "local" }, starts: plan.starts.filter((s) => !gone.has(s.id)).map((s) => s.start) }, loose, notes };
}

async function act(work: () => Promise<Awaited<ReturnType<typeof api.answer>>>) {
  guide.set({ busy: true }); asked++;
  try { const { agent, where } = await work(); if (data.get().name === agent.blueprint.name) data.set((s) => ({ agent: keepSame(s.agent, agent), sketch: null })); guide.set((g) => ({ where: keepSame(g.where, where), bad: "", again: "" })); return where; }
  catch (e) { if (e instanceof Left) { void refresh(); notice("Kept what was there"); } else notice(`Not taken. ${words(e)}`, { bad: true }); return null; } finally { guide.set({ busy: false }); }
}
export async function accept(name: string) {
  const { off } = guide.get(), mine = data.get().picked.filter((p) => !off.includes(`platforms.${p.id}`));
  const w = await act(async () => { const done = await api.lay(name, off), has = done.agent.blueprint.platforms, more = mine.filter((p) => !has.some((x) => x.id === p.id)); data.set({ picked: [] }); const patch = { ...(more.length ? { platforms: [...has, ...more] } : {}), ...placedPatch(done.agent.blueprint, placesOf(name)) }; return Object.keys(patch).length ? { ...done, agent: await api.patch(name, patch) } : done; });
  if (w) { guide.set({ plan: null }); void loadAgents(); } }
export const answer = (name: string, ask: string, value: unknown) => act(() => api.answer(name, { ask, value }));
export const decide = (name: string, ask: string) => act(() => api.answer(name, { ask, decide: true }));

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** What the guide cannot settle by itself. */
export const forYou = (a: Ask | undefined) => !!a && (a.kind === "secret" || a.kind === "wait" || a.kind === "file" && !a.pick);
/** All that is left, one after the other, so each can be seen landing on the board. */
export async function decideRest(name: string) {
  guide.set({ rest: "going", again: "" }); let was = "";
  while (guide.get().rest === "going" && guide.get().name === name) { const next = guide.get().where?.next; if (!next || forYou(next) || next.id === was) break; was = next.id; const t = Date.now(); if (!await decide(name, next.id)) break; await wait(Math.max(0, 520 - (Date.now() - t))); }
  if (guide.get().name === name) guide.set({ rest: guide.get().rest === "going" ? "done" : "" }); void loadAgents();
}
export const hold = () => guide.set({ rest: "" });
