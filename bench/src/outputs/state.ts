// What the outputs screen knows: where the agent can go, how it would be carried there, and what is written.
import { data, live, notice } from "../data/state.ts";
import type { Refused } from "../data/api.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { readAhead } from "./drawing.ts";
import { server } from "./server.ts";
import type { Kept, OutId, OutPlan, OutRow } from "./shapes.ts";

interface State { name: string; rows: OutRow[] | null; bad: string; plans: Partial<Record<OutId, OutPlan>>; /** null: never written. */ kept: Partial<Record<OutId, Kept | null>>; bads: Record<string, string>; writing: string[]; /** Its own settings, where somebody chose other than usual, and those it was last written with here. */ set: Partial<Record<OutId, Record<string, string>>>; used: Partial<Record<OutId, Record<string, string>>> }
const NONE: State = { name: "", rows: null, bad: "", plans: {}, kept: {}, bads: {}, writing: [], set: {}, used: {} };
export const outs = store<State>(NONE);
const says = (x: unknown) => x instanceof Error ? x.message : String(x), on = (name: string) => outs.get().name === name;
let turn = 0; /** The version of the agent the plans were made for. */ let of = "";

export async function open(name: string, again = false) { if (on(name) && outs.get().rows && !again) return; if (!on(name)) { outs.set({ ...NONE, name }); of = ""; } else outs.set({ bad: "" }); const mine = ++turn; try { const rows = await server.outs(name); if (on(name) && mine === turn) outs.set((s) => ({ rows: keepSame(s.rows, rows), bad: "" })); } catch (x) { if (on(name) && mine === turn) outs.set({ bad: says(x) }); } }
const asked = new Set<string>();
/** Asks how the agent would be carried to a target, and for what is written there. */
export async function want(id: OutId, again = false) {
  const { name } = outs.get(), key = `${name}/${id}`; if (!name || asked.has(key) || (!again && outs.get().plans[id] && outs.get().kept[id] !== undefined)) return; asked.add(key); if (outs.get().bads[id]) outs.set((s) => ({ bads: { ...s.bads, [id]: "" } }));
  try { const [plan, kept] = await Promise.all([server.plan(name, id).catch((x: Refused) => { if (x.status === 422) return x; throw x; }), server.written(name, id).catch((x: Refused) => { if (x.status === 404) return null; throw x; })]); if (kept) await readAhead(kept.files); if (on(name)) outs.set((s) => ({ /* It cannot be written as it stands: what was written before is still shown. */ ...(plan instanceof Error ? { plans: { ...s.plans, [id]: undefined } as State["plans"], bads: { ...s.bads, [id]: plan.message } } : { plans: { ...s.plans, [id]: keepSame(s.plans[id] ?? null, plan)! } }), kept: { ...s.kept, [id]: keepSame(s.kept[id] ?? null, kept) } })); }
  catch (x) { if (on(name)) outs.set((s) => ({ bads: { ...s.bads, [id]: says(x) } })); } finally { asked.delete(key); }
}
const landed = (id: OutId, kept: Kept) => outs.set((s) => ({ writing: s.writing.filter((x) => x !== id), kept: { ...s.kept, [id]: kept }, rows: s.rows?.map((r) => r.id === id ? { ...r, written: { at: kept.at, revision: kept.revision, path: kept.path } } : r) ?? null }));
export const choose = (id: OutId, option: string, to: string) => outs.set((s) => ({ set: { ...s.set, [id]: { ...s.set[id], [option]: to } } }));
export async function write(id: OutId) {
  const { name, writing, set } = outs.get(), options = set[id] ?? {}; if (writing.includes(id)) return; outs.set({ writing: [...writing, id] }); const title = outs.get().rows?.find((r) => r.id === id)?.name ?? id;
  try { const got = await server.write(name, id, options); if (on(name)) outs.set((s) => ({ used: { ...s.used, [id]: options } })); if (on(name) && "files" in got) { const now = got as Kept; await readAhead(now.files); const had = now.before; landed(id, now); notice(!had ? `Written for ${title}` : had.files.length === now.files.length && had.files.every((f, i) => f.path === now.files[i]!.path && f.text === now.files[i]!.text) ? `Written again for ${title}. Nothing is different` : `Written again for ${title}. What differs has a page of its own`); } } catch (x) { if (on(name)) { outs.set((s) => ({ writing: s.writing.filter((w) => w !== id) })); notice(`Not written for ${title}. ${says(x)}`, { bad: true }); } }
}
/** Written from the terminal, another window or the coding agent; and the agent itself changed. */
export function hear() {
  const off = live((x) => { const s = outs.get(); if (x.type !== "wrote" || x.agent !== s.name || !x.out) return; const id = x.out; void server.written(s.name, id).then(async (k) => { await readAhead(k.files); if (on(s.name) && outs.get().kept[id]?.at !== k.at) landed(id, k); }, () => {}); });
  const look = () => { const a = data.get().agent; if (!a || a.blueprint.name !== outs.get().name || data.get().saving || a.revision === of) return; const first = !of; of = a.revision; if (first) return; void open(a.blueprint.name, true); for (const id of Object.keys(outs.get().plans) as OutId[]) void want(id, true); }; look(); const stop = data.on(look); return () => { off(); stop(); };
}
