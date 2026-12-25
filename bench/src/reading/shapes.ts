// What the new agent and reading screens ask of the server, beyond src/learn/types.ts.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import type { Plan } from "../../../src/guide/types.ts";
import type { Decide as Said, LearnEvent, Passage, Reading as Kept, Untaken as Offered } from "../../../src/learn/types.ts";
import type { AgentFull, Logo } from "../../../src/server/api.ts";
export type { Found, LearnEvent, Line, OnCase, Open, Opened, Passage, Source, Strip, Who } from "../../../src/learn/types.ts";
export type { Logo, Plan };

/** As it is read here: with the version a save is made from. */
export type Reading = Omit<Kept, "untaken"> & { revision?: string; untaken?: Untaken[] };
/** Offered by the reader and no finding. One with no id comes from a reading made before it could be decided on. It never stands among the findings, taken in or not. */
export type Untaken = Offered & { id?: string; done?: Passage[]; otherwise?: Passage[]; count?: { kept: number; of: number }; decided?: { by: "person" | "guide"; is: "kept" | "left out" } };
export type Decide = Said & { untaken?: Record<string, { is: "kept" | "left out" } | null> };
/** Somebody decided something: told to every page that has it open. */
export type Decided = Extract<LearnEvent, { type: "decided" }>;
export interface ReadingRow { name: string; title: string; begun: string; state: Reading["state"]; sources: number; found: number; undecided: number; agent?: string }

/** POST /api/heard { say }: what a sentence already says, with the words it was heard in. Ids are the plan's own: "platforms.xero". */
export interface Heard { id: string; kind: "platform" | "action" | "when" | "who"; /** A product by the name it was given: "Outlook", where the platform is Microsoft 365. */ says: string; /** From and to, counted in characters. Several where it is said more than once, or where other things stand between its words. */ at: [number, number][]; /** For something it does: where, when the phrase says so. */ platform?: string; /** The mark of the product named, where it is not the platform's own. */ logo?: Logo; effect?: Effect; sure: "said" | "likely" | "guess" }

/** A job to start from. */
export interface JobRow { id: string; area: string; ask: string; who: string; platforms: string[]; size: string }
/** What an automation is, before anything is made of it. */
export interface Brought { from: string; name: string; steps: number; platforms: string[]; patch: Partial<Blueprint>; left: string[] }
export interface Made { agent: AgentFull; plan: Plan }

// GET    /api/readings                        ReadingRow[]
// POST   /api/readings { title?, asked? }     Reading, with nothing in it yet
// PUT    /api/readings/:name/files/<path>     the bytes of one file; answers its Source. Reading begins by itself.
// GET    /api/readings/:name                  Reading
// GET    /api/readings/:name/sources/:id      Opened
// PATCH  /api/readings/:name                  Decide, with If-Match; answers { found, sources, open, revision } as they now stand. 409 { error, clash } over a newer one
// POST   /api/readings/:name/try              { found, case }, answers OnCase
// POST   /api/readings/:name/agent            Made: an agent begun from what was kept
// GET    /api/library/jobs?q=&area=&limit=    { jobs: JobRow[], areas: { id, n }[], of }. `like=` a whole sentence in place of `q`: only jobs really near it, none if there are none
// GET    /api/library/jobs/<id>              JobRow
// POST   /api/new/automation { name, text }   Brought
export interface Jobs { jobs: JobRow[]; areas: { id: string; n: number }[]; of: number }
export interface Stands { found: Reading["found"]; sources: Reading["sources"]; open: Reading["open"]; untaken?: Untaken[]; revision?: string }
