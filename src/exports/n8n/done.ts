// What was done earlier in a conversation, for the rules that look back at it: a tool writes down the calls they name, and the
// rules read them. A row goes after a week.
import type { Whole } from "../types.ts";
import { calling, Flow, made, ways } from "./draw.ts";
import { cells, row } from "./memory.ts";
import { table } from "./rules.ts";

export const EARLIER = "What was done earlier", DAYS = 7;
export const DONE = [{ name: "session", type: "string" }, { name: "call", type: "string" }, { name: "at", type: "string" }, { name: "what", type: "string" }];
export const insertDone = (whole: Whole) => ({ resource: "row", operation: "insert", dataTableId: table(whole, "done"), ...cells(DONE) });
export const doneEarlier = (whole: Whole) => row(whole, "done", "get", [{ keyName: "session", condition: "eq", keyValue: "={{ $json.about.session }}" }, { keyName: "at", condition: "gt", keyValue: `={{ $now.minus({ days: ${DAYS} }).toUTC().toISO() }}` }], { returnAll: true });

/** What begins goes past the rules about starts, by itself or with what a person writes, and says why where one keeps it from starting. */
export function mayStart(flow: Flow, rules: { id: string; name: string }, from: string, to: string, says: { /** Whether it is to be looked at here, where that is not always. */ self?: string; event: string; about: string }, at: [number, number]): string {
  flow.add("What the rules say of the start", "executeWorkflow", { ...calling(rules, { what: "start", writes: `={{ ${says.self ? `${says.self} ? ` : ""}[{ at: "start", start: true, given: { event: ${says.event} } }]${says.self ? " : []" : ""} }}`, before: "={{ null }}", yes: "={{ null }}", steps: "={{ null }}", input: "={{ ({}) }}", about: `={{ ${says.about} }}` }, { writes: "array", before: "array", yes: "object", steps: "object", input: "object", about: "object" }), options: { waitForSubWorkflow: true } }, at);
  flow.add("May it start?", "switch", ways("$json.go", [{ is: "yes", name: "yes" }, { is: "stop", name: "no" }]), [at[0], at[1] + 1]);
  flow.add("Go on", "set", made(`$('${from}').first().json`), [at[0] + 0.6, at[1] + 2]);
  flow.add("It did not start", "set", made("{ says: $json.tell }"), [at[0] - 0.4, at[1] + 2]);
  flow.join(from, "What the rules say of the start"); flow.join("What the rules say of the start", "May it start?");
  flow.join("May it start?", "Go on", 0); flow.join("May it start?", "It did not start", 1); flow.join("Go on", to);
  return "It did not start";
}
