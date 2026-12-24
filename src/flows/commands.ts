// `patchbay flow …`: what a person or a coding agent does with flows while an agent is made. A run here is a try: made-up
// records, a clock that jumps, nobody written to. Nothing is hosted.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { Field, Step } from "../blueprint/types.ts";
import type { Catalogue } from "../catalogue/index.ts";
import { Mistake, type Command, type Here, type Result } from "../cli/types.ts";
import { knownCall } from "../rules/known.ts";
import type { Who } from "../rules/types.ts";
import type { Person } from "../runtime/ports.ts";
import { fill } from "../runtime/values.ts";
import { checkFlow, every, kindOf, ways, type FlowFinding, type FlowKnown, type KnownTo } from "./check.ts";
import { flowsIn, teamsIn, type FlowFile } from "./file.ts";
import { idOf } from "./kept.ts";
import { layout } from "./layout.ts";
import { openFlows } from "./runner.ts";
import { Refused } from "./uses.ts";
import { fileStore } from "./store.ts";
import { checkTeam } from "./team.ts";
import type { Flow, FlowStep, Run } from "./types.ts";

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const who = (w: Who): string => (Array.isArray(w) ? w.map(who).join(" and ") : w === "person" ? "whoever started it" : "group" in w ? w.group : "table" in w ? `whoever ${w.table} names` : `whoever ${w.call} gives`);
function pick(root: string, name: string): FlowFile {
  const all = flowsIn(root), hits = all.filter((f) => f.name === name), same = hits.length ? hits : all.filter((f) => f.flow.id === name);
  if (same.length === 1) return same[0]!;
  throw new Mistake(same.length ? `"${name}" is in more than one place: ${same.map((f) => f.name).join(", ")}` : `There is no flow "${name}".${all.length ? ` There ${all.length === 1 ? "is" : "are"}: ${all.map((f) => f.name).join(", ")}` : " There are none yet."}`, ["patchbay flow list"]);
}
function json(v: unknown, what: string): Record<string, any> { let x = v; if (typeof v === "string") try { x = JSON.parse(v); } catch (e) { throw new Mistake(`${what} is not JSON: ${(e as Error).message}`); } if (typeof x !== "object" || x === null || Array.isArray(x)) throw new Mistake(`${what} should be an object, such as '{"bill": "B-1"}'`); return x as Record<string, any>; }

/** A file of this folder, even where a link would lead out of it. */
function readInside(root: string, path: string): string {
  const full = resolve(root, path); if (!existsSync(full)) throw new Mistake(`There is no file ${path}`);
  if (!realpathSync(full).startsWith(realpathSync(root) + sep)) throw new Mistake(`${path} is outside this folder: copy it in first`);
  return readFileSync(full, "utf8");
}

/** What the catalogue knows of a call, for the checker. A platform whose calls are not here is taken on trust. */
export function callIn(catalogue: Catalogue): (id: string) => KnownTo | undefined {
  const seen = new Map<string, KnownTo | undefined>();
  return (id) => {
    if (seen.has(id)) return seen.get(id);
    const o = catalogue.get(id), p = id.split(".")[0]!, k = o && knownCall(o);
    // What belongs to the connection, such as which company's books, is filled in by it.
    const got: KnownTo | undefined = k ? { effect: k.effect, ...(k.fields ? { fields: k.fields as Record<string, { open?: boolean }> } : {}), needs: o.params.filter((x) => x.required && x.in !== "header").map((x) => x.name) } : catalogue.platform(p) && !catalogue.operations(p).length ? { effect: "?" } : undefined;
    seen.set(id, got); return got;
  };
}
export interface Told extends FlowFinding { flow: string; file: string; line?: number }
export function checkFlows(files: FlowFile[], all: FlowFile[], here: Pick<Here, "catalogue">): Told[] {
  const call = callIn(here.catalogue), out: Told[] = [];
  for (const f of files) {
    const add = (x: FlowFinding, line = f.line(x.at)) => out.push({ ...x, flow: f.name, file: f.file, ...(line === undefined ? {} : { line }) });
    for (const x of f.faults) add({ kind: "shape", level: "stop", at: [], says: x.says }, x.line);
    if (f.faults.some((x) => !/its id should be/.test(x.says))) continue;
    const known: FlowKnown = { call, flows: all.filter((x) => x.agent === f.agent).map((x) => x.flow) };
    for (const x of checkFlow(f.flow, known)) add(x);
    for (const s of every(Array.isArray(f.flow.steps) ? f.flow.steps : [])) for (const c of [("do" in s ? s.do : []), s.undo, s.moved].flat() as unknown as (Step | undefined)[]) if (c && "call" in c && call(c.call)?.effect === "?") add({ kind: "call", level: "note", at: ["steps", s.id], says: `the calls of ${c.call.split(".")[0]} are not on this machine, so "${c.call}" was not looked at` });
  }
  return out;
}
const findingText = (f: Told): string => `${f.level === "stop" ? "wrong" : "note "}  ${f.file}${f.line ? `:${f.line}` : ""}  ${f.step ? `${f.step}: ` : ""}${f.says}${f.fixes?.length ? `\n         try: ${f.fixes.join("  or  ")}` : ""}`;

const DOES: Record<string, (s: any) => string> = {
  do: (s) => s.do.map((c: any) => c.call ?? (c.each ? `each of ${c.each}` : c.stop ? `stop: ${c.stop}` : c.code)).join(", then "), think: (s) => `a model gives ${Object.keys(s.gives).join(", ")}`,
  ask: (s) => `asks ${who(s.who)}: ${s.ask}`, wait: (s) => ("for" in s.wait ? `waits ${s.wait.for}` : "until" in s.wait ? `waits until ${s.wait.until}` : `waits for ${s.wait.event}${s.wait.within ? ` within ${s.wait.within}` : ""}`),
  choose: (s) => `${s.choose.map((c: any) => `${c.when} goes to ${c.go}`).join("; ")}; otherwise ${s.else}`, together: (s) => `${count(s.together.length, "line")} side by side, ${s.need === "all" ? "all needed" : `${s.need} needed`}`, each: (s) => `for each of ${s.each}, ${s.most} at most`,
  run: (s) => `starts ${s.run}${s.ends ? " and waits for it" : ""}`, hand: (s) => `${s.hand} passes to ${who(s.to)}`, clock: (s) => `${s.set}s the clock ${s.clock}`, stop: (s) => `stops: ${s.stop}`,
};
function outline(steps: FlowStep[], deep = 0): string[] {
  return steps.flatMap((s, i) => {
    const pad = "  ".repeat(deep + 1), kind = kindOf(s)!, extra = ways(s, steps[i + 1]?.id ?? "end").filter((w) => w.kind === "late" || w.kind === "no").map((w) => `${w.kind === "late" ? "late" : "a no"} goes to ${w.to}`);
    return [`${pad}${s.id}  ${s.title}${s.when ? `  (only if ${s.when})` : ""}`, `${pad}    ${DOES[kind]!(s)}`, ...[...extra, ...(s.then ? [`then ${s.then}`] : []), ...(s.undo ? [`undone by ${s.undo.map((c) => ("call" in c ? c.call : c.id)).join(", ")}`] : [])].map((x) => `${pad}    ${x}`), ...("together" in s ? s.together.flatMap((l, n) => [`${pad}  line ${n + 1}`, ...outline(l, deep + 2)]) : "each" in s ? outline(s.steps, deep + 1) : [])];
  });
}

// ---- trying one

interface Try { id: string; flow: Flow; others: Flow[]; at: string; run?: string; log: { at: string; what: string; says: string }[]; people: number; /** What calls answer, where practice should not make it up. */ records?: Record<string, unknown> }
const home = (root: string) => join(root, ".patchbay/flows");
function keep(root: string, t: Try): void { const dir = join(home(root), t.id); mkdirSync(dir, { recursive: true }); const hide = join(home(root), ".gitignore"); if (!existsSync(hide)) writeFileSync(hide, "*\n"); writeFileSync(join(dir, "try.json"), JSON.stringify(t)); }
const tried = (root: string): Try[] => (existsSync(home(root)) ? readdirSync(home(root)).filter((n) => existsSync(join(home(root), n, "try.json"))).sort().map((n) => JSON.parse(readFileSync(join(home(root), n, "try.json"), "utf8")) as Try) : []);
/** The platform said no, and would again. */
const refusal = (e: unknown): boolean => { const s = (e as { status?: number }).status; return typeof s === "number" ? s >= 400 && s < 500 && s !== 408 && s !== 429 : / refused: /.test((e as Error).message); };
/** Something of the right kind, where nobody has said what it should be. */
const madeUp = (gives: Record<string, Field>): Record<string, unknown> => Object.fromEntries(Object.entries(gives).map(([k, f]) => [k, f.choices?.[0] ?? ({ number: 1, whole: 1, "yes/no": true, date: "2026-01-05", list: [] } as Record<string, unknown>)[f.type] ?? "made up"]));

async function play(here: Here, t: Try, answers: Record<string, any>, how: { until?: string; begin?: { input: Record<string, unknown>; by: Person } }): Promise<Run> {
  const stop = how.until === undefined ? undefined : Date.parse(how.until); if (stop !== undefined && Number.isNaN(stop)) throw new Mistake(`"${how.until}" is not a time; write 2026-06-15 or 2026-06-15T09:00:00Z`);
  let at = Date.parse(t.at); const call = callIn(here.catalogue);
  const say = (what: string, says: string) => { t.log.push({ at: new Date(at).toISOString(), what, says }); };
  const left = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v])), next = (k: string) => { const v = left[k] ?? left["*"]; return Array.isArray(v) ? v.shift() : v; };
  const keeper = openFlows([t.flow, ...t.others], {
    store: fileStore(join(home(here.root), t.id, "kept"), () => at), now: () => new Date(at),
    effect: (s) => ("call" in s ? here.catalogue.get(s.call)?.effect ?? "write" : "read"),
    async do([s], scope) {
      if (!("call" in s!)) throw new Error("a step of your own code is not run in a try of a flow");
      const given = (fill(s.with ?? {}, scope) ?? {}) as Record<string, unknown>; say("call", `${s.call} ${JSON.stringify(given)}`);
      const lacks = (call(s.call)?.needs ?? []).filter((n) => given[n] === undefined); if (lacks.length) throw new Refused(`${s.call} cannot go without ${lacks.join(", ")}`);
      if (t.records && s.call in t.records) return { [s.id]: fill(t.records[s.call], { ...scope, given }) };
      try { return { [s.id]: await here.call(s.call, given, { on: "practice" }) }; } catch (e) { throw refusal(e) ? new Refused((e as Error).message) : e; }
    },
    async think(a) { const mine = next(idOf(a.key.split("/").slice(1).join("/"))), got = typeof mine === "object" && mine ? mine as Record<string, unknown> : madeUp(a.gives); say("think", `${a.say.split("\n")[0]!.slice(0, 160)} -> ${JSON.stringify(got)}${got === mine ? "" : " (made up; no model was asked)"}`); return got; },
    async ask(a) { say(a.again ? "remind" : "ask", `${who(a.who)}: ${a.say}`); return { who: who(a.who) }; },
    may: async () => true, async hear(n) { say("tell", `${who(n.who)}: ${n.say}`); }, tell() {}, spent: async () => ({ amount: 0, currency: t.flow.most?.spend?.currency ?? "USD" }),
  });
  let run = how.begin ? await keeper.start(t.flow.id, how.begin.input, { person: how.begin.by, start: "command" }) : (await keeper.get(t.run!))!;
  t.run = run.id;
  const steps = new Map(every(t.flow.steps).map((s) => [s.id, s]));
  for (let i = 0; i < 500 && !here.signal.aborted; i++) {
    if (run.state !== "running" && run.state !== "waiting") break;
    let went = false;
    for (const m of run.steps.filter((x) => x.state === "waiting")) {
      const s = steps.get(m.id); if (!s || !("ask" in s || "hand" in s || ("wait" in s && "event" in s.wait))) continue;
      const a = next(m.id); if (a === undefined) continue;
      if ("wait" in s && "event" in s.wait) { const [platform, ...event] = s.wait.event.split("."); say("event", `${s.wait.event} ${JSON.stringify(a)}`); await keeper.event(platform!, event.join("."), a === true ? {} : a); }
      else {
        const form = "form" in s && s.form ? { ...madeUp(s.form), ...(typeof a === "object" ? a.form ?? {} : {}) } : undefined, yes = typeof a === "object" ? a.yes !== false : !!a, person: Person = { id: `tried-${++t.people}`, name: `Person ${t.people}`, email: `person${t.people}@example.com` };
        say("answer", `${person.name} says ${yes ? "yes" : "no"} to ${m.id}`); await keeper.answer(run.id, m.path ?? m.id, { person, yes, ...(form ? { form } : {}) });
      }
      went = true; break;
    }
    if (!went) {
      const open = run.waits && run.waits.on !== "time", due = run.next ? Date.parse(run.next) : undefined;
      if (due === undefined || (stop === undefined ? open : due > stop)) break;
      at = Math.max(at, due); await keeper.tick(new Date(at));
    }
    const now = (await keeper.get(run.id))!; if (!went && now.next === run.next && JSON.stringify(now.steps) === JSON.stringify(run.steps)) break; run = now;
  }
  if (stop !== undefined) at = Math.max(at, stop);
  t.at = new Date(at).toISOString(); keep(here.root, t);
  return run;
}
function told(t: Try, run: Run, from = 0): Result {
  const waits = run.steps.filter((s) => s.state === "waiting").map((s) => s.id);
  return { ok: run.state !== "stuck", data: { try: t.id, run, log: t.log.slice(from), now: t.at }, text: [...t.log.slice(from).map((l) => `${l.at.slice(0, 16).replace("T", " ")}  ${l.what.padEnd(6)}  ${l.says}`), "", run.state === "waiting" ? `Waits at ${waits.join(", ")}. The clock stands at ${t.at}.` : `${run.state === "done" ? "Done" : run.state === "stuck" ? "Stuck" : "Stopped"} at ${t.at}${run.says ? `: ${run.says}` : ""}.`, `Tried on made-up records; nothing was sent to anybody. This try is ${t.id}.`].join("\n"), ...(run.state === "waiting" ? { next: [`patchbay flow answer ${t.id} '{"${waits[0]}": true}'`] } : {}) };
}

const flowArg = { name: "flow", about: "Its id, or agent/id; from `flow list`", type: "text" as const, place: true };
export const commands: Command[] = [
  {
    name: "flow list", about: "The flows and teams there are, with what starts each", does: "read", args: [],
    async run(_, here) {
      const flows = flowsIn(here.root), teams = teamsIn(here.root), data = { flows: flows.map((f) => ({ name: f.name, file: f.file, title: f.flow.title, about: f.flow.about, steps: every(Array.isArray(f.flow.steps) ? f.flow.steps : []).length, starts: (f.flow.starts ?? []).map((s) => s.on) })), teams: teams.map((t) => ({ name: t.name, file: t.file, how: t.team.how, members: (t.team.members ?? []).map((m) => m.agent) })) };
      return { data, text: [...data.flows.map((f) => `${f.name}  ${f.title}: ${count(f.steps, "step")}, started by ${f.starts.join(", ") || "nothing"}`), ...data.teams.map((t) => `${t.name}  a team (${t.how}) of ${t.members.join(", ")}`)].join("\n") || "There are no flows yet." };
    },
  },
  {
    name: "flow show", about: "One flow in words, step by step; with --json also where each step and line goes on a page", does: "read", args: [{ ...flowArg, required: true }],
    async run({ flow }, here) {
      const f = pick(here.root, flow), bad = checkFlows([f], flowsIn(here.root), here).filter((x) => x.level === "stop" && x.kind === "shape");
      if (bad.length) throw new Mistake(`${f.file} cannot be drawn yet:\n${bad.map(findingText).join("\n")}`, [`patchbay flow check ${f.name}`]);
      return { data: { name: f.name, file: f.file, flow: f.flow, layout: layout(f.flow) }, text: [`${f.flow.title}  ${f.file}`, f.flow.about, "", ...outline(f.flow.steps), "", `If it cannot go on, ${who(f.flow.stuck)} hears.`].join("\n") };
    },
  },
  {
    name: "flow check", about: "Finds steps nobody comes to, ways round without end, values that will not be there, wrong calls and times, and teams that go in circles", does: "read", args: [flowArg],
    async run({ flow }, here) {
      const all = flowsIn(here.root), files = flow ? [pick(here.root, flow)] : all, got = checkFlows(files, all, here), teams = flow ? [] : teamsIn(here.root);
      if (!files.length && !teams.length) throw new Mistake("There are no flows yet.", ["Write one as skills/design-a-flow/SKILL.md says, in flows/<id>.yaml"]);
      const byLead = Object.fromEntries(teams.map((t) => [t.lead, t.team]));
      for (const t of teams) { for (const x of t.faults) got.push({ kind: "shape", level: "stop", at: [], says: x.says, flow: t.name, file: t.file, ...(x.line ? { line: x.line } : {}) }); if (!t.faults.length) for (const x of checkTeam(t.team, t.lead, byLead)) got.push({ kind: "shape", level: x.level, at: x.at, says: `${x.at.at(-1)}: ${x.says}`, flow: t.name, file: t.file }); }
      got.sort((a, b) => (a.level === b.level ? 0 : a.level === "stop" ? -1 : 1));
      const stops = got.filter((x) => x.level === "stop").length, notes = got.length - stops;
      return { ok: !stops, data: { findings: got, flows: files.map((f) => f.name), teams: teams.map((t) => t.name) }, text: `${got.map(findingText).join("\n")}${got.length ? "\n\n" : ""}${count(files.length, "flow")}${teams.length ? ` and ${count(teams.length, "team")}` : ""}: ${stops ? `${stops} to put right` : "nothing wrong"}${notes ? `, ${count(notes, "note")}` : ""}` };
    },
  },
  {
    name: "flow run", about: "Tries a flow on made-up records with a clock that jumps, so weeks pass in a moment. Stops at a question nobody has answered", does: "files",
    args: [{ ...flowArg, required: true }, { name: "input", about: "What it is started with, as JSON", type: "text" }, { name: "answers", about: "By step, as JSON: true, false, {\"form\": {…}}, an event's body, or what a model would give; a list for one that comes round again; \"*\" for any other", type: "text" }, { name: "from", about: "The day and time it begins; now if left out", type: "text" }, { name: "until", about: "Lets time pass to here with nobody answering, to see reminders and what happens when it is late", type: "text" }, { name: "records", about: "What calls answer, by call id, as JSON; any other is answered by the practice platform", type: "text" }, { name: "with", about: "A file with any of these in it: { input, answers, from, until, records }", type: "text" }],
    async run({ flow, with: path, ...said }, here) {
      const { input, answers, from, until, records } = { ...(path ? json(readInside(here.root, path), path) : {}), ...Object.fromEntries(Object.entries(said).filter(([, v]) => v !== undefined)) } as Record<string, any>;
      const all = flowsIn(here.root), f = pick(here.root, flow), bad = checkFlows([f], all, here).filter((x) => x.level === "stop");
      if (bad.length) throw new Mistake(`${f.name} cannot be run yet:\n${bad.map(findingText).join("\n")}`, [`patchbay flow check ${f.name}`]);
      const at = from ? Date.parse(from) : Date.now(); if (Number.isNaN(at)) throw new Mistake(`"${from}" is not a time; write 2026-06-15 or 2026-06-15T09:00:00Z`);
      const given = input === undefined ? {} : json(input, "input"), wants = Object.entries(f.flow.input ?? {}).filter(([k, x]) => x.required && given[k] === undefined).map(([k]) => k);
      if (wants.length) throw new Mistake(`It is started with ${wants.join(", ")}.`, [`patchbay flow run ${f.name} --input '${JSON.stringify(Object.fromEntries(wants.map((k) => [k, "…"])))}'`]);
      const t: Try = { id: `${f.flow.id}-${randomBytes(3).toString("hex")}`, flow: f.flow, others: all.filter((x) => x.agent === f.agent && x.name !== f.name).map((x) => x.flow), at: new Date(at).toISOString(), log: [], people: 0, ...(records === undefined ? {} : { records: json(records, "records") }) };
      return told(t, await play(here, t, answers === undefined ? {} : json(answers, "answers"), { ...(until ? { until } : {}), begin: { input: given, by: { id: "starter", name: "Whoever started it", email: "starter@example.com" } } }));
    },
  },
  {
    name: "flow answer", about: "Goes on with a try that waits, with the answers it wants", does: "files",
    args: [{ name: "try", about: "From `flow runs`", type: "text", place: true, required: true }, { name: "answers", about: "By step, as JSON: '{\"approve\": true}'", type: "text", place: true }, { name: "until", about: "Lets time pass to here", type: "text" }],
    async run({ try: id, answers, until }, here) {
      const t = tried(here.root).find((x) => x.id === id); if (!t?.run) throw new Mistake(`There is no try "${id}".`, ["patchbay flow runs"]);
      const from = t.log.length; return told(t, await play(here, t, answers === undefined ? {} : json(answers, "answers"), until ? { until } : {}), from);
    },
  },
  {
    name: "flow runs", about: "The tries of flows made on this machine, and where each stands", does: "read", args: [flowArg],
    async run({ flow }, here) {
      const rows = [];
      for (const t of tried(here.root)) { if (flow && t.flow.id !== String(flow).split("/").at(-1)) continue; const run = t.run ? await openFlows([t.flow, ...t.others], { store: fileStore(join(home(here.root), t.id, "kept")), now: () => new Date(t.at), do: async () => ({}), think: async () => ({}), ask: async () => ({ who: "" }), tell() {} }).get(t.run) : undefined; if (run) rows.push({ try: t.id, flow: t.flow.id, title: t.flow.title, now: t.at, run }); }
      return { data: rows, text: rows.map((r) => `${r.try}  ${r.run.state}${r.run.at.length && r.run.state === "waiting" ? ` at ${r.run.at.join(", ")}` : ""}  ${r.run.says ?? r.title}`).join("\n") || "No flow has been tried yet.", ...(rows.length ? {} : { next: ["patchbay flow list"] }) };
    },
  },
];
