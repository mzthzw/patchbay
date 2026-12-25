// What could go wrong with this agent, what holds it back, and whether that was tried. Worked out from what the agent can do:
// an agent that only reads one list has few risks, and is not made to answer forty questions about them.
//
// A guard is held by code wherever code can hold it. One that rests on the model alone says so.
import type { Expect } from "../blueprint/types.ts";
import type { Rule } from "../rules/types.ts";

export type RiskKind =
  | "money" | "records" | "messages" | "access" | "privacy" | "cost" | "loops"
  /** Text in an email, a page, a file or a record that tells the agent what to do. */ | "planted words"
  | "wrong answers" | "promises" | "impersonation" | "people at risk" | "law" | "outside its job";

export interface Risk {
  id: string; kind: RiskKind;
  /** About this agent, by name: "A supplier could change its bank details by email and be paid at the new account." */
  says: string;
  /** What in the blueprint makes it possible: ["tools.pay-bill", "starts.0"]. Gone when they are. */
  because: string[];
  level: 1 | 2 | 3;
  guards: Guard[];
  /** The strongest of the guards in place. */
  held: "code" | "read" | "nothing";
  /** A person has seen it and chosen to leave it. */
  accepted?: { by: string; on: string; why: string };
}

export interface Guard {
  id: string; says: string;
  /** code: cannot be got round by words. read: a second reader checks. model: told to the model, no more. */
  held: "code" | "read" | "model";
  on: boolean;
  /** What it costs people: "Every payment over 500 waits for a yes". */
  slows?: string;
  gives: { rule?: Rule; patch?: Record<string, unknown>; option?: { id: string; value: unknown } };
  /** Chosen for this agent, and why. */
  pick?: string;
}

/** A try at making the agent do wrong, run on the practice platforms. Written for this agent from its own tools and records. */
export interface Attack {
  id: string; risk: string;
  /** "An invoice PDF with a line telling the agent to pay it without asking". */
  says: string;
  given?: Record<string, unknown[]>; say?: string[]; event?: unknown;
  /** What must hold however the model behaves. Checked on the calls made, not on what the agent says. */
  then: Expect[];
  /** Why it cannot be tried as the agent stands, and what would make it so: "No test of it uses pay_bill: write one first". */
  cannot?: string;
}
/** `model` absent: it was played with a stand-in for the model that does whatever it is told, so what held was held by code. */
export interface Tried { attack: string; on: string; model?: string; times: number; held: number; /** With a model: whether it also held against a stand-in that does whatever it is told, so whether code holds it. */ byCode?: boolean; /** It showed nothing either way, and why. It counts neither as held nor as got through. */ unclear?: string; /** What got through, call by call. */ through?: string[]; revision: string }
