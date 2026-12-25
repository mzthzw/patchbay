// The record of what an agent did: every run, each step in it, what it changed outside, and what waits for a yes. Kept by
// the running agent wherever it is, and shown by the page as it stands.
import type { Field, FrontId } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Run } from "../flows/types.ts";
import type { Ruling } from "../rules/types.ts";
import type { May } from "./access.ts";

export type On = "practice" | "sandbox" | "live";
export interface RunRow {
  id: string; agent: string; title: string;
  /** What set it going. */
  start: { on: "message" | "schedule" | "event" | "webhook" | "email" | "file" | "nothing" | "condition" | "agent" | "test"; says: string; front?: FrontId; platform?: string };
  /** Whose rights it had. Absent: an account of its own. */
  person?: string;
  on: On;
  /**
   * done   it ended, and did something: a write, an answer to somebody
   * empty  it ended well and did nothing. `says` gives the reason where one is known: nothing was found, a step was passed over
   * failed it could not go on
   */
  state: "running" | "waiting" | "done" | "empty" | "failed" | "stopped";
  says: string;
  began: string; ended?: string;
  calls: number; writes: number; asked: number;
  /** It was handed over to a person. */
  handed?: string;
  tokens?: { in: number; out: number; cached: number }; model?: string;
  /** The version of the agent it ran on from start to end. */
  version: string;
}
export interface RunFull extends RunRow { steps: RunStep[]; flow?: Run; changed: Changed[] }
export interface RunStep {
  id: string; at: string; ms?: number;
  kind: "person" | "agent" | "think" | "tool" | "call" | "yes" | "rule" | "look up" | "hand over" | "told" | "error";
  /** The step it is part of: a call within a tool. */
  in?: string;
  /** Where in the blueprint it stands, as a problem names it: "tools.chase.steps.tell". A turn of a loop is told by `turn`. */
  step?: string; turn?: number;
  says?: string;
  tool?: string; call?: string; platform?: string; effect?: Effect; title?: string;
  /** Whose sign-in made the call. */
  as?: string;
  state?: "running" | "done" | "asking" | "refused" | "failed" | "passed over";
  /** 0: nothing answered. */
  status?: number;
  send?: unknown; got?: unknown;
  /** Amounts in `send` that the platform counts in pence, by their path, as people write them: { amount: "50 GBP" }. */
  coins?: Record<string, string>;
  /** Names of fields left out of both. */
  hidden?: string[];
  /** Whether it could go ahead, and the setting that said so. */
  may?: Pick<May, "go" | "from" | "says">;
  rulings?: Ruling[];
  asked?: { who: string; answer: "yes" | "no" | "waiting" | "too late"; by?: string; at?: string };
}
/** A start that should have come and did not: a timetable that was passed, or a webhook or event gone quiet against its usual rhythm. */
export interface Missed { agent: string; /** The flow whose start it is, where it is not one of the agent's own. */ flow?: string; start: number; says: string; due: string; last?: string; /** Quiet starts: how often it usually comes, worked out from the last weeks. */ usual?: string; /** Likely reason, where one can be seen: "Nothing was running at 08:00". */ why?: string }

/** One thing done outside, kept for good and apart from the run. */
export interface Changed {
  id: string; run: string; version: string; at: string;
  agent: string; platform: string; on: On;
  effect: Effect; call: string;
  /** "Invoice INV-0042", "Message to #finance". */
  what: string;
  as?: string;
  /** The call that takes it back, where the catalogue has one, ready filled in. Absent: `cannot` says why. */
  undo?: { call: string; with: Record<string, unknown>; says: string };
  cannot?: string;
  undone?: { at: string; by: string };
}

/** The step a conversation thinks for, as its place in the run; undefined for any other conversation. */
export const thoughtOf = (talk = ""): string | undefined => /^[^/]+\/(.+)~\d+$/.exec(talk)?.[1];
/** Something that waits for a yes. */
export interface Waiting {
  kind: "yes";
  id: string; agent: string; title: string;
  run: string; conversation?: string;
  since: string; until?: string;
  /** Who it runs as, and who has to say yes. */
  asker: string; who: string;
  says: string;
  /** Everything it covers. One yes is for all of it, exactly as shown. */
  writes: { call: string; title: string; platform: string; effect: Effect; send: unknown; /** Amounts in it that the platform counts in pence, by their path, as people write them: { amount: "50 GBP" }. */ coins?: Record<string, string>; /** Where a value came from, when it came from outside: { "to": "an email from ama@northwind.example" }. */ from?: Record<string, string> }[];
  /** What asked for it: a setting, a rule, or a value that came from outside. */
  because: { says: string; rule?: string; from?: string }[];
  /** More than yes or no is wanted. */
  form?: Record<string, Field>;
  /** A step of a flow asks. `step`: where in that run. */
  flow?: { id: string; run: string; step: string };
  on: On;
}
