// One guide from an idea to a running agent. It holds no state of its own: it reads the blueprint, the connections and the
// last test run, and says what is worth deciding next. So a person can begin in the terminal, go on in the browser, leave the
// rest to their coding agent and come back a week later, and always be asked the one question that matters now.
//
// It needs no model. Where a coding agent is at work it may do the thinking: it fills in `Thoughts`, and the guide checks
// them as it checks its own. It never makes up questions of its own kind: what only the customer knows goes in `settings`,
// and the guide asks for it.
import type { Blueprint, Front, Host, Setting, Start } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Problem, StepId } from "../server/api.ts";
import type { Connection } from "../server/connect.ts";

export interface Ask {
  /** For good, so an answer is never asked for twice: "job", "xero.connect", "rules.money". */
  id: string;
  step: StepId;
  /** As a colleague would ask it. */
  ask: string;
  /** What depends on the answer. */
  why: string;
  kind: "words" | "one" | "many" | "yes/no" | "table" | "file" | "secret" | "wait";
  /** Best first, each with what it leads to. `logo`: a platform, front end or host id. */
  choices?: Choice[];
  /** one, many: something not listed may be typed. Says what: "Another platform". */
  other?: string;
  /** words: several lines, and an example of a good answer. */
  long?: boolean; like?: string;
  /** table: its columns. The value is a list of rows. */
  columns?: { name: string; label: string; type: "text" | "number" | "choice"; choices?: string[] }[];
  /** secret: typed on this machine and kept in its keychain, never in a chat. `open`: a page to go to first. */
  fields?: { name: string; label: string; secret: boolean; find: string; example?: string }[];
  open?: string;
  /** What the guide would pick, and why. Taken by Enter, or for all that is left by "decide the rest". */
  pick?: { value: unknown; why: string };
  /** What this can be answered from without asking: "the job says Xero", "read from HubSpot". */
  known?: { value: unknown; from: string };
  /** Must be settled before the agent can run; or before it can be written out; or before real accounts; or can wait. */
  before: "try" | "write" | "live" | "never";
  options?: string[];
}
export interface Choice { id: string; label: string; about?: string; logo?: string; leads?: string }

/** Kept in the blueprint as `guide`, by the id of the question, in the order settled. What the answer was is in the blueprint itself. */
export interface Settled { by: "person" | "guide" | "known"; why?: string; /** Only where the answer has no place of its own: "no, it needs no documents". */ value?: unknown }

/** What the guide looks at. Only the blueprint is needed; the rest makes it say more. */
export interface Seen {
  blueprint: Blueprint;
  problems?: Problem[];
  connections?: Connection[];
  /** The last run of its tests. */
  tests?: { name: string; passed: boolean; says?: string }[];
  /** Where it was written out to. */
  written?: string;
}

export interface Where {
  agent: string;
  steps: { step: StepId; state: "done" | "now" | "later" | "not needed"; left: number }[];
  next?: Ask;
  /** Asked together with `next`, since they belong together. Three at most. */
  also: Ask[];
  settled: { ask: Ask; value: unknown; by: Settled["by"]; /** In a few plain words: "Reminders wait for your yes". */ did: string; why?: string }[];
  /** What the agent can already do, tried and true. */
  works: string[];
  /** Rough effort left, in questions. */
  left: number;
  /** What is wrong that no question would put right. */
  problems: Problem[];
}

/** One thing in a plan. `id` is what it is taken off by: "platforms.xero", "rules.over-500". */
interface Item { id: string; says: string; why: string; sure: "said" | "likely" | "guess" }

/** The guide's answer to a first sentence: everything it can lay out before asking anything. */
export interface Plan {
  title: string; job: string;
  /** Word for word. */
  asked: string;
  /** How it should work, as told to the model. */
  instructions: string;
  starts: (Item & { start: Start })[];
  platforms: (Item & { platform: string; name: string; /** Not in the catalogue, and what would bring it in. */ missing?: string })[];
  actions: (Item & { call: string; platform: string; effect: Effect; /** Others that may be meant. */ or?: string[] })[];
  knowledge: (Item & { base: string })[];
  rules: (Item & { /** What it sets. Absent: told to the model as a sentence. */ set?: unknown })[];
  /** Steps of work that lasts longer than one answer. */
  flow?: Item[];
  /** Agents it would be split into, and why. */
  team?: Item[];
  fronts: (Item & { front: Front })[];
  host?: Item & { host: Host };
  /** What only the customer knows. Each is asked for when it matters. */
  settings: Record<string, Setting>;
  /** Things in the sentence that cannot be done, or not in the way it says, and what can. */
  cannot: { what: string; why: string; instead?: string; page?: string }[];
  /** What it cannot know from the sentence, most telling first. */
  asks: Ask[];
}

/** What a coding agent may fill in, whole or in part. Everything else the guide works out itself. */
export interface Thoughts {
  title?: string;
  /** What it is for, in one sentence a colleague would say. */
  job?: string;
  instructions?: string;
  starts?: Start[];
  platforms?: { id: string; why?: string }[];
  /** Calls by id. One that is not in the catalogue is refused, with the nearest. */
  actions?: { call: string; why?: string }[];
  knowledge?: { base: string; why?: string }[];
  rules?: string[];
  flow?: string[];
  team?: { agent: string; when: string }[];
  fronts?: Front[];
  settings?: Record<string, Setting>;
  cannot?: Plan["cannot"];
  /** Things in the guide's own plan that are wrong, by id. */
  drop?: string[];
}

/** What an answer or a decision does. `patch` is a merge patch on the blueprint, as PATCH takes. */
export interface Done { ask: string; value: unknown; patch: Record<string, unknown>; did: string; why?: string }
