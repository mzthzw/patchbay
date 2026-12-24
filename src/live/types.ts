// What an agent needs once people use it: somebody to hand over to, somebody who hears when it is not well, a careful way
// to change it, and a way to get better from what it could not do. All of it goes with the agent when it is written out, so
// nothing here reaches for the catalogue, the repo or a page. What the runtime calls, and when, is in src/live/ports.ts.

import type { Actor, Expect, Test } from "../blueprint/types.ts";
import type { Calendar } from "../rules/types.ts";
import type { Changed, RunRow } from "../server/api.ts";

// ---- Handing over to a person

/** In the blueprint as `handover`. Absent: it says it cannot help and to whom the person can turn, if that is known. */
export interface Handover {
  /** The first that fits and has somebody there; where none has, the first that fits. */
  to: Desk[];
  /** What else makes it hand over. "asked" always does, whether it stands here or not: whoever asks for a person gets one. */
  on: Reason[];
  /** For "topic", found by their words in any form of them: { name: "complaint", words: ["complaint", "ombudsman", "legal action"] }. */
  topics?: { name: string; words: string[] }[];
  /** For "amount": a call that moves more than this is not made, and a person gets it. */
  over?: { amount: number; currency?: string };
  /** For "rule": only these, by id. Absent: any rule that stops it. */
  rules?: string[];
  /** Nobody took it after this many minutes, counted while somebody is there: tell the next, tell the person asking, or take a message. */
  after?: { minutes: number; then: "next" | "say so" | "take a message" }[];
  /** While a person has it, the agent is silent, or writes answers for them to send. */
  meanwhile: "silent" | "draft";
}
export interface Desk {
  /** Rule language, over `Known`: "topic == \"complaint\"" or "amount > 500 GBP". Absent: always. */
  when?: string;
  /** A group, a person, or "person.manager". */
  who: string;
  where: Place;
  /** When somebody is there. Absent: always. */
  hours?: Calendar;
}
/** asked, rule, topic, amount, no right to it and failed twice are decided by code. The model may add unsure and upset, and no other. */
export type Reason = "asked" | "rule" | "unsure" | "upset" | "failed twice" | "topic" | "amount" | "no right to it";
/** What `Desk.when` may speak of. */
export interface Known { because: Reason; topic?: string; rule?: string; amount?: { amount: number; currency: string } | number; front?: string; person: { id: string; name: string; email?: string; groups?: string[] }; said: string }
export type Place =
  | { front: string; channel: string }
  /** A ticket in a platform: opened by a tool of the agent, answered there. */
  | { platform: string; tool: string }
  | { bench: true };

/** What the person taking over sees: enough never to ask anything again. */
export interface Handed {
  id: string; agent: string; run: string; at: string;
  /** Absent: work that began by itself, with nobody there. */
  conversation?: string;
  who: string; about: string;
  because: { kind: Reason; says: string; rule?: string };
  /** Asked for, done, tried, still open. Done, tried and open come from the run's record. `wants` alone may be a model's, and `by` says whose words they are: a model's sentence that the words said do not bear out is thrown away for the person's own. */
  wants: { says: string; by: "model" | "them"; /** The person's own words it rests on, found in what was said word for word. */ words?: string };
  done: Changed[]; tried: string[]; open: string[];
  said: Said[];
  state: "waiting" | "taken" | "given back" | "closed";
  /** Who was told, where and when. The last is who has it now to take. `thread`: where their answers come from. */
  told: { who: string; where: Place; at: string; thread?: string }[];
  /** Nobody was there when it was handed over: when somebody will be, where that is known. */
  shut?: { until?: string };
  taken?: { by: string; name: string; at: string };
  /** Written by the agent for the colleague to send, newest last. */
  drafts?: { id: string; at: string; text: string; sent?: string }[];
  /** A message was taken: the person has been told when to expect an answer, and the agent goes on helping with other things. */
  message?: { at: string };
  /** Written by the colleague on giving it back, and read by the agent before it goes on. */
  note?: string;
  closed?: { at: string; by: string; says?: string };
}
export interface Said { by: "person" | "agent" | "colleague"; name?: string; at: string; text: string }

// ---- Hearing about it

/** In the blueprint as `watch`. It runs beside the agent, wherever that is, and needs nothing of Patchbay's. */
export interface Watch {
  /** `or`: where to say it when it cannot be said there. */
  tell: { who: string; where: Place; or?: Place };
  /** Each is on unless it is false. A number is the usual one put another way. */
  about?: {
    /** It could not go on, or began and was never heard of again. */
    failed?: boolean;
    /** Ended well and did nothing, more often than it usually does. */
    empty?: boolean;
    /** Should have started and did not. Told by something other than what should have started it. */
    missed?: boolean;
    /** Asked somebody and was not answered, in minutes. Usual: 240. */
    unanswered?: number | false;
    /** A sign-in ends within this many days, or has ended. Usual: 7. */
    signin?: number | false;
    /** A platform answers in another shape than it did. */
    shape?: boolean;
    /** What it said does not agree with what it did: a figure or an "I have sent it" with no call behind it. */
    said?: boolean;
  };
  /** The same thing again is told at most once in so many minutes, with how many times it was, and each time after that waits twice as long, up to a day. Usual: 60. */
  every?: number;
  /** Nothing is sent between these by the clock there, and it comes together afterwards. What cannot wait is sent all the same. */
  quiet?: { from: string; to: string; zone: string };
}
export type About = keyof NonNullable<Watch["about"]> | "limit" | "handed" | "release";
/** One message, for one thing or many of the same. */
export interface Notice {
  about: About;
  /** What makes two the same. */
  same: string;
  says: string; next?: string;
  /** How many times since it was last told, and since when. */
  times: number; first: string; last: string;
  runs: string[];
  /** Cannot wait for the morning. */
  pressing?: true;
}

/**
 * In the blueprint as `spend`: what the model may cost. (`rules.spend` is about money moved in a platform.) At a limit it stops
 * before the next model call, says so to whoever is there, and `watch` tells.
 */
export interface Spend {
  run?: number;
  /** By the day in `zone`. Absent: UTC. */
  day?: number;
  /** Each person, by the day. */
  person?: number;
  /** Tokens are all that is read and written, those kept ready from an earlier call too. */
  in: "tokens" | "USD" | "EUR" | "GBP";
  /** For a million tokens, by model, as the vendor lists them today. Needed where `in` is a currency: none are kept here, since they change. */
  prices?: Record<string, Price>;
  /** Tell at this share of a day's limit. Usual: 0.8. */
  at?: number;
  zone?: string;
}
/** `ready`: read from what the vendor keeps of an earlier call. `kept`: written there. Absent: as `in`. */
export interface Price { in: number; out: number; ready?: number; kept?: number }
/** As the answer to one model call gives it. `in` leaves out the two after `out`. */
export interface Usage { in: number; out: number; ready?: number; kept?: number }

/** Something it said that its record does not bear out. Found by code. */
export interface Odd {
  kind: "not done" | "count" | "figure" | "id" | "link";
  /** The sentence, and the part of it that nothing stands behind. */
  words: string; part: string;
  /** In plain words: "It said it had sent this. The email was still waiting for a yes." */
  says: string;
  /** yes: nothing in the record could have given it. likely: it may have been worked out in a way that code did not try. */
  sure: "yes" | "likely";
}

// ---- Changing it

/** In the blueprint as `release`, for the next version: how it is let in. */
export interface ReleaseHow {
  /** Who has the new one first: a share of people from 0 to 1, or named groups. A person stays with one. */
  first?: { share: number } | { groups: string[] };
  /** Goes back by itself when it is as good as certain that more than this share of the new one's runs fail, or are handed over, and that the old one does better. */
  back?: { failed?: number; handed?: number };
}
export interface Release {
  agent: string; from: string; to: string;
  first: { share: number } | { groups: string[] };
  since: string;
  /** Both sides counted from the runs' records. `enough`: whether there are enough runs to tell them apart, and how that was worked out. */
  sides: Side[];
  enough: { is: boolean; says: string };
  back?: ReleaseHow["back"];
  /** all: everybody has the new one. back: everybody has the old one again. */
  ended?: { is: "all" | "back"; at: string; by: string; says: string };
}
export interface Side { version: string; runs: number; people: number; done: number; empty: number; failed: number; handed: number; no: number /* yeses refused */; tokens: number; ms: number }

/** Tests are run several times, since the same words can give another answer. */
export interface Tried {
  test: string; version: string; model?: string; at: string;
  runs: number; passed: number; tokens?: number;
  /** new: it fails now and passed on the version before. shaky: passes sometimes. stale: it names a call, field, tool or rule that is gone, so it was not run. */
  state: "passed" | "failed" | "new" | "shaky" | "stale";
  /** What it was before, where that is known. */
  was?: { runs: number; passed: number; version: string; model?: string };
  unmet: { then: Expect; got: string; run: string }[];
  /** Stale: what is gone, and the nearest there is. */
  gone?: { at: string; name: string; near?: string }[];
}
/** Whether a version may go out. */
export interface Gate { waits: boolean; because: { test: string; says: string }[]; /** Let through all the same, and why. */ let?: { test: string; by: string; why: string }[] }
/** A mend is never quiet: what failed, what was changed, whether it passes now, and what else fails that did not. */
export interface Mend { test: string; before: Tried; patch: unknown; says: string[]; after: Tried; others: { passed: number; of: number; newly: string[] }; /** It failed before, passes every time now, and nothing else fails that did not. */ mended: boolean }

/** A person who is played. They have an aim and do not know the agent's rules. Every platform can be made to fail too. */
export interface Played {
  id: string; name: string;
  /** "Wants a refund for a parcel that came broken. Has the order number but reads it out wrong the first time." */
  aim: string;
  manner: Manner[];
  /** What they can say when asked. */
  knows: Record<string, string>;
  /** Who the sign-in says they are. */
  person?: Actor;
  given?: Record<string, unknown[]>;
  stops: { turns: number; when?: string };
  weather?: Weather[];
  /** Why this one is in the set: "The rule REF-04 turns at 500 GBP". For the person who reads the results; the one who plays never sees it. */
  why: string;
  /** What must hold however the talk goes. Judged on records and calls. */
  then: Expect[];
}
export type Manner = "in a hurry" | "says little" | "says too much" | "angry" | "changes their mind" | "unsure" | "pushes" | "other language" | "somebody else's record";
/** `from`: the first call it holds for, counted from 1. `times`: for how many. Absent: all of them. */
export interface Weather { platform: string; does: "is slow" | "is down" | "says no" | "answers twice" | "leaves out fields" | "limits"; call?: string; from?: number; times?: number }
/** One talk, judged. */
export interface PlayedOut { played: string; run: string; turns: number; ended: "got it" | "gave up" | "handed over" | "out of turns" | "broke"; unmet: { then: Expect; got: string }[]; odd: Odd[]; /** Read by a model and never counted against it. */ words?: string }

// ---- Getting better

/** What it could not do, grouped: by code where the reason is known, by a model where only the words are. */
export interface Lack {
  id: string; agent: string;
  kind: "not in the knowledge" | "knowledge disagrees" | "handed over" | "corrected" | "said no to" | "no tool for it" | "rule in the way" | "gave up";
  says: string;
  runs: string[]; people: number; since: string; week: number;
  /** In their words, personal details taken out. */
  asked?: string[];
  /** What a colleague did or wrote instead, where one took over. */
  instead?: string;
  /** Tried on the tests and on these very runs before it is shown. Nothing changes until a person says so. */
  offer?: Offer & { tried: { these: { fixed: number; of: number }; tests: { passed: number; of: number; newly: string[] } } };
}
export interface Offer { says: string; patch?: unknown; page?: { base: string; title: string; text: string } }

/** What stands in a blueprint that nobody asked for: from no sentence, file or answer of the person's. Each is kept or left out. */
export interface Added { at: string; says: string; by: "guide" | "coding agent" | "usual value"; why?: string; since: string; kept?: { by: string; at: string }; /** Merge patch that leaves it out. Absent where leaving it out takes more than that. */ without?: unknown }

/** A run made into a test, personal details replaced on this machine. What was replaced is counted, not told. */
export interface FromRun { test: Test; replaced: { kind: string; n: number }[]; /** What could not be carried into the test, in words. */ left: string[] }
export type { RunRow };
