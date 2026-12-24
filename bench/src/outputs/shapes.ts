// What the outputs screen is given. The shapes of an output itself are in src/exports/types.ts.
import type { Carry, Login, Out, OutId, Written } from "../../../src/exports/types.ts";
import type { Logo, OutPlan } from "../../../src/server/api.ts";
export type { Carry, Login, Logo, Out, OutId, OutPlan, Written };
export type How = Carry["how"];
export type FileText = Written["files"][number];
export interface Stamp { at: string; /** The version of the agent it was written from. */ revision: string; path: string }
/** GET /api/agents/:name/outs : everywhere it can go. `carries`: how many of its parts go which way. */
export type OutRow = Out & { logo: Logo; carries: Record<How, number>; written?: Stamp; /** Why the agent cannot be written there as it stands. The counts are then nothing. */ cannot?: string };
/** GET …/outs/:out/written, and what POST …/outs/:out answers. `before`: what stood there until then. */
export type Kept = Written & Stamp & { /** Its own settings when it was written, where somebody chose. */ options?: Record<string, unknown>; before?: { at: string; revision: string; files: FileText[]; carries: Carry[] } };
/** POST …/outs/:out/save { to, over? }. 409 with `clash` where files are there already. */
export interface Saved { path: string; files: number }
