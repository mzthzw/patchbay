// A flow as a list somebody can change: where each step stands, and what a change to one does to the others. Nothing here
// draws or keeps anything, so all of it is tried without a page.
import type { Blueprint } from "../../../../src/blueprint/types.ts";
import { kindOf, ways, type Way } from "../../../../src/flows/check.ts";
import type { Flow, FlowStep, StepKind } from "../../../../src/flows/types.ts";
import { diff } from "../../lib/patch.ts";

/**
 * A list of steps by its own name: "" is the flow's, "papers/1" the second line of the step `papers`, "lines/" the steps
 * inside the loop `lines`. Ids are one of a kind in a flow, so the step it is in says the rest.
 */
export type ListId = string;
export interface Row { s: FlowStep; list: ListId; i: number; of: number; depth: number; /** The first of a line that goes on beside others. */ line?: number }

export const inside = (s: FlowStep): { list: ListId; steps: FlowStep[] }[] => "together" in s ? s.together.map((steps, i) => ({ list: `${s.id}/${i}`, steps })) : "each" in s ? [{ list: `${s.id}/`, steps: s.steps }] : [];
/** Every step in reading order, each with where it stands. A list with nothing in it has no row: `empties` names those. */
export function rowsOf(steps: FlowStep[], list: ListId = "", depth = 0): Row[] {
  return steps.flatMap((s, i) => [{ s, list, i, of: steps.length, depth }, ...inside(s).flatMap((x, n) => rowsOf(x.steps, x.list, depth + 1).map((r, k) => k === 0 && "together" in s ? { ...r, line: n + 1 } : r))]);
}
export const listOf = (steps: FlowStep[], list: ListId): FlowStep[] | undefined => list === "" ? steps : steps.flatMap(function all(s): { list: ListId; steps: FlowStep[] }[] { return inside(s).flatMap((x) => [x, ...x.steps.flatMap(all)]); }).find((x) => x.list === list)?.steps;
export const find = (steps: FlowStep[], id: string): Row | undefined => rowsOf(steps).find((r) => r.s.id === id);
/** The step an address in the blueprint is in, "flows.leaver.steps.lock.do.x.call": the innermost one that is there. */
export const stepIn = (steps: FlowStep[], at: string): string | undefined => { const way = at.split("."), own = way.findIndex((w, i) => i > 3 && ["do", "undo", "with"].includes(w)); return way.slice(3, own < 0 ? undefined : own).findLast((id) => find(steps, id)); };

/** The steps with one list among them made anew. Every step around it that is not touched stays the same object. */
export function within(steps: FlowStep[], list: ListId, make: (l: FlowStep[]) => FlowStep[]): FlowStep[] {
  if (list === "") return make(steps); let hit = false;
  const next = steps.map((s) => {
    if (hit) return s; const put = (x: FlowStep[], id: ListId) => { const n = id === list ? make(x) : within(x, list, make); if (n !== x) hit = true; return n; };
    if ("together" in s) { const t = s.together.map((l, i) => put(l, `${s.id}/${i}`)); return t.some((l, i) => l !== s.together[i]) ? { ...s, together: t } : s; }
    if ("each" in s) { const t = put(s.steps, `${s.id}/`); return t === s.steps ? s : { ...s, steps: t }; } return s;
  }); return hit ? next : steps;
}
export const swap = (steps: FlowStep[], id: string, next: FlowStep): FlowStep[] => { const r = find(steps, id); return r ? within(steps, r.list, (l) => l.map((s, i) => i === r.i ? next : s)) : steps; };
export const move = (steps: FlowStep[], id: string, by: number): FlowStep[] => { const r = find(steps, id); if (!r || r.i + by < 0 || r.i + by >= r.of) return steps; return within(steps, r.list, (l) => { const out = [...l], [it] = out.splice(r.i, 1); out.splice(r.i + by, 0, it!); return out; }); };
/** Put in after a step, or first where none is named. */
export const add = (steps: FlowStep[], list: ListId, after: string | undefined, s: FlowStep): FlowStep[] => within(steps, list, (l) => { const i = after ? l.findIndex((x) => x.id === after) + 1 : 0; return [...l.slice(0, i), s, ...l.slice(i)]; });

/** Where a step says to go on, changed by name. Steps that never named it are left as they are. */
function turned(s: FlowStep, from: string, to: string): FlowStep {
  let out = s; const put = (more: object) => { out = { ...out, ...more } as FlowStep; };
  if (s.then === from) put({ then: to }); if ("choose" in s) { if (s.choose.some((c) => c.go === from)) put({ choose: s.choose.map((c) => c.go === from ? { ...c, go: to } : c) }); if (s.else === from) put({ else: to }); }
  if (("ask" in s || "hand" in s) && s.late && "go" in s.late && s.late.go === from) put({ late: { go: to } }); if (("ask" in s || "hand" in s) && s.no && "go" in s.no && s.no.go === from) put({ no: { go: to } });
  if ("wait" in s && "event" in s.wait && s.wait.late?.go === from) put({ wait: { ...s.wait, late: { go: to } } }); return out;
}
/** Taken out. Whatever led to it leads to where it would have gone on, so nothing is left pointing at nothing. */
export function take(steps: FlowStep[], id: string): FlowStep[] {
  const r = find(steps, id); if (!r) return steps;
  return within(steps, r.list, (l) => { const on = r.s.then && r.s.then !== id ? r.s.then : l[r.i + 1]?.id ?? "end"; return l.filter((_, i) => i !== r.i).map((s) => turned(s, id, on)); });
}

/** A name for a step that nothing in the flow has yet, readable in a condition. */
export function idFor(flow: Flow, says: string): string {
  const had = new Set(rowsOf(flow.steps).map((r) => r.s.id)), base = says.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z\d]+/g, "_").replace(/^[_\d]+|_+$/g, "").split("_").slice(0, 4).join("_") || "step", ok = (x: string) => x !== "end" && !had.has(x);
  if (ok(base)) return base; for (let n = 2; ; n++) if (ok(`${base}_${n}`)) return `${base}_${n}`;
}
/** The smallest change that makes the flow's steps these. Where only some of them differ, only those are named. */
export function patchFor(flow: Flow, steps: FlowStep[]): Record<string, unknown> {
  const same = steps.length === flow.steps.length && steps.every((s, i) => s.id === flow.steps[i]!.id && kindOf(s) === kindOf(flow.steps[i]!));
  return { flows: { [flow.id]: { steps: same ? Object.fromEntries(steps.flatMap((s, i) => s === flow.steps[i] ? [] : [[s.id, diff(flow.steps[i], s)]])) : steps } } };
}

/** What a kind of step is called when one is put in, and what it is for. */
export const KINDS: { id: StepKind; says: string; note: string }[] = [
  { id: "do", says: "Do something", note: "Calls in its platforms, in order" }, { id: "think", says: "Work something out", note: "The model reads, decides or writes, and gives back named answers" },
  { id: "ask", says: "Ask somebody", note: "A yes or no, or a few answers" }, { id: "wait", says: "Wait", note: "For a time, until a day, or for something to happen" }, { id: "choose", says: "Go one way or another", note: "By what is known so far" },
  { id: "together", says: "Do things side by side", note: "Go on when all are done, or some" }, { id: "each", says: "Go through a list", note: "The same steps for each line of an invoice, each person, each file" },
  { id: "hand", says: "Hand something over", note: "Whoever takes it says they have it" }, { id: "run", says: "Start other work", note: "Another flow of this agent" }, { id: "clock", says: "Start or stop a clock", note: "Time allowed, counted only while it runs" }, { id: "stop", says: "End here", note: "And say how it ended" },
];
/** A new step of a kind, as whole as it can be before anybody has said more. The checker says what is still missing. */
export function fresh(kind: StepKind, flow: Flow, title: string, next: string): FlowStep {
  const id = idFor(flow, title), it = { id, title };
  switch (kind) {
    case "do": return { ...it, do: [] }; case "think": return { ...it, think: "", gives: {} }; case "ask": return { ...it, ask: "", who: "person", within: "2 working days" };
    case "wait": return { ...it, wait: { for: "1 day" } }; case "choose": return { ...it, choose: [{ when: "", go: next }], else: next }; case "together": return { ...it, together: [[], []], need: "all" };
    case "each": return { ...it, each: "", steps: [], most: 50 }; case "hand": return { ...it, hand: "", to: "person", say: "" }; case "run": return { ...it, run: "" };
    case "clock": return { ...it, clock: Object.keys(flow.clocks ?? {})[0] ?? "", set: "start" }; case "stop": return { ...it, stop: "" };
  }
}
/** A flow to begin with. */
export function freshFlow(b: Blueprint, title: string): Flow {
  const had = new Set(b.flows?.map((f) => f.id)), base = title.toLowerCase().normalize("NFKD").replace(/[^a-z\d]+/g, "_").replace(/^[_\d]+|_+$/g, "") || "flow"; let id = base; for (let n = 2; had.has(id); n++) id = `${base}_${n}`;
  return { id, title, about: "", starts: [], input: {}, steps: [], most: { days: 30 }, stuck: "person" };
}

/** The ways on from a step that are worth a line of their own: all but simply going on to the next. */
export interface On { why: "then" | "choose" | "else" | "no" | "late" | "stop"; when?: string; to?: string; says?: string }
export function onward(s: FlowStep, next: string): On[] {
  const out: On[] = ways(s, next).flatMap((w: Way): On[] => w.kind === "next" ? s.then && s.then !== next ? [{ why: "then", to: w.to }] : [] : w.kind === "choose" ? [w.when === "else" ? { why: "else", to: w.to } : { why: "choose", when: w.when ?? "", to: w.to }] : [{ why: w.kind, to: w.to }]);
  if (("ask" in s || "hand" in s) && s.no && "stop" in s.no) out.push({ why: "no", says: s.no.stop }); if (("ask" in s || "hand" in s) && s.late && "stop" in s.late) out.push({ why: "late", says: s.late.stop }); return out;
}
export { kindOf };
