// Where in an agent something pressed in the picture is written down, and what may be put there. Nothing here changes
// anything by itself: the flow page's own functions do, so the picture and the list can never do it differently.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Line, Path, Station } from "../../../src/path/index.ts";
import { moveStep } from "../app/flow/act.ts";
import { addStep, openStep } from "../app/flow/open.ts";
import { find, listOf, type ListId, type Row } from "../app/flow/shape.ts";
import { change } from "../data/state.ts";
import { go, where } from "../lib/route.ts";

export interface Spot { flow: string; step: string; row: Row }
/** The step of a flow a station belongs to. One step can be several stations: who is asked, then the call. */
export function spotOf(b: Blueprint | null, s: Station | undefined): Spot | null {
  if (!b || !s || s.agent) return null; const [head, id, , ...rest] = s.at.split("."), f = head === "flows" ? b.flows?.find((x) => x.id === id) : undefined; if (!f) return null;
  for (const part of rest.toReversed()) { const row = find(f.steps, part); if (row) return { flow: f.id, step: part, row }; } return null;
}
/** What a tool of the agent's own a station belongs to. */
export const toolOf = (b: Blueprint | null, s: Station | undefined) => { const [head, name] = s && !s.agent ? s.at.split(".") : []; return head === "tools" ? b?.tools.find((t) => t.name === name) : undefined; };
export interface Gap { flow: string; list: ListId; after?: string }
/** Where on a line something can be put in, or nowhere: the way is set by the step it leaves. */
export function gapOf(b: Blueprint | null, p: Path, l: Line | undefined): Gap | null {
  if (!b || !l) return null; const by = (id: string) => p.stations.find((s) => s.id === id), from = by(l.from), to = by(l.to), a = spotOf(b, from), z = spotOf(b, to); if (l.kind !== "usual" && l.kind !== "else" && l.kind !== "back") return null;
  const flow = a?.flow ?? z?.flow; if (!flow || a && z && a.flow !== z.flow) return null;
  // Into a list by its first step: from what sets it going, or from the step it is inside.
  if (z && z.row.i === 0 && l.kind !== "back" && (!a && (from?.kind === "start" || from?.kind === "flow") || a && z.row.list.startsWith(`${a.step}/`))) return { flow, list: z.row.list };
  if (!a || a.step === z?.step || "choose" in a.row.s || a.row.s.then) return null; const gap = { flow, list: a.row.list, after: a.step };
  if (z) return z.row.list === a.row.list && z.row.i === a.row.i + 1 || a.row.i === a.row.of - 1 && a.row.list.startsWith(`${z.step}/`) ? gap : null;
  return a.row.i === a.row.of - 1 && (to?.kind === "end" || to?.kind === "answer") ? gap : null;
}
/** The steps beside it in the same list, each at the first of its stations, where their order can be changed. */
export function besides(b: Blueprint | null, p: Path, id: string): { flow: string; step: string; i: number; at: string[] } | null {
  const me = spotOf(b, p.stations.find((s) => s.id === id)); if (!me || me.row.of < 2) return null; const f = b!.flows!.find((x) => x.id === me.flow)!, steps = listOf(f.steps, me.row.list) ?? [], first = new Map<string, string>(); for (const s of p.stations) { const q = spotOf(b, s); if (q && q.flow === me.flow && !first.has(q.step)) first.set(q.step, s.id); }
  const at = steps.map((s) => first.get(s.id) ?? ""); return at.includes("") ? null : { flow: me.flow, step: me.step, i: me.row.i, at };
}
/** How many places it moves when it is let go in the gap `n`, counted from in front of the first. */
export const movesBy = (i: number, n: number) => n <= i ? n - i : n - i - 1;
/** For the hand: the steps it can go between, and what is done once it is let go. */
export const orderOf = (b: Blueprint | null, p: Path, id: string) => { const o = besides(b, p, id); return o && { at: o.at, i: o.i, put: (n: number) => { const by = movesBy(o.i, n); if (by) moveStep(o.flow, o.step, by); } }; };

export const onFlowPage = () => /\/flow$/.test(where.get().path);
/** To a form on the flow page. The panel on the board shuts, as the form is beside it, and going back opens it again. */
function leave(to: () => void) { to(); const { path, search } = where.get(), q = new URLSearchParams(search); if (!q.has("path")) return; q.delete("path"); go(`${path}${q.size ? `?${q}` : ""}`, "replace"); }
export const toStep = (s: Spot) => leave(() => openStep(s.flow, s.step));
export const toGap = (g: Gap) => leave(() => addStep(g.flow, { list: g.list, ...(g.after ? { after: g.after } : {}) }));
/** Somebody says yes before an action, always, or as its effects have it again. */
export const askFirst = (tool: string, title: string, on: boolean) => change({ tools: { [tool]: { ask: on ? "always" : null } } }, on ? `Somebody says yes before "${title}"` : `"${title}" asks as its kind of work does`);
