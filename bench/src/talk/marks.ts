// Which fields the chat filled in, and still stand as it left them, from the list of what happened.
import type { Entry } from "../../../src/talk/types.ts";
export interface Filled { id: string; set: string; by: "agent" | "guide"; why?: string; was?: string; /** Its place among those of the same message. */ order: number }
/** Goes on from what was known: entries are given once, in order. */
export function marker(agent: string) {
  const on = new Map<string, Filled>();
  return { on, add(e: Entry): boolean {
    if (e.type === "changed" && e.agent === agent) { let order = [...on.values()].filter((f) => f.set === e.set).length; for (const r of e.rows) { if (r.now === undefined) { on.delete(r.at); continue; } on.set(r.at, { id: r.at, set: e.set, by: e.by, order: order++, ...(e.why ? { why: e.why } : {}), ...(r.was !== undefined ? { was: r.was } : {}) }); } return e.rows.length > 0; }
    if (e.type === "undone") { let did = false; for (const [k, f] of on) if (f.set === e.set) { on.delete(k); did = true; } return did; }
    if (e.type === "seen" && e.agent === agent) { let did = false; for (const p of e.parts) did = on.delete(p) || did; return did; }
    return false;
  } };
}
const STEP: Record<string, string> = { job: "job", title: "job", instructions: "job", model: "job", starts: "job", platforms: "platforms", reach: "platforms", tools: "actions", knowledge: "knowledge", rules: "rules", settings: "rules", guards: "guards", flow: "flow", team: "flow", fronts: "front", host: "host", tests: "try" };
/** The step a part of an agent is on. */
export const stepOf = (part: string): string | undefined => STEP[part.split(".")[0]!];
