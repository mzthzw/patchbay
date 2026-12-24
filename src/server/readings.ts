// From files a person brings to an agent: what the page and the server say to each other, beyond src/learn/types.ts.
import type { Blueprint } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Reading, Source } from "../learn/types.ts";
import type { Plan } from "../guide/types.ts";
import type { AgentFull } from "./api.ts";

// GET    /api/readings                        ReadingRow[]
// POST   /api/readings { title?, asked? }     ReadingFull, with nothing in it yet
// PUT    /api/readings/:name/files/<path>     the bytes of one file; answers SourceSeen. Reading begins by itself.
// GET    /api/readings/:name                  ReadingFull
// GET    /api/readings/:name/sources/:id      Opened
// PATCH  /api/readings/:name                  Decide, answers { found, sources, open } as they now stand
// POST   /api/readings/:name/try              Decided
// POST   /api/readings/:name/agent            { agent: AgentFull, plan: Plan }: an agent begun from what was kept
export type Who = "staff" | "customer" | "machine" | "unknown";

/** A source set out line by line. A Passage is found in it by `at` first, then by its words. What was taken out of the text stands as [card], [email], [name 2]. */
export interface Opened { source: string; lines: Line[] }
export interface Line {
  /** As in Passage.at: "4.2", "12:41", "row 88". Empty where nothing is ever quoted from it. */
  at: string;
  kind: "title" | "heading" | "text" | "item" | "cells" | "turn";
  words: string; page?: number; level?: number;
  /** Turns: who spoke, and the name the file gives them. */ who?: Who; label?: string;
  cells?: string[];
}
/** Told with the source itself, so forty calls can be drawn without opening one: who spoke, at what time, how many words. */
export type Strip = [who: Who, at: string, words: number][];
export type SourceSeen = Source & { strip?: Strip };

/** Still to be asked. `id` is for good. */
export interface Open { id: string; says: string; why: string; choices?: string[]; answer?: string }
export type ReadingFull = Omit<Reading, "sources" | "open"> & { title: string; /** What the person wrote, if anything. */ asked?: string; state: "waiting" | "running" | "done" | "failed"; sources: SourceSeen[]; open: Open[] };
export interface ReadingRow { name: string; title: string; begun: string; state: ReadingFull["state"]; sources: number; found: number; undecided: number; agent?: string }

/** A null takes a decision back. `choice` is the place in `ask.choices`. */
export interface Decide { found?: Record<string, { is: "kept" | "changed" | "left out"; says?: string; choice?: number; why?: string } | null>; sources?: Record<string, { kind?: Source["kind"]; held?: boolean; speakers?: Source["speakers"] }>; open?: Record<string, string | null>; title?: string }
/** One rule tried on one case, { found, case }. `is` is null where the case does not say enough. */
export interface Decided { is: "applies" | "not" | null; saw: Record<string, unknown>; /** What the rule would have done, and what was done. */ would: string; did: string; same: boolean | null }

/** POST /api/heard { say }: what a sentence already says, with the words it was heard in. No model needed. */
export interface Heard { id: string; kind: "platform" | "action" | "when" | "who"; says: string; /** From and to, counted in characters. Several where it is said more than once. */ at: [number, number][]; platform?: string; effect?: Effect; sure: "said" | "likely" | "guess" }
/** POST /api/new/automation { name, text }: what an automation is, before anything is made of it. */
export interface Brought { id: string; from: string; name: string; steps: number; platforms: string[]; patch: Partial<Blueprint>; left: string[] }
export interface Begun { agent: AgentFull; plan: Plan }
