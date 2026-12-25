// Whether a flow can run to its end, before it is started: one a person drew, or a plan an agent has just written. It takes
// nothing for granted about the shape, and looks for steps nobody comes to, ways round without end, and values that will
// not be there when they are read.
import type { Field, Step } from "../blueprint/types.ts";
import { working } from "../rules/days.ts";
import { dotted, parse, type Node } from "../rules/language.ts";
import type { Who } from "../rules/types.ts";
import { expressions, paths } from "../runtime/values.ts";
import { span } from "./time.ts";
import type { Flow, FlowStep, StepKind } from "./types.ts";
import { BRACES, children } from "./parts.ts";

export interface FlowFinding {
  kind: "shape" | "name" | "condition" | "time" | "never" | "round" | "not there" | "waits" | "undo" | "call" | "limit";
  /** stop: it cannot be started like this. note: worth a look. */
  level: "stop" | "note";
  /** Where: ["steps", "pay", "late", "go"]. */
  at: string[]; step?: string; says: string; fixes?: string[];
}
/** What is known around it. What is left out is taken on trust. */
export interface FlowKnown {
  /** Every flow of the agent, this one included or not. */
  flows?: Flow[];
  /** Nothing back: there is no such call. */
  call?(id: string): KnownTo | undefined;
  /** The agent's tools, and whether each writes. */
  tools?: Record<string, boolean>;
  bases?: string[]; members?: string[]; settings?: string[];
}
/** `fields`: every field by its path, "Invoices.Status"; `open` where any name will do inside it. Absent: not known. `needs`: those it cannot go without. */
export interface KnownTo { effect: string; fields?: Record<string, { open?: boolean }>; needs?: string[] }
export const KINDS: Record<StepKind, { needs: string[]; may: string[] }> = {
  do: { needs: ["do"], may: [] }, think: { needs: ["think", "gives"], may: ["agent", "tools", "bases"] },
  ask: { needs: ["ask", "who"], may: ["form", "remind", "within", "late", "no", "pauses"] }, wait: { needs: ["wait"], may: ["pauses"] },
  choose: { needs: ["choose", "else"], may: [] }, together: { needs: ["together", "need"], may: [] }, each: { needs: ["each", "steps", "most"], may: ["at"] },
  run: { needs: ["run"], may: ["with", "ends"] }, hand: { needs: ["hand", "to", "say"], may: ["from", "form", "remind", "within", "late", "no"] }, clock: { needs: ["clock", "set"], may: [] }, stop: { needs: ["stop"], may: [] },
};
const COMMON = ["id", "title", "when", "then", "undo", "moved", "again"];
export const kindOf = (s: FlowStep): StepKind | undefined => (Object.keys(KINDS) as StepKind[]).find((k) => k in s);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const WRITES = (e: string | undefined) => e !== undefined && e !== "read";
/** Steps after which a run may go on: the next, or where it says. `gives` is no where the step was left with nothing. */
export interface Way { to: string; kind: "next" | "choose" | "late" | "no"; when?: string; gives: boolean; /** Which choice, counted from 1. */ n?: number }
export function ways(s: FlowStep, next: string): Way[] {
  if ("choose" in s) return [...s.choose.map((c, i): Way => ({ to: c.go, kind: "choose", when: c.when, gives: true, n: i + 1 })), { to: s.else, kind: "choose", when: "else", gives: true }];
  if ("stop" in s) return [];
  const out: Way[] = [{ to: s.then ?? next, kind: "next", gives: true }];
  const late = "wait" in s ? ("event" in s.wait ? s.wait.late : undefined) : "ask" in s || "hand" in s ? s.late : undefined;
  if (late && "go" in late) out.push({ to: late.go, kind: "late", gives: false });
  if (("ask" in s || "hand" in s) && s.no && "go" in s.no) out.push({ to: s.no.go, kind: "no", gives: true });
  return out;
}
const near = (x: string, among: Iterable<string>): string[] => [...among].filter((y) => typeof x === "string" && typeof y === "string").map((y) => ({ y, d: apart(x.toLowerCase(), y.toLowerCase()) })).filter((o) => o.d <= Math.max(2, x.length * 0.35)).sort((a, b) => a.d - b.d).slice(0, 2).map((o) => o.y);
function apart(a: string, b: string): number { let row = [...Array(b.length + 1).keys()]; for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]!; }

/** Every name a condition reads, and whether it copes with it not being there. */
export function reads(n: Node, safe = false, inside = false): { path: string[]; safe: boolean; inside: boolean }[] {
  const at = dotted(n);
  if (at) return [{ path: at, safe, inside }];
  switch (n.k) {
    case "get": return reads(n.of, safe, inside);
    case "index": return [...reads(n.of, safe, inside), ...reads(n.i, false, inside)];
    case "filter": return [...reads(n.of, safe, inside), ...reads(n.test, false, true)];
    case "list": return n.items.flatMap((x) => reads(x, safe, inside));
    case "empty": return reads(n.of, true, inside);
    case "call": return [...n.args.flatMap((x, i) => reads(x, n.fn === "or" ? i === 0 || safe : safe, inside || (i === 1 && ["count", "sum", "any", "every"].includes(n.fn)))), ...Object.values(n.named).flatMap((x) => reads(x, false, inside))];
    case "and": case "or": case "cmp": case "sum": return [...reads(n.a, safe, inside), ...reads(n.b, safe, inside)];
    case "not": case "neg": case "works": case "clock": return reads(n.of, safe, inside);
    default: return [];
  }
}

interface Around { always: Map<string, FlowStep>; some: Map<string, FlowStep>; item: boolean; was: boolean }
export function checkFlow(flow: Flow, known: FlowKnown = {}): FlowFinding[] {
  const out: FlowFinding[] = [], all = new Map<string, { s: FlowStep; list: FlowStep[]; at: string[] }>();
  const add = (kind: FlowFinding["kind"], level: "stop" | "note", at: string[], says: string, fixes?: string[]) => { const step = at[0] === "steps" ? at[1] : undefined; out.push({ kind, level, at, ...(step ? { step } : {}), says, ...(fixes?.length ? { fixes } : {}) }); };
  if (!isObject(flow) || !Array.isArray(flow.steps)) return [{ kind: "shape", level: "stop", at: [], says: "a flow is an id, a title, what starts it, its input, its steps and who hears when it is stuck" }];
  for (const k of ["id", "title", "stuck"] as const) if (!flow[k]) add("shape", "stop", [k], k === "stuck" ? "it does not say who hears when it is stuck" : `it has no ${k}`);
  if (!flow.steps.length) add("shape", "stop", ["steps"], "it has no steps");
  const input: Record<string, Field> = isObject(flow.input) ? flow.input as Record<string, Field> : {}, clocks = flow.clocks ?? {}, dates = flow.dates ?? {};
  const time = (text: unknown, at: string[]): number | undefined => { try { const s = span(String(text)); return s.n * ({ minute: 1, hour: 60, "working hour": 180, day: 1440, "working day": 2016, week: 10080, month: 43800, year: 525600 } as const)[s.unit]; } catch (e) { add("time", "stop", at, (e as Error).message); return undefined; } };
  try { working(flow.calendar); } catch (e) { add("time", "stop", ["calendar"], (e as Error).message); }

  // ---- shape first: the rest reads only what is sound
  const sound = (steps: unknown, at: string[]): boolean => {
    if (!Array.isArray(steps)) { add("shape", "stop", at, "these should be steps in a list"); return false; }
    let good = true;
    for (const [i, s] of steps.entries()) {
      const id = isObject(s) && typeof s.id === "string" && s.id ? s.id : undefined, here = ["steps", id ?? `${i + 1}`], bad = (says: string, more: string[] = []) => { add("shape", "stop", [...here, ...more], says); good = false; };
      if (!isObject(s) || !id) { bad("a step is an id, a title and one thing to do"); continue; }
      if (!/^[A-Za-z][\w-]*$/.test(id)) bad(`"${id}" cannot be read in a condition; use letters, numbers and _`, ["id"]);
      if (id === "end") bad(`no step can be called "end": that is the end of the list`, ["id"]);
      if (all.has(id)) bad(`two steps are called "${id}"`, ["id"]);
      if (typeof s.title !== "string" || !s.title) add("shape", "note", [...here, "title"], "it has no title, and people will see its id");
      const kinds = (Object.keys(KINDS) as StepKind[]).filter((k) => k in s);
      if (kinds.length !== 1) { bad(kinds.length ? `it is both ${kinds.join(" and ")}: make them two steps` : `it does nothing; give it one of ${Object.keys(KINDS).join(", ")}`); continue; }
      const k = KINDS[kinds[0]!];
      for (const n of k.needs) if (s[n] === undefined) bad(`it needs ${n}`, [n]);
      for (const n of Object.keys(s)) if (!COMMON.includes(n) && !k.needs.includes(n) && !k.may.includes(n)) bad(`"${n}" does not belong in a step that has ${kinds[0]}`, [n]);
      for (const n of ["do", "undo", "moved"]) if (s[n] !== undefined && (!Array.isArray(s[n]) || (s[n] as unknown[]).some((x) => !isObject(x) || typeof x.id !== "string" || !["call", "each", "stop", "code"].some((y) => y in x)))) bad(`${n} is a list of calls, each with an id`, [n]);
      if (isObject(s.wait) ? ["for", "until", "event"].filter((x) => x in (s.wait as object)).length !== 1 : "wait" in s) bad("it waits for one thing: for a time, until a day, or for an event", ["wait"]);
      if ("choose" in s && (!Array.isArray(s.choose) || !s.choose.length || s.choose.some((c) => !isObject(c) || typeof c.when !== "string" || typeof c.go !== "string"))) bad("each choice is a when and a go", ["choose"]);
      if ("together" in s && (!Array.isArray(s.together) || !s.together.length)) bad("it is a list of lines, each a list of steps", ["together"]);
      if ("most" in s && !(Number.isInteger(s.most) && (s.most as number) > 0)) bad("most is a whole number: how many it may go over", ["most"]);
      if (!good && !Array.isArray(s.steps) && !Array.isArray(s.together)) continue;
      all.set(id, { s: s as unknown as FlowStep, list: steps as FlowStep[], at: here });
      if (Array.isArray(s.together)) for (const l of s.together) good = sound(l, [...here, "together"]) && good;
      if ("each" in s) good = sound(s.steps, [...here, "steps"]) && good;
    }
    return good;
  };
  if (!sound(flow.steps, ["steps"])) return out;

  // ---- names and conditions
  const ROOTS = ["input", "steps", "person", "setting", "today", "now", "dates", "clocks", "run"];
  const inner = (s: FlowStep): string[] | undefined => "do" in s ? s.do.map((x) => x.id) : "think" in s ? Object.keys(s.gives) : "ask" in s ? ["yes", "who", "email", "at", "all", ...Object.keys(s.form ?? {})] : "hand" in s ? ["yes", "who", "email", "at", "n", "from", ...Object.keys(s.form ?? {})] : "run" in s ? ["run", "state", "steps"] : "clock" in s ? ["state", "left", "due", "began"] : "wait" in s && !("event" in s.wait) ? ["at"] : undefined;
  const name = (path: string[], safe: boolean, at: string[], a: Around, inside: boolean, more: string[] = []) => {
    const [root, first, second] = path as [string, string | undefined, string | undefined], roots = [...ROOTS, ...(a.item ? ["item"] : []), ...(a.was ? ["was"] : []), ...more];
    if (!roots.includes(root)) { if (inside) return; add("name", "stop", at, `nothing here is called "${root}"${root === "item" ? "; an item is there only inside an each" : root === "event" ? "; an event is read in the test of the wait, and after it as steps.<the wait>" : ""}`, near(path.join("."), [...Object.keys(input).map((x) => `input.${x}`), ...roots])); return; }
    if (!first) return;
    if (root === "input" && !input[first]) add("name", "stop", at, `it is started with no "${first}"`, near(first, Object.keys(input)).map((x) => `input.${x}`));
    if (root === "input" && input[first] && !input[first].required && !safe) add("not there", "note", at, `input.${first} may be left out, and the run would stop here`, [`or(input.${first}, …)`]);
    if ((root === "dates" || root === "was") && !dates[first]) add("name", "stop", at, `it has no date called "${first}"`, near(first, Object.keys(dates)));
    if (root === "clocks" && !clocks[first]) add("name", "stop", at, `it has no clock called "${first}"`, near(first, Object.keys(clocks)));
    if (root === "setting" && known.settings && !known.settings.includes(first)) add("name", "stop", at, `the agent has no setting "${first}"`, near(first, known.settings));
    if (root !== "steps") return;
    const there = all.get(first);
    if (!there) return add("name", "stop", at, `there is no step "${first}"`, near(first, all.keys()));
    if (!a.some.has(first)) return add("not there", "stop", at, at[1] === first ? `it reads what it has not given yet` : `"${first}" is never done by then: it comes later, or in another line`);
    if (!a.always.has(first) && !safe) add("not there", "note", at, `"${first}" may have been passed over by then, and the run would stop here`, [`or(${path.join(".")}, …)`, `${path.join(".")} is none`]);
    const fields = inner(there.s);
    const own = second === undefined ? undefined : "think" in there.s ? there.s.gives[second] : "ask" in there.s || "hand" in there.s ? there.s.form?.[second] : undefined;
    if (own && !own.required && !safe) add("not there", "note", at, `${second} may be left empty in "${first}", and the run would stop here`, ["required: true", `or(${path.join(".")}, …)`]);
    if (second && fields && !fields.includes(second)) add("name", "stop", at, `"${first}" gives no "${second}"; it gives ${fields.join(", ")}`, near(second, fields).map((x) => `steps.${first}.${x}`));
  };
  const condition = (source: unknown, at: string[], a: Around, more: string[] = []) => {
    if (typeof source !== "string") return add("shape", "stop", at, "it should be a condition, written as text");
    try { for (const r of reads(parse(source))) name(r.path, r.safe, at, a, r.inside, more); } catch (e) { add("condition", "stop", at, `"${source}" cannot be read: ${(e as Error).message.split("\n")[0]}`); }
  };
  const doubled = (v: unknown, at: string[]) => { if (typeof v === "string") { if (v.includes("{{"))  add("shape", "stop", at, `one brace is enough: {input.x}, not {{input.x}}`); } else if (Array.isArray(v)) v.forEach((x) => doubled(x, at)); else if (isObject(v)) Object.values(v).forEach((x) => doubled(x, at)); };
  const words = (text: unknown, at: string[], a: Around) => { if (typeof text !== "string") return add("shape", "stop", at, "it should be text"); doubled(text, at); for (const m of text.matchAll(BRACES)) condition(m[1]!, at, a); };
  const values = (v: unknown, at: string[], a: Around, own: string[]) => { for (const e of expressions(v)) try { for (const p of paths(e.source)) if (!(p[0] === "steps" && own.includes(p[1]!))) name(p, true, at, a, false); } catch (x) { add("condition", "stop", at, `"${e.source}" cannot be read: ${(x as Error).message}`); } };
  const effects = (steps: Step[]): string[] => steps.flatMap((s) => ("call" in s ? [known.call?.(s.call)?.effect ?? "?"] : "each" in s ? effects(s.do) : []));
  const sent = (id: string, given: Record<string, unknown>, at: string[]) => {
    const to = known.call!(id);
    if (!to) return add("call", "stop", at, `there is no call "${id}"`);
    for (const n of to.needs ?? []) if (!(n in given)) add("call", "stop", at, `${id} cannot go without ${n}`);
    const walk = (v: unknown, path: string): void => {
      if (Array.isArray(v)) return v.forEach((x) => walk(x, path));
      if (!isObject(v)) return;
      for (const [k, x] of Object.entries(v)) { const p = path ? `${path}.${k}` : k, f = to.fields![p]; if (!f) add("call", "stop", [...at, p], `${id} takes no "${p}"`, near(p, Object.keys(to.fields!))); else if (!f.open) walk(x, p); }
    };
    if (to.fields) walk(given, "");
  };
  const calls = (steps: Step[], at: string[], a: Around, own: string[] = []) => {
    for (const s of steps) {
      const here = [...at, s.id], b = "each" in s ? { ...a, item: true } : a;
      if (s.when !== undefined) values(`= ${s.when}`, [...here, "when"], a, own);
      if ("call" in s) { doubled(s.with, here); values(s.with ?? {}, here, a, own); if (known.call) sent(s.call, s.with ?? {}, here); }
      if ("each" in s) { values(`= ${s.each}`, here, a, own); calls(s.do, here, b, [...own, ...s.do.map((x) => x.id)]); }
      if ("stop" in s) values(s.stop, here, a, own);
      own = [...own, s.id];
    }
  };

  // ---- the ways through a list
  const list = (steps: FlowStep[], a: Around): Around => {
    const at = new Map(steps.map((s, i) => [s.id, i])), n = steps.length, into: { from: number; gives: boolean }[][] = Array.from({ length: n + 1 }, () => []), from: number[][] = Array.from({ length: n + 1 }, () => []);
    steps.forEach((s, i) => {
      for (const w of ways(s, steps[i + 1]?.id ?? "end")) {
        const j = w.to === "end" ? n : at.get(w.to), key = w.kind === "next" ? ["then"] : w.kind === "choose" ? (w.n ? ["choose", String(w.n), "go"] : ["else"]) : [...("wait" in s ? ["wait"] : []), w.kind, "go"];
        if (j === undefined) { const other = all.has(w.to); add("name", "stop", ["steps", s.id, ...key], other ? `"${w.to}" is not in the same list of steps, and it can only go to one that is` : `there is no step "${w.to}" to go to`, other ? [] : near(w.to, at.keys())); continue; }
        into[j]!.push({ from: i, gives: w.gives && s.when === undefined }); from[i]!.push(j);
        // One passed over goes to where it would have gone.
      }
      if (s.when !== undefined) { const j = s.then === "end" ? n : s.then ? at.get(s.then) : i + 1; if (j !== undefined && !from[i]!.includes(j)) { into[j]!.push({ from: i, gives: false }); from[i]!.push(j); } }
    });
    // What is sure to have been done, and what may have been, at each step.
    const seen = new Set<number>(), stack = n ? [0] : [];
    while (stack.length) { const i = stack.pop()!; if (seen.has(i)) continue; seen.add(i); stack.push(...from[i]!); }
    steps.forEach((s, i) => { if (!seen.has(i)) add("never", "stop", ["steps", s.id], "no way leads to it: every step before it goes somewhere else"); });
    const always: (Set<number> | undefined)[] = Array(n + 1).fill(undefined), some: Set<number>[] = Array.from({ length: n + 1 }, () => new Set());
    for (let again = true; again;) {
      again = false;
      for (let j = 0; j <= n; j++) {
        if (j !== n && !seen.has(j)) continue;
        let sure: Set<number> | undefined = j === 0 ? new Set() : undefined; const may = new Set(some[j]);
        for (const e of into[j]!) {
          if (!seen.has(e.from)) continue;
          const before = always[e.from]; for (const x of some[e.from]!) may.add(x); may.add(e.from);
          if (!before) continue;
          const mine = new Set(before); if (e.gives) mine.add(e.from); else mine.delete(e.from);
          sure = sure ? new Set([...sure].filter((x) => mine.has(x))) : mine;
        }
        if (sure && (sure.size !== always[j]?.size || !always[j])) { always[j] = sure; again = true; }
        if (may.size !== some[j]!.size) { some[j] = may; again = true; }
      }
    }
    const here = (j: number): Around => { const sure = new Map(a.always), may = new Map(a.some); for (const x of always[j] ?? []) grown(steps[x]!, sure, may, true); for (const x of some[j]!) grown(steps[x]!, sure, may, false); return { ...a, always: sure, some: may }; };
    // A way round with nothing on it that waits or asks would spin; one that nothing leads out of never ends.
    for (const ring of rings(from, n, seen)) {
      const on = ring.map((i) => steps[i]!), slow = on.some((s) => "ask" in s || "wait" in s || "hand" in s || ("run" in s && s.ends)), out0 = ring.some((i) => from[i]!.some((j) => !ring.includes(j)) || "stop" in steps[i]!);
      if (!out0) add("round", "stop", ["steps", on[0]!.id], `${on.map((s) => `"${s.id}"`).join(", ")} go round for ever: nothing leads out`);
      else if (!slow) add("round", "note", ["steps", on[0]!.id], `${on.map((s) => `"${s.id}"`).join(", ")} may go round up to 100 times at once, with nobody asked and nothing waited for`);
    }
    steps.forEach((s, i) => { if (seen.has(i)) step(s, here(i), i < n - 1 || a.item); });
    return here(n);
  };
  /** What a step that was done brings with it: the lines of a together, where all had to finish. */
  function grown(s: FlowStep, sure: Map<string, FlowStep>, may: Map<string, FlowStep>, really: boolean): void {
    may.set(s.id, s); if (really) sure.set(s.id, s);
    if ("together" in s) { const every = really && (s.need === "all" || s.need === s.together.length); for (const lane of s.together) lane.forEach((x, i) => grown(x, sure, may, every && x.when === undefined && lane.slice(0, i + 1).every((y) => ways(y, "").length === 1 && !y.then))); }
  }

  /** Tables stand in a rule book, and a flow has none. */
  function someone(w: Who | undefined, at: string[]): void { for (const x of [w].flat(5) as (Who | undefined)[]) if (typeof x === "object" && "table" in x) add("name", "stop", at, `a flow cannot look in the table "${x.table}" of a rule book: name a group, find them by a read, or make the call that the book holds for a yes`); }
  function step(s: FlowStep, a: Around, after: boolean): void {
    const at = ["steps", s.id], mine: Around = { ...a, always: new Map(a.always).set(s.id, s), some: new Map(a.some).set(s.id, s) };
    if (s.when !== undefined) condition(s.when, [...at, "when"], a);
    if (s.again) { time(s.again.wait, [...at, "again", "wait"]); if (!(s.again.times > 0)) add("shape", "stop", [...at, "again"], "times is a whole number, one or more"); }
    if (s.undo) { calls(s.undo, [...at, "undo"], mine); }
    if (s.moved) { if (!Object.keys(dates).length) add("never", "stop", [...at, "moved"], "the flow has no dates that could move"); calls(s.moved, [...at, "moved"], { ...mine, was: true }); }
    if ("do" in s) {
      calls(s.do, [...at, "do"], a);
      const writes = effects(s.do).filter((e) => e !== "?" && WRITES(e));
      if (s.undo && writes.length > 1) add("undo", "note", [...at, "undo"], `it makes ${writes.length} changes, and if the second fails the first is not undone: make them ${writes.length} steps, each with its own undo`);
      if (!s.undo && after && writes.some((e) => ["money", "access", "create"].includes(e))) add("undo", "note", at, "if a later step fails, nothing takes this back; add undo, or put it last");
    }
    if ("think" in s) {
      words(s.think, [...at, "think"], a);
      if (!Object.keys(s.gives).length) add("shape", "stop", [...at, "gives"], "it must give back at least one field");
      for (const t of s.tools ?? []) if (known.tools && !(t in known.tools)) add("name", "stop", [...at, "tools"], `the agent has no tool "${t}"`, near(t, Object.keys(known.tools)));
      const w = (s.tools ?? []).filter((t) => known.tools?.[t]); if (w.length) add("undo", "note", [...at, "tools"], `the model itself may write here (${w.join(", ")}), and it is not undone; let it give back what to write, and write it in a step of its own`);
      for (const t of s.bases ?? []) if (known.bases && !known.bases.includes(t)) add("name", "stop", [...at, "bases"], `the agent does not use a base "${t}"`, near(t, known.bases));
      if (s.agent && known.members && !known.members.includes(s.agent)) add("name", "stop", [...at, "agent"], `"${s.agent}" is not in its team`, near(s.agent, known.members));
    }
    if ("ask" in s || "hand" in s) {
      if ("ask" in s) someone(s.who, [...at, "who"]); else someone(s.to, [...at, "to"]);
      if (s.late && "ask" in s.late) someone(s.late.ask, [...at, "late", "ask"]);
      if ("ask" in s) words(s.ask, [...at, "ask"], a); else { condition(s.hand, [...at, "hand"], a); words(s.say, [...at, "say"], a); if (s.from) condition(s.from, [...at, "from"], a); }
      const w = s.within === undefined ? undefined : time(s.within, [...at, "within"]);
      for (const r of s.remind ?? []) { const t = time(r, [...at, "remind"]); if (t !== undefined && w !== undefined && t >= w) add("never", "note", [...at, "remind"], `a reminder after ${r} never comes: it is late after ${s.within}`); }
      if (s.late && !s.within) add("shape", "stop", [...at, "late"], "say how long to wait first: within");
      if (!s.within && !flow.most?.days) add("waits", "note", at, "if nobody answers it waits for ever; add within, or give the flow most.days");
      if (s.late && "stop" in s.late) words(s.late.stop, [...at, "late"], a);
      if (s.no && "stop" in s.no) words(s.no.stop, [...at, "no"], mine);
    }
    if ("wait" in s) {
      const w = s.wait;
      if ("for" in w) time(w.for, [...at, "wait", "for"]);
      else if ("until" in w) condition(w.until, [...at, "wait", "until"], a);
      else { if (!/^[\w-]+\.\S+$/.test(w.event)) add("name", "stop", [...at, "wait", "event"], `"${w.event}" should be a platform and an event, such as docusign.envelope-completed`); if (w.that) condition(w.that, [...at, "wait", "that"], a, ["event"]); else add("condition", "note", [...at, "wait"], "any event of that name will do, whatever it is about; say which with that"); if (w.within) time(w.within, [...at, "wait", "within"]); else { if (w.late) add("shape", "stop", [...at, "wait", "late"], "say how long to wait first: within"); if (!flow.most?.days) add("waits", "note", at, "if the event never comes it waits for ever; add within, or give the flow most.days"); } }
    }
    if ("pauses" in s) for (const c of s.pauses ?? []) if (!clocks[c]) add("name", "stop", [...at, "pauses"], `it has no clock called "${c}"`, near(c, Object.keys(clocks)));
    if ("choose" in s) s.choose.forEach((c, i) => condition(c.when, [...at, "choose", String(i + 1), "when"], a));
    if ("together" in s) { if (typeof s.need === "number" && (s.need > s.together.length || s.need < 1)) add("shape", "stop", [...at, "need"], `it needs ${s.need} of ${count(s.together.length, "line")}`); for (const l of s.together) list(l, a); }
    if ("each" in s) { condition(s.each, [...at, "each"], a); list(s.steps, { ...a, item: true }); }
    if ("run" in s) {
      values(s.with ?? {}, [...at, "with"], a, []);
      const to = known.flows?.find((f) => f.id === s.run) ?? (s.run === flow.id ? flow : undefined);
      if (known.flows && !to) add("name", "stop", [...at, "run"], `there is no flow "${s.run}"`, near(s.run, known.flows.map((f) => f.id)));
      if (to) { for (const [k, f] of Object.entries(to.input ?? {})) if (f.required && !(k in (s.with ?? {}))) add("shape", "stop", [...at, "with"], `"${s.run}" needs ${k} to start`); for (const k of Object.keys(s.with ?? {})) if (!to.input?.[k]) add("name", "stop", [...at, "with", k], `"${s.run}" takes no "${k}"`, near(k, Object.keys(to.input ?? {}))); }
      if (s.ends && [...deep(flow.id, s.run)].includes(flow.id)) add("round", "stop", [...at, "run"], `it waits for "${s.run}", which starts this one again and waits for it`);
    }
    if ("clock" in s) { if (!clocks[s.clock]) add("name", "stop", [...at, "clock"], `it has no clock called "${s.clock}"`, near(s.clock, Object.keys(clocks))); if (!["start", "pause", "go on", "stop"].includes(s.set)) add("shape", "stop", [...at, "set"], "set is start, pause, go on or stop"); }
    if ("stop" in s) words(s.stop, [...at, "stop"], a);
  }
  /** Flows a flow waits for, and those they wait for. */
  function deep(own: string, id: string, seen = new Set<string>()): Set<string> { if (seen.has(id)) return seen; seen.add(id); const f = id === own ? flow : known.flows?.find((x) => x.id === id); for (const s of every(f?.steps ?? [])) if ("run" in s && s.ends) deep(own, s.run, seen); return seen; }

  const none: Around = { always: new Map(), some: new Map(), item: false, was: false }, whole: Around = { ...none, some: new Map([...all].map(([k, v]) => [k, v.s])), always: new Map([...all].map(([k, v]) => [k, v.s])) };
  someone(flow.stuck, ["stuck"]);
  if (flow.one !== undefined) condition(flow.one, ["one"], none);
  for (const [k, d] of Object.entries(dates)) condition(d.is, ["dates", k, "is"], whole);
  for (const [k, c] of Object.entries(clocks)) {
    time(c.lasts, ["clocks", k, "lasts"]);
    if (c.from) condition(c.from, ["clocks", k, "from"], whole);
    for (const w of c.warn?.before ?? []) { time(w, ["clocks", k, "warn"]); if (/working hour/.test(w)) add("time", "stop", ["clocks", k, "warn"], "warn in hours, days or working days before, not working hours"); }
    if (!every(flow.steps).some((s) => "clock" in s && s.clock === k && s.set === "start")) add("never", "stop", ["clocks", k], "no step starts it");
    if (c.warn) someone(c.warn.who, ["clocks", k, "warn", "who"]); if (c.out && "tell" in c.out) someone(c.out.tell, ["clocks", k, "out", "tell"]);
    if (!c.out) add("shape", "stop", ["clocks", k], "it does not say what happens when it runs out");
    else if ("go" in c.out) { const go = c.out.go; if (!flow.steps.some((s) => s.id === go)) add("name", "stop", ["clocks", k, "out"], `there is no step "${go}" in the flow's own list to go to`, near(go, flow.steps.map((s) => s.id))); }
  }
  list(flow.steps, none);
  // What a clock leads to when it runs out is come to by no other way, and is not lost for that.
  const outs = new Set(Object.values(clocks).flatMap((c) => (c.out && "go" in c.out ? [c.out.go] : [])));
  if (outs.size) {
    const led = new Set<string>(), stack = [...outs];
    while (stack.length) { const id = stack.pop()!, i = flow.steps.findIndex((s) => s.id === id); if (i < 0 || led.has(id)) continue; led.add(id); for (const w of ways(flow.steps[i]!, flow.steps[i + 1]?.id ?? "end")) stack.push(w.to); }
    return out.filter((f) => !(f.kind === "never" && f.at.length === 2 && led.has(f.at[1]!)));
  }
  return out;
}
export const every = (steps: FlowStep[]): FlowStep[] => steps.flatMap((s) => [s, ...children(s).flatMap(every)]);

/** Groups of steps that lead back to each other. */
function rings(from: number[][], n: number, seen: Set<number>): number[][] {
  const index = new Map<number, number>(), low = new Map<number, number>(), on = new Set<number>(), stack: number[] = [], out: number[][] = [];
  const visit = (v: number): void => {
    index.set(v, index.size); low.set(v, index.get(v)!); stack.push(v); on.add(v);
    for (const w of from[v]!) if (!index.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); } else if (on.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    if (low.get(v) === index.get(v)) { const ring: number[] = []; for (let w; (w = stack.pop()!) !== undefined;) { on.delete(w); ring.push(w); if (w === v) break; } if (ring.length > 1 || from[v]!.includes(v)) out.push(ring.sort((a, b) => a - b)); }
  };
  for (const v of seen) if (v < n && !index.has(v)) visit(v);
  return out;
}
