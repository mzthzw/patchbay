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
  "tools.steps.call.failed": [["values", "`failed.<id>` in `give`, `when` and text"], ["tests.weather", "to test it with the platform down"]],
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
  rules: [["conditions", "how a rule book says when"], ["platforms.access", "what it may see and send, by platform"], ["flows.steps.ask", "to wait for days for a yes"]],
  "rules.approver": [["rules.ask", "what they are asked about"], ["tests.approve", "who says yes in a test"]],
  guards: [["rules", "what it may do"], ["privacy", "what it keeps to itself"]],
  handover: [["team", "to pass it to another agent, not a person"], ["flows.steps.ask", "to ask one thing and go on"], ["watch", "who hears when it cannot go on"], ["tests.then.handed", "to test it"]],
  watch: [["handover", "who takes over a conversation"], ["flows.stuck", "who hears of one flow"], ["tests.then.told", "to test it"], ["tests.weather", "a platform that fails"]],
  fronts: [["starts.message", "for somebody to talk to it"], ["people", "who may use it"]],
  host: [["model.through", "where the model is reached"]],
  tests: [["tests.given", "the records there are"], ["tests.script", "what the model does, played with no model"], ["tests.weather", "a platform that fails"], ["tests.approve", "who says yes or no"]],
  "tests.script": [["values", "`results.tool_name` in a sentence"], ["tools.name", "what `use` names"]],
  guide: [["asked", "the words it is held against"]],
};
export function goesOf(p: Part): [string, string][] { for (let at: Part | undefined = p; at && at.path; at = at.up) { const g = GOES[at.path]; if (g) return g.filter(([to]) => to !== p.path); } return []; }

const EVENT = "What came in is `event`, as the platform sends it, e.g. `= event.ticket.id` in a flow's `input`. What it holds is not known here, so `check` cannot see a wrong name in it: take the id, and read the record with a call";
/** What a part's own words leave out. */
const MORE: Record<string, string> = {
  flows: "The model starts a flow by its id, as it would use a tool. `starts` is only for what sets it going with no model",
  "flows.steps": "Inside one step's `do`, an earlier call is `steps.<call>`, e.g. `steps.read.ticket`. From any later step it is `steps.<step>.<call>`, e.g. `steps.look.read.ticket`",
  "starts.event": EVENT,
  "tools.give": "A link or a sentence is written with braces: `https://drive.example/{steps.made.id}`. Fixed words are written `= \"done\"`",
  "flows.starts.event": EVENT,
  "watch.tell.where": "A front named here stands in `fronts` too",
  "flows.steps.stop": "It ends the flow there. A flow also ends by itself after its last step",
  approvals: "Read: `notOwn`, `two`, `standIn`, `expires`, `nobody`. The others are not read yet, so leave them out. Who says yes is `rules.approver`; who agrees to how much is a rule book. Where a rule says how long it waits, that goes before `expires`; a flow's own `ask` step says it for itself",
  limits: "Read: `amount`, `writes`, `sends`, `samePerson`, `recordDay`, `personDay`, `talk`. The others are not read yet, so leave them out. How much money it moves in a day is `rules.spend`, and how many calls it makes to a platform in a day is `perDay` of that platform",
  testing: "Nothing reads these settings yet, so leave them out. What does work: `tests`",
};
/** Letters the kinds of a part may take together, so that its page still fits in one answer over MCP. */
const ROOM = 9000;
const short = (s: string, most = 150) => (s.length > most ? `${s.slice(0, most - 3).trimEnd()}...` : s);
const line = (p: Part, wide: number): string => { const what = says(p), t = p.kind ? "" : takes(p.schema); return `  ${p.name.padEnd(wide)}  ${p.needed ? "needed. " : ""}${[what && (/[.!?]$/.test(what) ? what : `${what}.`), t && `${t[0]!.toUpperCase()}${t.slice(1)}.`].filter(Boolean).map((x) => short(x)).join(" ")}`; };
const list = (l: Part[]) => { const wide = Math.max(...l.map((p) => p.name.length)); return l.map((p) => line(p, wide)).join("\n"); };
const cap = (s: string) => s && s[0]!.toUpperCase() + s.slice(1);

/** The first page: every top field, then the settings, then the two languages. */
export function frontPage(): string {
  const all = shape().root.parts, plain = all.filter((p) => !settingsGroup(p)), wide = Math.max(...all.map((p) => p.name.length)), row = (p: Part) => `  ${p.name.padEnd(wide)}  ${p.needed ? "needed. " : ""}${short(says(p) || `Holds ${homeOf(p).parts.map((x) => x.name).join(", ")}`, 170)}`;
  return ["agent.yaml: one agent, in agents/<name>/agent.yaml", plain.map(row).join("\n"), `Settings, all of which may be left out\n${all.filter((p) => settingsGroup(p) && inUse(p)).map(row).join("\n")}`,
    `Nothing reads these yet, so leave them out: ${all.filter((p) => settingsGroup(p) && !inUse(p)).map((p) => p.name).join(", ")}`,
    `In YAML a text needs quotes when it starts with # or holds " #" or ": ", and inside { } or [ ] also when it holds a comma`,
    `Languages\n${Object.values(PAGES).map((p) => p()).map((p) => `  ${p.name.padEnd(wide)}  ${p.title}`).join("\n")}`].join("\n\n");
}

export function partPage(p: Part, as?: string): string {
  const out: string[] = [], home = homeOf(p), o = optionAt(p), what = says(p);
  out.push([`${p.path}${as ? `  (asked for as ${as})` : ""}`, ...(what ? [what] : []), `${p.kind ? "One of several kinds" : p.needed ? "Needed" : "May be left out"}. Takes ${takes(p.schema)}.`,
    ...(o && o.usual.is !== undefined && optionAt(p.up) !== o ? [`Without it: ${JSON.stringify(o.usual.is)}. ${o.usual.why ?? ""}`.trim()] : []), ...(MORE[p.path] ? [`${MORE[p.path]}.`] : settingsGroup(p) && !inUse(p) ? ["Nothing reads it yet, so leave it out."] : [])].join("\n"));
  const kindsOf = home.parts.filter((x) => x.kind), own = home.parts.filter((x) => !x.kind);
  let whole = false;
  if (kindsOf.length) {
    const wide = Math.max(...kindsOf.map((x) => x.name.length)), every = kindsOf[0]!.parts.filter((f) => !(f.name === "on" && fieldsOf(kindsOf[0]!.core)?.properties?.on?.enum) && kindsOf.every((k) => k.parts.some((x) => x.name === f.name))), shared = new Set([...every.map((f) => f.name), ...(fieldsOf(kindsOf[0]!.core)?.properties?.on?.enum ? ["on"] : [])]);
    // Where there is room, each kind in full, so that one look is enough.
    const full = kindsOf.map((k) => { const l = k.parts.filter((f) => !shared.has(f.name)), s = sampleOf(k); return [`${k.name}${says(k) ? `: ${short(says(k))}` : ""}`, l.length ? list(l) : "", s && s.yaml.length <= 900 ? `  Example\n${s.yaml.split("\n").map((x) => `    ${x}`).join("\n")}` : ""].filter(Boolean).join("\n"); });
    whole = full.join("").length <= ROOM;
    const stop = (s: string) => (s && !/[.!?]$/.test(s) ? `${s}.` : s);
    out.push(`Kinds, told apart by ${fieldsOf(kindsOf[0]!.core)?.properties?.on?.enum ? "`on`" : "the field that names them"}\n${whole ? `  ${kindsOf.map((k) => k.name).join(", ")}` : kindsOf.map((k) => `  ${k.name.padEnd(wide)}  ${[says(k) && stop(short(says(k))), k.parts.length ? `Takes ${k.parts.filter((f) => !shared.has(f.name)).map((f) => f.name + (f.needed ? " (needed)" : "")).join(", ")}.` : ""].filter((x) => x && x !== "Takes .").join(" ")}`).join("\n")}`);
    if (every.length) out.push(`Fields of every kind\n${list(every)}`);
    if (whole) out.push(...full);
  }
  if (own.length) out.push(`Fields\n${list(own)}`);
  if (p.same) out.push(`The same as ${p.same}.`);
  const s = sampleOf(p);
  if (s && !whole) out.push(`Example\n${s.yaml.split("\n").map((l) => `  ${l}`).join("\n")}${s.from ? `\n  (from ${s.from.file}${s.of ? `, where it is ${s.of}` : ""})` : ""}`);
  const g = goesOf(p); if (g.length) out.push(`Goes with\n${g.map(([to, why]) => `  ${to}: ${why}`).join("\n")}`);
  return out.join("\n\n");
}
export function nextOf(p: Part): string[] {
  const o = optionAt(p), home = homeOf(p), deep = home.parts.filter((x) => x.parts.length || x.same), deeper = deep.find((x) => x.needed) ?? deep[0];
  return [...(deeper ? [`patchbay show blueprint ${deeper.path}`] : []), ...(o ? [`patchbay why ${o.id}`] : []), ...(p.name === "call" ? ["patchbay find \"<what the call does>\"", "patchbay show <call id>"] : []), ...(p.up?.path ? [`patchbay show blueprint ${p.up.path}`] : ["patchbay show blueprint"])];
}
