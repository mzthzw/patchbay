// What the walk and the checker both need. The page runs the checker, so nothing here may reach a module of Node.
import type { FlowStep } from "./types.ts";

/** Values in text: "Pay {input.amount}?" */
export const BRACES = /\{([^{}]+)\}/g;
/** The lists of steps inside a step. */
export const children = (s: FlowStep): FlowStep[][] => ("together" in s ? s.together : "steps" in s ? [s.steps] : []);
