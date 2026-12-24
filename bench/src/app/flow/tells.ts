// What a step is, where it leads and what is wrong with it, in the words of whoever reads the page.
import type { Effect } from "../../../../src/catalogue/types.ts";
import { every } from "../../../../src/flows/check.ts";
import type { Clock, Flow, FlowStep, Late } from "../../../../src/flows/types.ts";
import { condition, filled, human, listed, plain, some, span, upper, whoWords } from "../../../../src/path/words.ts";
import type { Kind } from "../../../../src/path/types.ts";
import type { Blueprint, Operation } from "../../data/api.ts";
import { callsOf, plainCall, platformFor } from "../../data/calls.ts";
import { nameOf } from "../../data/state.ts";
import { many, strongest } from "../../lib/words.ts";
import { onward, rowsOf, type On } from "./shape.ts";

export type CallOf = (id: string) => (Operation & { docs?: string }) | null | undefined;
export const callName = (b: Blueprint, id: string) => { const p = platformFor(b, id); return `${plainCall(id)} in ${nameOf(p?.id ?? id.split(".")[0]!)}`; };
/** Platforms a step works in, for their logos. */
export const platformsOf = (b: Blueprint, s: FlowStep): string[] => [...new Set("do" in s ? callsOf(s.do).map((c) => platformFor(b, c)?.id ?? c.split(".")[0]!) : "wait" in s && "event" in s.wait ? [platformFor(b, s.wait.event)?.id ?? s.wait.event.split(".")[0]!] : [])].filter(Boolean);

/** The mark it has in the picture. */
export function markOf(s: FlowStep, callOf: CallOf): Kind {
  if ("do" in s) { const e = strongest(callsOf(s.do).flatMap((c): Effect[] => { const x = callOf(c)?.effect; return x ? [x] : []; })); return e === "money" ? "money" : e === "send" ? "send" : e && e !== "read" ? "write" : "read"; }
  return "think" in s ? "think" : "ask" in s ? "ask" : "wait" in s || "clock" in s ? "wait" : "choose" in s ? "choose" : "together" in s ? "together" : "each" in s ? "each" : "run" in s ? "flow" : "hand" in s ? "hand over" : "end";
}
const SET = { start: "Starts", pause: "Pauses", "go on": "Starts again", stop: "Stops" } as const, most = (s: string | undefined) => s ? `, for ${span(s)} at most` : "";
/** One line on what it does. */
export function does(b: Blueprint, f: Flow, s: FlowStep): string {
  if ("do" in s) return s.do.length ? some(callsOf(s.do).map((c, i) => i ? callName(b, c).replace(/^./, (x) => x.toLowerCase()) : callName(b, c))) || "Runs code of its own" : ""; if ("think" in s) return filled(s.think); if ("ask" in s) return `Asks ${whoWords(s.who)}: ${filled(s.ask)}`;
  if ("wait" in s) { const w = s.wait; return "for" in w ? `For ${span(w.for)}` : "until" in w ? `Until ${condition(w.until)}` : `For ${plain(w.event.split(".").slice(1).join(" "))} in ${nameOf(platformFor(b, w.event)?.id ?? w.event.split(".")[0]!)}${most(w.within)}`; }
  if ("together" in s) return s.need === "all" ? `${many(s.together.length, "line")} at once. Goes on when all are done` : `${many(s.together.length, "line")} at once. Goes on when ${s.need === "any" ? "one is" : `${s.need} are`} done`; if ("each" in s) return `For each of ${condition(s.each)}, ${s.most} at most${s.at && s.at > 1 ? `, ${s.at} at a time` : ""}`;
  if ("run" in s) return `${s.ends ? "Waits for" : "Starts"} ${data(f, b, s.run)}`; if ("hand" in s) return `To ${whoWords(s.to)}: ${filled(s.say)}`; if ("clock" in s) return `${SET[s.set]} the clock for ${plain(s.clock)}`; if ("stop" in s) return filled(s.stop); return "";
}
const data = (f: Flow, b: Blueprint, id: string) => id === f.id ? "this again" : b.flows?.find((x) => x.id === id)?.title ?? human(id);

/** What leads to a way on, and what follows where no step does. */
export function leads(s: FlowStep, o: On): string {
  const within = "ask" in s || "hand" in s ? s.within : "wait" in s && "event" in s.wait ? s.wait.within : undefined;
  return o.why === "then" ? "Then" : o.why === "choose" ? o.when ? `If ${condition(o.when)}` : "If" : o.why === "else" ? "Otherwise" : o.why === "no" ? "hand" in s ? "If they have not got it" : "If the answer is no" : `If ${"wait" in s ? "it has not come" : "nobody answers"}${within ? ` in ${span(within)}` : ""}`;
}
export const waysOn = (s: FlowStep, next: string) => [...onward(s, next), ...(("ask" in s || "hand" in s) && s.late && "ask" in s.late ? [{ why: "late" as const, asks: whoWords((s.late as { ask: Exclude<Late, { go: string } | { stop: string }>["ask"] }).ask) }] : [])] as (On & { asks?: string })[];
export const clockSays = (c: Clock) => `${upper(span(c.lasts))}${"tell" in c.out ? `, then ${whoWords(c.out.tell)} hears` : "stop" in c.out ? ", then it ends" : ""}`;

// ---- what can be read

export interface Value { id: string; says: string; group: string; note?: string }
/** Enough to look through. What is further back can still be written by its name. */
const MOST = 300;
/** Everything a condition or a text of this step may name, those nearest first. `fields`: what a call answers with. */
export function valuesFor(f: Flow, id: string, fields: (call: string) => { path: string; type: string }[]): Value[] {
  const rows = rowsOf(f.steps), at = rows.findIndex((r) => r.s.id === id), me = rows[at], out: Value[] = [], before = (at < 0 ? rows : rows.slice(0, at)).reverse();
  for (const [k, x] of Object.entries(f.input)) out.push({ id: `input.${k}`, says: human(k), group: "What it is given", ...(x.about ? { note: x.about } : {}) });
  if (me && before.some((r) => "each" in r.s && me.list === `${r.s.id}/`)) out.push({ id: "item", says: "This one", group: "The list it goes through" });
  for (const { s } of before) { if (out.length > MOST) break; const group = s.title || s.id, put = (k: string, says: string, note?: string) => out.push({ id: `steps.${s.id}.${k}`, says, group, ...(note ? { note } : {}) });
    if ("ask" in s || "hand" in s) { put("yes", "The answer", "Yes or no"); for (const [k, x] of Object.entries(s.form ?? {})) put(k, human(k), x.about); put("who", "Who answered"); }
    else if ("think" in s) for (const [k, x] of Object.entries(s.gives)) put(k, human(k), x.about);
    else if ("do" in s) for (const c of s.do) if ("call" in c) { const all = fields(c.call); if (all.length) for (const x of all) put(`${c.id}.${x.path}`, human(x.path.replace(/\[\]|\.\d+\b/g, "").split(".").at(-1)!), x.path); else put(c.id, "What came back"); } }
  for (const k of Object.keys(f.dates ?? {})) out.push({ id: `dates.${k}`, says: human(k), group: "Dates" }); for (const k of Object.keys(f.clocks ?? {})) out.push({ id: `clocks.${k}.left`, says: `Time left for ${plain(k)}`, group: "Clocks" });
  out.push({ id: "person.name", says: "Their name", group: "The person asking" }, { id: "person.email", says: "Their email address", group: "The person asking" }, { id: "today", says: "Today", group: "The day" }); return out;
}
export { condition, every, filled, human, listed, plain, span, upper, whoWords };
