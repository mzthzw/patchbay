// Puts the rule books to work in a world that has everything else, because they need to read platforms through it.
import { openKeeper } from "../rules/judge.ts";
import type { Model } from "../blueprint/types.ts";
import type { RuleBook } from "../rules/types.ts";
import { reader } from "./doing.ts";
import type { ModelPort } from "./model.ts";
import type { KnowledgeKeeper, Think } from "./ports.ts";
import type { World } from "./world.ts";

/** What a test cannot show by passing: rules that nobody read, and lists that rules went by. */
export interface Proved { /** Rules that are only a sentence, which a script cannot judge. */ unread: Set<string>; /** Calls that rules read, and whether anything ever came back. */ read: Map<string, boolean> }

export function settle(w: World, how: { books?: RuleBook[]; model?: ModelPort; lead?: string[]; proved?: Proved; knows?(w: World): KnowledgeKeeper } = {}): World {
  if (how.knows) w.knowledge = how.knows(w);
  if (!how.books?.length) return w;
  const real = how.model && how.model.name !== "script" ? how.model : undefined;
  const think = real && thinkWith(real, w.blueprint.model);
  const base = reader(w), p = how.proved, read: typeof base = p ? async (...a) => { const v = await base(...a); p.read.set(a[0], !!p.read.get(a[0]) || some(v)); return v; } : base;
  w.rules = openKeeper(how.books, { store: w.store, read, ...(think ? { think } : { reader: async (ask) => ask.rules.map((r) => { p?.unread.add(r.id); return { rule: r.id, found: "kept" as const, why: "Played from a script, so nobody read it" }; }) }), ...(how.lead ? { lead: how.lead } : {}) }) as unknown as NonNullable<World["rules"]>;
  w.groups = { ...Object.fromEntries(how.books.flatMap((b) => Object.entries(b.groups ?? {}).filter(([, g]) => g.people?.length).map(([n, g]) => [n, g.people!]))), ...w.groups };
  return w;
}

/** Fields back from a model, with nothing else in its view. */
export const thinkWith = (port: ModelPort, model: Pick<Model, "id" | "effort">): Think => async ({ system, say, gives }) => {
  const a = await port.turn({ system, tools: [], messages: [{ role: "user", content: [{ type: "text", text: say }] }], model, key: "think", gives }, () => {});
  if (a.stop === "refusal") throw new Error("the model declined");
  return JSON.parse(a.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join(""));
};
/** Whether an answer has anything in it: a row, where it is a list or holds one. */
function some(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  if (!v || typeof v !== "object") return v !== undefined && v !== null && v !== "";
  const lists = Object.values(v).filter(Array.isArray);
  return lists.length ? lists.some((l) => l.length) : Object.keys(v).length > 0;
}
