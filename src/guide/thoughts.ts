// What a coding agent put in beside the guide's own plan. Every name in it is checked: one that is passed over in silence
// looks to the agent as if it had been taken.
import { bringsIn } from "./absent.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { nearest } from "../blueprint/words.ts";
import { Mistake } from "../cli/types.ts";
import type { Thoughts } from "./types.ts";

type Holds = "text" | "texts" | "things" | "named";
const NAMES: Record<keyof Thoughts, Holds> = { title: "text", job: "text", instructions: "text", starts: "things", platforms: "things", actions: "things", knowledge: "things", rules: "texts", flow: "texts", team: "things", fronts: "things", settings: "named", cannot: "things", drop: "texts" };
/** What each thing in a list must have, and may have. The parts of the agent itself (starts, fronts) are checked with the agent. */
const INSIDE: Partial<Record<keyof Thoughts, { must: string[]; may: string[] }>> = { platforms: { must: ["id"], may: ["why"] }, actions: { must: ["call"], may: ["why"] }, knowledge: { must: ["base"], may: ["why"] }, team: { must: ["agent", "when"], may: [] }, cannot: { must: ["what", "why"], may: ["instead"] }, starts: { must: ["on"], may: [] }, fronts: { must: ["id"], may: [] } };
const SAYS: Record<Holds, string> = { text: "words", texts: "a list of words", things: "a list", named: "a set of names, each with its value" };
const like = (name: string, among: Iterable<string>) => { const near = nearest(name, among, 3, 0.3); return near.length ? ` Nearest: ${near.join(", ")}.` : ""; };

export function thoughtsOf(raw: unknown, shelf: Shelf): Thoughts {
  const known = Object.keys(NAMES) as (keyof Thoughts)[];
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Mistake(`The thoughts are a set of names with their values: ${known.join(", ")}`);
  const wrong: string[] = [];
  for (const [k, v] of Object.entries(raw)) {
    const holds = Object.hasOwn(NAMES, k) ? NAMES[k as keyof Thoughts] : undefined;
    if (!holds) { wrong.push(`There is no "${k}" in the thoughts.${like(k, known) || ` There are ${known.join(", ")}.`}`); continue; }
    const fits = holds === "text" ? typeof v === "string" : holds === "named" ? !!v && typeof v === "object" && !Array.isArray(v) : Array.isArray(v) && v.every((x) => (holds === "texts" ? typeof x === "string" : !!x && typeof x === "object"));
    if (!fits) { wrong.push(`"${k}" takes ${SAYS[holds]}${INSIDE[k as keyof Thoughts] ? `, each with ${INSIDE[k as keyof Thoughts]!.must.join(" and ")}` : ""}.`); continue; }
    const inside = INSIDE[k as keyof Thoughts]; if (!inside) continue;
    for (const [i, x] of (v as Record<string, unknown>[]).entries()) {
      for (const m of inside.must) if (typeof x[m] !== "string" || !x[m]) wrong.push(`${k}[${i}] has no "${m}".`);
      if (k !== "starts" && k !== "fronts") for (const n of Object.keys(x)) if (![...inside.must, ...inside.may].includes(n)) wrong.push(`${k}[${i}] has no place for "${n}".${like(n, [...inside.must, ...inside.may])}`);
    }
  }
  if (!wrong.length) {
    const t = raw as Thoughts;
    for (const p of t.platforms ?? []) if (!shelf.platform(p.id)) wrong.push(`There is no platform "${p.id}".${like(p.id, shelf.platforms().map((x) => x.id))} ${bringsIn()}`);
    for (const a of t.actions ?? []) if (!shelf.get(a.call)) { const near = shelf.near(a.call, { limit: 3 }); wrong.push(`There is no call "${a.call}".${near.length ? ` Nearest: ${near.join(", ")}.` : ""}`); }
  }
  if (wrong.length) throw new Mistake(`Nothing was laid out. ${wrong.join(" ")}`);
  return raw as Thoughts;
}
