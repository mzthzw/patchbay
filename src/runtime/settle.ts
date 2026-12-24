// Puts the rule books to work in a world that has everything else, because they need to read platforms through it.
import { openKeeper } from "../rules/judge.ts";
import type { Model } from "../blueprint/types.ts";
import type { RuleBook } from "../rules/types.ts";
import { reader } from "./doing.ts";
import type { ModelPort } from "./model.ts";
import type { KnowledgeKeeper, Think } from "./ports.ts";
import type { World } from "./world.ts";

export function settle(w: World, how: { books?: RuleBook[]; model?: ModelPort; lead?: string[]; knows?(w: World): KnowledgeKeeper } = {}): World {
  if (how.knows) w.knowledge = how.knows(w);
  if (!how.books?.length) return w;
  const real = how.model && how.model.name !== "script" ? how.model : undefined;
  const think = real && thinkWith(real, w.blueprint.model);
  w.rules = openKeeper(how.books, { store: w.store, read: reader(w), ...(think ? { think } : { reader: async (ask) => ask.rules.map((r) => ({ rule: r.id, found: "kept" as const, why: "Played from a script, so nobody read it" })) }), ...(how.lead ? { lead: how.lead } : {}) }) as unknown as NonNullable<World["rules"]>;
  w.groups = { ...Object.fromEntries(how.books.flatMap((b) => Object.entries(b.groups ?? {}).filter(([, g]) => g.people?.length).map(([n, g]) => [n, g.people!]))), ...w.groups };
  return w;
}

/** Fields back from a model, with nothing else in its view. */
export const thinkWith = (port: ModelPort, model: Pick<Model, "id" | "effort">): Think => async ({ system, say, gives }) => {
  const a = await port.turn({ system, tools: [], messages: [{ role: "user", content: [{ type: "text", text: say }] }], model, key: "think", gives }, () => {});
  if (a.stop === "refusal") throw new Error("the model declined");
  return JSON.parse(a.content.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join(""));
};
