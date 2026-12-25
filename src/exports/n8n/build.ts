// An agent as n8n workflows: one for the agent, one for each tool and each flow, one that holds its rules and asks, one where
// people answer, one for the settings and one that says when something failed. The agents of its team come with it, each whole.
import type { FrontId, PlatformUse } from "../../blueprint/types.ts";
import { flowCalls } from "../flows.ts";
import { rulesCode, type RulesCode } from "../rules.ts";
import { makers } from "../scopes.ts";
import type { Whole } from "../types.ts";
import { DAYS, DONE } from "./done.ts";
import { answersFlow, waitedFor, type Answers } from "./answers.ts";
import { throughService, type Logins } from "./calls.ts";
import { calling, Flow, type Workflow } from "./draw.ts";
import { handFlow, watchTo, type Hand } from "./hand.ts";
import { flowFlow, KEPT, startsItself, type FlowFlow } from "./flows.ts";
import { fronts, mainFlow, settingsFlow, zoneOf, type Main, type MainGiven } from "./main.ts";
import { knowsOf, type Knows } from "./knows.ts";
import { MEMORY, memoryFlow, row } from "./memory.ts";
import { ASKS, rulesFlow, tableName, tells } from "./rules.ts";
import { toolFlow, type ToolFlow } from "./tools.ts";

export interface Table { name: string; about: string; columns: { name: string; type: string }[] }
export interface One {
  whole: Whole; main: Main; tables: Table[]; workflows: { file: string; flow: Workflow }[]; tools: ToolFlow[]; flows: FlowFlow[]; answers?: Answers; hand?: Hand; knows?: Knows; rules: RulesCode;
  asking: FrontId[]; back: PlatformUse[]; logins: Logins;
  /** Its team, each once, and those that could not be put beside it since they have it in their own team. */
  team: One[]; round: string[];
}

/** What an agent that is part of another's team takes with it: the lead's rules first, no places of its own to be met in, and nothing that sets it going but the lead. */
function under(lead: Whole, m: Whole): Whole {
  const books = [...lead.books, ...m.books.filter((b) => !lead.books.some((x) => x.name === b.name))], b = m.blueprint;
  return { ...m, books, blueprint: { ...b, fronts: [], starts: [], ...(b.flows ? { flows: b.flows.map((f) => ({ ...f, starts: [{ on: "message" as const }] })) } : {}) } };
}

export function build(whole: Whole, logins: Logins, over?: { asking: FrontId[]; done: Map<string, One>; above: string[]; most?: number }): One {
  const b = whole.blueprint, key = `patchbay/${b.name}`, done = over?.done ?? new Map<string, One>(), above = [...(over?.above ?? []), b.name];
  const heard = fronts(whole).map((f) => f.id), able = heard.filter((f) => ASKS[f]), asking: FrontId[] = over?.asking ?? (able.length ? able : ["email"]);
  const defs = b.flows ?? [], calls = flowCalls(whole), found = rulesCode(whole, makers(whole)), people = new Map(found.asked.map((a) => [a.key, a]));
  if (defs.length) for (const a of calls.asked) if (!people.has(a.key)) people.set(a.key, a);
  const rules: RulesCode = { ...found, asked: [...people.values()] }, back = b.platforms.filter((p) => throughService(whole, p, logins)), secret = b.rules.hide?.length ? { saveDataSuccessExecution: "none" } : {}, ways = { logins };
  const settings = settingsFlow(whole, rules, back.length > 0, key, asking), check = rulesFlow(whole, rules, ways, key, asking);
  const needs = rules.answers || rules.starts || (b.tools.length > 0 || defs.length > 0) && (found.asked.length > 0 || whole.books.length > 0 || rules.js.includes("limits") || !!b.rules.spend || !!b.handover?.over || / money: \{.*\b(moving|two|twice): /.test(rules.js)), memory = b.memory?.length ? memoryFlow(whole, key) : undefined, knows = knowsOf(whole, key);

  const team: One[] = [], members: MainGiven["team"] = [], round: string[] = [];
  for (const m of b.team?.members ?? []) {
    const w = whole.team.find((x) => x.blueprint.name === m.agent);
    if (!w || above.includes(m.agent)) { round.push(m.agent); continue; }
    let one = done.get(m.agent);
    if (!one) { one = build(under(whole, w), logins, { asking, done, above, ...(m.most?.calls ? { most: m.most.calls } : {}) }); done.set(m.agent, one); team.push(one); }
    members.push({ agent: m.agent, when: m.when, ...(m.gives ? { gives: m.gives } : {}), to: one.main.flow });
  }
  const reach = Object.fromEntries(members.map((m) => [m.agent, m.to]));

  const tools = b.tools.map((t) => toolFlow(whole, t, needs ? check : undefined, ways, key));
  const flows = defs.map((f) => flowFlow(whole, f, { ways, key, ...(needs ? { rules: check, starts: rules.starts } : {}), settings, fronts: asking, tools, team: reach, ...(knows ? { knows } : {}) }));
  const answers = flows.length ? answersFlow(whole, flows, ways, key) : undefined, failed = failedFlow(whole, settings, able[0] ?? over?.asking[0], key, flows.length > 0), hand = b.handover ? handFlow(whole, b.handover, tools, settings, key) : undefined, more = { errorWorkflow: failed.id, ...secret };
  // A flow that its event cannot start by itself is started by the agent, which reads the event first.
  const starts: MainGiven["starts"] = [
    ...b.starts.flatMap((s, i) => (s.on === "message" || s.on === "agent" ? [] : [{ at: `starts.${i}`, s }])),
    ...defs.flatMap((f) => f.starts.flatMap((s, i) => (s.on === "message" || s.on === "agent" || startsItself(f, s) ? [] : [{ at: `flows.${f.id}.starts.${i}`, s: { ...s, do: `Start "${f.title}" for what this says, with the tool ${toolName(f.id)}. Look up what it needs to begin where it is not there.` } }]))),
  ];
  const main = mainFlow(whole, {
    tools, rules: needs ? rules : undefined, ...(needs ? { check } : {}), settings, key, ...(memory ? { memory } : {}), ...(knows ? { knows } : {}), ...(hand ? { hand: { h: b.handover!, to: hand.flow } } : {}), ways, starts, team: members, entry: !!over || b.starts.some((s) => s.on === "agent"), ...(over?.most ? { most: over.most } : {}),
    flows: flows.flatMap((f) => (f.begin ? [{ name: toolName(f.def.id), about: `Starts "${f.def.title}", which then goes on by itself. ${f.def.about}`, input: f.def.input ?? {}, to: f.begin }] : [])),
  });

  const tables: Table[] = [
    ...(rules.counts ? [{ name: tableName(whole, "counts"), about: "How often limited things were done", columns: [{ name: "key", type: "string" }, { name: "n", type: "number" }] }] : []),
    ...(rules.back ? [{ name: tableName(whole, "done"), about: `Calls that a rule looks back at, for ${DAYS} days`, columns: DONE }] : []),
    ...(memory ? [{ name: tableName(whole, "memory"), about: "What it keeps between conversations", columns: MEMORY }] : []),
    ...(flows.length ? [{ name: tableName(whole, "flows"), about: "Runs under way, what they ask and what comes in for them", columns: KEPT }] : []),
  ];
  const pre = over ? `team-${b.name}-` : "", slug = (s: string) => s.replaceAll("_", "-"), looks = [...main.looks, ...flows.flatMap((f) => f.looks)];
  // What is called stands before what calls it.
  const workflows = [
    ...team.flatMap((t) => t.workflows),
    { file: "settings", flow: settings.file() }, { file: "failed", flow: failed.file() },
    ...(needs ? [{ file: "check-and-ask", flow: check.file(more) }] : []),
    ...(memory ? [{ file: "memory", flow: memory.file(more) }] : []),
    ...(knows?.flow ? [{ file: "look-up", flow: knows.flow.file(more) }] : []),
    ...looks.map((t) => ({ file: slug(t.tool.name), flow: t.flow.file(more) })),
    ...tools.map((t) => ({ file: `tool-${slug(t.tool.name)}`, flow: t.flow.file(more) })),
    ...(hand ? [{ file: "hand-over", flow: hand.flow.file(more) }] : []),
    ...flows.flatMap((f) => { const zone = f.def.calendar?.zone ?? zoneOf(whole); return [{ file: `flow-${f.def.id}`, flow: f.flow.file({ ...more, timezone: zone }) }, ...(f.begin ? [{ file: `start-${f.def.id}`, flow: f.begin.file(more) }] : [])]; }),
    ...(answers ? [{ file: "answers", flow: answers.flow.file(more) }] : []),
    { file: "agent", flow: main.flow.file({ ...more, timezone: zoneOf(whole) }) },
  ].map((w) => (team.some((t) => t.workflows.includes(w)) ? w : { ...w, file: `${pre}${w.file}` }));
  return { whole, main, tables: [...team.flatMap((t) => t.tables), ...tables], workflows, tools, flows, ...(answers ? { answers } : {}), ...(hand ? { hand } : {}), ...(knows ? { knows } : {}), rules, asking, back, logins, team, round };
}
export const toolName = (flow: string) => flow.replaceAll("-", "_");
/** An agent and everybody in its team. */
export const allOf = (one: One): One[] => [one, ...one.team.flatMap(allOf)];
/** The events that flows of it wait for. */
export const waits = (one: One) => waitedFor(one.flows);
/** Every platform whose sign-ins the service holds, with each agent that uses it. */
export const backOf = (one: One): { whole: Whole; use: PlatformUse }[] => allOf(one).flatMap((o) => o.back.map((use) => ({ whole: o.whole, use })));

/** Tells whoever looks after it, in the place they are asked, that a workflow stopped. */
function failedFlow(whole: Whole, settings: { id: string; name: string }, usual: FrontId | undefined, key: string, holds: boolean): Flow {
  const title = whole.blueprint.title, watch = whole.blueprint.watch, place = watchTo(watch), front = place?.front ?? usual, flow = new Flow(`${key}/failed`, `${title}: when something fails`), how = ASKS[front ?? "email"]!, tell = `Tell ${place ? watch!.tell.who : "the keeper"} in ${how.name}`;
  flow.add("When a workflow fails", "errorTrigger", {}, [0, 0]);
  flow.add("Settings", "executeWorkflow", { ...calling(settings, { asked: "={{ { workflow: $json.workflow.name, at: $json.execution?.lastNodeExecuted, error: $json.execution?.error?.message ?? $json.trigger?.error?.message, url: $json.execution?.url } }}" }, { asked: "object" }), options: { waitForSubWorkflow: true } }, [1, 0]);
  const plain = tells(front ?? "email", place?.to ?? "={{ $json.setting.asked.keeper }}", `=${title} stopped in "{{ $json.asked.workflow }}"{{ $json.asked.at ? ", at " + $json.asked.at : "" }}: {{ String($json.asked.error ?? "it does not say why").replaceAll("<", "\u2039") }}{{ $json.asked.url ? "\\n" + $json.asked.url : "" }}`, `${title} stopped`, "$json.setting");
  flow.add(tell, how.kind, plain, [2, 0], { credentials: { [how.login]: { id: null, name: how.name } }, ...(how.kind === "microsoftTeams" ? { webhookId: "" } : {}) });
  flow.join("When a workflow fails", "Settings"); flow.join("Settings", tell);
  // A run that broke off must not keep others from the same work.
  if (holds) { flow.add("Let go of what it held", "dataTable", { ...row(whole, "flows", "deleteRows", [{ keyName: "owner", condition: "eq", keyValue: "={{ $json.execution?.id ?? 'none' }}" }]), options: {} }, [1, 1], { onError: "continueRegularOutput" }); flow.join("When a workflow fails", "Let go of what it held"); }
  return flow;
}
/** Makes the tables it keeps things in. Run once, by hand. */
export function setUpFlow(whole: Whole, tables: Table[]): Flow {
  const flow = new Flow(`patchbay/${whole.blueprint.name}/set-up`, `${whole.blueprint.title}: set up, once`);
  let last = flow.add("Run this once", "manualTrigger", {}, [0, 0]);
  tables.forEach((t, i) => { const n = flow.add(t.about, "dataTable", { resource: "table", operation: "create", tableName: t.name, columns: { column: t.columns }, options: { createIfNotExists: true } }, [i + 1, 0]); flow.join(last, n); last = n; });
  return flow;
}
