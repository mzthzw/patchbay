// One guide from an idea to a running agent. It holds no state of its own: it reads the blueprint, the connections and the
// last test run, and says what is worth deciding next. So a person can begin in the terminal, go on in the browser, leave the
// rest to their coding agent and come back a week later, and always be asked the one question that matters now.
//
// It needs no model. Where a coding agent is at work it may do the thinking: it fills in `Thoughts`, and the guide checks
// them as it checks its own. It never makes up questions of its own kind: what only the customer knows goes in `settings`,
// and the guide asks for it.
import type { Blueprint, Front, Host, Setting, Start } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Carry, Out } from "../exports/types.ts";
import type { Risk } from "../guards/types.ts";
import type { House } from "../options/types.ts";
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
  /** secret: typed on this machine and kept there in a sealed file, never in a chat. `open`: a page to go to first. */
  fields?: { name: string; label: string; secret: boolean; find: string; example?: string }[];
  open?: string;
  /** What the guide would pick, and why. Taken by Enter, or for all that is left by "decide the rest". */
  pick?: { value: unknown; why: string };
  /** What this can be answered from without asking: "the job says Xero", "read from HubSpot". */
  known?: { value: unknown; from: string };
  /** Must be settled before the agent can run; or before it can be written out; or before real accounts; or can wait. */
  before: "try" | "write" | "live" | "never";
  options?: string[];
  /** basic: somebody who knows the work and not the systems can answer it. advanced: in Basic it is settled for them, with its reason. */
  level: "basic" | "advanced";
  /** For Basic, where the words above speak of systems. Choices by id. Anything absent is the same. */
  plain?: { ask?: string; why?: string; choices?: Record<string, { label: string; about?: string }> };
  /** Only somebody who runs the platform can do it, so Basic writes the request out for them. */
  administrator?: true;
}
export interface Choice { id: string; label: string; about?: string; logo?: string; leads?: string }

/**
 * Kept in the blueprint as `guide`, under two sorts of name. The id of a question, once it is settled: what the answer was is
 * in the blueprint itself. And the name of every part, once it is put in: "platforms.xero", "tools.list_invoices",
 * "rules.ask.send", "starts.schedule" (see parts.ts), so that nobody has to guess later who wanted it and why. Whatever a
 * coding agent or the guide put in by itself is shown to a person, to keep or to leave out.
 */
export interface Settled {
  /** known: it follows from the person's own words, a file they brought or a platform they connected. agent: a coding agent. */
  by: "person" | "guide" | "known" | "agent";
  why?: string;
  /** Only where the answer has no place of its own: "no, it needs no documents". */
  value?: unknown;
  /** Parts: when it was put in, and when a person looked at it and kept it. */
  since?: string; kept?: string;
}

/** What the guide looks at. Only the blueprint is needed; the rest makes it say more. */
export interface Seen {
  blueprint: Blueprint;
  problems?: Problem[];
  connections?: Connection[];
  /** The last run of its tests. */
  tests?: { name: string; passed: boolean; says?: string }[];
  /** Where it was written out to. */
  written?: string;
  /** What the company has said for all its agents: the values and those that are fixed. Merged from options/*.yaml. */
  house?: House;
  /** Platforms the company uses or is signed in to. They answer "which one?" without asking. */
  uses?: string[];
  /** Bases, rule books and other agents in this repo. */
  there?: { bases?: { name: string; title?: string }[]; books?: string[]; agents?: string[] };
  /** Risks as src/guards works them out, worst first. */
  risks?: Risk[];
  /** Each risk can be tried on the practice platforms here. Absent: that is not offered. */
  attacks?: true;
  /** Places it can be written out for, and what each would leave behind. */
  outs?: { out: Out; carries?: Carry[] }[];
  /** This machine's time zone. */
  zone?: string;
}

export interface Where {
  agent: string;
  steps: { step: StepId; state: "done" | "now" | "later" | "not needed"; left: number }[];
  next?: Ask;
  /** Asked together with `next`, since they belong together. Three at most. */
  also: Ask[];
  settled: { ask: Ask; /** Basic: settled by the guide, and not written down yet. */ usual?: true; value: unknown; by: Settled["by"]; /** In a few plain words: "Reminders wait for your yes". */ did: string; why?: string }[];
  /** What the agent can already do, tried and true. */
  works: string[];
  /** Rough effort left, in questions. */
  left: number;
  /** Basic: how many questions were left to the guide, listed in `settled` with their reasons. */
  forYou?: number;
  /** What is wrong that no question would put right. */
  problems: Problem[];
}

/** One thing in a plan. `id` is what it is taken off by: "platforms.xero", "rules.over-500". */
export interface Item {
  id: string; says: string; why: string; sure: "said" | "likely" | "guess";
  /** The lines it was taken from, where it came from a file: "Refund policy, 4.2". `why` says so in words too. */
  from?: { file: string; at: string; words: string }[];
}

/** The guide's answer to a first sentence: everything it can lay out before asking anything. */
export interface Plan {
  title: string; job: string;
  /** Word for word. */
  asked: string;
  /** What amounts are in: the company's own currency, or the one that was named. */
  currency?: string;
  /** How it should work, as told to the model. */
  instructions: string;
  starts: (Item & { start: Start })[];
  /** There where nothing could be laid out: what has to be said before an agent is made of it. */
  missing?: { id: "where" | "who" | "when"; ask: string; like: string }[];
  /** Kinds of system that a word in passing points to. Too little to lay anything on, so each is asked about first. `likely`: at most three. */
  which: (Item & { kind: string; name: string; likely: { platform: string; name: string }[] })[];
  platforms: (Item & { platform: string; name: string; /** Not in the catalogue, and what would bring it in. */ missing?: string; /** In the catalogue, and its calls have to be fetched first. It is asked about, and not put in until then. */ fetch?: true })[];
  actions: (Item & { call: string; platform: string; effect: Effect; /** Others that may be meant. */ or?: string[] })[];
  knowledge: (Item & { base: string })[];
  rules: (Item & { /** Merge patch on the blueprint. Absent: told to the model as a sentence, `says`. */ set?: Record<string, unknown>; /** An amount from which somebody says yes. Put on every tool that has an amount. */ over?: { amount: number; currency: string; who?: string } })[];
  /** Steps of work that lasts longer than one answer. `step`: taken from the words of the wish, to be laid as it stands. */
  flow?: (Item & { /** How long it waits each time it follows something up, and whether somebody sends the first one themselves. */ waits?: { for: string[]; sent: boolean }; step?: { is: "do" | "ask" | "wait" | "again"; words: string; who?: string; long?: string } })[];
  /** Agents it would be split into, and why. */
  team?: Item[];
  fronts: (Item & { front: Front })[];
  host?: Item & { host: Host };
  /** What only the customer knows. Each is asked for when it matters. */
  settings: Record<string, Setting>;
  /** Kept from files the person brought, and carried into the agent as it stands: tests, rules, words. */
  kept?: (Item & { patch: Record<string, unknown> })[];
  /** Parts of the wish that no start, action, rule or step came from, in the person's words. They are told to the model as they stand, and nothing else is done about them. */
  unplaced: { words: string; why: string }[];
  /** Things in the sentence that cannot be done, or not in the way it says, and what can. */
  cannot: { what: string; why: string; instead?: string; page?: string; /** The words that led to it. */ from?: string }[];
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
export interface Done {
  ask: string; value: unknown; patch: Record<string, unknown>; did: string; why?: string;
  /** A command that finishes it, for the face to run: "pull shopify". */
  run?: { command: string; says: string; /** It comes first: run it, then give the same answer again. */ again?: true; /** The tries at making it do wrong, which a face may show one by one. */ attack?: true };
}
/** Several answers as one change, so that one undo takes back all of it. */
export interface Changed { done: Done[]; patch: Record<string, unknown>; blueprint: Blueprint }

/** Where somebody is while they type to the guide: the page, the agent's part picked out on it, and the question on the screen. */
export interface Here { step?: StepId; /** A part by name (parts.ts), a question's id, or a setting's. */ at?: string; ask?: string; level?: "basic" | "advanced" }
/**
 * What the guide makes of something typed to it, with no model: an answer, changes and the next question. `understood`:
 * whether all of it was acted on. Where it was not, `says` tells what was left.
 */
export interface Reply {
  says: string; done: Done[]; next?: Ask; understood: boolean;
  /** All of `done` as one change. */
  patch?: Record<string, unknown>;
  /** The last change is to be taken back. */
  undo?: true;
  /** A page to bring up, for what only a person does there: signing in, a yes, real accounts, removing. `at` a part, or a setting as "options.answers.round". */
  open?: { step: StepId; at?: string };
  /** What was typed holds a secret. It is not kept, sent on or shown again; the field for it opens instead. */
  secret?: true;
}
