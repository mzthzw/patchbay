// What an agent takes with it once people use it: somebody to hand over to, and somebody who hears when it cannot go on.
// Both are held by code in src/runtime (handover.ts, telling.ts), so they work in what is written out as they do here.
import type { Calendar } from "../rules/types.ts";
import type { Changed } from "../runtime/run.ts";

// ---- Handing over to a person

/** In the blueprint as `handover`. Absent: whoever asks for a person is told that there is none to pass them to. */
export interface Handover {
  /** The first that fits and has somebody there; where none has, the first that fits. */
  to: Desk[];
  /** What else makes it hand over. "asked" always does, whether it stands here or not: whoever asks for a person gets one. */
  on?: Reason[];
  /** For "topic", found by their words: { name: "complaint", words: ["complaint", "ombudsman", "legal action"] }. */
  topics?: { name: string; words: string[] }[];
  /** For "amount": a call that moves more than this is not made, and a person gets it. */
  over?: { amount: number; currency?: string };
  /** For "rule": only these, by id. Absent: any rule that stops it. */
  rules?: string[];
  /** Nobody took it after this many minutes, counted while somebody is there: tell the next, tell the person asking, or take a message. */
  after?: { minutes: number; then: "next" | "say so" | "take a message" }[];
  /** While a person has it, the agent is silent, or writes answers for them to send. Absent: silent. Only where they can answer in the conversation: after a ticket was opened, it goes on. */
  meanwhile?: "silent" | "draft";
}
export interface Desk {
  /** Over `Known`: "topic == \"complaint\"" or "amount > 500". Absent: always. */
  when?: string;
  /** A group, a person, or "person.manager". */
  who: string;
  where: Place;
  /** When somebody is there. Absent: always. */
  hours?: Calendar;
}
/** The model may say unsure and upset, and that somebody asked. All the others are found by code, and so is asked where the words are plain. */
export type Reason = "asked" | "rule" | "unsure" | "upset" | "failed twice" | "topic" | "amount" | "no right to it";
/** What `Desk.when` may speak of. */
export interface Known { because: Reason; topic?: string; rule?: string; amount?: number; currency?: string; front?: string; person: { id?: string; name?: string; email?: string; groups?: string[] }; said: string }
/**
 * Where a message goes, by code and without the model.
 *   front   a channel of one of its front ends, or an address
 *   tool    one of its tools, run by code: it opens a ticket, or calls somebody out. `with` fills its input, from the message:
 *           { title: "{title}", text: "{text}", key: "{id}" }. Absent: inputs called title, text, who and the like are filled by name.
 *           always: true lets it go without a yes, also on a real account: nobody is there to give one. Where it goes is then
 *           written out here or in the tool, never taken from what somebody said, and only its text is the message. A rule
 *           book and what the company has fixed still hold it. Absent: it waits for a yes like any other write.
 *   bench   nowhere: it waits on the agent's own page and in its record, and nobody is told
 */
export type Place =
  | { front: string; channel: string }
  | { tool: string; platform?: string; with?: Record<string, unknown>; always?: boolean }
  | { bench: true };

/** What the person taking over sees: enough never to ask anything again. */
export interface Handed {
  id: string; agent: string; title: string; run: string; at: string;
  /** Absent: work that began by itself, with nobody there. */
  conversation?: string;
  /** Who it is about, and who has it now to take. */
  person?: string; who: string;
  because: { kind: Reason; says: string; rule?: string; topic?: string };
  /** What they asked for, in their own words. `agent`: what the model wrote about it, marked as its words. */
  wants: string; agentSays?: string;
  /** From the record of its runs, never from the model. */
  done: Pick<Changed, "what" | "platform" | "at">[]; tried: string[]; open: string[];
  said: Said[];
  state: "waiting" | "taken" | "given back" | "closed";
  /** Who was told, where and when. `failed`: it could not be said there. */
  told: { who: string; where: Place; at: string; thread?: string; failed?: string }[];
  /** They can write in the conversation from where they are, so the agent keeps out of it. */
  live?: true;
  /** Nobody was there when it was handed over. `until`: when somebody will be. */
  shut?: { until?: string };
  /** The next moment something is due while nobody takes it, and which line of `after` that is. */
  next?: { at: string; line: number };
  taken?: { by: string; at: string };
  /** Written by the agent for the colleague to send, newest last. */
  drafts?: { at: string; text: string }[];
  /** A message was taken: the agent goes on helping with other things. */
  message?: true;
  /** Written by the colleague on giving it back, and read by the agent before it goes on. */
  note?: string;
  closed?: { at: string; by: string; says?: string };
}
export interface Said { by: "person" | "agent" | "colleague"; name?: string; at: string; text: string; /** Written once a person had it. */ since?: true }

// ---- Hearing about it

/** In the blueprint as `watch`. Somebody is told by code, without the model, and in time. */
export interface Watch {
  /** `or`: where to say it when it cannot be said there. */
  tell: { who: string; where: Place; or?: Place };
  /** Each is on unless it is false. */
  about?: {
    /** A run could not go on, the model gave no answer, or a run began and was never heard of again. */
    failed?: boolean;
    /** A platform did not answer or was not working, though the run may have gone on. */
    down?: boolean;
    /** It is not known whether a write was done. */
    unsure?: boolean;
    /** One of its limits was reached. */
    limit?: boolean;
    /** A sign-in ended, or was never made, and nobody was there to sign in. */
    signin?: boolean;
    /** A start, a clock or a reminder came due while nothing was running. */
    missed?: boolean;
    /** Runs that begin by themselves end well and do nothing, five in a row, where they usually do something. */
    empty?: boolean;
    /** Somebody was asked, or handed something, and has not answered after so many minutes. Usual: 240. */
    unanswered?: number | false;
  };
  /** The same thing again is told at most once in so many minutes, with how many times it was, and each time after that waits twice as long, up to a day. Usual: 60. */
  every?: number;
  /** Nothing is sent between these by the clock there, and it comes together afterwards. What cannot wait is sent all the same: a run that failed, a write nobody knows about, a limit. */
  quiet?: { from: string; to: string; zone: string };
  /** Where the host writes when the agent itself is not running, since the agent cannot: an email address. Written into what is made for a host that has an alarm of its own. */
  alarm?: string;
}
export type About = keyof NonNullable<Watch["about"]>;
/** One message, for one thing or many of the same. */
export interface Notice {
  id: string; agent: string; about: About;
  /** What makes two the same. */
  same: string;
  says: string; next?: string;
  /** How many times since it was last told, and since when. */
  times: number; first: string; last: string;
  runs: string[];
  /** When it may next be told, and how long the wait after that is, in minutes. */
  due: string; wait: number;
  /** Where it was said last. Absent: not yet, or it could not be: `failed`. */
  told?: { who: string; where: Place; at: string; thread?: string }; failed?: string;
}

// ---- What the model may cost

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

// ---- What nobody asked for

/** What stands in a blueprint that nobody asked for: from no sentence, file or answer of the person's. Each is kept or left out. */
export interface Added { at: string; says: string; by: "guide" | "coding agent" | "usual value"; why?: string; since: string; kept?: { by: string; at: string }; /** Merge patch that leaves it out. Absent where leaving it out takes more than that. */ without?: unknown }
