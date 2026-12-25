// Whether the guards of a blueprint hold anything as written. A guard that names a call the agent does not make, or a value
// nobody can work out, looks like one and holds nothing.
import type { Blueprint } from "../blueprint/types.ts";
import type { Operation } from "../catalogue/types.ts";
import { matches } from "../runtime/rules.ts";
import { evaluate, paths } from "../runtime/values.ts";

type Say = (path: (string | number)[], level: "stop" | "note", says: string) => void;
const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
export interface Around { /** Every call it makes by a tool or a flow. */ calls: Iterable<Operation>; resolve(id: string): Operation | undefined; reached(op: Operation): boolean }

export function guardProblems(b: Blueprint, around: Around, say: Say): void {
  const g = b.guards;
  if (!isObject(g)) return;
  const calls = [...around.calls], named = (id: string, op: Operation) => matches(id, op.id) || (!!op.alias && id.endsWith(`.${op.alias}`)) || rowsOf(b.platforms).some((p) => p.alias && p.id === op.id.split(".")[0] && matches(id, `${p.alias}${op.id.slice(p.id!.length)}`));
  for (const [i, o] of rowsOf(g.own).entries()) {
    const at = ["guards", "own", i];
    if (typeof o.call === "string") {
      const one = o.call.includes("*") ? undefined : around.resolve(o.call), hits = calls.filter((c) => named(o.call, c));
      if (!o.call.includes("*") && !one) say([...at, "call"], "stop", `there is no call "${o.call}"`);
      else if (!hits.length && !(one && around.reached(one)) && !b.reach?.length) say([...at, "call"], "stop", `it makes no call that is "${o.call}", so this holds nothing`);
      const of = one ? [one] : hits, first = typeof o.field === "string" ? o.field.split(".")[0]! : undefined;
      if (first !== undefined && of.length && !of.some((c) => c.params.some((p) => p.name === first) || !c.body?.fields || Object.hasOwn(c.body.fields, first))) say([...at, "field"], "stop", `"${o.call}" sends no "${first}", so it would never be made`);
    }
    if (typeof o.is === "string") try {
      const p = paths(o.is), root = p[0]?.[0];
      if (!p.length) say([...at, "is"], "note", `"${o.is}" is the same for everybody; write person.id or person.email`);
      else if (root !== "person" && root !== "setting") say([...at, "is"], "stop", `"${o.is}" cannot be worked out here; begin with person. or setting.`);
      evaluate(o.is, { person: {}, setting: {} });
    } catch (e) { say([...at, "is"], "stop", (e as Error).message); }
  }
  for (const [i, l] of rowsOf(g.limits).entries()) {
    if (l.calls === undefined && l.writes === undefined) say(["guards", "limits", i], "stop", "it counts nothing; give it `calls` or `writes`");
    if (l.calls === 0) say(["guards", "limits", i, "calls"], "stop", "with 0 it can do nothing at all");
  }
  if (g.twice === "mark" && calls.some((c) => c.effect === "money")) say(["guards", "twice"], "note", "the same money may go out twice and nobody is asked. `ask` tells a person when it went out before");
  if (g.outside === "mark" && calls.some((c) => c.effect !== "read")) say(["guards", "outside"], "note", "what somebody outside wrote may set where a write goes, and no yes is asked for it: the model is only told. `hold` asks a person first");
}
const rowsOf = (v: unknown): Record<string, any>[] => (Array.isArray(v) ? v.filter(isObject) : []);
