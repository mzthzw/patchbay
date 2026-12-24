// One guide from an idea to a running agent. It holds no state of its own: it reads the blueprint, the connections and the
// last test run, and says what is worth deciding next. So a person can begin in the terminal, go on in the browser, leave the
// rest to their coding agent and come back a week later, and always be asked the one question that matters now.
import type { StepId } from "../server/api.ts";

export interface Ask {
  /** For good, so an answer is never asked for twice: "job", "xero.connect", "rules.money". */
  id: string;
  step: StepId;
  /** As a colleague would ask it. */
  ask: string;
  /** What depends on the answer. */
  why: string;
  kind: "words" | "one" | "many" | "yes/no" | "table" | "file" | "secret" | "wait";
  /** Best first, each with what it leads to. */
  choices?: { id: string; label: string; about?: string; logo?: string; leads?: string }[];
  /** What the guide would pick, and why. Taken by Enter, or for all that is left by "decide the rest". */
  pick?: { value: unknown; why: string };
  /** What this can be answered from without asking: "the job says Xero", "read from HubSpot". */
  known?: { value: unknown; from: string };
  /** Must be settled before the agent can run; or before it can be written out; or can wait. */
  before: "try" | "write" | "live" | "never";
  options?: string[];
}

export interface Where { agent: string; steps: { step: StepId; state: "done" | "now" | "later" | "not needed"; left: number }[]; next?: Ask; also: Ask[]; /** What the agent can already do, tried and true. */ works: string[]; /** Rough effort left, in questions. */ left: number }

/** The guide's answer to a first sentence: everything it can lay out before asking anything. */
export interface Plan {
  title: string; job: string;
  starts: string[]; platforms: { id: string; why: string; sure: "said" | "likely" | "guess" }[];
  actions: { call: string; why: string }[]; knowledge: string[]; rules: string[]; flow?: string[]; team?: string[]; fronts: string[];
  /** Things in the sentence that cannot be done, or not in the way it says, and what can. */
  cannot: { what: string; why: string; instead?: string }[];
  asks: Ask[];
}
