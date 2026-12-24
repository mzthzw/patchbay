// The whole way through an agent, from what sets it going to where it ends, worked out by code from the blueprint. Nobody
// draws it and it cannot go out of date. Runs are laid over it, so that what it can do and what it did are one picture.

import type { Effect } from "../catalogue/types.ts";

export interface Path {
  agent: string; revision: string;
  stations: Station[];
  lines: Line[];
  /** The handful a person would name when asked what it does, in order: for the faceplate. */
  short: string[];
  /** One for each start: the most usual way to the end. From runs where there are enough, else from the tests, else from the blueprint. */
  usual: { start: string; stations: string[]; from: "runs" | "tests" | "blueprint"; count?: number }[];
}

export interface Station {
  id: string;
  kind:
    | "start"      // a message, a timetable, an event
    | "look up"    // a knowledge base
    | "read" | "write" | "send" | "money"   // a call, by its effect
    | "think"      // the model reads, compares, writes
    | "choose"     // code picks a way: a rule, a table, an `if`
    | "ask"        // a person says yes or fills something in
    | "wait"       // for a time, a reply, an event
    | "each" | "together"
    | "agent"      // another agent does this part
    | "hand over" | "answer" | "end";
  title: string;
  /** Where it stands in the blueprint, to open and change it: "tools.find_order.steps.1", "flows.late.steps.ask". */
  at: string;
  /** fixed: code runs it, always here. free: the model decides whether, when and how often. */
  by: "fixed" | "free";
  /** Inside a tool, a loop, a flow or another agent: that station's id. Shown when it is opened. */
  in?: string;
  platform?: string; call?: string; effect?: Effect; base?: string; front?: string; who?: string;
  /** What comes in and what goes out, by name, with the station each came from. */
  takes: { name: string; from?: string }[]; gives: string[];
  /** Rules, guards, access settings and limits that hold here, and what each does. */
  holds: { id: string; says: string; does: "stops" | "asks" | "limits" | "checks"; open: string }[];
  /** Something is missing or wrong here, from the checker. */
  wrong?: string[];
}

export interface Line {
  id: string; from: string; to: string;
  /** usual: nothing went wrong. The others are ways a run really can go, and none is left out. */
  kind: "usual" | "else" | "no" | "late" | "failed" | "empty" | "back" | "refused";
  /** In words: "over 10,000 USD", "no order found", "nobody answered in 2 days". */
  when?: string;
}

/** Runs laid over the path. */
export interface Taken {
  runs: number; since: string; on: ("practice" | "sandbox" | "live")[];
  stations: Record<string, { runs: number; ms: { middle: number; slow: number }; failed: number; tokens?: number }>;
  lines: Record<string, number>;
  /** Ways no run or test has gone: what has never been tried. */
  never: string[];
}

/** One run as it moved: from a test, a real run, or a case typed in and tried on the practice platforms. */
export interface Play {
  run?: string; test?: string; on: "practice" | "sandbox" | "live";
  says: string;
  beats: { station: string; line?: string; at: number; ms: number; state: "done" | "asking" | "refused" | "failed" | "passed over" | "running"; says?: string; takes?: unknown; gives?: unknown; /** Set from outside for a "what if". */ made?: string }[];
}
/** What if: the same case with one thing different. Tried on the practice platforms, never on an account. */
export type WhatIf =
  | { station: string; answer: "yes" | "no" | "nobody" }
  | { platform: string; does: "is down" | "is slow" | "finds nothing" | "says no" }
  | { value: string; is: unknown };

/** Two versions laid over each other. */
export interface PathChange { was: string; is: string; added: string[]; gone: string[]; moved: string[]; changed: { station: string; says: string }[] }
