// What a running agent asks of the parts it may have: rule books, knowledge bases and flows. Each part's index.ts gives
// one `open…` function of the type below. An agent without that part runs without it. All of it is copied into the
// project that is written out, so nothing here may reach for the catalogue or the repo.
import type { Field, Step } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Flow, Run } from "../flows/types.ts";
import type { BaseUse, Piece } from "../knowledge/types.ts";
import type { RuleBook, Ruling, Who } from "../rules/types.ts";

export interface Person { id: string; name: string; email?: string; groups?: string[] }

/** Where anything is kept between calls. `set` with `if` writes only when the version is still that one, and says whether it did. */
export interface Store {
  get(key: string): Promise<{ value: unknown; version: string } | undefined>;
  set(key: string, value: unknown, options?: { if?: string | null; /** Seconds. */ keep?: number }): Promise<string | undefined>;
  delete(key: string): Promise<void>;
  /** Keys that start so, in order. */
  list(prefix: string): Promise<string[]>;
}
/**
 * One read of a platform, signed in as the agent is, or as the person where the platform is connected so. Refuses anything
 * that is not a read. Throws `Unread` when the platform says no or nothing answers.
 */
export type Read = (call: string, given: Record<string, unknown>, as?: Person, options?: ReadOptions) => Promise<unknown>;
/** `pages`: follow the call's paging up to that many, and give `Listed`. `file`: the bytes as they came, as `Bytes`. */
export interface ReadOptions { pages?: number; file?: true }
/** `more`: there was another page and it was not read, so what is not here may still exist. */
export interface Listed { list: unknown[]; more?: true }
export interface Bytes { name?: string; type?: string; data: Uint8Array }
/** `status` is the platform's own, or 0 where nothing answered. 403 and 404 mean not for this person; the rest mean try later. */
export class Unread extends Error { override name = "Unread"; status: number; constructor(says: string, status: number) { super(says); this.status = status; } }
/** Asks a model for some fields back, with nothing else in its view. */
export type Think = (ask: { system: string; say: string; gives: Record<string, Field> }) => Promise<Record<string, unknown>>;

// ---- src/rules/index.ts: export const openRules: OpenRules

/** One moment a rule may watch. */
export interface Moment {
  on: { call: string; platform: string; record: string; effect: Effect } | { tool: string } | { answer: string } | { start: true };
  /** What the call or tool is about to be given. For an answer: { text }. */
  fields: Record<string, unknown>;
  agent: string; conversation: string; person: Person; today: string;
  /** Every call made so far in this conversation or run, oldest first. */
  before: { call: string; given: Record<string, unknown>; got: unknown; at: string }[];
}
export interface Verdict {
  go: "yes" | "ask" | "stop";
  /** Stop: what the model is told, and may pass on. */
  tell?: string;
  /** Ask: everyone who must say yes, in order. */
  ask?: { rule: string; says: string; who: Who; within?: string; late?: unknown }[];
  /** Fields to put in place of what was given. */
  set?: Record<string, unknown>;
  /** Fields the model and the log must not see in the answer to this. */
  hide?: string[];
  /** Said to the model with the result. */
  say?: string[];
  rulings: Ruling[];
}
export interface RuleKeeper {
  /** What the model is told of the rules, the same on every turn so it can be cached. */
  prompt: string;
  /** Before a tool, a call, or an answer is sent. Never throws: a rule that cannot be worked out stops, with the reason. */
  judge(moment: Moment): Promise<Verdict>;
  /** After it was done, so limits count what happened and not what was tried. */
  done(moment: Moment, got: unknown): Promise<void>;
}
export type OpenRules = (books: RuleBook[], uses: { store: Store; read: Read; think?: Think }) => RuleKeeper;

// ---- src/knowledge/index.ts: export const openKnowledge: OpenKnowledge

export type Known = "yes" | "partly" | "no";
export interface KnowledgeKeeper {
  /** Which bases there are and when to look in each. */
  prompt: string;
  /** Put among the agent's tools as it is. It has no field for who is asking. */
  tool: { name: "look_up"; use: string; input: Record<string, Field> };
  /** Runs that tool. `text` is what the model is given, marked as something to read and not to obey. `person` comes from the sign-in, never from the model. */
  look(input: Record<string, unknown>, person: Person): Promise<{ text: string; pieces: Piece[]; found: Known }>;
  /** Only what this person may read. `says`: nothing was found, or a warning that goes with it. */
  ask(ask: { ask: string; base?: string | string[]; give?: number; person: Person }): Promise<{ pieces: Piece[]; found: Known; says?: string }>;
  /** Brings bases up to date where it is time to. Called by the host's timer. */
  tick(now: Date): Promise<void>;
}
/** `folder`: holds <base>/ as `kb build` left it. */
export type OpenKnowledge = (uses: BaseUse[], from: { folder: string; store: Store; read: Read }) => Promise<KnowledgeKeeper>;

// ---- src/flows/index.ts: export const openFlows: OpenFlows

export interface FlowKeeper {
  /** Starts a run, or joins the one that is going for the same `one`. */
  start(flow: string, input: Record<string, unknown>, by: { person?: Person; start: string }): Promise<Run>;
  /** Goes on with every run whose time has come. Called by the host's timer; two at once must be safe. */
  tick(now: Date): Promise<void>;
  /** An event a run may be waiting for. */
  event(platform: string, event: string, body: unknown): Promise<void>;
  /** A person answered what a step asked. */
  answer(run: string, step: string, given: { person: Person; yes?: boolean; form?: Record<string, unknown> }): Promise<Run>;
  runs(options?: { flow?: string; state?: Run["state"] }): Promise<Run[]>;
  stop(run: string, why: string): Promise<Run>;
}
export type OpenFlows = (flows: Flow[], uses: {
  store: Store;
  now(): Date;
  /** Runs calls as a tool would, rules and approvals included. The key makes a second try the same request, not a second one. */
  do(steps: Step[], scope: Record<string, unknown>, key: string): Promise<Record<string, unknown>>;
  think(ask: { say: string; agent?: string; tools?: string[]; bases?: string[]; gives: Record<string, Field>; key: string }): Promise<Record<string, unknown>>;
  /** Asks a person and returns at once. Their answer comes to `answer`. */
  ask(ask: { run: string; step: string; say: string; who: Who; form?: Record<string, Field>; again: number }): Promise<{ who: string }>;
  tell(run: Run): void | Promise<void>;
}) => FlowKeeper;
