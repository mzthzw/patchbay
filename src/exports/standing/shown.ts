// What a model that is not ours is given: the words it goes by and its tools, as the engine itself makes them.
import type { Person } from "../../runtime/ports.ts";
import { kit } from "../../runtime/kit.ts";
import type { ToolShape } from "../../runtime/model.ts";
import { systemOf } from "../../runtime/prompt.ts";
import { settle } from "../../runtime/settle.ts";
import { memoryStore } from "../../runtime/stores.ts";
import type { World } from "../../runtime/world.ts";
import type { Whole } from "../types.ts";

/** Tools that are on for anybody at all. The program beside it holds each to the people it is for. */
const ANYBODY = { id: "", name: "", groups: { includes: () => true } } as unknown as Person;

export function shownOf(whole: Whole): { /** The part a person wrote, which the target holds. */ head: string; /** The rest: how it works, its rules, what is off. */ rest: string; tools: ToolShape[] } {
  const b = whole.blueprint, all = Object.values(whole.calls), no = () => { throw new Error("nothing is called while it is written out"); };
  const w = settle({
    blueprint: b, version: "", on: "live", store: memoryStore(), settings: {}, model: { name: "none", turn: no }, logins: { get: no, secrets: () => [] }, line: no, ...(whole.told ? { told: whole.told } : {}), ...(whole.fixed ? { house: whole.fixed } : {}),
    calls: { get: (id: string) => whole.calls[id], platform: (id: string) => whole.platforms[id], facts: (id: string) => whole.facts[id], calls: (p: string) => all.filter((o) => o.id.startsWith(`${p}.`)) }, ...(b.team ? { team: async () => undefined } : {}),
  } as unknown as World, whole.books.length ? { books: whole.books } : {});
  const tools = kit(w, ANYBODY), system = systemOf(w, tools), head = `You are ${b.title}. ${b.job}\n\n${b.instructions.trim()}`;
  return { head, rest: system.startsWith(head) ? system.slice(head.length).trim() : system, tools };
}
