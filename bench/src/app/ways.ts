// The ways on from Home: how each part stands, in one true line, and the one thing to do there where there is one.
import type { AgentRow, Library } from "../../../src/server/api.ts";
import type { Connection } from "../../../src/server/connect.ts";
import { many } from "../lib/words.ts";

export interface Way { id: "agents" | "library" | "connections"; name: string; to: string; /** Absent while it is not known. */ says?: string; /** Somebody has to do something. */ loud?: boolean; act?: { says: string; to: string } }
export interface Known { agents: AgentRow[] | null; library: Pick<Library, "platforms" | "jobs"> | null; connections: Connection[] | null; nameOf: (platform: string) => string }

/** Never written out, so there is nothing yet that works without Patchbay. The one worked on last comes first. */
export const unfinished = (all: AgentRow[]): AgentRow[] => all.filter((a) => !a.state.written).toSorted((a, b) => a.changed < b.changed ? 1 : -1);

export function ways({ agents, library, connections, nameOf }: Known): Way[] {
  const made: Way = { id: "agents", name: "Agents", to: "/agents" }, shelf: Way = { id: "library", name: "Library", to: "/library" }, joined: Way = { id: "connections", name: "Connections", to: "/connections" };
  if (agents) { const left = unfinished(agents).length; made.says = agents.length ? `${agents.length} made, ${left ? `${left} not finished` : "all finished"}` : "None made yet"; }
  if (library) shelf.says = `${many(library.platforms, "platform")}, ${many(library.jobs, "job")} to start from`;
  if (connections) {
    // One platform may be signed in to twice, for a person and for work nobody is there for.
    const by = (state: Connection["state"]) => [...new Set(connections.filter((c) => c.state === state).map((c) => c.platform))], on = by("connected").length, off = by("broken"), first = off[0];
    joined.says = first ? `${on ? `${on} signed in, ` : ""}${off.length === 1 ? nameOf(first) : off.length} signed out` : on ? `${on} signed in, used for trying agents` : "None signed in. Agents can be tried without";
    if (first) { joined.loud = true; joined.act = { says: `Sign in to ${nameOf(first)}`, to: `/connections/${encodeURIComponent(first)}` }; }
  }
  return [made, shelf, joined];
}
