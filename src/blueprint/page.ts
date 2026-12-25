// What `patchbay show blueprint` says of one part: what it is for, what it takes, its fields, an example, and what it goes with.
import { PAGES } from "./languages.ts";
import { fieldsOf, homeOf, says, settingsGroup, shape, takes, type Part } from "./describe.ts";
import { inUse, optionAt, sampleOf } from "./samples.ts";

/** What to look at next to a part, and why. A part without its own line has that of the part it stands in. A test holds every name here to one that exists. */
export const GOES: Record<string, [path: string, why: string][]> = {
  job: [["instructions", "how it goes about it"], ["asked", "what the person said, word for word"]],
  asked: [["job", "the same in one sentence"], ["guide", "why each part is there"]],
  instructions: [["tools.use", "what each tool is for belongs there"], ["rules", "what must hold belongs there, not in words the model may forget"], ["knowledge", "what it looks up"]],
  model: [["limits", "how much it may do"]],
  starts: [["flows.starts", "what sets a flow going"], ["tests.event", "to test a start that brings something"], ["platforms.alone", "how it signs in when nobody is there"]],
  "starts.condition": [["values", "how `figure` is written"], ["starts.nothing", "for when something has not happened"]],
  "starts.nothing": [["values", "how `that` is written"], ["starts.condition", "for when a figure passes a line"]],
  platforms: [["tools.steps.call", "what it does there"], ["starts", "work with nobody there needs `alone` or an account of its own"], ["rules.ask", "what needs a yes"]],
  "platforms.access": [["rules.never", "calls it never makes"], ["rules.ask", "asking by effect, on all platforms"], ["conditions", "how `when` is written"]],
  settings: [["tools.steps.call.with", "read as `setting.name`"], ["values", "how `give` is written"]],
  tools: [["rules.ask", "what needs a yes"], ["flows", "for work that takes days or waits for people"], ["reach", "calls it may choose by itself"], ["tests.script", "to play it in a test"]],
  "tools.steps": [["values", "how `with`, `when` and `each` are written"], ["settings", "for ids that only the customer knows"], ["tools.give", "what comes back of it"]],
  "tools.give": [["values", "how it is written"], ["tools.steps", "where it comes from"]],
  "tools.ask": [["rules.ask", "for all tools, by effect"], ["rules.approver", "who says yes"], ["rules.books", "for who says yes to how much"]],
  reach: [["tools", "for work that is always done the same way"], ["rules.never", "calls it never makes"], ["platforms.access", "what it may see and send"]],
  knowledge: [["flows.steps.think.bases", "a base for one step"], ["rules.books", "for what must hold, not only be known"]],
  memory: [["privacy", "what it keeps and for how long"]],
  abilities: [["tools", "for work on a platform"]],
  flows: [["conditions", "how `when`, `until` and `that` are written"], ["values", "how `with` is written"], ["tools", "for work done in one go"], ["flows.starts", "what sets it going with no model"], ["tests.script", "`use: <its id>` starts it in a test, as the model would"], ["tests.later", "to let time pass in a test, and to answer what it asks"]],
  "flows.starts": [["flows.input", "what each start gives, with its own `input`"], ["values", "how that `input` is written"], ["tests.event", "to start it by its event in a test"], ["tests.later", "to let the time of a schedule come in a test"]],
  "flows.steps.ask": [["flows.steps.ask.late", "what happens when nobody answers"], ["flows.stuck", "who hears when it cannot go on"], ["flows.calendar", "what a working day is"]],
  "flows.steps.do": [["values", "how `with` is written"], ["flows.steps.do.undo", "to take it back when a later step fails"], ["flows.steps.do.again", "to try again when a platform fails"]],
  "flows.clocks": [["flows.steps.clock", "starts and stops one"], ["flows.steps.ask.pauses", "holds one while a step waits"]],
  "flows.dates": [["flows.steps.do.moved", "what is done when a date moves"], ["tests.later", "to move one in a test"]],
  team: [["starts.agent", "each member needs this start"], ["flows.steps.think", "for one step done by another agent, with `agent`"]],
  rules: [["conditions", "how a rule book says when"], ["platforms.access", "what it may see and send, by platform"], ["approvals", "how somebody is asked"]],
  "rules.approver": [["rules.ask", "what they are asked about"], ["tests.approve", "who says yes in a test"]],
  guards: [["rules", "what it may do"], ["privacy", "what it keeps to itself"]],
  fronts: [["starts.message", "for somebody to talk to it"], ["people", "who may use it"]],
  host: [["model.through", "where the model is reached"]],
  tests: [["tests.given", "the records there are"], ["tests.script", "what the model does, played with no model"], ["tests.weather", "a platform that fails"], ["tests.approve", "who says yes or no"]],
  "tests.script": [["values", "`results.tool_name` in a sentence"], ["tools.name", "what `use` names"]],
  guide: [["asked", "the words it is held against"]],
};
export function goesOf(p: Part): [string, string][] { for (let at: Part | undefined = p; at && at.path; at = at.up) { const g = GOES[at.path]; if (g) return g.filter(([to]) => to !== p.path); } return []; }

const short = (s: string, most = 150) => (s.length > most ? `${s.slice(0, most - 3).trimEnd()}...` : s);
const line = (p: Part, wide: number): string => { const what = says(p), t = p.kind ? "" : takes(p.schema); return `  ${p.name.padEnd(wide)}  ${p.needed ? "needed. " : ""}${[what && (/[.!?]$/.test(what) ? what : `${what}.`), t && `${t[0]!.toUpperCase()}${t.slice(1)}.`].filter(Boolean).map((x) => short(x)).join(" ")}`; };
const list = (l: Part[]) => { const wide = Math.max(...l.map((p) => p.name.length)); return l.map((p) => line(p, wide)).join("\n"); };
const cap = (s: string) => s && s[0]!.toUpperCase() + s.slice(1);

/** The first page: every top field, then the settings, then the two languages. */
export function frontPage(): string {
  const all = shape().root.parts, plain = all.filter((p) => !settingsGroup(p)), wide = Math.max(...all.map((p) => p.name.length)), row = (p: Part) => `  ${p.name.padEnd(wide)}  ${p.needed ? "needed. " : ""}${short(says(p) || `Holds ${homeOf(p).parts.map((x) => x.name).join(", ")}`, 170)}`;
  return ["agent.yaml: one agent, in agents/<name>/agent.yaml", plain.map(row).join("\n"), `Settings, all of which may be left out\n${all.filter(settingsGroup).map(row).join("\n")}`,
    `Languages\n${Object.values(PAGES).map((p) => p()).map((p) => `  ${p.name.padEnd(wide)}  ${p.title}`).join("\n")}`].join("\n\n");
}

export function partPage(p: Part, as?: string): string {
  const out: string[] = [], home = homeOf(p), o = optionAt(p), what = says(p);
  out.push([`${p.path}${as ? `  (asked for as ${as})` : ""}`, ...(what ? [what] : []), `${p.kind ? "One of several kinds" : p.needed ? "Needed" : "May be left out"}. Takes ${takes(p.schema)}.`,
    ...(o && o.usual.is !== undefined && optionAt(p.up) !== o ? [`Without it: ${JSON.stringify(o.usual.is)}. ${o.usual.why ?? ""}`.trim()] : []), ...(settingsGroup(p) && !inUse(p) ? ["Nothing reads it yet, so leave it out."] : [])].join("\n"));
  const kindsOf = home.parts.filter((x) => x.kind), own = home.parts.filter((x) => !x.kind);
  if (kindsOf.length) {
    const wide = Math.max(...kindsOf.map((x) => x.name.length)), every = kindsOf[0]!.parts.filter((f) => kindsOf.every((k) => k.parts.some((x) => x.name === f.name)));
    out.push(`Kinds, told apart by ${fieldsOf(kindsOf[0]!.core)?.properties?.on?.enum ? "`on`" : "the field that names them"}\n${kindsOf.map((k) => `  ${k.name.padEnd(wide)}  ${[says(k) && short(says(k)), k.parts.length ? `Takes ${k.parts.map((f) => f.name + (f.needed ? " (needed)" : "")).join(", ")}.` : ""].filter(Boolean).join(" ")}`).join("\n")}`);
    if (every.length) out.push(`Fields every kind may have\n${list(every)}`);
  }
  if (own.length) out.push(`Fields\n${list(own)}`);
  if (p.same) out.push(`The same as ${p.same}.`);
  const s = sampleOf(p);
  if (s) out.push(`Example\n${s.yaml.split("\n").map((l) => `  ${l}`).join("\n")}${s.from ? `\n  (from ${s.from.file}${s.of ? `, where it is ${s.of}` : ""})` : ""}`);
  const g = goesOf(p); if (g.length) out.push(`Goes with\n${g.map(([to, why]) => `  ${to}: ${why}`).join("\n")}`);
  return out.join("\n\n");
}
export function nextOf(p: Part): string[] {
  const o = optionAt(p), home = homeOf(p), deep = home.parts.filter((x) => x.parts.length || x.same), deeper = deep.find((x) => x.needed) ?? deep[0];
  return [...(deeper ? [`patchbay show blueprint ${deeper.path}`] : []), ...(o ? [`patchbay why ${o.id}`] : []), ...(p.name === "call" ? ["patchbay find \"<what the call does>\"", "patchbay show <call id>"] : []), ...(p.up?.path ? [`patchbay show blueprint ${p.up.path}`] : ["patchbay show blueprint"])];
}
