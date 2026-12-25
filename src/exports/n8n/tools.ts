// A tool as a workflow of its own: what comes next is worked out in one place, each call is a node with the platform's name on
// it, and every answer leads back. What would be written goes past the rules first.
import type { Tool } from "../../blueprint/types.ts";
import { helpersOf, STEPS } from "../code/js.ts";
import type { RulesCode } from "../rules.ts";
import { toolCode, type ToolCode } from "../tool.ts";
import type { Whole } from "../types.ts";
import { addCall, type Ways } from "./calls.ts";
import { insertDone } from "./done.ts";
import { calling, code, Flow, made, taking, ways } from "./draw.ts";

export const START = "When the agent calls it", NEXT = "What comes next", ABOUT = `$('${START}').first().json.about`;
export const LINE = "// ---------------------------------------------------------------- the parts it is made of, the same for every tool";

/** n8n's own nodes give the reason in words and leave the number out. A plain no and no answer at all are different things to a write. */
export const WHY = `function why(error) {
  const says = String(error.message ?? error), codes = { "Bad request": 400, "Authorization failed": 401, "Payment required": 402, Forbidden: 403, "The resource you are requesting could not be found": 404, "Method not allowed": 405, "The service is receiving too many requests": 429, "Your request is invalid": 400, 'Slack error response: "ratelimited': 429, "Slack error response": 400, "Your Slack credential is missing": 403, "This Slack operation requires": 403, "Need higher Role Level": 403 };
  const code = Object.keys(codes).find((w) => says.startsWith(w));
  return code ? { statusCode: codes[code], body: { message: says } } : { error: says };
}`;
export interface ToolFlow { flow: Flow; code: ToolCode; tool: Tool; nodes: Record<string, string> }

/** `out`: "What comes next" gives one item for each request; the first carries how far it has got. */
export function toolFlow(whole: Whole, tool: Tool, rules: { id: string; name: string } | undefined, w: Omit<Ways, "about">, key: string): ToolFlow {
  const b = whole.blueprint, made_ = toolCode(whole, tool), flow = new Flow(`${key}/tool/${tool.name}`, `${b.title}: ${tool.name.replaceAll("_", " ")}`), nodes: Record<string, string> = {};
  const inputs = Object.fromEntries(Object.keys(tool.input).map((k) => [k, "any"]));
  flow.add(START, "executeWorkflowTrigger", taking({ ...inputs, about: "object" }), [0, 1]);
  const row = (i: number) => i * 1.05, calls = made_.calls;
  const out: { is: string; name: string }[] = calls.map((c) => ({ is: c.step, name: c.step }));
  const writes = calls.some((c) => c.op.effect !== "read" || c.how.judged), shows = calls.some((c) => c.how.shown);
  if (writes && rules) out.push({ is: "check", name: "check it" });
  if (shows && rules) out.push({ is: "show", name: "who may see it" });
  out.push({ is: "wait", name: "wait" }, { is: "done", name: "done" });

  const keeps = calls.some((c) => c.how.kept); if (keeps) out.push({ is: "keep", name: "keep what was done" });
  const back: string[] = [], tall = out.length;
  const at = (i: number): [number, number] => [3, row(i) - (tall - 2) / 2];
  const places = calls.map((c, i) => { const n = addCall(flow, whole, c, { ...w, about: ABOUT }, at(i)); nodes[c.step] = n.name; if (n.back) back.push(`  ${JSON.stringify(c.step)}: (x) => ${n.back},`); return n.name; });
  const js = [
    `// ${b.title}: ${tool.name.replaceAll("_", " ")}`,
    `// This runs again after every answer, and says which call comes next. The steps are in "tool" below.`,
    made_.js, "",
    ...(back.length ? ["/** n8n's own nodes give an answer in their own words. This puts it back as the platform says it. */", `const inItsWords = {\n${back.join("\n")}\n};`, WHY, ""] : []),
    `const before = $(${JSON.stringify(NEXT)}).isExecuted ? $(${JSON.stringify(NEXT)}).first().json.state : undefined;`,
    `const { about, ...input } = $(${JSON.stringify(START)}).first().json;`,
    `const state = before ?? begin(tool, about, input, \`\${$execution.id}/\${Date.now()}\`);`,
    ...(back.length ? ["const how = inItsWords[before?.doing?.step];", "const answers = before ? $input.all().map((i) => (!how ? i.json : i.json.error ? why(i.json.error) : { statusCode: 200, body: how(i.json) })) : [];"] : ["const answers = before ? $input.all().map((i) => i.json) : [];"]),
    `const next = await turn(tool, calls, state, answers);`,
    `if (next.do === "call") return next.requests.map((r, i) => ({ json: { do: next.step, ...r, ...(i ? {} : { state: next.state }) } }));`,
    ...(keeps ? [`// Some rules look back at what was done earlier in the conversation, so that is written down first.`, `if (next.do === "done" && next.state.done?.length) return next.state.done.map((d, i) => ({ json: { do: "keep", session: about.session, call: d.call, at: d.at, what: JSON.stringify(d), ...(i ? {} : { state: next.state, out: next.out }) } }));`] : []),
    `return [{ json: next }];`,
  ].join("\n");
  const h = helpersOf(js, ["turn", "begin"], STEPS);
  flow.add(NEXT, "code", code(`${js.split("\n").slice(0, 2).join("\n")}\n${h.first}\n\n${js.split("\n").slice(2).join("\n")}\n\n${LINE}\n\n${h.rest}`), [1, 1]);
  flow.add("Which call", "switch", ways("$json.do", out), [2, 1]);
  flow.join(START, NEXT); flow.join(NEXT, "Which call");
  places.forEach((n, i) => { flow.join("Which call", n, i); flow.join(n, NEXT); });
  let i = calls.length;
  if (writes && rules) { flow.add("Check and ask", "executeWorkflow", { ...calling(rules, { what: "check", writes: "={{ $json.writes }}", before: "={{ $json.before ?? null }}", yes: "={{ $json.state.yes ?? null }}", steps: "={{ $json.steps ?? null }}", input: "={{ $json.state.scope.input }}", about: `={{ ${ABOUT} }}` }, { writes: "array", before: "array", yes: "object", steps: "object", input: "object", about: "object" }), options: { waitForSubWorkflow: true } }, at(i)); flow.join("Which call", "Check and ask", i); flow.join("Check and ask", NEXT); i++; }
  if (shows && rules) { flow.add("What this person may see", "executeWorkflow", { ...calling(rules, { what: "show", writes: "={{ [{ ...$json.of, got: $json.got }] }}", yes: "={{ null }}", steps: "={{ null }}", input: "={{ $json.state.scope.input }}", about: `={{ ${ABOUT} }}` }, { writes: "array", yes: "object", steps: "object", input: "object", about: "object" }), options: { waitForSubWorkflow: true } }, at(i)); flow.join("Which call", "What this person may see", i); flow.join("What this person may see", NEXT); i++; }
  flow.add("Wait a moment", "wait", { resume: "timeInterval", amount: "={{ $json.seconds }}", unit: "seconds" }, at(i), { webhookId: "" }); flow.join("Which call", "Wait a moment", i); flow.join("Wait a moment", NEXT); i++;
  flow.add("Give back the answer", "set", made(keeps ? `$('${NEXT}').first().json.out` : "$json.out"), at(i), keeps ? { executeOnce: true } : {}); flow.join("Which call", "Give back the answer", i); i++;
  if (keeps) { flow.add("Keep what was done", "dataTable", { ...insertDone(whole) }, at(i), { onError: "continueRegularOutput" }); flow.join("Which call", "Keep what was done", i); flow.join("Keep what was done", "Give back the answer"); }
  const steps = calls.map((c, n) => `${n + 1}. ${c.op.title} (${whole.platforms[c.use.id]!.name})${c.loops ? ", for each" : ""}`);
  flow.note(`## ${tool.name.replaceAll("_", " ")}\n${tool.use}\n\n${steps.join("\n")}\n\nEach answer goes back to **${NEXT}**, which holds the steps and says which call is next.${writes && rules ? ` What it would write goes past **${rules.name}** first.` : ""}`, [-0.35, -(tall - 2) / 2 - 0.4], 2, 1.7);
  return { flow, code: made_, tool, nodes };
}
