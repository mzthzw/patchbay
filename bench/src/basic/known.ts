// The agent as the basic pages read it: its sentences, what is left for Advanced, and what was settled without asking.
import { useEffect, useMemo } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { coinsOf } from "../../../src/basic/coins.ts";
import { PAGES, pageOf, type PageId } from "../../../src/basic/pages.ts";
import { rest } from "../../../src/basic/rest.ts";
import { tell } from "../../../src/basic/sentences.ts";
import type { Known, Sentence } from "../../../src/basic/types.ts";
import type { Ask } from "../../../src/guide/types.ts";
import { homeOf, telling, useCalls } from "../data/calls.ts";
import { data, platform } from "../data/state.ts";
import type { RuleBook } from "../../../src/rules/types.ts";
import { learn, paths } from "../path/data.ts";

export interface Said { b: Blueprint; k: Known; all: Sentence[]; more: ReturnType<typeof rest>; /** Some of its calls are still being fetched. */ busy: boolean }
/** Null until the agent is read. */
export function useSaid(): Said | null {
  const b = data.use((s) => s.agent?.blueprint), marks = data.use((s) => s.platforms), agents = data.use((s) => s.agents), ids = useMemo(() => telling(b), [b]), call = useCalls(b, ids), got = ids.map((i) => call(i) === undefined ? "" : call(i) ? "1" : "0").join("");
  return useMemo(() => {
    if (!b) return null; const of = new Map(ids.map((i) => [homeOf(b, i), call(i)]));
    const k: Known = { call: (id) => { const c = of.get(id); return c ? { id: c.id, title: c.title, record: c.record, effect: c.effect } : undefined; }, coins: (id, sent, use) => { const c = of.get(id); return c ? coinsOf(c, sent, use) : {}; }, platform: (id) => platform(id)?.name, agent: (n) => agents?.find((a) => a.name === n)?.title };
    return { b, k, all: tell(b, k), /* Its name is changed at the top of the job. */ more: rest(b, k).filter((r) => r.id !== "title"), busy: ids.some((i) => call(i) === undefined) || !marks };
  }, [b, got, marks, agents]);
}
const NONE: RuleBook[] = [];
/** The company's rule books it is held to; they come with its path. */
export function useBooks(name: string): RuleBook[] { const revision = data.use((s) => s.agent?.revision ?? ""), any = data.use((s) => !!s.agent?.blueprint.rules.books?.length); useEffect(() => { if (any && revision) void learn(name, revision); }, [name, any, revision]); return paths.use((s) => s.of[name]?.known.books) ?? NONE; }
export const onPage = (said: Said, page: PageId) => said.all.filter((s) => pageOf(s) === page);
export const pageName = (id: PageId) => PAGES.find((p) => p.id === id)!.name;
/** A question in the words of somebody who does not know the systems. */
export const plainly = (a: Ask): Ask => ({ ...a, ask: a.plain?.ask ?? a.ask, why: a.plain?.why ?? a.why, ...(a.choices ? { choices: a.choices.map((c) => { const p = a.plain?.choices?.[c.id]; return p ? { ...c, label: p.label, about: p.about ?? "" } : c; }) } : {}) });
