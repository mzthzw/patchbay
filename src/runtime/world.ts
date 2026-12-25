// What a running agent stands on. A host, a test and this machine each put it together from their own pieces.
import type { Facts } from "../catalogue/facts.ts";
import type { Effect, Operation, Platform } from "../catalogue/types.ts";
import type { Blueprint } from "../blueprint/types.ts";
import type { Fixed } from "./access.ts";
import type { Handed, Notice } from "../live/types.ts";
import type { Hider } from "./hide.ts";
import type { Logins } from "./logins.ts";
import type { ModelPort } from "./model.ts";
import type { Part } from "./parts.ts";
import type { KnowledgeKeeper, Moment, Person, RuleKeeper, Store, Verdict } from "./ports.ts";
import type { Changed, On, RunRow, RunStep, Waiting } from "./run.ts";
import type { Scope } from "./values.ts";
import type { Transport } from "./wire.ts";

/** Calls an agent can look up: those it uses, and all of a platform it may find its own way round. */
export interface Calls {
  get(id: string): Operation | undefined;
  platform(id: string): Platform | undefined;
  facts(id: string): Facts | undefined;
  calls(platform: string): Omit<Operation, "body" | "result">[];
  /** By words, best first. Absent: plain matching over titles and kinds of record. */
  find?(words: string, options?: { platforms?: string[]; effects?: Effect[]; limit?: number }): { id: string }[];
}
export interface Clock { now(): number; wait(ms: number, signal?: AbortSignal): Promise<void> }
export const realClock: Clock = {
  now: () => Date.now(),
  wait: (ms, signal) => new Promise((done, stop) => { const t = setTimeout(done, ms); signal?.addEventListener("abort", () => { clearTimeout(t); stop(signal.reason); }, { once: true }); }),
};

/** Where something the model reads came from. */
export type Origin = "answer" | "file" | "event" | "web" | "knowledge" | "agent" | "mcp";
/** Words from outside, held apart from what a person or the blueprint says: src/guards/outside.ts. */
export interface Outside {
  prompt: string;
  /** As the model is given it. */
  shown(value: unknown, of: { from: Origin; call?: string }): string;
  /** Before a write or an answer: whether it follows from something outside said. */
  follow(moment: Moment, known: Known): Pick<Verdict, "go"> & Partial<Verdict>;
}
/** said: what people said. event: what set it going. own: the blueprint's settings. set: values the blueprint itself gives. outside: what was read, and from where. */
export interface Known { said: string[]; event?: unknown; own: unknown; set: unknown; /** Amounts sent in pence, by their path, as people write them. */ coins?: Record<string, string>; read: { from: Origin; call?: string; at: string; value: unknown; /** The model read it and code cannot: a scan, a picture, a page the vendor of the model fetched. */ unseen?: true }[] }

/** What goes out while it works, to whichever front end is listening. */
export type Out =
  | { type: "text"; text: string }
  /** The text so far is done, and a tool follows it. */
  | { type: "break" }
  | { type: "part"; part: Part }
  | { type: "waiting"; waiting: Waiting }
  | { type: "run"; run: RunRow; step?: RunStep }
  | { type: "changed"; changed: Changed }
  /** Somebody was told by code, or could not be. */
  | { type: "told"; notice: Notice }
  | { type: "handed"; handed: Handed };
export type Tell = (out: Out) => void;

export interface World {
  blueprint: Blueprint;
  /** Of the blueprint. A conversation goes on with the one it began with. */
  version: string;
  on: On;
  calls: Calls;
  model: ModelPort;
  store: Store;
  logins: Logins;
  /** By the platform's name in the blueprint. */
  line(platform: string): Transport;
  clock?: Clock;
  hider?: Hider;
  rules?: RuleKeeper;
  knowledge?: KnowledgeKeeper;
  outside?: Outside;
  /** Set for all agents of the company. */
  house?: Fixed;
  /** Sentences for the model from the settings: `told` in src/options. */
  told?: string[];
  /** Values of `settings` that were set up, over those in the blueprint. */
  settings?: Record<string, unknown>;
  /** A file beside agent.yaml, for a `code` step. */
  code?(file: string): Promise<(given: Scope) => unknown>;
  /** Another agent it works with, by name: a member of its team, or the one that leads it. */
  team?(name: string): Promise<World | undefined>;
  tell?: Tell;
  /** Says something in a channel of a front end, or to an address, by code. `live`: what is answered there comes back into the conversation it is about. */
  post?(to: { front: string; channel: string }, text: string, more?: { title?: string; thread?: string }): Promise<{ thread?: string; live?: true }>;
  /** On practice only: whoever tries it answers for the one who is not named yet. */
  stand?: Person;
  /** Who is in a group, by email or id, where the rule books say so. A person's sign-in may name groups as well. */
  groups?: Record<string, string[]>;
}
