// What an agent's path has to know beside its blueprint: the calls it names, its rule books, its team and what is wrong with it.
import { agentsIn, openAgent, type Agent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { knownFrom, type Known } from "../path/index.ts";
import { openBook } from "../rules/file.ts";
import type { Problem } from "./api.ts";

export function knownFor(root: string, a: Agent, shelf: Shelf, problems?: Problem[]): Known {
  const b = a.sheet.blueprint, books = (b.rules?.books ?? []).flatMap((n) => { const f = openBook(root, n); return f?.book ? [f.book] : []; }), here = agentsIn(root);
  const agents = Object.fromEntries((b.team?.members ?? []).flatMap((m) => (here.includes(m.agent) ? [[m.agent, openAgent(root, m.agent).sheet.blueprint]] : [])));
  return knownFrom(b, shelf, { revision: a.sheet.revision, books, agents, ...(problems ? { problems } : {}) } as Parameters<typeof knownFrom>[2]);
}
