// A flow as a workflow of its own. The engine that keeps it going is carried in one Code node, with the flow written out above
// it to be read and changed; every call, every question and every wait is a node of its own around it. What has to outlive a
// step, or be seen by another run, is in a data table.
import type { Field, FrontId, Start } from "../../blueprint/types.ts";
import type { Flow as FlowDef, FlowStart } from "../../flows/types.ts";
import { bundle } from "../bundle.ts";
import { value } from "../code/values.ts";
import { helpersOf, STEPS } from "../code/js.ts";
import { every, eventsOf, groupsOf, readFlow, type Read } from "../flows.ts";
import { codeParts, fileName, inline } from "../tool.ts";
import type { Whole } from "../types.ts";
import { addCall, type Ways } from "./calls.ts";
import { calling, code, Flow, made, taking, uuid, ways } from "./draw.ts";
import type { Knows } from "./knows.ts";
import { cells, row } from "./memory.ts";
import { mayStart } from "./done.ts";
import { modelNode, toolNode, zoneOf } from "./main.ts";
import { ASKS, tells } from "./rules.ts";
import { addStarts, KEY, type Began } from "./starts.ts";
import { LINE, NEXT, WHY, type ToolFlow } from "./tools.ts";

export const BEGUN = "A secret for its links", STARTED = "When it is started", KEPT = [{ name: "key", type: "string" }, { name: "owner", type: "string" }, { name: "value", type: "string" }];
const ABOUT = `$('${NEXT}').first().json.about`, text = (v: unknown) => JSON.stringify(v);
const FILES = [...STEPS, "money.js", "flows.js"];
const like = (keyName: string, keyValue: string, condition = "eq") => ({ keyName, condition, keyValue });

/** The engine and what it reads, once for all flows of one writing. */
let carried: string | undefined;
export const engine = (): string => (carried ??= bundle("flowEngine", ["flows/runner.ts", "flows/kept.ts", "flows/uses.ts", "runtime/values.ts"], { still: true }));

/** Whether an event brings all a run needs to begin; otherwise the agent reads it and starts the run itself. */
export const startsItself = (f: FlowDef, s: FlowStart): boolean => s.on !== "message" && s.on !== "agent" && (!!s.input || !Object.values(f.input ?? {}).some((x) => x.required));

export interface FlowFlow { flow: Flow; def: FlowDef; read: Read; looks: ToolFlow[]; starts: Record<number, Began>; begin?: Flow }
export interface FlowsGiven {
  ways: Omit<Ways, "about">; key: string; rules?: { id: string; name: string }; /** Whether a rule watches what starts it. */ starts?: boolean; settings: { id: string; name: string }; fronts: FrontId[]; tools: ToolFlow[];
  /** How a thinking step reaches an agent of the team, by its name. */ team?: Record<string, { id: string; name: string }>;
  /** What finds in a base, put beside a thinking step that has one. */ knows?: Knows;
}

export function flowFlow(whole: Whole, f: FlowDef, o: FlowsGiven): FlowFlow {
  const b = whole.blueprint, flow = new Flow(`${o.key}/flow/${f.id}`, `${b.title}: ${f.title}`), read = readFlow(whole, f), zone = f.calendar?.zone ?? zoneOf(whole), own = f.starts.map((s, i) => ({ s, i })).filter(({ s }) => startsItself(f, s));

  // ---- what sets it going
  flow.add(STARTED, "executeWorkflowTrigger", taking({ ...Object.fromEntries(Object.keys(f.input ?? {}).map((k) => [k, "any"])), about: "object" }), [-5, 0]);
  flow.add("What it begins with", "code", code(`// The agent started it in a conversation: what it was given, and who is talking.\nconst { about, ...given } = $input.first().json, empty = (v) => v === "" || v === null || v === undefined || v === "null";\nreturn [{ json: { start: "message", by: "a conversation", person: about?.person, front: about?.front, reply: about?.reply, input: Object.fromEntries(Object.entries(given).filter(([, v]) => !empty(v))) } }];`), [-2, 0]);
  flow.add("Settings", "executeWorkflow", { ...calling(o.settings, { asked: "={{ $json }}" }, { asked: "object" }), options: { waitForSubWorkflow: true } }, [-1, 0]);
  flow.join(STARTED, "What it begins with"); flow.join("What it begins with", "Settings");
  const began: { lines: Record<number, Began>; looks: ToolFlow[] } = { lines: {}, looks: [] };
  own.forEach((x, n) => {
    const one = addStarts({ flow, whole, starts: [x as { s: Start; i: number }], top: n + 1, col: -5, to: "Settings", key: `${o.key}/${f.id}`, ways: o.ways, settings: o.settings, path: `${b.name}/${f.id}`, more: `input: (({ event, result, today, setting }) => (${value(x.s.input ?? {}, 1)}))({ event: ${"event platform".includes(x.s.on) || /^(event|webhook|email|file)$/.test(x.s.on) ? "event" : "undefined"}, result: ${/^(nothing|condition)$/.test(x.s.on) ? "result" : "undefined"}, today: new Date().toISOString().slice(0, 10), setting: {} })` });
    Object.assign(began.lines, one.lines); began.looks.push(...one.looks);
  });
  flow.add(BEGUN, "crypto", { action: "generate", dataPropertyName: "secret", encodingType: "hex", stringLength: 48 }, [0, 0]);
  flow.add("Keep that it runs", "dataTable", { ...insert(whole), columns: { ...cells(KEPT).columns, value: { key: "=live/{{ $execution.id }}", owner: "={{ $execution.id }}", value: `={{ JSON.stringify({ resume: $execution.resumeUrl, flow: ${text(f.id)}, events: ${text(eventsOf(read))}, input: $json.asked.input }) }}` } }, options: {} }, [1, 0]);
  if (o.rules && o.starts && own.length) mayStart(flow, o.rules, "Settings", BEGUN, { self: `$json.asked.start !== "message"`, event: "$json.asked.event", about: `{ person: $json.asked.person, session: "flow:" + $execution.id, today: $now.setZone(${text(zone)}).toISODate(), now: $now.toISO(), setting: $json.setting }` }, [-1, 1.2]); else flow.join("Settings", BEGUN);
  flow.join(BEGUN, "Keep that it runs"); flow.join("Keep that it runs", NEXT);

  // ---- one way out for each thing it can need
  const outs: { is: string; name: string }[] = [], hang: ((i: number, at: [number, number]) => void)[] = [], back: string[] = [];
  const way = (is: string, name: string, put: (i: number, at: [number, number]) => void) => { outs.push({ is, name }); hang.push(put); };
  const loop = (name: string, i: number) => { flow.join("What it needs", name, i); flow.join(name, NEXT); };
  for (const w of [...read.work, ...read.seek.map((s) => ({ node: s.node, made: s.made }))]) way(w.node, w.node.slice(0, 40), (i, at) => { const n = addCall(flow, whole, w.made, { ...o.ways, about: ABOUT }, at, undefined, w.node); if (n.back) back.push(`  ${text(w.node)}: (x) => ${n.back},`); loop(n.name, i); });
  const m = modelNode(whole), login = { credentials: { [m.login[0]]: { id: null, name: m.login[1] } } };
  for (const t of read.thinks) way(t.node, t.node.slice(0, 40), (i, at) => {
    const member = t.step.agent && t.step.agent !== b.name ? o.team?.[t.step.agent] : undefined;
    if (member) { flow.add(t.node, "executeWorkflow", { ...calling(member, { say: "={{ $json.text }}", gives: text(t.step.gives), about: `={{ ${ABOUT} }}` }, { say: "string", gives: "string", about: "object" }), options: { waitForSubWorkflow: true } }, at, { onError: "continueRegularOutput" }); return loop(t.node, i); }
    const tools = o.tools.filter((x) => t.step.tools?.includes(x.tool.name));
    flow.add(t.node, "@agent", { promptType: "define", text: "={{ $json.text }}", hasOutputParser: true, options: { systemMessage: `${b.instructions.trim()}\n\nYou are doing one step of a longer piece of work, "${f.title}". Nobody is there to answer you. Give back only what is asked for.${t.step.bases?.length && o.knows ? `\n\n${o.knows.tells(t.step.bases)}` : ""}`.trimEnd(), maxIterations: 20 } }, at, { onError: "continueRegularOutput" });
    flow.add(`What ${t.node} gives`, "@outputParserStructured", { schemaType: "manual", inputSchema: JSON.stringify(schemaOf(t.step.gives), null, 2) }, [at[0] + 0.55, at[1] + 0.5]); flow.join(`What ${t.node} gives`, t.node, 0, "ai_outputParser");
    if (!flow.nodes.some((n) => n.name === "Model")) flow.add("Model", m.kind, m.parameters, [at[0] - 0.5, at[1] + 0.5], login);
    flow.join("Model", t.node, 0, "ai_languageModel");
    tools.forEach((x, n) => { const name = toolNode(flow, x, `={{ ${ABOUT} }}`, [at[0] + 1.1 + n * 0.55, at[1] + 0.5]); flow.join(name, t.node, 0, "ai_tool"); });
    if (t.step.bases?.length) o.knows?.beside(flow, t.node, t.step.bases, `={{ ${ABOUT} }}`, [at[0] + 1.1 + tools.length * 0.55, at[1] + 0.5]);
    loop(t.node, i);
  });
  const types = { writes: "array", before: "array", yes: "object", steps: "object", input: "object", about: "object" };
  if (o.rules && read.work.some((w) => w.made.op.effect !== "read" || w.made.how.judged)) way("check", "check it", (i, at) => { flow.add("Check and ask", "executeWorkflow", { ...calling(o.rules!, { what: "check", writes: "={{ $json.writes }}", before: "={{ $json.before ?? null }}", yes: "={{ $json.yes }}", steps: "={{ $json.steps }}", input: "={{ $json.input }}", about: `={{ ${ABOUT} }}` }, types), options: { waitForSubWorkflow: true } }, at); loop("Check and ask", i); });
  if (o.rules && read.work.some((w) => w.made.how.shown)) way("show", "who may see it", (i, at) => { flow.add("What this person may see", "executeWorkflow", { ...calling(o.rules!, { what: "show", writes: "={{ [{ ...$json.of, got: $json.got }] }}", yes: "={{ null }}", steps: "={{ null }}", input: "={{ $json.input }}", about: `={{ ${ABOUT} }}` }, types), options: { waitForSubWorkflow: true } }, at); loop("What this person may see", i); });
  // A question is kept before it is sent, so that the link in it leads somewhere from the start.
  const mine = `$('${NEXT}').all().find((i) => i.json.key === $json.key).json`, many = o.fronts.length > 1;
  const send = (from: string, i: number, at: [number, number]) => {
    const nodes = o.fronts.map((id, n) => { const how = ASKS[id]!, name = `Write to them in ${how.name}`; if (!flow.nodes.some((x) => x.name === name)) { flow.add(name, how.kind, tells(id, `={{ ${mine}.to }}`, `={{ ${mine}.text }}`, `={{ ${mine}.subject }}`, `${ABOUT}.setting`), [at[0] + (many ? 2 : 1), at[1] + n * 0.9], { credentials: { [how.login]: { id: null, name: how.name } }, onError: "continueRegularOutput", ...(how.kind === "microsoftTeams" ? { webhookId: "" } : {}) }); flow.join(name, NEXT); } return name; });
    if (!many) return flow.join(from, nodes[0]!, i);
    if (!flow.nodes.some((x) => x.name === "Where to")) { flow.add("Where to", "switch", ways(`${mine}.front`, o.fronts.map((id) => ({ is: id, name: ASKS[id]!.name }))), [at[0] + 1, at[1]]); nodes.forEach((n, k) => flow.join("Where to", n, k)); }
    flow.join(from, "Where to", i);
  };
  way("ask", "ask somebody", (i, at) => { flow.add("Keep the question", "dataTable", { ...insert(whole), ...cells(KEPT) }, at); flow.join("What it needs", "Keep the question", i); send("Keep the question", 0, at); });
  way("tell", "tell somebody", (i, at) => send("What it needs", i, [at[0], at[1] - 1]));
  way("find", "what other runs hold", (i, at) => { flow.add("What other runs hold", "dataTable", row(whole, "flows", "get", [like("key", "=kept/{{ $json.key }}%", "like")], { returnAll: true }), at, { alwaysOutputData: true }); loop("What other runs hold", i); });
  way("claim", "take it", (i, at) => { flow.add("Take it", "dataTable", { ...insert(whole), ...cells(KEPT) }, at); flow.add("Who was first", "dataTable", row(whole, "flows", "get", [like("key", "={{ $json.key }}")], { returnAll: true }), [at[0] + 1, at[1]]); flow.join("What it needs", "Take it", i); flow.join("Take it", "Who was first"); flow.join("Who was first", NEXT); });
  way("pause", "wait a moment", (i, at) => { flow.add("Wait a moment", "wait", { resume: "timeInterval", amount: "={{ $json.seconds }}", unit: "seconds" }, at, { webhookId: "" }); loop("Wait a moment", i); });
  // A wait that ran out while n8n was off goes on before n8n has its data tables, and such a run never gets them. Put away for more
  // than 65 seconds, it is taken up again as a new one is, and has them.
  way("look", "has anything come in", (i, at) => {
    const look = flow.add("Has anything come in?", "dataTable", row(whole, "flows", "get", [like("key", "=note/{{ $execution.id }}/%", "like")], { returnAll: true }), at, { alwaysOutputData: true, onError: "continueErrorOutput" }); loop(look, i);
    const off = flow.add("Is n8n still starting?", "if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "loose", version: 3 }, combinator: "and", conditions: [{ id: uuid(`${flow.id}/starting`), leftValue: "={{ JSON.stringify($json.error ?? '') }}", rightValue: "module is disabled", operator: { type: "string", operation: "contains" } }] }, options: {} }, [at[0] + 1, at[1]]);
    const later = flow.add("Look again in a minute", "wait", { resume: "timeInterval", amount: 70, unit: "seconds" }, [at[0] + 2, at[1] - 0.2], { webhookId: "" }), stop = flow.add("It cannot be looked up", "stopAndError", { errorMessage: "={{ $json.error?.message ?? $json.error ?? 'The data table could not be read' }}" }, [at[0] + 2, at[1] + 0.6]);
    flow.join(look, off, 1); flow.join(off, later, 0); flow.join(off, stop, 1); flow.join(later, look);
  });
  way("sleep", "wait", (i, at) => { flow.add("Until somebody answers, or it is time", "wait", { resume: "webhook", httpMethod: "GET", responseMode: "onReceived", limitWaitTime: true, limitType: "atSpecifiedTime", maxDateAndTime: "={{ $json.until }}", options: {} }, at, { webhookId: "" }); loop("Until somebody answers, or it is time", i); });
  way("end", "done", (i, at) => { flow.add("Let go of what it held", "dataTable", row(whole, "flows", "deleteRows", [like("owner", "={{ $execution.id }}")], { options: {} }), at, { alwaysOutputData: true }); flow.add("What came of it", "set", made(`$('${NEXT}').first().json.out`), [at[0] + 1, at[1]], { executeOnce: true }); flow.join("What it needs", "Let go of what it held", i); flow.join("Let go of what it held", "What came of it"); });
  const tall = outs.length, place = (i: number): [number, number] => [4, i * 1.05 - (tall - 1) / 2];
  hang.forEach((put, i) => put(i, place(i)));
  flow.add("What it needs", "switch", ways("$json.do", outs), [3, 0]);

  // ---- the flow itself, and the engine under it
  const steps = every(f.steps), js = [
    `// ${f.title}`, `// This runs again after everything that comes back, and says what comes next. The steps are in "flows": change them there.`,
    `const flows = ${JSON.stringify(read.json, null, 2)};`, "",
    `/** The calls it makes: what goes where in each request. */`, `const calls = {\n${[...read.work.map((w) => ({ n: w.node, m: w.made })), ...read.seek.map((s) => ({ n: s.node, m: s.made }))].map(({ n, m }) => `  ${text(n)}: ${inline({ ...m.how, step: undefined })},`).join("\n")}\n};`,
    ...(read.code.length ? [codeParts(read.code, whole.code).join("\n\n")] : []),
    ...(back.length ? ["/** n8n's own nodes give an answer in their own words. This puts it back as the platform says it. */", `const inItsWords = {\n${back.join("\n")}\n};`, WHY] : []),
    "", `const before = $(${text(NEXT)}).isExecuted ? $(${text(NEXT)}).first().json.state : undefined, begun = $(${text(BEGUN)}).first().json, { asked, setting } = begun, now = Date.now(), doneBefore = before?.before ?? [];`,
    `const about = { person: asked.person ?? undefined, front: asked.front, reply: asked.reply, session: "flow:" + $execution.id, today: new Intl.DateTimeFormat("en-CA", { timeZone: ${text(zone)} }).format(new Date(now)), now: new Date(now).toISOString(), setting };`,
    `const flowEngine = theEngine(), how = flowHow(flowEngine, {`, `  about, calls, before: doneBefore, owner: $execution.id, secret: begun.secret, title: ${text(b.title)}, front: ${text(o.fronts[0])}, fronts: ${text(o.fronts)}, each: ${o.fronts[0] === "email"},`,
    `  codes: {${read.code.map((c) => ` ${text(c)}: ${fileName(c)}`).join(",")} },`, `  thinks: ${text(read.thinks.map((t) => ({ id: t.step.id, node: t.node, gives: t.step.gives })))},`,
    `  seek: ${text(Object.fromEntries(read.seek.map((s) => [JSON.stringify(s.who), { node: s.node, field: s.who.field.replace(/^result\./, "") }])))},`, `  groups: ${text(groupsOf(whole))},`, ...(read.json.some((d) => d.most?.spend) ? [`  spent: movedIn(${text(Object.fromEntries(read.json.flatMap((d) => (d.most?.spend ? [[d.id, d.most.spend.currency]] : []))))}),`] : []),
    `  page: $execution.resumeUrl.replace(/\\/webhook-waiting\\/.*$/, ${text(`/webhook/${b.name}/answer`)}), resume: $execution.resumeUrl,`, `});`,
    `const was = before ?? flowFirst(begun.secret, now, ${text(f.id)}, asked.input ?? {}, { start: asked.start, ...(about.person ? { person: about.person } : {}) });`,
    ...(back.length ? [`const inWords = inItsWords[before?.doing?.node];`, `const came = before ? $input.all().map((i) => (!inWords ? i.json : i.json.error ? why(i.json.error) : { statusCode: 200, body: inWords(i.json) })) : [];`] : [`const came = before ? $input.all().map((i) => i.json) : [];`]),
    `const next = await flowStep(flowEngine, flows, how, { owner: $execution.id }, was, came, now), state = { ...next.state, before: doneBefore.slice(-300) };`,
    `if (next.do === "call") return next.requests.map((r, i) => ({ json: { do: next.node, ...r, ...(i ? {} : { state, about }) } }));`,
    `if (next.do === "ask" || next.do === "tell") return next.messages.map((x, i) => ({ json: { do: next.do, ...x, ...(i ? {} : { state, about }) } }));`,
    `if (next.do === "claim") return [{ json: { do: "claim", ...next.row, state, about } }];`,
    `return [{ json: { ...next, ...(next.do === "think" ? { do: next.node } : {}), state, about } }];`,
  ].join("\n"), h = helpersOf(js, ["flowHow", "flowStep", "flowFirst"], FILES);
  flow.add(NEXT, "code", code(`${js.split("\n").slice(0, 2).join("\n")}\n${h.first}\n\n${js.split("\n").slice(2).join("\n")}\n\n${LINE}\n\n${h.rest}\n\n// ---------------------------------------------------------------- what keeps a flow going, the same for every flow\n\nfunction theEngine() {\n${engine()}\nreturn flowEngine;\n}`), [2, 0]);
  flow.join(NEXT, "What it needs");
  const n = steps.length, says = steps.slice(0, 16).map((s, i) => `${i + 1}. ${s.title}`).join("\n");
  flow.note(`## ${f.title}\n${f.about}\n\n${says}${n > 16 ? `\n\nand ${n - 16} more, in **${NEXT}**` : ""}\n\nThe steps, their order and their waits are written at the top of **${NEXT}**. Each call, question and wait has a node of its own here.`, [-0.35, -(tall - 1) / 2 - 0.5], 3, 1.9 + Math.min(n, 16) * 0.13, 5);

  // ---- how the agent sets it going
  let begin: Flow | undefined;
  if (f.starts.some((s) => s.on === "message" || !startsItself(f, s))) {
    begin = new Flow(`${o.key}/start/${f.id}`, `${b.title}: start "${f.title}"`);
    const inputs = Object.keys(f.input ?? {});
    begin.add("When the agent starts it", "executeWorkflowTrigger", taking({ ...Object.fromEntries(inputs.map((k) => [k, "any"])), about: "object" }), [0, 0]);
    begin.add("Set it going", "executeWorkflow", { ...calling(flow, { ...Object.fromEntries(inputs.map((k) => [k, `={{ $json[${text(k)}] }}`])), about: "={{ $json.about }}" }, { ...Object.fromEntries(inputs.map((k) => [k, "any"])), about: "object" }), options: { waitForSubWorkflow: false } }, [1, 0]);
    begin.add("Say it has begun", "set", made(`{ result: ${text(`"${f.title}" has begun. It goes on by itself from here, and asks whoever it needs.`)} }`), [2, 0], { executeOnce: true });
    begin.join("When the agent starts it", "Set it going"); begin.join("Set it going", "Say it has begun");
  }
  return { flow, def: f, read, looks: began.looks, starts: began.lines, ...(begin ? { begin } : {}) };
}
const insert = (whole: Whole) => { const { filters: _f, matchType: _m, ...rest } = row(whole, "flows", "insert", []); return rest; };
const schemaOf = (gives: Record<string, Field>) => ({ type: "object", properties: Object.fromEntries(Object.entries(gives).map(([k, f]) => [k, { type: f.type === "number" ? "number" : f.type === "whole" ? "integer" : f.type === "yes/no" ? "boolean" : f.type === "list" ? "array" : "string", description: f.about, ...(f.choices?.length ? { enum: f.choices } : {}), ...(f.type === "list" ? { items: { type: "string" } } : {}) }])), required: Object.entries(gives).filter(([, f]) => f.required).map(([k]) => k) });
export { KEY };
