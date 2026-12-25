// The settings of an agent that the engine itself holds to, as they stand in the filled-in agent (`full` in src/options).
// Where one is absent nothing is added: a blueprint that was not filled in runs as it is written.
import type { Blueprint } from "../blueprint/types.ts";

/** Who says yes, and what happens to a question. People are an address, a group, or "= setting.x". */
export interface Approvals {
  notOwn?: "yes" | "no";
  two?: { over: number; currency: string; who?: string };
  standIn?: string; remind?: string; reminders?: number; expires?: string; nobody?: "stop" | "stand-in" | "owner";
}
export interface Limits {
  personDay?: number; talk?: number; writes?: number; sends?: number; samePerson?: number; recordDay?: number;
  amount?: { most: number; currency: string };
}
export const approvalsOf = (b: Blueprint): Approvals => (b as { approvals?: Approvals }).approvals ?? {};
export const capsOf = (b: Blueprint): Limits => (b as { limits?: Limits }).limits ?? {};
