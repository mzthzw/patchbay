// The flows of an agent as any target needs them: every call with what it takes to make it, every question with who is asked,
// and a name for each that the target can put on the part that does it.
import type { Step } from "../blueprint/types.ts";
import type { Flow as FlowDef, FlowStep } from "../flows/types.ts";
import type { Who } from "../rules/types.ts";
import { countedIn } from "./coins.ts";
import { toolCode, type Made, type ToolCode } from "./tool.ts";
import type { Whole } from "./types.ts";

const text = (v: unknown) => JSON.stringify(v);

/** A flow and all those it starts, itself first. */
export function familyOf(whole: Whole, f: FlowDef, seen: FlowDef[] = []): FlowDef[] {
  if (seen.includes(f)) return seen;
  seen.push(f);
  for (const s of every(f.steps)) if ("run" in s) { const to = (whole.blueprint.flows ?? []).find((x) => x.id === s.run); if (to) familyOf(whole, to, seen); }
  return seen;
}
export const every = (steps: FlowStep[]): FlowStep[] => steps.flatMap((s) => [s, ...("together" in s ? s.together.flatMap(every) : []), ...("steps" in s ? every(s.steps) : [])]);

interface Work { flow: string; at: string; title: string; step: Extract<Step, { call: string }>; node: string; made: Made }
interface Think { flow: string; step: Extract<FlowStep, { think: string }>; node: string }
export interface Read { json: FlowDef[]; work: Work[]; thinks: Think[]; seek: { who: Extract<Who, { call: string }>; node: string; made: Made }[]; code: string[]; whos: Exclude<Who, Who[]>[] }

/** What a flow and its family hold, with the name of its node on each call. */
export function readFlow(whole: Whole, f: FlowDef): Read {
  const out: Read = { json: [], work: [], thinks: [], seek: [], code: [], whos: [] }, taken = new Set<string>(), family = familyOf(whole, f);
  const own = (name: string) => { let n = name.slice(0, 96); for (let i = 2; taken.has(n); i++) n = `${name.slice(0, 92)} (${i})`; taken.add(n); return n; };
  const madeOf = (d: FlowDef, id: string, s: { call: string; with?: Record<string, unknown>; pages?: number }): Made => toolCode(whole, { name: "one", use: "", input: d.input ?? {}, steps: [{ id, call: s.call, ...(s.with ? { with: s.with } : {}), ...(s.pages ? { pages: s.pages } : {}) }] }).calls[0]!;
  const who = (w: Who | undefined, d: FlowDef): void => {
    if (!w) return;
    if (Array.isArray(w)) return w.forEach((x) => who(x, d));
    out.whos.push(w);
    if (typeof w === "object" && "call" in w && !out.seek.some((x) => text(x.who) === text(w))) { const made = madeOf(d, "who", w); out.seek.push({ who: w, node: own(`Who says yes: ${made.title}`), made }); }
  };
  for (const d of family) {
    const lead = family.length > 1 ? `${d.title}, ` : "";
    const steps = (all: Step[], at: string, title: string): Step[] => all.map((s) => {
      if ("each" in s) return { ...s, do: steps(s.do, `${at}.${s.id}.do`, title) };
      if ("code" in s) { if (!out.code.includes(s.code)) out.code.push(s.code); return s; }
      if (!("call" in s)) return s;
      const made = madeOf(d, s.id, s);
      // Where a flow may move only so much, what it moved is remembered with what each call counts in.
      if (d.most?.spend && made.op.effect === "money") Object.assign(made.how, { kept: made.op.id, coins: countedIn(made.op, made.use, undefined) ?? {} });
      const node = own(`${lead}${title}: ${made.title}`);
      out.work.push({ flow: d.id, at: `${at}.${s.id}`, title, step: s, node, made });
      return { ...s, node } as Step;
    });
    const walk = (all: FlowStep[], at: string): FlowStep[] => all.map((s) => {
      const here = `${at}.${s.id}`, x = { ...s } as FlowStep & { undo?: Step[]; moved?: Step[] };
      if (x.undo) x.undo = steps(x.undo, `${here}.undo`, `${s.title}, taken back`);
      if (x.moved) x.moved = steps(x.moved, `${here}.moved`, `${s.title}, moved`);
      if ("do" in x) x.do = steps(x.do, `${here}.do`, s.title);
      if ("think" in x) { const node = own(`${lead}${s.title}`); out.thinks.push({ flow: d.id, step: x, node }); }
      if ("ask" in x) { who(x.who, d); if (x.late && "ask" in x.late) who(x.late.ask, d); }
      if ("hand" in x) { who(x.to, d); if (x.late && "ask" in x.late) who(x.late.ask, d); }
      if ("together" in x) x.together = x.together.map((l) => walk(l, `${here}.together`));
      if ("steps" in x) x.steps = walk(x.steps, `${here}.steps`);
      return x;
    });
    out.json.push({ ...d, steps: walk(d.steps, `flows.${d.id}.steps`) });
    who(d.stuck, d);
    for (const c of Object.values(d.clocks ?? {})) { if (c.warn) who(c.warn.who, d); if ("tell" in c.out) who(c.out.tell, d); }
  }
  return out;
}
/** The calls of all flows in the shape the rules take theirs, and everybody a flow may ask. */
export function flowCalls(whole: Whole): { tools: ToolCode[]; asked: { key: string; label: string; about: string; people?: string[] }[] } {
  const all = (whole.blueprint.flows ?? []).map((f) => readFlow(whole, f)), groups = groupsOf(whole), asked = new Map<string, { key: string; label: string; about: string; people?: string[] }>([["keeper", { key: "keeper", label: "whoever looks after it", about: "Hears when it cannot go on, and is asked where nobody else can be reached." }]]);
  for (const w of all.flatMap((r) => r.whos)) if (typeof w === "object" && "group" in w && !w.group.includes("@")) { const key = w.group.toLowerCase(); asked.set(key, { key, label: w.group, about: "Asked by a flow.", ...(groups[w.group]?.length ? { people: groups[w.group]! } : {}) }); }
  return { tools: all.map((r) => ({ name: "flow", js: "", code: [], calls: [...r.work.map((w) => w.made), ...r.seek.map((s) => s.made)] })), asked: [...asked.values()] };
}
export const groupsOf = (whole: Whole): Record<string, string[]> => Object.fromEntries(whole.books.flatMap((k) => Object.entries(k.groups ?? {}).filter(([, g]) => g.people?.length).map(([n, g]) => [n, g.people!])));
/** The events some step of it waits for, as "xero.invoice.paid". */
export const eventsOf = (read: Read): string[] => [...new Set(read.json.flatMap((d) => every(d.steps)).flatMap((s) => ("wait" in s && "event" in s.wait ? [s.wait.event] : [])))];
