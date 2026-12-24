// Parts of what was asked for that the plan found no place for, and the place a person gives each. They are kept beside the
// plan until it is used, and go into the agent with it.
import type { Blueprint } from "../../../../src/blueprint/types.ts";
import type { Flow, FlowStep } from "../../../../src/flows/types.ts";
import { store } from "../../lib/store.ts";
import { fresh, freshFlow } from "../flow/shape.ts";

/** `says`: the rule, the name of the step or who does it, as it is written on the page. */
export type Place = { in: "platform"; platform: string; name: string; /** It was not in the plan before. */ added: boolean } | { in: "rule" | "step" | "person"; says: string } | { in: "out" };
/** By the person's own words. */
export const placed = store<{ name: string; by: Record<string, Place> }>({ name: "", by: {} });
export const placeAt = (name: string, words: string, to: Place | undefined) => placed.set((s) => { const by = s.name === name ? { ...s.by } : {}; if (to) by[words] = to; else delete by[words]; return { name, by }; });
export const placesOf = (name: string): Record<string, Place> => placed.get().name === name ? placed.get().by : {};

/** Words that had to be cut to fit a name: at a space, with no stop at the end. */
export const short = (words: string, most = 48) => { const w = words.trim().replace(/[.,;:\s]+$/, ""), cut = w.length <= most ? w : w.slice(0, most + 1).replace(/\s+\S*$/, ""); return cut.charAt(0).toUpperCase() + cut.slice(1); };
const quoted = (words: string) => `“${words.trim().replace(/[.\s]+$/, "")}”`, ended = (s: string) => /[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`;

/** What the model is told of one. A step is not told, since it is done by the flow. */
export function toldOf(words: string, p: Place): string | undefined {
  if (p.in === "platform") return !p.platform ? undefined : `${quoted(words)} is about ${p.name}. Look there for it.`;
  if (p.in === "rule") return ended(p.says.trim() || words);
  if (p.in === "person") return `${quoted(words)} is done by ${p.says.trim() || "a person"}, not by you. When it comes up, say so and leave it to them.`;
  return p.in === "out" ? `${quoted(words)} is not part of this work. Leave it alone.` : undefined;
}
/** The patch that puts them all into the agent the plan has just made. Empty where there is none. */
export function placedPatch(b: Blueprint, by: Record<string, Place>): Record<string, unknown> {
  const all = Object.entries(by), lines = all.flatMap(([w, p]) => toldOf(w, p) ?? []).filter((l) => !b.instructions.includes(l)), names = all.flatMap(([w, p]) => p.in === "step" ? [short(p.says.trim() || w, 80)] : []), out: Record<string, unknown> = {};
  if (lines.length) { const was = b.instructions.trimEnd(), list = lines.map((l) => `- ${l}`).join("\n"); out.instructions = `${was}${!was ? "" : /(?:^|\n)- [^\n]*$/.test(was) ? "\n" : "\n\n"}${list}\n`; }
  if (names.length) {
    const had = b.flows?.[0], f: Flow = had ?? freshFlow(b, b.title), steps: FlowStep[] = [...f.steps];
    // Before the end where the work ends with a step of its own, or nothing would lead to it.
    for (const title of names) { const last = steps.at(-1), at = last && "stop" in last ? steps.length - 1 : steps.length; steps.splice(at, 0, fresh("do", { ...f, steps }, title, steps[at]?.id ?? "end")); }
    out.flows = had ? { [f.id]: { steps } } : [{ ...f, steps }];
  }
  return out;
}
