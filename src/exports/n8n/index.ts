// The whole agent as workflows for n8n: one for the agent, one for each tool, one that holds its rules and asks, one for the
// settings, and one that says when something failed. Every line of what is carried is worked out here, before anything is written.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FrontId, PlatformUse } from "../../blueprint/types.ts";


import type { Problem } from "../../server/api.ts";
import type { Option } from "../../options/types.ts";
import { partsOf, unsaid, Unwritable } from "../parts.ts";
import { rulesCode, type RulesCode } from "../rules.ts";
import { scopesOf } from "../scopes.ts";
import { service } from "../service/write.ts";
import type { Carry, Exporter, Login, Out, Whole, Written } from "../types.ts";
import { asNode, loginName, SERVICE, throughService, type Logins } from "./calls.ts";
import { calling, Flow, type Workflow } from "./draw.ts";
import { loginOf } from "./logins.ts";
import { MEMORY, memoryFlow } from "./memory.ts";
import { FRONTS, fronts, mainFlow, modelNode, settingsFlow } from "./main.ts";
import { ASKS, rulesFlow, tableName } from "./rules.ts";
import { toolFlow, type ToolFlow } from "./tools.ts";

const V = "2.50.20";
export const out: Out = {
  id: "n8n", name: "n8n", kind: "automation", for: "n8n 2.50 and later 2.x",
  taken: [
    { says: "With n8n's own command: n8n import:workflow --separate --input=workflows", page: "https://docs.n8n.io/hosting/cli-commands/" },
    { says: "Over n8n's API, with set-up.mjs, which is written with it", page: "https://docs.n8n.io/api/" },
  ],
  proved: { level: "run", on: "n8n from npm on this machine, against the practice platforms", version: V },
  each: { how: "back", says: "n8n keeps one login for everybody. The sign-in service that is written with it holds each person's own, and makes those calls.", page: "https://docs.n8n.io/credentials/" },
};

interface Table { name: string; about: string; columns: { name: string; type: string }[] }
interface All { tables: Table[];  main: Workflow; workflows: { file: string; flow: Workflow }[]; tools: ToolFlow[]; rules: RulesCode; asking: FrontId[]; logins: Logins; back: PlatformUse[] }
const nameOf = (u: PlatformUse) => u.alias ?? u.id;

function build(whole: Whole, options: Record<string, unknown> = {}): All {
  const b = whole.blueprint, key = `patchbay/${b.name}`, logins = (options.logins as Logins) ?? "service";
  const rules = rulesCode(whole), heard = fronts(whole).map((f) => f.id), able = heard.filter((f) => ASKS[f]), asking: FrontId[] = able.length ? able : ["email"];
  const back = b.platforms.filter((p) => throughService(whole, p, logins)), secret = b.rules.hide?.length ? { saveDataSuccessExecution: "none" } : {};
  const settings = settingsFlow(whole, rules, back.length > 0, key), check = rulesFlow(whole, rules, { logins }, key, asking);
  const needs = b.tools.length > 0 && (rules.asked.length > 0 || whole.books.length > 0 || rules.js.includes("limits"));
  const tools = b.tools.map((t) => toolFlow(whole, t, needs ? check : undefined, { logins }, key));
  const memory = b.memory?.length ? memoryFlow(whole, key) : undefined, main = mainFlow(whole, tools, needs ? rules : undefined, settings, key, memory), failed = failedFlow(whole, settings, able[0], key), more = { errorWorkflow: failed.id, ...secret };
  const tables: Table[] = [
    ...(rules.counts ? [{ name: tableName(whole, "counts"), about: "How often limited things were done", columns: [{ name: "key", type: "string" }, { name: "n", type: "number" }] }] : []),
    ...(memory ? [{ name: tableName(whole, "memory"), about: "What it keeps between conversations", columns: MEMORY }] : []),
  ];
  const workflows = [
    ...(tables.length ? [{ file: "set-up", flow: setUpFlow(whole, tables, key).file() }] : []),
    { file: "settings", flow: settings.file() }, { file: "failed", flow: failed.file() },
    ...(needs ? [{ file: "check-and-ask", flow: check.file(more) }] : []),
    ...(memory ? [{ file: "memory", flow: memory.file(more) }] : []),
    ...tools.map((t) => ({ file: `tool-${t.tool.name.replaceAll("_", "-")}`, flow: t.flow.file(more) })),
  ];
  const own = main.flow.file({ ...more, timezone: b.starts.flatMap((s) => ("zone" in s ? [s.zone] : []))[0] ?? "Europe/London" });
  return { tables, main: own, workflows: [...workflows, { file: "agent", flow: own }], tools, rules, asking, logins, back };
}

/** Tells whoever looks after it, in the place they are asked, that a workflow stopped. */
function failedFlow(whole: Whole, settings: { id: string; name: string }, front: FrontId | undefined, key: string): Flow {
  const flow = new Flow(`${key}/failed`, `${whole.blueprint.title}: when something fails`), how = ASKS[front ?? "email"]!;
  flow.add("When a workflow fails", "errorTrigger", {}, [0, 0]);
  flow.add("Settings", "executeWorkflow", { ...calling(settings, { asked: "={{ { workflow: $json.workflow.name, at: $json.execution?.lastNodeExecuted, error: $json.execution?.error?.message ?? $json.trigger?.error?.message, url: $json.execution?.url } }}" }, { asked: "object" }), options: { waitForSubWorkflow: true } }, [1, 0]);
  const p = how.parameters("={{ $json.setting.asked.keeper }}", `=${whole.blueprint.title} stopped in "{{ $json.asked.workflow }}"{{ $json.asked.at ? ", at " + $json.asked.at : "" }}: {{ $json.asked.error }}{{ $json.asked.url ? "\\n" + $json.asked.url : "" }}`, `${whole.blueprint.title} stopped`);
  const plain = front === "slack" ? { ...p, operation: "post", text: p.message, message: undefined, otherOptions: { includeLinkToWorkflow: false } } : front === "telegram" ? { ...p, operation: "sendMessage", text: p.message, message: undefined, additionalFields: { appendAttribution: false } } : front === "whatsapp" ? { ...p, operation: "send", messageType: "text", textBody: p.message, message: undefined } : front === "teams" ? { ...p, operation: "create", contentType: "text" } : { ...p, operation: front === "google-chat" ? "create" : "send", ...(front === "google-chat" ? {} : { emailType: "text", options: { appendAttribution: false } }) };
  flow.add(`Tell the keeper in ${how.name}`, how.kind, JSON.parse(JSON.stringify(plain)), [2, 0], { credentials: { [how.login]: { id: null, name: how.name } } });
  flow.join("When a workflow fails", "Settings"); flow.join("Settings", `Tell the keeper in ${how.name}`);
  return flow;
}
/** Makes the tables it keeps things in. Run once, by hand. */
function setUpFlow(whole: Whole, tables: Table[], key: string): Flow {
  const flow = new Flow(`${key}/set-up`, `${whole.blueprint.title}: set up, once`);
  let last = flow.add("Run this once", "manualTrigger", {}, [0, 0]);
  tables.forEach((t, i) => { const n = flow.add(t.about, "dataTable", { resource: "table", operation: "create", tableName: t.name, columns: { column: t.columns }, options: { createIfNotExists: true } }, [i + 1, 0]); flow.join(last, n); last = n; });
  return flow;
}

function carriesOf(whole: Whole, all: All): Carry[] {
  const b = whole.blueprint, out: Carry[] = [], add = (at: string, says: string, how: Carry["how"], more: Partial<Carry> = {}) => { out.push({ at, says, how, ...more }); };
  const model = modelNode(whole), at = (p: string) => b.platforms.find((u) => nameOf(u) === p)!, asks = all.asking.map((f) => ASKS[f]!.name).join(", ");
  add("instructions", "The system message of the Agent node, with the rules it is told", "own", { part: "Agent" });
  add("model", `${b.model.id}, in n8n's own model node`, "own", { part: "Model", ...(model.so ? { so: model.so } : {}) });
  b.starts.forEach((s, i) => {
    if (s.on === "message") { const h = fronts(whole); return h.length ? add(`starts.${i}`, `Messages in ${h.map((f) => FRONTS[f.id]!.name).join(", ")}`, "own", { part: FRONTS[h[0]!.id]!.hears[0] }) : add(`starts.${i}`, "Messages", "not", { so: "None of the places people meet it has a part in n8n. Add one that has: Slack, Teams, Telegram, WhatsApp, email, a chat page or an API." }); }
    if (s.on === "schedule") return add(`starts.${i}`, `A schedule, ${s.cron} in ${s.zone}`, "own", { part: "On a timetable" });
    if (s.on === "webhook") return add(`starts.${i}`, `An address of its own, /webhook/${s.path.replace(/^\//, "")}`, "own", { part: "When it is called" });
    add(`starts.${i}`, `It starts on ${s.on === "nothing" ? "something not having happened" : s.on === "condition" ? "a figure passing a line" : s.on === "agent" ? "another agent" : `a new ${s.on}`}`, "not", { so: "This start is not written for n8n yet. Add n8n's trigger for it in front of Settings, in the shape the other starts have." });
  });
  for (const u of b.platforms) {
    const n = nameOf(u), title = loginName(whole, u), kind = loginOf(u, whole.platforms[u.id]!), back = throughService(whole, u, all.logins);
    add(`platforms.${n}`, back ? `The sign-in service holds the logins to ${title}` : `n8n keeps the login to ${title}, as ${kind.type}`, back ? "back" : "own", { platform: u.id, part: back ? SERVICE : title });
    if (u.as === "person") {
      if (all.logins === "service") add(`platforms.${n}.rights`, `Each person signs in to ${title} once, at the sign-in service, and calls are made as them`, "back", { platform: u.id, ...(u.alone ? { so: `Work that begins by itself uses the account signed in for that, and only then.` } : {}) });
      else if (all.logins === "n8n") add(`platforms.${n}.rights`, `Each person connects their own ${title} account in n8n`, "own", { platform: u.id, so: "This needs n8n's end-user credentials, which are a preview in its Enterprise plan. Without them the one login is used for everybody." });
      else add(`platforms.${n}.rights`, `n8n makes every ${title} call with one stored login`, "not", { platform: u.id, so: `Whoever talks to the agent can do in ${title} what that one account can do, and ${title} records the account and not the person. Give it the fewest rights that will do, or write this with the sign-in service.` });
    }
  }
  for (const t of all.tools) {
    const name = t.tool.name;
    add(`tools.${name}`, `A workflow of its own, "${t.flow.name}"`, "own", { part: name });
    const walk = (steps: typeof t.tool.steps, p: string, inside = "") => { for (const s of steps) {
      if ("call" in s) { const c = t.code.calls.find((x) => x.step === inside + s.id)!, n = asNode(whole, c, { logins: all.logins, about: "" }); add(`${p}.${s.id}`, n.own ? `n8n's own node: ${t.nodes[inside + s.id]}` : throughService(whole, c.use, all.logins) ? `A request through the sign-in service: ${t.nodes[inside + s.id]}` : `A request with n8n's login: ${t.nodes[inside + s.id]}`, throughService(whole, c.use, all.logins) ? "back" : "own", { part: t.nodes[inside + s.id]!, platform: at(s.call.split(".")[0]!)?.id ?? c.use.id }); } else add(`${p}.${s.id}`, "each" in s ? "A loop over what was found, in What comes next" : "code" in s ? `The code of ${s.code}, in What comes next` : "Where it stops, in What comes next", "code", { part: "What comes next" });
      if ("each" in s) walk(s.do, `${p}.${s.id}.do`, `${inside}${s.id}.`);
    } };
    walk(t.tool.steps, `tools.${name}.steps`);
  }
  for (const s of Object.keys(b.settings ?? {})) add(`settings.${s}`, "A field in the Settings workflow", "own", { part: "Fill these in" });
  add("rules.ask", `Asked in ${asks} with a yes and a no, and the workflow waits. What each call needs is in Go through the rules`, "own", { part: `Ask in ${ASKS[all.asking[0]!]!.name}`, so: "n8n takes a yes from whoever opens the link in the question, and does not say who it was. Ask in a place only the right people can read." });
  b.memory?.forEach((m) => add(`memory.${m.about}`, `Kept for ${m.days} days in the data table ${tableName(whole, "memory")}, with tools to keep and to forget`, "own", { part: "What is remembered", ...(m.about === "case" ? { so: "It looks up what is kept about a case with a tool of its own, look_back. In a project the lines come with the record." } : {}) }));
  if (b.rules.approver) add("rules.approver", "Who says yes is worked out in Go through the rules", "code", { part: "Go through the rules" });
  if (b.rules.never?.length) add("rules.never", "Calls it may never make are not in the workflows at all, and sentences are in its instructions", "own", { part: "Agent" });
  if (b.rules.spend) add("rules.spend", "The daily limit on what the model costs", "not", { so: "n8n does not tell a workflow what a model call cost. Set a limit on the key itself, at the model's provider." });
  if (b.rules.hide?.length) add("rules.hide", "Runs that went well are not kept by n8n, so no personal detail stays in its log", "own", { so: "n8n cannot blank single fields. Runs that failed are kept whole, for whoever looks into them." });
  for (const k of whole.books) for (const r of k.rules) add(`rules.books.${k.name}.${r.id}`, r.held === "read" ? "Read against what is to be sent by a second model" : [r.on].flat().every((o) => typeof o === "string" && /^(answer|start)$/.test(o)) ? "Told to it in its instructions" : "Written out as code in Go through the rules", "code", { part: "Go through the rules" });
  for (const f of b.fronts) { const x = FRONTS[f.id]; if (x) add(`fronts.${f.id}`, `${x.name}: ${x.about}`, "own", { part: x.hears[0] }); else add(`fronts.${f.id}`, `People meeting it in ${f.id}`, "not", { so: "n8n has no part for this one. Use the API address with your own front end, or write this agent as a project." }); }
  for (const t of b.tests) add(`tests.${t.name}`, "Written to tests.json", "not", { so: "n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for." });
  // Anything there is no line for yet is said to be left out, never left unsaid.
  for (const p of partsOf(whole)) if (!out.some((c) => c.at === p.at)) add(p.at, p.says[0]!.toUpperCase() + p.says.slice(1), "not", { so: "This part is not written for n8n yet. Write the agent as a project to have it." });
  return out;
}

/** Where the vendor says how an app or a key is made. */
const pageFor = (whole: Whole, u: PlatformUse) => whole.facts[u.id]?.ways?.find((w) => w.auth === u.auth)?.make;

function loginsOf(whole: Whole, all: All): Login[] {
  const out: Login[] = [], add = (l: Login) => { if (!out.some((x) => x.name === l.name && x.kind === l.kind)) out.push(l); }, m = modelNode(whole).login;
  add({ platform: "model", name: m[1], kind: m[0], scopes: [], where: "Credentials in n8n: the key of the account that pays for the model", whose: "one for all" });
  for (const u of whole.blueprint.platforms) {
    const k = loginOf(u, whole.platforms[u.id]!), back = throughService(whole, u, all.logins), scopes = scopesOf(whole, u);
    if (back) add({ platform: nameOf(u), name: loginName(whole, u), kind: u.auth, scopes, where: "The sign-in service: the client of your own app, in its settings", whose: u.as === "person" ? "each person" : "one for all" });
    else add({ platform: nameOf(u), name: loginName(whole, u), kind: k.type, scopes, where: `Credentials in n8n. ${k.fill}`, whose: "one for all" });
  }
  if (all.back.length) add({ platform: "service", name: SERVICE, kind: "httpHeaderAuth", scopes: [], where: `Credentials in n8n: name "x-key", value the KEY of the sign-in service`, whose: "one for all" });
  for (const f of new Set([...fronts(whole).map((x) => x.id), ...all.asking])) for (const l of [FRONTS[f]?.login, FRONTS[f]?.hearing]) if (l) add({ platform: f, name: l[1], kind: l[0], scopes: [], where: "Credentials in n8n", whose: "one for all" });
  return out;
}

const OPTIONS: Option[] = [{
  id: "logins", group: "people", label: "Whose login is used", at: "logins", depth: 1,
  about: "n8n keeps one login for everybody. A small service that is written with the workflows can hold each person's own instead, and make those calls as them.",
  value: { is: "choice", of: [
    { id: "service", label: "Each person's own, in the sign-in service", about: "It has to run beside n8n, where people can reach it with a browser." },
    { id: "n8n", label: "Each person's own, in n8n", about: "Needs n8n's end-user credentials, a preview in its Enterprise plan." },
    { id: "one", label: "One login for everybody", about: "Whoever talks to the agent can do what that one account can do." },
  ] },
  usual: { is: "service", why: "People can then do no more here than they can in the platform itself" },
}];

export const n8n: Exporter = {
  out, options: OPTIONS,
  plan: (whole) => carriesOf(whole, build(whole)),
  logins: (whole) => loginsOf(whole, build(whole)),
  async write(whole, options = {}): Promise<Written> {
    const all = build(whole, options), carries = carriesOf(whole, all), logins = loginsOf(whole, all), b = whole.blueprint;
    const files = all.workflows.map((w) => ({ path: `workflows/${w.file}.json`, text: `${JSON.stringify(w.flow, null, 2)}\n` }));
    files.push({ path: "plan.json", text: `${JSON.stringify({ tables: all.tables.map(({ name, columns }) => ({ name, columns })), order: all.workflows.map((w) => w.file).filter((f) => f !== "set-up") }, null, 2)}\n` }, { path: "set-up.mjs", text: readFileSync(join(import.meta.dirname, "set-up.mjs"), "utf8") });
    if (b.tests.length) files.push({ path: "tests.json", text: `${JSON.stringify(b.tests, null, 2)}\n` });
    if (all.back.length) files.push(...service(whole, all.back).map((f) => ({ ...f, path: `sign-in/${f.path}` })));
    const next: Written["next"] = [
      ...all.back.map((u) => ({ says: `Make an app of your own at ${loginName(whole, u)}`, ...(pageFor(whole, u) ? { page: pageFor(whole, u)! } : {}) })),
      ...(all.back.length ? [{ says: "Copy the example settings of the sign-in service", command: "cp sign-in/.env.example sign-in/.env" }, { says: "Fill in sign-in/.env" }, { says: "Start the sign-in service", command: "node --env-file=sign-in/.env sign-in/server.mjs" }] : []),
      ...logins.filter((l) => !all.back.some((u) => loginName(whole, u) === l.name)).map((l) => ({ says: `Make the login "${l.name}" in n8n, of the kind ${l.kind}` })),
      { says: "Make a key for n8n's API", page: "https://docs.n8n.io/api/authentication/" },
      { says: "Put the workflows in", command: "N8N_URL=http://localhost:5678 N8N_API_KEY=... node set-up.mjs" },
      { says: `Open "${b.title}: settings" in n8n and fill in what is empty` },
    ];
    const written: Written = { files, carries, logins, next, checked: [{ how: out.proved.level, says: `The way it is written was run in n8n ${V}, against the practice platforms. This agent's own workflows are held to the shape n8n takes.` }] };
    const wrong = [...unsaid(whole, carries, out, logins), ...(await n8n.check(written))];
    if (wrong.length) throw new Unwritable(`${b.title} cannot be written for n8n: ${wrong.map((w) => `${w.at}: ${w.says}`).join("; ")}`, wrong);
    return written;
  },
  async check(written) {
    const out: Problem[] = [], stop = (at: string, says: string) => out.push({ at, step: "write", level: "stop", says });
    const flows = written.files.filter((f) => f.path.startsWith("workflows/")).map((f) => ({ path: f.path, w: JSON.parse(f.text) as Workflow })), ids = new Set(flows.map((f) => f.w.id));
    for (const { path, w } of flows) {
      const names = new Set(w.nodes.map((n) => n.name));
      if (names.size !== w.nodes.length) stop(path, "two nodes have the same name");
      for (const [from, kinds] of Object.entries(w.connections)) for (const outs of Object.values(kinds)) for (const l of outs.flat()) if (!names.has(from) || !names.has(l.node)) stop(path, `${from} leads to ${l.node}, and one of them is not there`);
      for (const n of w.nodes) {
        const to = (n.parameters.workflowId as { value?: string } | undefined)?.value;
        if (to && !ids.has(to)) stop(path, `${n.name} calls a workflow that is not written`);
        for (const m of JSON.stringify(n.parameters).matchAll(/\$\(\\?["']([^"'\\]+)\\?["']\)/g)) if (!names.has(m[1]!)) stop(path, `${n.name} looks at "${m[1]}", which is not there`);
        if (n.type.endsWith(".code")) try { new Function("$", "$input", "$execution", `return async () => { ${n.parameters.jsCode as string} }`); } catch (e) { stop(path, `the code of ${n.name} does not read: ${(e as Error).message}`); }
      }
    }
    return out;
  },
};

