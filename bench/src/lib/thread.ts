// A conversation while it is tried, as one line of things in the order they happened: what was said, each call with what went
// and what came back, each question and what was answered. Made from the engine's own record and nothing else.
import type { Letter } from "../../../src/basic/tries.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import type { On, RunFull, RunStep, Waiting } from "../../../src/runtime/run.ts";
import { priced, type Coins } from "./amounts.ts";
import { said } from "./words.ts";

export interface Write { call: string; platform: string; effect: Effect; letter: Letter }
export type Item =
  | { kind: "said"; id: string; me: boolean; text: string; name?: string; /** Still being written. */ live?: true }
  | { kind: "call"; id: string; call: string; platform: string; effect: Effect; state: NonNullable<RunStep["state"]>; ms?: number; status?: number; send?: unknown; got?: unknown; says?: string; /** The action it is part of. */ tool?: string }
  | { kind: "ask"; id: string; title: string; platform: string; /** One, or each of several that one yes covers. */ writes: Write[]; on: On; /** Who may answer. */ who: string; waits?: Waiting; answer?: "yes" | "no" | "too late"; by?: string }
  | { kind: "note"; id: string; text: string; bad?: true };
/** What goes on now: a run as it stands, before it is kept with the tries. */
export type Going = Pick<RunFull, "id" | "on" | "steps"> & Partial<RunFull>;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v), given = (v: unknown) => isObject(v) ? v : {};
const stop = (s: string) => /[.?!]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`, cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The step that changed, put where it was, or at the end. */
export const withStep = (all: RunStep[], s: RunStep): RunStep[] => { const i = all.findIndex((x) => x.id === s.id); return i < 0 ? [...all, s] : all.map((x, k) => k === i ? s : x); };

export function thread(runs: Going[], waiting: Waiting[] = [], more: { saying?: string; /** How its platforms count money. */ coins?: Coins } = {}): Item[] {
  // What the engine knew of the amounts comes first: it has read the record a refund is of.
  const letterOf = (own: unknown, x: { call: string; send?: unknown; coins?: Record<string, string> | undefined } | undefined) => { const o = given(own); return priced(o, x?.send, x ? { ...more.coins?.(x.call, x.send), ...x.coins } : {}); };
  const out: Item[] = [], asked = new Set<string>();
  for (const run of runs) {
    const id = (s: string) => `${run.id}.${s}`, calls = new Map<string, RunStep[]>(), tools = new Map(run.steps.filter((s) => s.kind === "tool").map((s) => [s.id, s])), shown = new Set<string>();
    for (const s of run.steps) if (s.kind === "call" && s.in) calls.set(s.in, [...calls.get(s.in) ?? [], s]);
    const ask = (t: RunStep) => {
      if (shown.has(t.id) || !t.asked) return; shown.add(t.id); const w = t.asked.answer === "waiting" ? waiting.find((x) => x.run === run.id && !asked.has(x.id)) : undefined; if (w) asked.add(w.id);
      const inner = (calls.get(t.id) ?? []).filter((c) => c.effect !== "read"), from = w?.writes.map((x) => ({ call: x.call, platform: x.platform, effect: x.effect, send: x.send, coins: x.coins })) ?? inner.map((c) => ({ call: c.call!, platform: c.platform ?? c.call!.split(".")[0]!, effect: c.effect ?? "send" as Effect, send: c.send, coins: c.coins }));
      // The facts are those the action was given: plain names, where the call itself carries the platform's own.
      const writes = from.length > 1 ? from.map((x) => ({ call: x.call, platform: x.platform, effect: x.effect, letter: letterOf(x.send, x) })) : [{ call: from[0]?.call ?? "", platform: from[0]?.platform ?? "", effect: from[0]?.effect ?? "send" as Effect, letter: letterOf(t.send, from[0]) }];
      out.push({ kind: "ask", id: id(t.id), title: t.tool ? said(t.tool) : stop(w?.says ?? t.title ?? ""), platform: writes[0]!.platform, writes, on: w?.on ?? run.on, who: t.asked.who, ...(w ? { waits: w } : {}), ...(t.asked.answer === "waiting" ? {} : { answer: t.asked.answer }), ...(t.asked.by ? { by: t.asked.by } : {}) });
    };
    for (const s of run.steps) {
      if (s.kind === "person" && s.says?.trim()) out.push({ kind: "said", id: id(s.id), me: true, text: s.says.trim(), ...(s.as ? { name: s.as } : {}) });
      else if (s.kind === "agent" && s.says?.trim()) out.push({ kind: "said", id: id(s.id), me: false, text: s.says.trim() });
      else if (s.kind === "call" && s.call) {
        const t = s.in ? tools.get(s.in) : undefined; if (t?.asked && s.effect !== "read") { ask(t); if (t.asked.answer !== "yes" || s.state === "asking") continue; } if (s.state === "passed over") continue;
        out.push({ kind: "call", id: id(s.id), call: s.call, platform: s.platform ?? s.call.split(".")[0]!, effect: s.effect ?? "read", state: s.state ?? "done", ...(s.ms ? { ms: s.ms } : {}), ...(s.status === undefined ? {} : { status: s.status }), ...(s.send === undefined ? {} : { send: s.send }), ...(s.got === undefined ? {} : { got: s.got }), ...(s.says ? { says: s.says } : {}), ...(t?.tool ? { tool: t.tool } : {}) });
      } else if (s.kind === "tool") {
        // It asks once what it reads first is there; with nothing of that to come, the question stands here.
        if (s.asked && !(calls.get(s.id) ?? []).some((c) => c.effect !== "read")) { if (!(calls.get(s.id) ?? []).length || s.asked.answer !== "waiting") ask(s); }
        else if (!calls.has(s.id) && (s.state === "refused" || s.state === "failed")) out.push({ kind: "note", id: id(s.id), bad: true, text: s.says ? stop(cap(s.says)) : `${said(s.tool ?? "This")} was ${s.state === "refused" ? "not allowed" : "not done"}.` });
      } else if (s.kind === "look up") out.push({ kind: "note", id: id(s.id), text: `Looked in what it knows${typeof given(s.send).ask === "string" ? `: ${given(s.send).ask}` : typeof given(s.send).question === "string" ? `: ${given(s.send).question}` : ""}` });
      else if (s.kind === "hand over" || s.kind === "told" || s.kind === "error") { const text = s.says?.trim() || (s.kind === "hand over" && s.tool ? `Asked ${said(s.tool.replace(/^ask_/, ""))}` : ""); if (text) out.push({ kind: "note", id: id(s.id), text: stop(cap(text)), ...(s.kind === "error" || s.state === "failed" ? { bad: true as const } : {}) }); }
      else if (s.kind === "rule") for (const [i, r] of (s.says ? [s.says] : []).entries()) out.push({ kind: "note", id: id(`${s.id}.${i}`), text: stop(cap(r)) });
    }
    for (const t of tools.values()) if (t.asked) ask(t);
  }
  // A step of a flow that asks, or a question of an earlier run that still stands.
  for (const w of waiting) if (!asked.has(w.id)) { const writes = w.writes.map((x) => ({ call: x.call, platform: x.platform, effect: x.effect, letter: letterOf(x.send, x) })); out.push({ kind: "ask", id: w.id, title: stop(w.says), platform: writes[0]?.platform ?? "", writes, on: w.on, who: w.who, waits: w }); }
  if (more.saying && !out.some((x) => x.kind === "said" && !x.me && x === out.at(-1) && x.text === more.saying!.trim())) out.push({ kind: "said", id: "saying", me: false, text: more.saying, live: true });
  return out;
}
/** Calls that follow on each other stand together. */
export type Block = { calls: Extract<Item, { kind: "call" }>[] } | Exclude<Item, { kind: "call" }>;
export function blocks(all: Item[]): Block[] { const out: Block[] = []; for (const x of all) { const last = out.at(-1); if (x.kind !== "call") out.push(x); else if (last && "calls" in last) last.calls.push(x); else out.push({ calls: [x] }); } return out; }
