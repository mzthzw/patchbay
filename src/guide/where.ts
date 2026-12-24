// Where an agent stands, the one question that matters now, and what an answer changes. Nothing is remembered here: the same
// blueprint always gives the same question.
import { between } from "../blueprint/versions.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Blueprint } from "../blueprint/types.ts";
import { Mistake } from "../cli/types.ts";
import { nearest } from "../blueprint/words.ts";
import type { StepId } from "../server/api.ts";
import { questions, Unfit, type Question } from "./asks.ts";
import { whole } from "./lay.ts";
import { marks } from "./parts.ts";
import type { Ask, Changed, Done, Seen, Settled, Where } from "./types.ts";

export const STEPS: StepId[] = ["job", "platforms", "actions", "connect", "knowledge", "rules", "guards", "flow", "front", "try", "write"];
export interface Mode { level?: "basic" | "advanced"; step?: StepId }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Stand = { by: Settled["by"]; value: unknown; why?: string; usual?: true };

/** Whether a question is settled, by whom, and what the answer was. */
function stands(q: Question, b: Partial<Blueprint>, mode: Mode): Stand | undefined {
  const mark = b.guide?.[q.ask.id] as Settled | undefined, value = mark?.value ?? q.now;
  // More went in since the guide kept what there was.
  if (q.ask.id === "added") return mark && mark.by !== "person" && Array.isArray(mark.value) && q.ask.choices!.every((c) => (mark.value as string[]).includes(c.id)) ? { by: mark.by, value, ...(mark.why ? { why: mark.why } : {}) } : undefined;
  if (q.ask.kind === "wait" || q.ask.id.startsWith("settings.") && q.now === undefined) return undefined;
  if (mark && value !== undefined) return { by: mark.by, value, ...(mark.why ? { why: mark.why } : {}) };
  if (q.known !== undefined) return { by: "known", value: q.now ?? q.ask.pick?.value, why: q.known };
  // Written by hand, with no guide in it: what is in the file was meant.
  if (!b.guide && q.now !== undefined) return { by: "known", value: q.now, why: "It is in the file" };
  if (mode.level === "basic" && q.ask.level === "advanced" && q.ask.pick) return { by: "guide", value: q.ask.pick.value, why: q.ask.pick.why, usual: true };
  return undefined;
}

/** What only a person can settle. */
export const forPerson = (a: Ask) => a.kind === "secret" || a.kind === "wait" || !a.pick;

const said = (q: Question, value: unknown) => { try { return q.did(value); } catch { return q.ask.ask; } };
/** The question as it is shown, with Basic's words in place of the others where there are any. */
export function worded(a: Ask, level: Mode["level"]): Ask {
  if (level !== "basic" || !a.plain) return a;
  const p = a.plain;
  return { ...a, ask: p.ask ?? a.ask, why: p.why ?? a.why, ...(a.choices ? { choices: a.choices.map((c) => (p.choices?.[c.id] ? { id: c.id, ...(c.logo ? { logo: c.logo } : {}), ...p.choices[c.id]! } : c)) } : {}) };
}

export function where(seen: Seen, shelf: Shelf, mode: Mode = {}): Where { return stand(questions(seen, shelf), seen, mode); }

function stand(all: Question[], seen: Seen, mode: Mode): Where {
  const b = whole(seen.blueprint), settled: Where["settled"] = [], open: Question[] = [];
  for (const q of all) {
    const s = stands(q, seen.blueprint, mode);
    if (s) settled.push({ ask: worded(q.ask, mode.level), value: s.value, by: s.by, did: said(q, s.value), ...(s.why ? { why: s.why } : {}), ...(s.usual ? { usual: true as const } : {}) });
    else open.push(q);
  }
  const due = open.filter((q) => q.ask.before !== "never"), mine = mode.step ? open.filter((q) => q.ask.step === mode.step) : due, next = mine[0];
  const also = next ? mine.slice(1).filter((q) => q.group === next.group && (next.group !== next.ask.step || q.ask.before === next.ask.before) && q.ask.kind !== "table").slice(0, 3) : [];
  const stop = (seen.problems ?? []).filter((p) => p.level === "stop"), asked = new Set(due.filter((q) => q.ask.before === "try").map((q) => q.ask.step));
  const has: Partial<Record<StepId, boolean>> = { knowledge: !!b.knowledge?.length || all.some((q) => q.ask.step === "knowledge"), flow: !!b.flows?.length, connect: b.platforms.length > 0, guards: (seen.risks?.length ?? 0) > 0 || all.some((q) => q.ask.step === "guards"), front: b.fronts.length > 0 || all.some((q) => q.ask.step === "front") };
  const finished = (step: StepId) => (step === "try" ? !!seen.tests?.length && seen.tests.every((t) => t.passed) : step === "write" ? !!seen.written : true);
  return {
    agent: b.name ?? "",
    steps: STEPS.map((step) => { const left = due.filter((q) => q.ask.step === step).length, now = next ? next.ask.step === step : false; return { step, left, state: now ? "now" : has[step] === false ? "not needed" : left || !finished(step) ? "later" : "done" }; }),
    ...(next ? { next: worded(next.ask, mode.level) } : {}), also: also.map((q) => worded(q.ask, mode.level)), settled,
    works: (seen.tests ?? []).filter((t) => t.passed).map((t) => t.name), left: due.length,
    ...(mode.level === "basic" ? { forYou: settled.filter((s) => s.usual).length } : {}),
    // The checker speaks of what is missing too. While there is a question for it, the question is enough.
    problems: stop.filter((p) => !p.open && !asked.has(p.step) && !(p.step === "actions" && asked.has("platforms"))),
  };
}

export interface How { by?: "person" | "agent"; why?: string; now?: string; level?: Mode["level"] }

function find(all: Question[], id: string): Question {
  const q = all.find((x) => x.ask.id === id); if (q) return q;
  const near = nearest(id, all.map((x) => x.ask.id), 3, 0.3);
  throw new Mistake(`there is no question "${id}" for this agent${near.length ? `; nearest: ${near.join(", ")}` : ""}`);
}
const now = (how: How) => how.now ?? new Date().toISOString();

/** The agent with one question settled. */
function settle(q: Question, seen: Seen, shelf: Shelf, value: unknown, by: Settled["by"], how: How): { blueprint: Blueprint; done: Done } {
  const b = whole(seen.blueprint), why = how.why;
  let after: Blueprint;
  try { after = by === "guide" && q.ask.id === "added" ? structuredClone(b) : q.set(value); } catch (e) { if (e instanceof Unfit) throw new Mistake(e.message.replace(/[.]$/, "")); throw e; }
  const put = marks(b, after, by, { ...(why ? { why } : {}), now: now(how) }), run = q.run?.(value);
  after.guide = { ...after.guide };
  for (const [k, v] of Object.entries(put)) if (v === null) delete after.guide[k]; else after.guide[k] = v as never;
  if (!run?.again) {
    // An answer the agent itself shows need not be written twice.
    const next = questions({ ...seen, blueprint: after }, shelf).find((x) => x.ask.id === q.ask.id), mark: Settled = { ...(after.guide[q.ask.id] as Settled | undefined), by, ...(why ? { why } : {}) };
    if (!next || !same(next.now, value)) mark.value = value; else delete mark.value;
    if (by === "person") delete mark.why;
    after.guide[q.ask.id] = mark as never;
  }
  const done: Done = { ask: q.ask.id, value, patch: between(seen.blueprint, trim(after, seen.blueprint)) as Record<string, unknown>, did: q.did(value), ...(why ? { why } : {}), ...(run ? { run } : {}) };
  return { blueprint: after, done };
}
/** What `whole` filled in to work with is not part of anybody's answer. */
function trim(after: Blueprint, was: Partial<Blueprint>): Partial<Blueprint> {
  const empty = whole(undefined) as unknown as Record<string, unknown>, out = { ...after } as unknown as Record<string, unknown>;
  for (const k of Object.keys(empty)) if ((was as Record<string, unknown>)[k] === undefined && same(out[k], empty[k])) delete out[k];
  return out as Partial<Blueprint>;
}

/** What an answer changes. In Basic the last one also writes down what was settled for them. */
export function answer(seen: Seen, shelf: Shelf, id: string, value: unknown, how: How = {}): Changed {
  const all = questions(seen, shelf), first = settle(find(all, id), seen, shelf, value, how.by ?? "person", how), done = [first.done];
  let blueprint = first.blueprint;
  if (how.level === "basic" && !where({ ...seen, blueprint }, shelf, { level: "basic" }).left) { const rest = decide({ ...seen, blueprint }, shelf, "all", { ...how, level: undefined }); done.push(...rest.done); blueprint = rest.blueprint; }
  return whatChanged(seen, blueprint, done);
}
const whatChanged = (seen: Seen, blueprint: Blueprint, done: Done[]): Changed => ({ done, blueprint, patch: between(seen.blueprint, trim(blueprint, seen.blueprint)) as Record<string, unknown> });

/**
 * "You decide": for one question, a step, or all that is left. Each is settled with the guide's own pick and its reason, and
 * can be changed afterwards. What only a person knows stays open.
 */
export function decide(seen: Seen, shelf: Shelf, which: string, how: How = {}): Changed {
  const done: Done[] = [], skip = new Set<string>(); let blueprint = whole(seen.blueprint) as Blueprint, now_: Seen = seen;
  for (let i = 0; i < 200; i++) {
    const all = questions(now_, shelf);
    if (!i && which !== "all" && !STEPS.includes(which as StepId)) { const q = find(all, which); if (forPerson(q.ask)) throw new Mistake(`only you can answer "${q.ask.ask}"`); }
    const q = all.find((x) => !skip.has(x.ask.id) && !forPerson(x.ask) && (which === x.ask.id || (which === "all" && x.ask.before !== "never" || which === x.ask.step) && !stands(x, now_.blueprint, {})));
    if (!q) break;
    skip.add(q.ask.id);
    const r = settle(q, now_, shelf, q.ask.pick!.value, "guide", { ...how, why: q.ask.pick!.why });
    done.push(r.done); blueprint = r.blueprint; now_ = { ...now_, blueprint: trim(blueprint, seen.blueprint) as Blueprint };
    if (which === q.ask.id) break;
  }
  return whatChanged(seen, blueprint, done);
}

/** The question as it stands, answered or not, so that an answer can be changed. */
export function askOf(seen: Seen, shelf: Shelf, id: string, level?: Mode["level"]): Ask { return worded(find(questions(seen, shelf), id).ask, level); }
