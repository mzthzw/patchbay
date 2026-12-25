// What is wrong with a flow and what it still lacks, in words, by the step it is about. It knows nothing of the page, so
// that a long flow can be looked through beside it.
import type { Blueprint, Step } from "../../../../src/blueprint/types.ts";
import type { Effect } from "../../../../src/catalogue/types.ts";
import { checkFlow, every, type FlowFinding } from "../../../../src/flows/check.ts";
import type { Flow, FlowStep } from "../../../../src/flows/types.ts";
import { human, plain, upper } from "../../../../src/path/words.ts";

export type Whole = Pick<Blueprint, "tools" | "flows" | "knowledge" | "team" | "settings">;
const callsIn = (steps: Step[]): string[] => steps.flatMap((s) => "call" in s ? [s.call] : "do" in s ? callsIn(s.do) : []);
/** Every call it has to know the effect of. */
export const callsFor = (b: Whole, f: Flow) => [...new Set([...every(f.steps).flatMap((s) => [...("do" in s ? callsIn(s.do) : []), ...callsIn(s.undo ?? [])]), ...b.tools.flatMap((t) => callsIn(t.steps))])];

export interface Fault { level: "stop" | "note"; says: string; /** The part of the step it is about: "ask", "within", "choose". */ field: string }
export interface Faults { of: Map<string, Fault[]>; own: Fault[]; stops: number }
/** What a step still lacks that the checker takes as said, because it is there and empty. */
function lacks(s: FlowStep): Fault[] {
  const out: Fault[] = [], no = (field: string, says: string) => out.push({ level: "stop", field, says });
  if ("do" in s) { if (!s.do.length) no("do", "It makes no call yet."); for (const x of s.do) if ("call" in x) for (const [k, v] of Object.entries(x.with ?? {})) if (v === "") no("do", `${upper(plain(k))} is not filled in.`); }
  if ("think" in s && !s.think.trim()) no("think", "It does not say what to work out."); if ("ask" in s && !s.ask.trim()) no("ask", "There is no question yet."); if ("hand" in s) { if (!s.hand.trim()) no("hand", "It does not say what is handed over."); if (!s.say.trim()) no("say", "It does not say what they are told."); }
  if ("choose" in s) s.choose.forEach((c, i) => { if (!c.when.trim()) no(`choose.${i}`, "It does not say when it goes that way."); }); if ("each" in s) { if (!s.each.trim()) no("each", "It does not say which list."); if (!s.steps.length) no("steps", "There is nothing to do for each."); }
  if ("together" in s) s.together.forEach((l, i) => { if (!l.length) no("together", `Line ${i + 1} has no steps.`); }); if ("run" in s && !s.run) no("run", "It does not say what to start."); if ("stop" in s && !s.stop.trim()) no("stop", "It does not say how it ended."); if ("wait" in s && "event" in s.wait && !s.wait.event.split(".").slice(1).join("")) no("wait", "It does not say what it waits for."); if ("wait" in s && "until" in s.wait && !s.wait.until.trim()) no("wait", "It does not say until when.");
  return out;
}
const PLAIN: [RegExp, string | ((m: RegExpExecArray) => string)][] = [
  [/^it must give back at least one field/, "It gives nothing back yet."], [/^if nobody answers it waits for ever/, "If nobody answers it waits for ever. Say how long it may take."], [/^say how long to wait first/, "Say how long it may take, or it is never late."],
  [/^if a later step fails, nothing takes this back/, "If a later step fails, nothing takes this back."], [/^any event of that name/, "Any event of that name will do, whoever it is about."], [/^no way leads to it/, "No way leads to it. Every step before it goes somewhere else."],
  [/^"(.*)" cannot be read: (.*)/, (m) => `“${m[1]}” cannot be read: ${m[2]}.`], [/^there is no call "(.*)"/, (m) => `There is no call ${m[1]}. Put another in its place, or take it out.`], [/^it does not say who hears/, "It does not say who hears when it is stuck."], [/^it has no steps/, "It has no steps yet."],
  [/^the agent has no tool "(.*)"/, (m) => `It has no action called ${human(m[1]!).toLowerCase()}.`], [/ go round for ever/, "It goes round for ever. Nothing leads out."],
];
/** The checker names steps by id and parts by their name in the file. Here they are named as on the page. */
function plainly(x: FlowFinding, names: Map<string, string>): string { for (const [re, to] of PLAIN) { const m = re.exec(x.says); if (m) return typeof to === "string" ? to : to(m); } const s = upper(x.says.replace(/"([^"]+)"/g, (all, id: string) => names.has(id) ? `“${names.get(id)}”` : `“${id}”`)); return /[.?!]$/.test(s) ? s : `${s}.`; }

export function faultsOf(b: Whole, f: Flow, effect: (id: string) => Effect | null | undefined): Faults {
  const of = new Map<string, Fault[]>(), own: Fault[] = [], put = (id: string, x: Fault) => { const l = of.get(id) ?? of.set(id, []).get(id)!; if (!l.some((y) => y.says === x.says)) l.push(x); }, steps = every(f.steps), names = new Map(steps.map((s) => [s.id, s.title || s.id]));
  const writes = (name: string) => { const t = b.tools.find((x) => x.name === name); return !!t && callsIn(t.steps).some((c) => { const e = effect(c); return !!e && e !== "read"; }); };
  let found: FlowFinding[] = []; try { found = checkFlow(f, { flows: b.flows ?? [f], tools: Object.fromEntries(b.tools.map((t) => [t.name, writes(t.name)])), bases: (b.knowledge ?? []).map((k) => k.base), members: (b.team?.members ?? []).map((m) => m.agent), settings: Object.keys(b.settings ?? {}), call: (id) => { const e = effect(id); return e === null ? undefined : { effect: e ?? "?" }; } }); } catch (e) { own.push({ level: "stop", field: "", says: `It could not be checked: ${(e as Error).message}` }); }
  for (const s of steps) for (const x of lacks(s)) put(s.id, x); const empty = new Map(steps.map((s) => [s.id, new Set((of.get(s.id) ?? []).map((x) => x.field.split(".")[0]!))]));
  for (const x of found) { const field = x.at[2] ?? "", it: Fault = { level: x.level, field: field === "choose" && x.at[3] ? `choose.${Number(x.at[3]) - 1}` : field, says: plainly(x, names) }; if (x.step && names.has(x.step)) { if (!(empty.get(x.step)!.has(field) && /cannot be read/.test(it.says))) put(x.step, it); } else own.push({ ...it, field: x.at[0] ?? "" }); }
  return { of, own, stops: [...of.values(), own].reduce((n, l) => n + l.filter((x) => x.level === "stop").length, 0) };
}
