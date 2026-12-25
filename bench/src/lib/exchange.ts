// The first thing somebody would say to this agent and what it would do about it, taken from its own tests and actions.
// Nothing is made up: a name or an amount stands here only where the agent's file has it.
import type { Blueprint, Step, Test, Turn } from "../../../src/blueprint/types.ts";
import { madeIn, type Made } from "../../../src/basic/sentences.ts";
import type { Known } from "../../../src/basic/types.ts";
import { fill } from "../../../src/runtime/values.ts";
import { coinsBy, priced } from "./amounts.ts";

export interface Exchange { /** Absent: it begins by itself. */ says?: string; /** Who says it, where its tests name somebody. */ who?: string; /** What it asks a yes for. */ ask?: { about: string; platform: string; facts: { name: string; is: string }[]; words?: string }; /** What it answers. */ answer?: string }

const said = (t: Test) => { const s = t.say?.[0]; return typeof s === "string" ? s : s?.say; }, used = (t: Test) => (t.script ?? []).filter((x): x is Extract<Turn, { use: string }> => "use" in x), whole = (s: string) => !s.includes("{{") && !/^results\./.test(s);
const drop = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => !(typeof v === "string" && !whole(v))));
/** The write a test leads to, where a person is asked first. */
function asked(made: Made[], t: Test): { m: Made; with: Record<string, unknown> } | undefined {
  if (t.then.some((x) => "asks" in x && !x.asks)) return undefined; const waits = (m: Made) => m.known && m.op.effect !== "read" && m.may.go === "ask";
  for (const u of used(t)) { const m = made.find((x) => x.tool?.name === u.use && waits(x)); if (m) return { m, with: drop(u.with ?? {}) }; }
  for (const x of t.then) if ("calls" in x) { const m = made.find((y) => (y.op.id === x.calls || `${y.name}${y.op.id.slice(y.op.id.indexOf("."))}` === x.calls) && waits(y)); if (m) return { m, with: {} }; }
  return undefined;
}
/** What its call would carry of that, as far as its own steps say; a field that hangs on an earlier answer is left out. */
const sentBy = (steps: Step[], call: string, given: Record<string, unknown>): unknown => {
  const some = (v: unknown): unknown => { if (Array.isArray(v)) return v.map(some); if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, some(x)])); try { return fill(v, { input: given }); } catch { return undefined; } };
  for (const s of steps) if ("call" in s) { if (s.call === call) return some(s.with ?? {}); } else if ("do" in s) { const x = sentBy(s.do, call, given); if (x) return x; }
  return undefined;
};
/** As the engine puts it to a person: an action with one write goes by its own name, any other by the call's. */
const titleOf = (made: Made[], m: Made) => { const t = m.tool, s = t && made.filter((x) => x.tool === t && x.op.effect !== "read").length === 1 ? t.name.replaceAll("_", " ") : m.op.title; return s.charAt(0).toUpperCase() + s.slice(1); };
export function exchange(b: Blueprint, k: Known): Exchange {
  const made = madeIn(b, k), coins = coinsBy(b, k), alone = !b.starts.some((s) => s.on === "message") && b.starts.length > 0, talked = b.tests.filter((t) => alone || said(t));
  const of = (t: Test | undefined): Exchange => { if (!t) return {}; const s = said(t), a = asked(made, t), end = (t.script ?? []).filter((x): x is { say: string } => "say" in x && whole(x.say)).at(-1)?.say, call = a && a.m.name + a.m.op.id.slice(a.m.op.id.indexOf(".")), carries = a && (a.m.tool && sentBy(a.m.tool.steps, call!, a.with) || a.with), l = a && priced(a.with, carries, coins(call!, carries)); return { ...(s && !alone ? { says: s } : {}), ...(t.person?.name ? { who: t.person.name } : {}), ...(a ? { ask: { about: titleOf(made, a.m), platform: a.m.use?.id ?? a.m.name, facts: l!.facts, ...(l!.words ? { words: l!.words } : {}) } } : {}), ...(end ? { answer: end } : {}) }; };
  const all = talked.map(of), best = all.find((x) => x.ask && x.answer) ?? all.find((x) => x.ask) ?? all.find((x) => x.answer); if (best) return best;
  const can = b.tools.slice(0, 5).map((t) => t.use.replace(/\.$/, "")); return { ...(alone ? {} : { says: "What can you do?" }), answer: [b.job, can.length ? can.map((x) => `• ${x}`).join("\n") : ""].filter(Boolean).join("\n") };
}
