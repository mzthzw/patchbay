// Changes to a flow. Each reads the flow as it is at that moment, so two quick ones never write over each other.
import type { Flow, FlowStep } from "../../../../src/flows/types.ts";
import { change, data } from "../../data/state.ts";
import { diff } from "../../lib/patch.ts";
import { openStep, shutAll } from "./open.ts";
import { add, find, fresh, freshFlow, listOf, move, patchFor, swap, take, type ListId } from "./shape.ts";

const now = (id: string): Flow | undefined => data.get().agent?.blueprint.flows?.find((f) => f.id === id);
const clean = (s: FlowStep): FlowStep => Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as unknown as FlowStep;
const title = (f: Flow, id: string) => find(f.steps, id)?.s.title || id;
/** `keeps` is how it is told in the list of what can be undone. */
function edit(id: string, make: (f: Flow) => FlowStep[], keeps: string, says?: string) { const f = now(id); if (!f) return; const next = make(f); if (next !== f.steps) change(patchFor(f, next), says, `${f.title}: ${keeps}`); }

export const setStep = (flow: string, id: string, make: (s: FlowStep) => object, keeps: string) => edit(flow, (f) => { const r = find(f.steps, id); return r ? swap(f.steps, id, clean({ ...r.s, ...make(r.s) } as FlowStep)) : f.steps; }, `${title(now(flow)!, id)}, ${keeps}`);
export const setFlow = (flow: string, more: Record<string, unknown>, keeps: string) => { const f = now(flow); if (f) change({ flows: { [flow]: more } }, undefined, `${f.title}: ${keeps}`); };
/** Changes what is true of the whole flow. Only what is different is sent, so that nothing of an old choice stays behind. */
export const keepFlow = (flow: string, make: (f: Flow) => Flow, keeps: string) => { const f = now(flow), more = f && diff(f, make(f)) as Record<string, unknown>; if (more && Object.keys(more).length) setFlow(flow, more, keeps); };
export const moveStep = (flow: string, id: string, by: number) => { const f = now(flow); if (f) edit(flow, () => move(f.steps, id, by), `${title(f, id)} moved ${by < 0 ? "up" : "down"}`); };
export function takeStep(flow: string, id: string) { const f = now(flow); if (!f) return; const t = title(f, id); shutAll(flow); edit(flow, () => take(f.steps, id), `${t} taken out`, `${t} was taken out`); }
/** Puts a step in and opens it. */
export function putStep(flow: string, list: ListId, after: string | undefined, kind: Parameters<typeof fresh>[0], says: string) {
  const f = now(flow); if (!f) return; const all = listOf(f.steps, list) ?? [], s = fresh(kind, f, says, all[after ? all.findIndex((x) => x.id === after) + 1 : 0]?.id ?? "end");
  edit(flow, () => add(f.steps, list, after, s), `${says} put in`); openStep(flow, s.id);
}

export function addFlow(says: string): string | undefined { const b = data.get().agent?.blueprint; if (!b) return; const f = freshFlow(b, says); change({ flows: b.flows ? { [f.id]: f } : [f] }, undefined, `${says} added`); return f.id; }
export function dropFlow(id: string) { const f = now(id); if (f) change({ flows: { [id]: null } }, `${f.title} was taken out`); }
