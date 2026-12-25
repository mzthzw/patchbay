// The whole way through an agent, from what sets it going to where it ends, worked out by code from the blueprint. Nobody
// draws it and it cannot go out of date. Its tests and tries are laid over it, so that what it can do and what has been tried are one picture.
// Nothing in this folder reaches for node, the catalogue or a page, so a server, a terminal and a browser all use the same.

import type { Blueprint } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { RuleBook } from "../rules/types.ts";

export interface Path {
  agent: string; title: string; revision: string;
  stations: Station[];
  lines: Line[];
  /** The handful a person would name when asked what it does, in order: for the faceplate. Every platform that is used is at one of them, as far as they go round. */
  short: string[];
  /** One for each start: the most usual way to the end. As its tests go, else as the blueprint has it. */
  usual: Usual[];
  /** What the blueprint does not deal with: a way out that ends badly, a rule nothing it does ever meets. */
  loose: Loose[];
  /** What stops it and has no step in the picture to stand at, in words: a file that cannot be read, a step with nothing in it. */
  astray?: string[];
}
export interface Usual { start: string; stations: string[]; from: "tests" | "blueprint" }
export interface Loose { line?: string; station: string; at: string; says: string; level: "stop" | "note"; fixes?: { label: string; patch: unknown }[] }

export type Kind =
  | "start"      // a message, a timetable, an event
  | "look up"    // a knowledge base, or what it remembers
  | "read" | "write" | "send" | "money"   // a call, by its effect; a tool, by its strongest
  | "think"      // the model reads, compares, writes
  | "choose"     // code picks a way: a rule, a table, an `if`
  | "work out"   // code of the agent's own
  | "ask"        // a person says yes or fills something in
  | "wait"       // for a time, a reply, an event
  | "each" | "together"
  | "flow"       // work with a run of its own
  | "agent"      // another agent does this part
  | "hand over" | "answer" | "end";

export interface Station {
  id: string;
  kind: Kind;
  title: string;
  /** More about it, in a sentence: when a tool is used, what is asked, what is thought about. */
  says?: string;
  /** Where it stands in the blueprint, to open and change it: "tools.find_order.steps.order", "flows.late.steps.ask". */
  at: string;
  /** The agent whose blueprint `at` is in, where that is not this one. */
  agent?: string;
  /** fixed: code runs it, always here. free: the model decides whether, when and how often. */
  by: "fixed" | "free";
  /** A flow: how it is started, by the model and by itself. */
  begun?: string;
  /** Inside a tool, a loop, a flow or another agent, or one of those a model may choose from: that station's id. Shown when it is opened. */
  in?: string;
  platform?: string; call?: string; effect?: Effect; base?: string; who?: string;
  /** A start: what kind, as the blueprint has it. */
  on?: string;
  /** Front ends people are met in here. */
  fronts?: string[];
  /** Calls made on the way for its sake: to find who says yes, or a fact a rule needs. */
  finds?: { call: string; platform: string; for: string }[];
  /** What comes in and what goes out, by name, with the station each came from. */
  takes: { name: string; from?: string }[]; gives: string[];
  /** Rules, guards, access settings and limits that hold here, and what each does. */
  holds: Hold[];
  /** Where the model chooses: what has to come first, and why. The rest may come in any order. */
  after?: After[];
  /** An end that leaves something undone or nobody told. */
  bad?: true;
  /** Something is missing or wrong here, from the checker. */
  wrong?: string[];
}
export interface Hold {
  id: string;
  /** As the company wrote it. */
  says: string;
  /** Few enough words to stand on a line: "over 5,000 GBP". */
  short: string;
  /** When it holds, as its condition reads. */
  when?: string;
  does: "stops" | "asks" | "limits" | "checks" | "sets" | "hides" | "lets" | "tells";
  open: string;
}
export interface After { station: string; /** "needs the invoice", "PAY-02 wants the supplier read first". */ says: string; /** value: it can also be told by the person. rule, yes: held to by code. */ kind: "value" | "rule" | "yes" }

export interface Line {
  id: string; from: string; to: string;
  /** usual: nothing went wrong. The others are ways a run really can go, and none is left out. */
  kind: "usual" | "else" | "no" | "late" | "failed" | "empty" | "back" | "refused" | "handed";
  /** In words: "over 10,000 USD", "no order found", "nobody answered in 2 days". */
  when?: string;
  /** The same as the blueprint has it, to be worked out or changed: "input.amount > 500". */
  if?: string;
  /** The model picks it. Absent: code does. */
  free?: true;
}

/** What else is known when a path is made. Plain JSON, so a page can make it again at once after a change. All of it may be missing. */
export interface Known {
  revision?: string;
  calls?: Record<string, KnownCall>;
  /** Names people know them by. */
  platforms?: Record<string, string>; /** A platform's own sentence for each of its events: { shopify: { "orders/fulfilled": "An order is fulfilled" } }. */ events?: Record<string, Record<string, string>>; fronts?: Record<string, string>;
  books?: RuleBook[];
  bases?: Record<string, string>;
  /** Blueprints of the agents in its team. */
  agents?: Record<string, Blueprint>;
  /** From the checker. */
  problems?: { at: string; level: "stop" | "note"; says: string }[];
}
export interface KnownCall { title: string; effect: Effect; record?: string; /** Reads that find what it needs: { "path.InvoiceID": "xero.accounting.invoices.list" }. */ finds?: Record<string, string> }

/** Tests and tries made here laid over the path: where time went and where it failed. An agent at work is never seen here. */
export interface Taken {
  /** Records laid over it: tests that were run, and cases somebody typed in. */
  tries: number; since: string;
  stations: Record<string, { tries: number; ms: { middle: number; slow: number }; failed: number; tokens?: number }>;
  lines: Record<string, number>;
  /** Ways no test has gone. Each can be made into one: see `testFor`. */
  never: string[];
}

/** One case as it moved: a test, or a case typed in and tried here. */
export interface Play {
  /** The record of it, once it has been tried. */
  run?: string; test?: string;
  /** Read off the test, not yet run: what it says should happen. */
  planned?: true;
  /** The version it ran on, where that is not this one. */
  version?: string;
  says: string;
  beats: Beat[];
  /** Steps of its record that are not in the agent as it is now. */
  lost: number;
}
export interface Beat {
  station: string;
  /** The lines from the beat before, in order. More than one where nothing was recorded in between. */
  lines: string[];
  at: number; ms: number;
  state: "done" | "asking" | "refused" | "failed" | "passed over" | "running";
  says?: string;
  takes?: unknown; gives?: unknown;
  /** Where each value came from: { amount: "tools.find_bill" }. */
  from?: Record<string, string>;
  /** Set from outside for a "what if". */
  made?: string;
  /** The step of the record it is. */
  step?: string;
}
/** What if: the same case with one thing different. Tried on the practice platforms, never on an account. */
export type WhatIf =
  | { station: string; answer: "yes" | "no" | "nobody" }
  | { platform: string; does: "is down" | "is slow" | "finds nothing" | "says no" }
  | { value: string; is: unknown };

/** Two versions laid over each other. */
export interface PathChange { was: string; is: string; added: string[]; gone: string[]; moved: string[]; changed: { station: string; says: string }[] }
