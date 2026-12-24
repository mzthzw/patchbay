// Work that takes more than one answer: steps in order, side by side, waiting days for a reply, passed between agents and
// people. The state of every run is saved after each step, so it goes on after a restart and never does a step twice.
import type { Field, Start, Step } from "../blueprint/types.ts";
import type { Who } from "../rules/types.ts";

export interface Flow {
  id: string; title: string; about: string;
  /** What starts a run. A tool of the same name lets the agent start one in a conversation. */
  starts: Start[];
  input: Record<string, Field>;
  /** One run at a time for each value: "input.invoice". A second start joins the first. */
  one?: string;
  steps: FlowStep[];
  /** The run stops and says so when it passes any of these. */
  most?: { days?: number; calls?: number; spend?: { amount: number; currency: string } };
  /** Who hears when a run cannot go on. */
  stuck: Who;
}

interface Common { id: string; title: string; when?: string; /** Runs if a later step fails for good, last one first. */ undo?: Step[]; again?: { times: number; wait: string } }
export type FlowStep = Common & (
  | { do: Step[] }
  /** A model does this part, with these tools and bases only, and must give back these fields. */
  | { think: string; agent?: string; tools?: string[]; bases?: string[]; gives: Record<string, Field> }
  | { ask: string; who: Who; form?: Record<string, Field>; remind?: string[]; within?: string; late?: { go: string } | { ask: Who } | { stop: string } }
  | { wait: { for: string } | { until: string } | { event: string; that?: string; within?: string; late?: { go: string } } }
  | { choose: { when: string; go: string }[]; else: string }
  | { together: FlowStep[][]; need: "all" | "any" | number }
  | { each: string; steps: FlowStep[]; at?: number; most: number }
  | { run: string; with?: Record<string, unknown> }
  | { stop: string }
);

/** An agent made of several. Each member is a blueprint of its own, with its own tools, bases and rules. */
export interface Team {
  /** lead: one agent plans and hands out parts. pass: the conversation moves to whoever fits. side: all work at once, and one puts it together. */
  how: "lead" | "pass" | "side";
  members: { agent: string; when: string; gives?: Record<string, Field>; /** Its rules add to the lead's, and never loosen them. */ most?: { calls?: number; minutes?: number } }[];
  shares?: string[];
}

export interface Run { id: string; flow: string; key?: string; state: "running" | "waiting" | "done" | "stuck" | "stopped"; at: string[]; started: string; next?: string; waits?: { on: "person" | "time" | "event"; who?: string; until?: string }; steps: { id: string; state: "done" | "running" | "waiting" | "skipped" | "failed" | "undone"; at: string; ms?: number; got?: unknown; says?: string }[] }
