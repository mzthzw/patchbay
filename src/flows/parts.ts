// What the walk and the checker both need. The page runs the checker, so nothing here may reach a module of Node.
import type { Flow, FlowStart, FlowStep } from "./types.ts";

/** Values in text: "Pay {input.amount}?" */
export const BRACES = /\{([^{}]+)\}/g;
/** The lists of steps inside a step. */
export const children = (s: FlowStep): FlowStep[][] => ("together" in s ? s.together : "steps" in s ? [s.steps] : []);
/** A start that runs its flow as it is, with nothing for the model to read first: it says what the flow is given, or the flow needs nothing. */
export const straight = (f: Pick<Flow, "input">, s: FlowStart): boolean => !!(s as { input?: unknown }).input || !Object.values(f.input ?? {}).some((x) => x?.required);
