// What a flow is given to work with, and the ways a call can end that it treats differently.
import type { Field, Step } from "../blueprint/types.ts";
import type { FlowKeeper, OpenFlows, Person } from "../runtime/ports.ts";
import type { Who } from "../rules/types.ts";
import type { Chain } from "./held.ts";
import type { Run } from "./types.ts";

/** It was sent and no answer came: it may have been done. It is looked for before anything is sent again. */
export class Unsure extends Error { override name = "Unsure"; }
/** The platform or a rule said no. Trying again would not help. */
export class Refused extends Error { override name = "Refused"; }
/** `late`: who is asked as well when nobody answers in time. */
export interface Needed { ask: { rule?: string; says: string; who: Who; within?: string; late?: { ask: Who }; not?: string[] }[] }
/** People must say yes first. They are asked, and the call is made again with `yes` in its scope: { rule, by, at } for each. */
export class NeedsYes extends Error implements Needed { override name = "NeedsYes"; ask: Needed["ask"]; constructor(ask: Needed["ask"]) { super("somebody must say yes to it first"); this.ask = ask; } }

/** Thrown by `think`: whoever does it waits for a person first. The run sleeps until `wake`, and asks again with the same key. */
export class Waits extends Error { override name = "Waits"; who: string | undefined; constructor(says: string, who?: string) { super(says); this.who = who; } }
/** Thrown by `do`: nothing is wrong, and it is not the time for it. It is made again then, looked at anew. */
export class NotYet extends Error { override name = "NotYet"; until: number; constructor(says: string, until: number) { super(says); this.until = until; } }
/** An answer that does not count: it was asked of somebody else, or of nobody. */
export class NotAsked extends Error { override name = "NotAsked"; }
/** The form of an answer lacks something, or holds what it may not. */
export class Unfit extends Error { override name = "Unfit"; }
/** The run ended before the answer. */
export class Over extends Error { override name = "Over"; }

type Base = Parameters<OpenFlows>[1];
export interface FlowUses extends Omit<Base, "ask"> {
  /**
   * Given one step at a time, with its key: `<run>/<step>`. The same key is always the same request. Throws Unsure, Refused
   * or NeedsYes; anything else thrown means it was not done and may be tried again.
   */
  do: Base["do"];
  /** Whether a step only reads. Without this every call is taken for one that changes something. */
  effect?(step: Step): string;
  /**
   * After Unsure or a crash: whether it was done. `same`: sending it again now, with the same key, is known for the same
   * request. Nothing back: it cannot be told, and a person is asked. `sent`: when it was sent first.
   */
  look?(step: Step, scope: Record<string, unknown>, key: string, sent: string): Promise<{ done: unknown } | { not: true } | { same: true } | undefined>;
  /** `key` is the same if the same question has to be sent again after a crash. `ids`: emails or ids of all whose answer counts. */
  ask(ask: { run: string; step: string; say: string; who: Who; form?: Record<string, Field>; again: number; key: string; rule?: string; not?: string[]; until?: string }): Promise<{ who: string; ids?: string[] }>;
  /** `who` here and in `ask` and `hear` has the run's values in it already. Whether this person is one of those. Asked when their own email and groups do not settle it. */
  may?(person: Person, who: Who, run: string): Promise<boolean>;
  /** Lets somebody know, with nothing to answer: a run is stuck, time is running out. Without it only `tell` hears. */
  hear?(note: { run: Run; who: Who; say: string; key: string }): Promise<void>;
  /** What the run's calls cost so far, for flows with a limit on it. */
  spent?(run: string): Promise<{ amount: number; currency: string }>;
  setting?: Record<string, unknown>;
}
/** Work done with no signal. `n` counts up by one on each device, so a note that is missing shows. */
export interface Late {
  id: string; device: string; n: number;
  /** When it happened, by the device. */
  at: string;
  person: Person;
  does: { answer: { run: string; step: string; yes?: boolean; form?: Record<string, unknown> } } | { start: { flow: string; input: Record<string, unknown> } };
}
export interface Brought { done: string[]; /** Waiting for one that has not come. */ held: string[]; /** Did not fit what had happened meanwhile. */ clash: { id: string; says: string }[]; /** The next number wanted, where one is missing. */ wants?: number }

export interface FlowsKeeper extends FlowKeeper {
  /** `once`: the same value gives the same run, however often it is sent. */
  start(flow: string, input: Record<string, unknown>, by: { person?: Person; start: string; once?: string }): Promise<Run>;
  get(run: string): Promise<Run | undefined>;
  /** Throws what `answer` would, and changes nothing. */
  takes(run: string, step: string, given: { person: Person; yes?: boolean; form?: Record<string, unknown> }): Promise<void>;
  /** Goes on with one run now: something it waited for elsewhere is there. */
  wake(run: string): Promise<Run>;
  /** A day the work hangs on has moved. What still waits for it moves too; what was already arranged is moved by each step's `moved`. */
  date(run: string, name: string, to: string, by?: Person): Promise<Run>;
  /** Goes on from the step that failed, once a person has put right what stopped it. */
  again(run: string): Promise<Run>;
  /** Moves a run to the flow as it is now. `clash`: why it cannot, and nothing is changed. */
  move(run: string): Promise<{ run: Run } | { clash: string[] }>;
  bring(notes: Late[]): Promise<Brought>;
  held(thing: string): Promise<Chain>;
}
