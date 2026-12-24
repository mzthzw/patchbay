// Work that takes more than one answer: steps in order, side by side, waiting days for a reply, passed between agents and
// people. The state of every run is saved after each step, so it goes on after a restart and never does a step twice.
//
// Conditions (`when`, `that`, `until`, `each`, `one`) are in the language of the rule books, over input, steps, person,
// setting, today, now, dates, clocks and, inside a loop, item. One that cannot be worked out stops the run and tells
// `stuck`; it is never taken for a no. Text may hold values in braces: "Pay {input.amount} to {steps.supplier.Name}?"
import type { Field, Start, Step } from "../blueprint/types.ts";
import type { Calendar, Who } from "../rules/types.ts";

export interface Flow {
  id: string; title: string; about: string;
  /** What starts a run. A tool of the same name lets the agent start one in a conversation. */
  starts: FlowStart[];
  input: Record<string, Field>;
  /** One run at a time for each value: "input.invoice". A second start joins the first. */
  one?: string;
  steps: FlowStep[];
  /** The run stops and says so when it passes any of these. */
  most?: { days?: number; calls?: number; spend?: { amount: number; currency: string } };
  /** Who hears when a run cannot go on. */
  stuck: Who;
  /** Which days and hours are worked, and whose clock it goes by. Absent: Monday to Friday, UTC. */
  calendar?: Calendar;
  /** Days the work hangs on, that may move while it is under way: { start: { about: "First day", is: "input.start_date" } }. Read as `dates.start`. */
  dates?: Record<string, { about: string; is: string }>;
  /** Time allowed that is counted only while the clock runs, such as a legal time limit. Read as `clocks.reply.left`, `.due`, `.state`. */
  clocks?: Record<string, Clock>;
}

/** `input`: what the run takes from the event, "= event.data.id". Absent, and the flow needs something: the agent reads the event and starts it. */
export type FlowStart = Start & { input?: Record<string, unknown> };

export interface Clock {
  about: string;
  /** "20 working days", "72 hours", "1 month". */
  lasts: string;
  /** The day or time it counts from, worked out when it is started. Absent: when it is started. */
  from?: string;
  /** Told so long before it runs out. */
  warn?: { before: string[]; who: Who };
  /** What happens when it runs out, wherever the run then is. `tell`: the work goes on. `go`: a step of the flow's own list. */
  out: { go: string } | { stop: string } | { tell: Who };
}

interface Common {
  id: string; title: string;
  /** Passed over unless this holds. */
  when?: string;
  /** The step after it, where that is not the next one: a step in the same list, or "end" for the end of the list. */
  then?: string;
  /** Runs if a later step fails for good, last one first. */
  undo?: Step[];
  /** Runs if one of the flow's `dates` moves after this was done, with the old one as `was.start`: to move what was already arranged. */
  moved?: Step[];
  /** Tried again so many times when it fails in a way that may pass. What was sent with no answer is looked for first. */
  again?: { times: number; wait: string };
}
/** Late with no answer: another step, another person as well, or the end. Absent: it cannot go on. */
export type Late = { go: string } | { ask: Who } | { stop: string };
export type FlowStep = Common & (
  | { do: Step[] }
  /** A model does this part, with these tools and bases only, and must give back these fields. */
  | { think: string; agent?: string; tools?: string[]; bases?: string[]; gives: Record<string, Field> }
  /** Gives { yes, who, email, at } and the fields of the form. `no`: what happens then; absent, a no that no later step looks at means it cannot go on. `pauses`: clocks that stand still until the answer. */
  | { ask: string; who: Who; form?: Record<string, Field>; remind?: string[]; within?: string; late?: Late; no?: { go: string } | { stop: string }; pauses?: string[] }
  | { wait: { for: string } | { until: string } | { event: string; that?: string; within?: string; late?: { go: string } }; pauses?: string[] }
  | { choose: { when: string; go: string }[]; else: string }
  | { together: FlowStep[][]; need: "all" | "any" | number }
  | { each: string; steps: FlowStep[]; at?: number; most: number }
  /** `ends`: waits for that run to end, and gives { run, state, steps }. Absent: goes on at once, and gives { run }. */
  | { run: string; with?: Record<string, unknown>; ends?: true }
  /** Something passes from one keeper to the next, who says they have it. Kept as a chain nobody can alter unseen; a gap in it stops the run. `from`: who should have it now. Absent: whoever took it last. */
  | { hand: string; to: Who; from?: string; say: string; form?: Record<string, Field>; remind?: string[]; within?: string; late?: Late; no?: { go: string } | { stop: string } }
  | { clock: string; set: "start" | "pause" | "go on" | "stop" }
  | { stop: string }
);
export type StepKind = "do" | "think" | "ask" | "wait" | "choose" | "together" | "each" | "run" | "hand" | "clock" | "stop";

/** An agent made of several. Each member is a blueprint of its own, with its own tools, bases and rules. */
export interface Team {
  /** lead: one agent plans and hands out parts. pass: the conversation moves to whoever fits. side: all work at once, and one puts it together. */
  how: "lead" | "pass" | "side";
  members: { agent: string; when: string; gives?: Record<string, Field>; /** Its rules add to the lead's, and never loosen them. */ most?: { calls?: number; minutes?: number } }[];
  /** Names of what they all see. What one member finds out and is not named here stays with it. */
  shares?: string[];
  /** pass: how often one piece of work may change hands. Absent: 6. */
  passes?: number;
}

export interface Run {
  id: string; flow: string; key?: string;
  state: "running" | "waiting" | "done" | "stuck" | "stopped";
  /** Steps it is at. More than one where work goes on side by side. */
  at: string[];
  started: string;
  /** When it goes on by itself. */
  next?: string;
  waits?: { on: "person" | "time" | "event"; who?: string; until?: string };
  steps: RunMark[];
  /** Why it is stuck or was stopped. */
  says?: string;
  ended?: string;
  /** The flow as it was when the run began. */
  version?: string;
  dates?: Record<string, string>;
  clocks?: Record<string, { state: "running" | "paused" | "stopped" | "out"; due?: string; left?: string }>;
}
export interface RunMark { id: string; state: "done" | "running" | "waiting" | "skipped" | "failed" | "undone"; at: string; ms?: number; got?: unknown; says?: string; /** Where in the run, for one inside a loop: "lines[2].check". */ path?: string }

/** One link in the chain of who held something. */
export interface Held { thing: string; n: number; from?: string; to: string; at: string; run: string; step: string; form?: Record<string, unknown>; /** The link before, and this one. */ after: string; hash: string }
