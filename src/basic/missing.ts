// What only the person can say, one question at a time. An agent that can do nothing yet is asked what it works in before anything else.
import type { Blueprint } from "../blueprint/types.ts";
import type { Ask, Where } from "../guide/types.ts";

/** Nothing to look in, nothing to do and nothing to answer from: there is nothing to try, and nothing to take away. */
export const idle = (b: Blueprint): boolean => ![b.tools, b.reach, b.flows, b.knowledge, b.team?.members, b.abilities?.screens].some((x) => x?.length);

/** Only its wish is there: what the wish says has not been put in yet. */
export const unlaid = (b: Blueprint): boolean => !!b.job?.trim() && ![b.starts, b.platforms, b.fronts].some((x) => x?.length) && idle(b);

const WORK = (a: Ask) => a.step === "platforms" || a.step === "actions", CAN = (a: Ask) => a.level === "basic" && a.kind !== "secret" && a.kind !== "wait";
export interface Next { ask: Ask; /** Another way out of doing nothing: a system after all, where documents are asked about. */ instead?: Ask }
/** The question that comes next. "None" leaves an agent that can do nothing, so then documents are asked about, and a system again without "none". */
export function nextAsk(b: Blueprint, w: Pick<Where, "next" | "also" | "settled"> | null | undefined): Next | undefined {
  if (!w) return undefined;
  const open = [w.next, ...w.also].filter((a): a is Ask => !!a && CAN(a)), one = (ask: Ask | undefined): Next | undefined => ask && { ask }; if (!idle(b)) return one(open[0]);
  const first = open.find(WORK), docs = open.find((a) => a.id === "knowledge"), again = first ? undefined : back(w.settled.map((s) => s.ask).filter((a) => WORK(a) && CAN(a)));
  return first ? one(first) : docs ? { ask: docs, ...(again ? { instead: again } : {}) } : one(again ?? open[0]);
}
/** One that was answered, to be answered again without "none". */
function back(said: Ask[]): Ask | undefined {
  const choices = (a: Ask) => (a.choices ?? []).filter((c) => c.id !== "none"), a = said.find((x) => x.step === "actions" && choices(x).length) ?? said.find((x) => x.step === "platforms" && choices(x).length) ?? said[0]; if (!a) return undefined;
  const { pick: _, plain, ...rest } = a, why = a.step === "actions" ? "Nothing was chosen, so it can do nothing there yet." : "You said none, so it cannot look anything up yet. Choose one, or write the name of what you use.";
  return { ...rest, why, choices: choices(a), ...(plain ? { plain: { ...plain, why } } : {}) };
}
