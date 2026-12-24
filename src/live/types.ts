// What an agent needs once people use it: somebody to hand over to, somebody who hears when it is not well, a careful way
// to change it, and a way to get better from what it could not do. All of it goes with the agent when it is written out.

import type { Expect, Test } from "../blueprint/types.ts";
import type { Changed, RunRow } from "../server/api.ts";

// ---- Handing over to a person

/** In the blueprint as `handover`. Absent: it says it cannot help and to whom the person can turn, if that is known. */
export interface Handover {
  /** The first that fits. */
  to: { when?: string /* rule language, over what is known of the conversation */; who: string /* a group, or "person.manager" */; where: Place; hours?: string }[];
  /** What makes it hand over. "asked" cannot be taken out: whoever asks for a person gets one. */
  on: ("asked" | "rule" | "unsure" | "upset" | "failed twice" | "topic" | "amount" | "no right to it")[];
  topics?: string[];
  /** Nobody took it after this many minutes: tell the next, tell the person asking, or take a message. */
  after?: { minutes: number; then: "next" | "say so" | "take a message" }[];
  /** While a person has it, the agent is silent, or writes answers for them to send. */
  meanwhile: "silent" | "draft";
}
export type Place =
  | { front: string; channel: string }
  /** A ticket in a platform: opened by a tool of the agent, answered there. */
  | { platform: string; tool: string }
  | { bench: true };
/** What the person taking over sees: enough never to ask anything again. */
export interface Handed {
  id: string; agent: string; run: string; at: string;
  who: string; about: string;
  because: { kind: Handover["on"][number]; says: string; rule?: string };
  /** Asked for, tried, done, still open. Done and tried come from the run's record, not from the model. */
  wants: string; done: Changed[]; tried: string[]; open: string[];
  said: { by: "person" | "agent" | "colleague"; at: string; text: string }[];
  state: "waiting" | "taken" | "given back" | "closed";
  taken?: { by: string; at: string };
  /** Written by the colleague on giving it back, and read by the agent before it goes on. */
  note?: string;
}

// ---- Hearing about it

/** In the blueprint as `watch`. It runs beside the agent, wherever that is, and needs nothing of Patchbay's. */
export interface Watch {
  tell: { who: string; where: Place };
  about: {
    failed?: boolean;
    /** Ended well and did nothing, more often than it usually does. */
    empty?: boolean;
    /** Should have started and did not. Told by something other than what should have started it. */
    missed?: boolean;
    /** Asked somebody and was never answered, in minutes. */
    unanswered?: number;
    /** A sign-in ends within this many days. */
    signin?: number;
    /** A platform answers in another shape than its description. */
    shape?: boolean;
    /** What it said does not agree with what it did: a figure or an "I have sent it" with no call behind it. */
    said?: boolean;
  };
  /** One message for many of the same. */
  quiet?: { from: string; to: string };
}
/** In the blueprint as `spend`. At a limit it stops before the next model call, says so to whoever is there, and `watch` tells. */
export interface Spend { run?: number; day?: number; person?: number; in: "tokens" | "USD" | "EUR" | "GBP"; at?: number /* tell at this share, 0.8 */ }

// ---- Changing it

export interface Release {
  agent: string; from: string; to: string;
  /** Who has the new one: a share of people (a person stays with one), or named groups. */
  first: { share: number } | { groups: string[] };
  since: string;
  /** Both sides counted from the runs' records. `enough`: whether there are enough runs to tell them apart. */
  sides: { version: string; runs: number; done: number; empty: number; failed: number; handed: number; no: number /* yeses refused */; tokens: number; ms: number }[];
  enough: { is: boolean; says: string };
  /** Goes back by itself when one of these is met. */
  back?: { failed?: number; handed?: number };
}

/** Tests are run several times, since the same words can give another answer. */
export interface Tried {
  test: string; version: string; model?: string; at: string;
  runs: number; passed: number;
  /** new: it passed on the version before. shaky: passes sometimes. stale: it names a call, field or rule that is gone. */
  state: "passed" | "failed" | "new" | "shaky" | "stale";
  unmet: { then: Expect; got: string; run: string }[];
}
/** A mended test is never quiet: what failed, what was changed, that it passes now, and that nothing else fails. */
export interface Mend { test: string; before: Tried; patch: unknown; says: string[]; after: Tried; others: { passed: number; newly: string[] } }

/** A person who is played. They have an aim and do not know the agent's rules. Every platform can be made to fail too. */
export interface Played {
  id: string; name: string;
  /** "Wants a refund for a parcel that came broken. Has the order number but reads it out wrong the first time." */
  aim: string;
  manner: ("in a hurry" | "says little" | "says too much" | "angry" | "changes their mind" | "unsure" | "pushes" | "other language" | "somebody else's record")[];
  knows: Record<string, string>;
  stops: { turns: number; when?: string };
  weather?: { platform: string; does: "is slow" | "is down" | "says no" | "answers twice" | "leaves out fields" | "limits" ; from?: number }[];
}

// ---- Getting better

/** What it could not do, grouped: by code where the reason is known, by a model where only the words are. */
export interface Lack {
  id: string; agent: string;
  kind: "not in the knowledge" | "knowledge disagrees" | "handed over" | "corrected" | "said no to" | "no tool for it" | "rule in the way" | "gave up";
  says: string;
  runs: string[]; people: number; since: string; week: number;
  /** What a colleague did or wrote instead, where one took over. */
  instead?: string;
  /** Tried on the tests and on these very runs before it is shown. Nothing changes until a person says so. */
  offer?: { says: string; patch?: unknown; page?: { base: string; title: string; text: string }; tried: { these: { fixed: number; of: number }; tests: { passed: number; newly: string[] } } };
}

/** What stands in a blueprint that nobody asked for: from no sentence, file or answer of the person's. Each is kept or left out. */
export interface Added { at: string; says: string; by: "guide" | "coding agent" | "usual value"; why?: string; since: string; kept?: { by: string; at: string } }

/** A run made into a test, personal details replaced on this machine. */
export type FromRun = (run: RunRow, should: Expect[]) => { test: Test; replaced: { was: string; kind: string }[] };
