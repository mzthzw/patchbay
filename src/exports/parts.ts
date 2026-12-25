// Everything in a blueprint an output has to account for, and the check that it did. An exporter cannot leave a part out, or
// make calls with somebody else's rights, without this saying so.
import type { FlowStep } from "../flows/types.ts";
import type { Step } from "../blueprint/types.ts";
import type { Problem } from "../server/api.ts";
import { approvalsOf, capsOf } from "../runtime/settings.ts";
import { quietOf } from "../runtime/quiet.ts";
import { bookOnMoney } from "./coins.ts";
import { readFlow } from "./flows.ts";
import { rulesCode } from "./rules.ts";
import type { Carry, Login, Out, Whole } from "./types.ts";

export interface Part { at: string; says: string; /** Its id in the catalogue, not its alias here. */ platform?: string }

const keyOf = (p: { id: string; alias?: string }) => p.alias ?? p.id;

const LIMITS = { writes: "how many changes it makes in one run", sends: "how many messages it sends in one run", samePerson: "how often it writes to one person in a week by itself", recordDay: "how often it changes one record in a day", personDay: "how many messages one person may write to it in a day", talk: "how many messages one conversation takes" };

/** Whether anything it may do moves money: a step of a tool or a flow, or a call it finds by itself. */
export const movesMoney = (whole: Whole): boolean => Object.entries(whole.calls).some(([id, o]) => o.effect === "money" && [whole.blueprint.tools, whole.blueprint.flows ?? [], whole.blueprint.reach ?? []].some((x) => JSON.stringify(x).includes(id.split(".").slice(1).join("."))));

/** Every part, by the name its line in `carries` has. */
export function partsOf(whole: Whole): Part[] {
  const b = whole.blueprint, out: Part[] = [];
  const add = (at: string, says: string, platform?: string) => { out.push({ at, says, ...(platform ? { platform } : {}) }); };
  const idOf = (name: string) => (b.platforms.find((p) => keyOf(p) === name) ?? b.platforms.find((p) => p.id === name))?.id;
  /** The platform a call id starts with, whether by its own name or its alias. */
  const home = (call: string) => idOf(call.split(".")[0]!);
  add("instructions", "what it is told"); add("model", `the model, ${b.model.id}`);
  b.starts.forEach((s, i) => add(`starts.${i}`, `start: ${s.on}`, "platform" in s ? idOf(s.platform) : "call" in s ? home(s.call) : undefined));
  for (const p of b.platforms) { add(`platforms.${keyOf(p)}`, `sign-in to ${keyOf(p)}`, p.id); if (p.as === "person") add(`platforms.${keyOf(p)}.rights`, `each person's own rights in ${keyOf(p)}`, p.id); }
  const steps = (all: Step[], at: string) => { for (const s of all) { add(`${at}.${s.id}`, `step ${s.id}`, "call" in s ? home(s.call) : undefined); if ("each" in s) steps(s.do, `${at}.${s.id}.do`); } };
  for (const t of b.tools) { add(`tools.${t.name}`, `tool ${t.name}`); steps(t.steps, `tools.${t.name}.steps`); }
  for (const r of b.reach ?? []) add(`reach.${r.platform}`, `calls it finds by itself in ${r.platform}`, idOf(r.platform));
  for (const k of b.knowledge ?? []) add(`knowledge.${k.base}`, `knowledge: ${k.base}`);
  for (const s of Object.keys(b.settings ?? {})) add(`settings.${s}`, `setting ${s}`);
  const flow = (all: FlowStep[], at: string) => {
    for (const s of all) {
      add(`${at}.${s.id}`, `flow step ${s.id}`);
      if (Array.isArray(s.undo)) steps(s.undo, `${at}.${s.id}.undo`);
      if ("moved" in s && Array.isArray(s.moved)) steps(s.moved, `${at}.${s.id}.moved`);
      if ("do" in s) steps(s.do, `${at}.${s.id}.do`);
      if ("together" in s) s.together.forEach((x) => flow(x, `${at}.${s.id}.together`));
      if ("steps" in s) flow(s.steps, `${at}.${s.id}.steps`);
    }
  };
  for (const f of b.flows ?? []) { add(`flows.${f.id}`, `flow ${f.id}`); f.starts.forEach((s, i) => add(`flows.${f.id}.starts.${i}`, `start of ${f.id}: ${s.on}`, "platform" in s ? idOf(s.platform) : "call" in s ? home(s.call) : undefined)); flow(f.steps, `flows.${f.id}.steps`); for (const c of Object.keys(f.clocks ?? {})) add(`flows.${f.id}.clocks.${c}`, `clock ${c} of ${f.id}`); }
  for (const m of b.memory ?? []) add(`memory.${m.about}`, `memory of each ${m.about}`);
  for (const [k, v] of Object.entries(b.abilities ?? {})) if (v && !(Array.isArray(v) && !v.length)) add(`abilities.${k}`, `ability: ${k}`);
  for (const m of b.team?.members ?? []) add(`team.${m.agent}`, `team member ${m.agent}`);
  add("rules.ask", "asking before it writes");
  if (b.rules.approver) add("rules.approver", "who says yes");
  if (b.rules.runs === "approver") add("rules.runs", "whose sign-in a call is made with once somebody has said yes");
  if (b.rules.never?.length) add("rules.never", "what it may never do");
  if (b.rules.spend) add("rules.spend", "how much money it may move in a day");
  if (b.rules.hide?.length) add("rules.hide", "details kept out of logs");
  // These three hold without being set, so an output that leaves one out has to say so.
  if (b.tools.length || b.flows?.length || b.guards?.outside) add("guards.outside", "values that only somebody outside wrote");
  if (b.guards?.links || b.guards?.outside !== "mark") add("guards.links", "the addresses it may put in an answer");
  if (b.guards?.twice !== "mark" && movesMoney(whole)) add("guards.twice", "asking before the same money goes out a second time within six days");
  if (b.guards?.own?.length) add("guards.own", "fields that must be the person's own");
  if (b.guards?.limits?.length) add("guards.limits", "how much it may do in one go or one day");
  // Its settings. Those that decide about money come first.
  const { two, notOwn, standIn, remind, expires, nobody } = approvalsOf(b), caps = capsOf(b);
  if (caps.amount) add("limits.amount", `the most it ever moves in one go, ${caps.amount.most} ${caps.amount.currency}`);
  if (two) add("approvals.two", `two people for what moves more than ${two.over} ${two.currency}`);
  if (notOwn === "no") add("approvals.notOwn", "nobody says yes to money they asked for themselves");
  if (standIn) add("approvals.standIn", "who stands in for somebody who does not answer or may not say yes");
  if (expires) add("approvals.expires", `how long a question stands, ${expires}`);
  if (nobody && nobody !== "stop") add("approvals.nobody", "what follows when nobody answers");
  if (remind) add("approvals.remind", "reminding whoever has not answered");
  for (const [k, says] of Object.entries(LIMITS)) if (caps[k as keyof typeof LIMITS] !== undefined) add(`limits.${k}`, says);
  for (const p of b.platforms) if (p.perDay !== undefined) add(`platforms.${keyOf(p)}.perDay`, `at most ${p.perDay} requests to ${keyOf(p)} in a day`, p.id);
  if (quietOf(b).length) add("work.quiet", "hours in which it writes to nobody by itself");
  if (b.handover) { add("handover", "handing over to a person"); b.handover.to.forEach((d, i) => add(`handover.to.${i}`, `handing over to ${d.who}`)); }
  if (b.watch) { add("watch", "telling somebody when it cannot go on"); if (b.watch.alarm) add("watch.alarm", "telling somebody when it is not running at all"); }
  for (const book of whole.books) for (const r of book.rules) add(`rules.books.${book.name}.${r.id}`, `rule ${r.id}`);
  for (const f of b.fronts) add(`fronts.${f.id}`, `where people meet it: ${f.id}`);
  for (const t of b.tests) add(`tests.${t.name}`, `test: ${t.name}`);
  return out;
}

/** Thrown by `write` where an agent cannot be put into a target as it stands. */
export class Unwritable extends Error { readonly problems: Problem[]; constructor(says: string, problems: Problem[]) { super(says); this.problems = problems; } }
const stop = (at: string, says: string): Problem => ({ at, step: "write", level: "stop", says });

/** What an output left unsaid. An empty list is the least any exporter must reach. */
export function unsaid(whole: Whole, carries: Carry[], out: Pick<Out, "name" | "each">, logins?: Login[]): Problem[] {
  const by = new Map(carries.map((c) => [c.at, c])), problems: Problem[] = [];
  for (const p of partsOf(whole)) if (!by.has(p.at)) problems.push(stop(p.at, `nothing says how ${p.says} is carried to ${out.name}`));
  for (const c of carries) if (c.how === "not" && !c.so?.trim()) problems.push(stop(c.at, `it cannot be done in ${out.name}, and nothing says what to do instead`));
  for (const use of whole.blueprint.platforms) {
    if (use.as !== "person") continue;
    const name = keyOf(use), at = `platforms.${name}.rights`, line = by.get(at);
    const shared = (logins ?? []).some((l) => l.platform === name && l.whose === "one for all");
    if (!line) continue;
    if (line.how !== "not" && out.each.how === "not") problems.push(stop(at, `${out.name} makes every call with one login, and the line for ${name} does not say so`));
    // One login beside each person's own is right for starts with nobody there, and still has to be said.
    if ((line.how === "not" || shared) && !line.so?.trim()) problems.push(stop(at, `calls to ${name} are made with one login for all, and nothing says whose rights that gives people`));
  }
  return problems;
}

/** The line for a platform people sign in to as themselves, in a target that has only one login for all. */
export const oneForAll = (name: string, title: string, target: string): Carry => ({
  at: `platforms.${name}.rights`, says: `${target} makes every ${title} call with one stored login`, how: "not",
  so: `Whoever talks to the agent can do in ${title} what that one account can do, and ${title} records the account and not the person. Give the account the fewest rights that will do, or write the output with the small service, which keeps each person's own sign-in.`,
});
/** Whether an amount decides something: who is asked, or whether it goes at all. What it may move in a day is added up by itself, and is not one of these. */
export function byAmount(whole: Whole): boolean {
  const b = whole.blueprint;
  return movesMoney(whole) && (!!capsOf(b).amount || !!approvalsOf(b).two || !!b.handover?.over || b.tools.some((t) => typeof t.ask === "object") || whole.books.some((k) => bookOnMoney(k) || k.rules.some((r) => /amount|total|price|value/i.test(r.when ?? "") && /[<>]/.test(r.when ?? ""))));
}
/** Whether an agent, or one of its team, begins by itself and can then ask for a yes with nobody named who gives it. */
export function unnamed(all: Whole[]): boolean {
  const begins = all.some(({ blueprint: b }) => [...b.starts, ...(b.flows ?? []).flatMap((f) => f.starts)].some((s) => s.on !== "message" && s.on !== "agent"));
  return begins && all.some((w) => rulesCode(w).asked.some((a) => a.key === "person") || (w.blueprint.flows ?? []).some((f) => readFlow(w, f).whos.includes("person")));
}
