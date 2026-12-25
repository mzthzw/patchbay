// From files a person brings to an agent: what the page and the server say to each other, beyond a reading itself.
import type { Blueprint } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Plan } from "../guide/types.ts";
import type { AgentFull } from "./api.ts";

// The shapes of a reading are in src/learn/types.ts, and its addresses in src/learn/routes.ts:
// GET    /api/readings                        Row[]
// POST   /api/readings { title?, asked? }     Reading and its revision, with nothing in it yet
// PUT    /api/readings/:name/files/<path>     the bytes of one file; answers Source. Reading begins by itself.
// GET    /api/readings/:name                  Reading and its revision
// GET    /api/readings/:name/sources/:id      Opened
// PATCH  /api/readings/:name                  Decide, with If-Match; answers { found, sources, open, revision }, or 409 { clash }
// POST   /api/readings/:name/try              OnCase
// POST   /api/readings/:name/agent            { agent: AgentFull, plan: Plan }: an agent begun from what was kept

/** POST /api/heard { say }: what a sentence already says, with the words it was heard in. No model needed. */
export interface Heard { id: string; kind: "platform" | "action" | "when" | "who"; says: string; /** From and to, counted in characters. Several where it is said more than once. */ at: [number, number][]; platform?: string; effect?: Effect; sure: "said" | "likely" | "guess" }
/** POST /api/new/automation { name, text }: what an automation is, before anything is made of it. */
export interface Brought { id: string; from: string; name: string; steps: number; platforms: string[]; patch: Partial<Blueprint>; left: string[] }
export interface Begun { agent: AgentFull; plan: Plan }
