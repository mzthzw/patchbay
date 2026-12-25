// One walk through a flow. It always starts at the top: a step that has its mark is passed over with what it gave then, and
// the first ones without go on. So a run goes on after a stop in any place, and what was decided once is not decided again.
import type { Step } from "../blueprint/types.ts";
import type { Person, Store } from "../runtime/ports.ts";
import { empty, evaluate as value, fill, truthy } from "../runtime/values.ts";
import type { Who } from "../rules/types.ts";
import { dotted, parse } from "../rules/language.ts";
import { evaluate, nothing, say, truth, Unclear, unclear, type Env } from "../rules/work.ts";
import { dayIn } from "../rules/days.ts";
import { pass } from "./held.ts";
import { short, type Answer, type Asked, type Doc, type Hold, type Mark, type Question } from "./kept.ts";
import { after, begin, FlowError, goOn, iso, moment, outAt, pause, reading, working, type Working } from "./time.ts";
import { BRACES, children } from "./parts.ts";
import type { Flow, FlowStep } from "./types.ts";
import type { FlowUses, Needed, Waits } from "./uses.ts";
import type { Run } from "./types.ts";

/** `child`: starts a run for a step of this one, or finds the one it started. */
export type Inner = FlowUses & { child(flow: string, id: string, input: Record<string, unknown>, parent: { run: string; path: string }, ends: boolean): Promise<Run>;
  /** Why an answer that came before its question cannot be taken for it. */
  fits(doc: Doc, path: string, answer: Answer): Promise<string | undefined> };

type Values = Record<string, unknown>;
export interface Inside { steps: Values; item?: unknown; loop?: true; was?: Record<string, string> }
export type Out = { k: "end" } | { k: "wait" } | { k: "fail"; says: string; at: string } | { k: "stop"; says: string };
type Got = Exclude<Out, { k: "end" }> | { k: "next"; got?: unknown; skip?: true; go?: string | undefined; at?: string | undefined };
export interface Place { step: FlowStep; path: string; sc: Inside }
const WAIT = { k: "wait" } as const;
/** A way back in a flow may be taken this often. */
export const ROUNDS = 100;
/** Longer than this and an answer is kept beside the run, not in it. */
const LONG = 16_000;
/** Reaching a person is tried again after so many minutes. */
const MISSED = [1, 5, 15, 60, 240];

const write = (v: unknown): string => (typeof v === "object" ? say(v) : String(v));

export const people = (w: Who): Who[] => (Array.isArray(w) ? w.flatMap(people) : [w]);
/** Somebody who is found by a read, with the run's own values in what is asked for: the manager of whoever it is about. */
export function whoIn(w: Who, scope: Values): Who {
  if (Array.isArray(w)) return w.map((x) => whoIn(x, scope));
  if (typeof w !== "object" || !("call" in w) || !w.with) return w;
  let got: Values;
  try { got = fill(w.with, scope as Parameters<typeof fill>[1]) as Values; } catch (e) { throw new FlowError(`who to ask cannot be found: ${(e as Error).message}`); }
  const lacks = Object.keys(w.with).filter((k) => got[k] === undefined || got[k] === null || got[k] === ""); if (lacks.length) throw new FlowError(`who to ask cannot be found: there is no ${lacks.join(" and no ")}`);
  return { ...w, with: got };
}
export const ends = (m: Mark | undefined): boolean => !!m && ["done", "skipped", "failed", "undone", "left"].includes(m.s);
/** Given up, but what may have been sent is remembered as that: going on later must not send it again. */
export function giveUp(m: Mark, at: string): void { if (m.s === "sending" || m.s === "unsure") m.maybe = true; m.s = "left"; m.t = at; }
const has = (s: FlowStep, what: "undo" | "moved"): boolean => !!s[what]?.length || children(s).flat().some((x) => has(x, what));
const named = (e: unknown, name: string): boolean => e instanceof Error && e.name === name;
const plain = <T>(v: T): T => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T));

export class Walk {
  doc: Doc; asof = 0;
  /** Only looks: does nothing and goes no further than the marks do. */
  dry = false;
  places = new Map<string, Place>();
  /** Looks at everything, as if nothing it comes to were done yet. */
  bold = false;
  /** Marks this walk came by. */
  seen = new Set<string>();
  /** The step of the flow's own list it is at. */
  top = "";
  #flow: Flow; #uses: Inner; #hold: Hold | undefined; #store: Store; #w: Working; #text: string;
  #env: Env; #kept = new Map<string, unknown>();
  constructor(flow: Flow, doc: Doc, uses: Inner, hold?: Hold) {
    this.#flow = flow; this.doc = doc; this.#uses = uses; this.#hold = hold; this.#store = uses.store; this.#w = working(flow.calendar); this.#text = JSON.stringify(flow);
    this.#env = { facts: {}, words: new Map(), look: () => new Unclear("unknown", "a flow has no tables"), days: this.#w };
  }
  get w(): Working { return this.#w; }
  #now(): number { return this.#uses.now().getTime(); }
  async #save(): Promise<void> { await this.#hold?.save(); }

  // ---- what can be read

  scope(sc: Inside): Values {
    const now = this.#now(), d = this.doc;
    for (const [name, one] of Object.entries(this.#flow.dates ?? {})) if (d.dates[name] === undefined) { const v = this.#read(one.is, { input: d.input, steps: sc.steps, person: d.person ?? {}, setting: this.#uses.setting ?? {} }, now); if (typeof v === "string") { moment(v, this.#w); d.dates[name] = v; } }
    return {
      input: d.input, steps: sc.steps, person: d.person ?? {}, setting: this.#uses.setting ?? {}, today: dayIn(this.#w.zone, now), now: iso(now), run: { id: d.id, started: d.started }, dates: d.dates,
      clocks: Object.fromEntries(Object.entries(this.#flow.clocks ?? {}).map(([k, c]) => [k, reading(c, d.clocks[k], now, this.#w)])), ...(sc.loop ? { item: sc.item } : {}), ...(sc.was ? { was: sc.was } : {}),
    };
  }
  #read(source: string, scope: Values, now = this.#now()): unknown {
    const { dates, clocks, was, run, ...roots } = scope;
    return evaluate(parse(source), this.#env, { fields: { dates, clocks, was, run }, roots, now, today: dayIn(this.#w.zone, now), before: [], known: new Map() });
  }
  /** Works something out, or says why the run cannot go on. */
  value(source: string, scope: Values): unknown { const v = this.#read(source, scope); if (unclear(v)) throw new FlowError(`"${source}" cannot be worked out: ${v.why}`); return v; }
  #holds(source: string, scope: Values): boolean { const v = truth(this.#read(source, scope)); if (unclear(v)) throw new FlowError(`"${source}" cannot be worked out: ${v.why}`); return v; }
  /** Text for a person: nothing they are asked to say yes to may have a hole in it. */
  #say(text: string, scope: Values): string {
    return text.replace(BRACES, (_, source: string) => {
      const v = this.#read(source, scope);
      if (!unclear(v) && !nothing(v)) return write(v);
      const why = this.#absent(source, scope);
      if (why === undefined) throw new FlowError(`what it says needs ${source}, and that is not there`);
      return why;
    }).replace(/(\S)  +(?=\S)/g, "$1 ").trim();
  }
  /** What stands for a value that may well not be there: nothing for a step this run did not come by, and "not given" for what somebody was free to leave out. */
  #absent(source: string, scope: Values): string | undefined {
    const [root, name, field] = dotted(parse(source)) ?? [];
    if (root === "input" && name) return this.#flow.input?.[name] && !this.#flow.input[name].required ? "not given" : undefined;
    if (root !== "steps" || !name) return undefined;
    const find = (l: FlowStep[]): FlowStep | undefined => { for (const x of l) { const hit = x.id === name ? x : find(children(x).flat()); if (hit) return hit; } return undefined; }, s = find(this.#flow.steps);
    if (!s) return undefined;
    if (!Object.hasOwn(scope.steps as object, name)) return "";
    const f = field === undefined ? undefined : "think" in s ? s.gives[field] : "ask" in s ? s.form?.[field] : undefined;
    return f && !f.required ? "not given" : undefined;
  }

  // ---- marks

  mark(path: string): Mark { return (this.doc.marks[path] ??= { s: "begun", b: iso(this.#now()) }); }
  async #got(path: string, m: Mark): Promise<unknown> {
    if (!m.kept) return m.got;
    if (!this.#kept.has(m.kept)) { const v = await this.#store.get(m.kept); if (!v) throw new Error(`what ${path} gave is no longer kept`); this.#kept.set(m.kept, v.value); }
    return this.#kept.get(m.kept);
  }
  async #done(path: string, got: unknown, at?: string, go?: string): Promise<Got & { k: "next" }> {
    const m = this.mark(path), v = plain(got), text = v === undefined ? "" : JSON.stringify(v);
    delete m.got; delete m.kept; delete m.until; delete m.questions; delete m.asks; delete m.yes; delete m.says;
    if (text.length > LONG) { m.kept = `flow/got/${this.doc.id}/${short(path)}`; this.#kept.set(m.kept, v); await this.#store.set(m.kept, v); } else if (v !== undefined) m.got = v;
    if (go) m.go = go;
    this.#resume(m, at);
    m.s = "done"; m.t = at ?? iso(this.#now()); m.n = ++this.doc.n;
    await this.#save();
    return { k: "next", got: v, go, at: m.t };
  }
  async #fail(path: string, says: string): Promise<Got> { const m = this.mark(path); this.#resume(m); m.s = "failed"; m.says = says; m.t = iso(this.#now()); await this.#save(); return { k: "fail", says, at: path }; }
  #wait(path: string, on: "person" | "time" | "event", until?: number, who?: string): Got { this.doc.waits.push({ path, on, ...(who ? { who } : {}), ...(until === undefined ? {} : { until: iso(until) }) }); return WAIT; }
  #pauses(m: Mark, names: string[] | undefined, at = this.#now()): void {
    if (m.paused || !names?.length) return;
    m.paused = [];
    for (const n of names) { const c = this.#flow.clocks?.[n], t = this.doc.clocks[n]; if (c && t?.state === "running") { this.doc.clocks[n] = pause(c, t, at, this.#w); m.paused.push(n); } }
  }
  #resume(m: Mark, at?: string): void {
    for (const n of m.paused ?? []) { const c = this.#flow.clocks?.[n], t = this.doc.clocks[n]; if (c && t?.state === "paused") this.doc.clocks[n] = goOn(c, t, at ? Date.parse(at) : this.#now(), this.#w); }
    delete m.paused;
  }

  // ---- the walk

  async list(steps: FlowStep[], base: string, sc: Inside): Promise<Out> {
    const rounds = new Map<string, number>();
    let at: string | undefined;
    for (let i = 0; i < steps.length;) {
      const s = steps[i]!, n = (rounds.get(s.id) ?? 0) + 1, path = `${base}${s.id}${n > 1 ? `#${n}` : ""}`;
      rounds.set(s.id, n);
      if (base === "") this.top = path;
      if (n > ROUNDS) return this.#fail(path, `"${s.title}" came round ${ROUNDS} times`) as Promise<Out>;
      this.places.set(path, { step: s, path, sc });
      let r: Got;
      try { r = await this.#step(s, path, sc, at); }
      catch (e) { if (!named(e, "FlowError") && !named(e, "ValueError") && !named(e, "LanguageError") && !named(e, "CalendarError")) throw e; r = await this.#fail(path, (e as Error).message); }
      if (r.k !== "next") return r;
      if (r.skip) delete sc.steps[s.id]; else if (r.got !== undefined) sc.steps[s.id] = r.got;
      if (r.at) at = r.at;
      const go = r.go ?? s.then;
      if (go === "end") break;
      if (go === undefined) { i++; continue; }
      i = steps.findIndex((x) => x.id === go);
      if (i < 0) return this.#fail(path, `there is no step "${go}" beside it to go to`) as Promise<Out>;
    }
    return { k: "end" };
  }

  async #step(s: FlowStep, path: string, sc: Inside, at: string | undefined): Promise<Got> {
    let m = this.doc.marks[path];
    this.seen.add(path);
    if (m && ends(m)) {
      if (this.dry && m.s !== "skipped") await this.#inside(s, path, sc);
      else if ("together" in s && m.s === "done") await this.#gather(s, path, sc);
      if (m.s === "failed") return { k: "fail", says: m.says ?? "it failed", at: path };
      return m.s === "skipped" ? { k: "next", skip: true } : { k: "next", got: await this.#got(path, m), go: m.go, at: m.t };
    }
    if (this.dry) { if (m) await this.#inside(s, path, sc); return this.bold ? { k: "next", skip: true } : WAIT; }
    const scope = this.scope(sc);
    if (!m) {
      if (s.when !== undefined && !this.#holds(s.when, scope)) { m = this.mark(path); m.s = "skipped"; m.t = iso(this.#now()); return { k: "next", skip: true }; }
      m = this.mark(path);
    }
    if ("do" in s) return this.#all(s, path, sc);
    if ("think" in s) return this.#think(s, path, scope);
    if ("ask" in s) return this.#ask(s, path, scope);
    if ("wait" in s) return this.#waits(s, path, scope, at);
    if ("choose" in s) { for (const c of s.choose) if (this.#holds(c.when, scope)) return this.#done(path, undefined, undefined, c.go); return this.#done(path, undefined, undefined, s.else); }
    if ("together" in s) return this.#together(s, path, sc);
    if ("each" in s) return this.#each(s, path, sc);
    if ("run" in s) return this.#run(s, path, scope);
    if ("hand" in s) return this.#hand(s, path, scope);
    if ("clock" in s) return this.#clock(s, path, scope, at);
    const says = this.#say(s.stop, scope); await this.#done(path, undefined); return { k: "stop", says };
  }
  /** Finds the places inside a step that is over, for undoing and moving. */
  async #inside(s: FlowStep, path: string, sc: Inside): Promise<void> {
    if ("together" in s) for (const [i, lane] of s.together.entries()) await this.list(lane, `${path}/${i}/`, sc);
    if ("each" in s) { const items = await this.#items(path); for (const [i, item] of items.entries()) if (Object.keys(this.doc.marks).some((k) => k.startsWith(`${path}[${i}]/`))) await this.list(s.steps, `${path}[${i}]/`, { ...sc, steps: { ...sc.steps }, item, loop: true }); }
  }

  /** What the lines of a finished together gave, for the steps after it: the last round of each step that was done. */
  async #gather(s: Extract<FlowStep, { together: unknown }>, path: string, sc: Inside): Promise<void> {
    for (const [i, lane] of s.together.entries()) for (const x of lane) {
      let at = `${path}/${i}/${x.id}`, m = this.doc.marks[at];
      for (let n = 2; this.doc.marks[`${path}/${i}/${x.id}#${n}`]; n++) { at = `${path}/${i}/${x.id}#${n}`; m = this.doc.marks[at]; }
      if (m?.s !== "done") continue;
      const got = await this.#got(at, m); if (got !== undefined) sc.steps[x.id] = got;
      if ("together" in x) await this.#gather(x, at, sc);
    }
  }
  async #together(s: Extract<FlowStep, { together: unknown }>, path: string, sc: Inside): Promise<Got> {
    const outs = await Promise.all(s.together.map((lane, i) => this.list(lane, `${path}/${i}/`, sc)));
    const need = s.need === "all" ? outs.length : s.need === "any" ? 1 : s.need, over = outs.filter((o) => o.k === "end").length, stop = outs.find((o) => o.k === "stop"), bad = outs.find((o) => o.k === "fail");
    if (stop) return stop;
    if (over < need && (!bad || over + outs.filter((o) => o.k === "wait").length >= need)) return WAIT;
    this.doc.waits = this.doc.waits.filter((x) => !x.path.startsWith(`${path}/`));
    this.leave(`${path}/`);
    if (over < need) return bad as Got;
    return this.#done(path, undefined);
  }
  /** Gives up whatever is still open under a step. */
  leave(under: string): void { for (const [k, m] of Object.entries(this.doc.marks)) if (k.startsWith(under) && !ends(m)) { this.#resume(m); giveUp(m, iso(this.#now())); } }

  async #items(path: string): Promise<unknown[]> { const k = `${path}:items`, m = this.doc.marks[k]; return m ? ((await this.#got(k, m)) as unknown[]) : []; }
  async #each(s: FlowStep & { each: string; steps: FlowStep[]; at?: number; most: number }, path: string, sc: Inside): Promise<Got> {
    if (!this.doc.marks[`${path}:items`]) {
      const v = this.value(s.each, this.scope(sc)), items = Array.isArray(v) ? v : [v];
      if (items.length > s.most) return this.#fail(path, `there are ${items.length}, and it may do ${s.most} at most`);
      await this.#done(`${path}:items`, items);
    }
    const items = await this.#items(path), all: Values[] = [], outs: Out[] = [];
    let next = 0;
    // One that waits keeps its place, so no more than `at` are ever open.
    const line = async () => {
      while (next < items.length && !outs.some((o) => o.k === "fail" || o.k === "stop")) {
        const i = next++, inner: Inside = { ...sc, steps: { ...sc.steps }, item: items[i], loop: true };
        const o = await this.list(s.steps, `${path}[${i}]/`, inner);
        all[i] = Object.fromEntries(s.steps.filter((x) => Object.hasOwn(inner.steps, x.id)).map((x) => [x.id, inner.steps[x.id]]));
        if (o.k !== "end") { outs.push(o); return; }
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(s.at ?? 1, items.length)) }, line));
    const bad = outs.find((o) => o.k === "stop") ?? outs.find((o) => o.k === "fail");
    if (bad) { if (bad.k === "fail") this.leave(`${path}[`); return bad as Got; }
    if (outs.length) return WAIT;
    if (!has(s, "undo") && !has(s, "moved")) for (const k of Object.keys(this.doc.marks)) if (k.startsWith(`${path}[`)) delete this.doc.marks[k];
    return this.#done(path, all);
  }

  // ---- calls

  async #all(s: FlowStep & { do: Step[] }, path: string, sc: Inside): Promise<Got> {
    const r = await this.calls(s.do, `${path}.`, sc, s.again, s.title);
    if (r.k !== "next") return r;
    // What each call gave is now in the step itself.
    for (const k of Object.keys(this.doc.marks)) if (k.startsWith(`${path}.`)) delete this.doc.marks[k];
    return this.#done(path, r.got);
  }
  /** `round`: a turn of a loop among them, where a stop ends that turn and not the run, as in a tool. */
  async calls(steps: Step[], base: string, sc: Inside, again: FlowStep["again"], title: string, round = false): Promise<Got> {
    const got: Values = {};
    for (const s of steps) {
      const path = `${base}${s.id}`, inner: Inside = { ...sc, steps: { ...sc.steps, ...got } }, m = this.doc.marks[path];
      if (m?.s === "done") { got[s.id] = await this.#got(path, m); continue; }
      if (m?.s === "skipped") continue;
      if (m?.s === "failed") return { k: "fail", says: m.says ?? "it failed", at: path };
      const scope = this.scope(inner);
      if ("stop" in s) { if (truthy(value(s.when, scope))) { const says = String(fill(s.stop, scope)); return round ? { k: "next", got: { ...got, stop: says } } : this.#fail(path, says); } continue; }
      if (!m && s.when !== undefined && !truthy(value(s.when, scope))) { this.mark(path).s = "skipped"; continue; }
      if ("each" in s) {
        if (!this.doc.marks[`${path}:items`]) { const v = value(s.each, scope), items = Array.isArray(v) ? v : empty(v) ? [] : [v]; if (items.length > s.most) return this.#fail(path, `there are ${items.length}, and it may do ${s.most} at most`); await this.#done(`${path}:items`, items); }
        const all: unknown[] = [];
        for (const [i, item] of (await this.#items(path)).entries()) { const r = await this.calls(s.do, `${path}[${i}].`, { ...inner, item, loop: true }, again, title, true); if (r.k !== "next") return r; all.push({ item, ...(r.got as Values) }); }
        await this.#done(path, all); got[s.id] = plain(all); continue;
      }
      const r = await this.#call(s, path, inner, again, title);
      if (r.k !== "next") return r;
      if (r.got !== undefined) got[s.id] = r.got;
    }
    return { k: "next", got };
  }

  /** One call. Never made twice where it changes something: what may have been sent is looked for, and where that cannot tell, a person is asked. */
  async #call(step: Step & ({ call: string } | { code: string }), path: string, sc: Inside, again: FlowStep["again"], title: string): Promise<Got> {
    const { when: _, ...bare } = step, m = this.mark(path), key = `${this.doc.id}/${path}`, writes = "call" in step && (this.#uses.effect?.(step) ?? "write") !== "read";
    let free = true;
    for (;;) {
      const scope: Values = { ...this.scope(sc), ...(m.yes?.length ? { yes: m.yes } : {}) };
      if (m.s === "again" && this.asof < Date.parse(m.until!)) return this.#wait(path, "time", Date.parse(m.until!));
      if (m.s === "sending") {
        const found = await this.#look(bare, scope, key, m.sent ?? m.b);
        if (found && "done" in found) return this.#done(path, found.done);
        const same = !!found && "same" in found && (m.twice = (m.twice ?? 0) + 1) < 4;
        if (!found || ("same" in found && !same)) { m.s = "unsure"; m.asks = { i: 0, answers: [], again: 0 }; m.questions = [{ who: whoIn(this.#flow.stuck, scope), say: `"${title}" was sent at ${m.sent ?? m.b} and no answer came. Was it done? Look in ${"call" in step ? step.call.split(".")[0] : "the platform"} first: a yes goes on, a no sends it again.` }]; await this.#save(); }
        else if (!same) { delete m.sent; delete m.twice; const w = await this.#retry(m, path, again, "it was sent and did not arrive", free); free = false; if (w) return w; }
      }
      if (m.s === "unsure" || m.s === "waiting") {
        const was = m.s, r = await this.#asking(m, path, m.questions!, {});
        if (r.k === "wait") return r;
        if (r.k === "late") return this.#fail(path, "nobody said yes to it in time");
        const no = r.answers.find((a) => !a.yes);
        if (was === "unsure") { if (!no) return this.#done(path, {}); delete m.asks; delete m.questions; delete m.sent; delete m.twice; }
        else { if (no) return this.#fail(path, `${no.person.name} said no to it`); m.yes = [...(m.yes ?? []), ...r.answers.map((a, i) => ({ ...(m.questions![i]?.rule ? { rule: m.questions![i]!.rule! } : {}), by: a.person, at: a.at }))]; delete m.asks; delete m.questions; scope.yes = m.yes; }
      }
      const most = this.#flow.most?.calls;
      if (most !== undefined && this.doc.calls >= most) return this.#fail(path, `it made ${most} calls, and may make no more`);
      this.doc.calls++;
      m.s = writes ? "sending" : "begun"; m.tries = (m.tries ?? 0) + 1; delete m.until;
      // Saved first: from here on it counts as perhaps done.
      if (writes) { m.sent ??= iso(this.#now()); await this.#save(); }
      try { const got = await this.#uses.do([bare as Step], scope, key); return await this.#done(path, got[step.id]); }
      catch (e) {
        if (named(e, "Lost")) throw e;
        const says = e instanceof Error ? e.message : String(e);
        if (named(e, "Unsure") && writes) continue;
        delete m.sent; delete m.twice;
        if (named(e, "Refused")) return this.#fail(path, says);
        if (named(e, "NotYet")) { const until = (e as unknown as { until: number }).until; m.s = "again"; m.tries--; this.doc.calls--; m.says = says; m.until = iso(until); await this.#save(); return this.#wait(path, "time", until); }
        if (named(e, "NeedsYes")) {
          const asked = (e as unknown as Needed).ask, fresh = asked.filter((a) => !a.rule || !m.yes?.some((y) => y.rule === a.rule));
          if (!fresh.length || (m.yes?.length ?? 0) > 50) return this.#fail(path, "it was given its yes and still asks for one");
          m.s = "waiting"; m.tries--; this.doc.calls--; m.asks = { i: 0, answers: [], again: 0 }; 
          m.questions = asked.flatMap((a) => people(a.who).map((who) => ({ who, say: a.says, within: a.within, late: a.late, not: a.not, rule: a.rule }))); await this.#save(); continue;
        }
        const w = await this.#retry(m, path, again, says, false);
        if (w) return w;
      }
    }
  }
  async #look(step: Step, scope: Values, key: string, sent: string): Promise<{ done: unknown } | { not: true } | { same: true } | undefined> { try { return await this.#uses.look?.(step, scope, key, sent); } catch (e) { if (named(e, "Lost")) throw e; return undefined; } }
  /** Waits for the next try, or fails when there is none. Nothing back: try now. */
  async #retry(m: Mark, path: string, again: FlowStep["again"], says: string, free: boolean): Promise<Got | undefined> {
    if ((m.tries ?? 0) <= (again?.times ?? 0)) { const until = after(this.#now(), again!.wait, this.#w); m.s = "again"; m.says = says; m.until = iso(until); await this.#save(); return this.#wait(path, "time", until); }
    if (free) { m.s = "begun"; return undefined; }
    return this.#fail(path, says);
  }

  async #think(s: FlowStep & { think: string; agent?: string; tools?: string[]; bases?: string[] }, path: string, scope: Values): Promise<Got> {
    const m = this.mark(path);
    if (m.s === "again" && this.asof < Date.parse(m.until!)) return this.#wait(path, "time", Date.parse(m.until!));
    m.tries = (m.tries ?? 0) + 1;
    try {
      const gives = (s as { gives: Parameters<FlowUses["think"]>[0]["gives"] }).gives;
      const got = await this.#uses.think({ say: this.#say(s.think, scope), ...(s.agent ? { agent: s.agent } : {}), ...(s.tools ? { tools: s.tools } : {}), ...(s.bases ? { bases: s.bases } : {}), gives, key: `${this.doc.id}/${path}` });
      const lacks = Object.entries(gives).filter(([k, f]) => f.required && got[k] === undefined).map(([k]) => k);
      if (lacks.length) throw new Error(`it gave no ${lacks.join(" and no ")}`);
      return await this.#done(path, got);
    } catch (e) { if (named(e, "Lost") || named(e, "FlowError")) throw e; if (named(e, "Waits")) { m.tries--; m.s = "waiting"; return this.#wait(path, "person", undefined, (e as Waits).who); } const says = e instanceof Error ? e.message : String(e); return named(e, "Refused") ? this.#fail(path, says) : (await this.#retry(m, path, s.again, says, false))!; }
  }

  // ---- people

  /** Asks each in turn, reminds, asks another when it is late. `answers` holds all of them, or up to the first no. */
  async #asking(m: Mark, path: string, questions: Question[], s: { form?: Parameters<FlowUses["ask"]>[0]["form"]; remind?: string[] | undefined; late?: unknown }): Promise<{ k: "wait" } | { k: "late" } | { k: "answered"; answers: Asked["answers"] }> {
    const a = (m.asks ??= { i: 0, answers: [], again: 0 }), held = () => !!a.retry && this.asof < Date.parse(a.retry), send = async (who: Who, again: number) => {
      if (held()) return;
      const q = questions[a.i]!;
      try {
        const r = await this.#uses.ask({ run: this.doc.id, step: path, say: q.say, who, ...(s.form ? { form: s.form } : {}), again, ...(q.rule ? { rule: q.rule } : {}), ...(q.not?.length ? { not: q.not } : {}), ...(a.until ? { until: a.until } : {}), key: `${this.doc.id}/${path}/${a.i}/${again}` });
        if (a.more) a.told = true; a.sent = true; a.again = again; a.label = a.more && a.label ? `${a.label} or ${r.who}` : r.who; if (r.ids) a.ids = [...(a.more ? a.ids ?? [] : []), ...r.ids];
        delete a.retry; delete a.missed;
      } catch (e) {
        if (named(e, "Lost")) throw e;
        const n = (a.missed = (a.missed ?? 0) + 1), minutes = MISSED[n - 1];
        if (minutes === undefined || named(e, "Refused")) throw new FlowError(`the question could not be sent: ${e instanceof Error ? e.message : String(e)}`);
        a.retry = iso(this.#now() + minutes * 6e4);
      }
      await this.#save();
    };
    for (;;) {
      const q = questions[a.i];
      if (!q) return { k: "answered", answers: a.answers };
      const had = a.answers[a.i];
      if (had) { if (!had.yes) return { k: "answered", answers: a.answers }; a.i++; a.again = 0; delete a.since; delete a.until; delete a.sent; delete a.more; delete a.told; delete a.ids; delete a.label; continue; }
      if (!a.since) { const from = this.#now(); a.since = iso(from); if (q.within) a.until = iso(after(from, q.within, this.#w)); }
      const early = this.doc.early.findIndex((x) => x.step === path || path.split("#")[0] === x.step);
      if (early >= 0) { const [{ step, ...x }] = this.doc.early.splice(early, 1) as [Doc["early"][number]], no = await this.#uses.fits(this.doc, path, x); if (no) this.doc.clash.push({ step, person: x.person.name, at: x.at, says: no, note: x.note }); else a.answers[a.i] = x; continue; }
      if (!a.sent) await send(q.who, 0);
      const due = a.sent ? (s.remind ?? []).map((r) => after(Date.parse(a.since!), r, this.#w)).sort((x, y) => x - y) : [], end = a.until ? Date.parse(a.until) : Infinity;
      if (this.asof >= end) {
        const late = (s.late ?? q.late) as { ask?: Who } | undefined;
        if (!late?.ask || a.more) return { k: "late" };
        a.more = late.ask; a.until = iso(after(end, q.within!, this.#w)); await this.#save(); continue;
      }
      if (a.more && !a.told) await send(a.more, due.length + 1);
      const passed = due.filter((t) => t <= this.asof).length;
      if (a.sent && !a.more && passed > a.again && !held()) { await send(q.who, passed); continue; }
      const next = Math.min(end, a.retry ? Date.parse(a.retry) : Infinity, a.more ? Infinity : due.find((t) => t > this.asof) ?? Infinity);
      return this.#wait(path, "person", next === Infinity ? undefined : next, a.label) as { k: "wait" };
    }
  }
  #lateWho(late: unknown, scope: Values): unknown { const l = late as { ask?: Who } | undefined; return l?.ask ? { ask: whoIn(l.ask, scope) } : l; }
  async #late(path: string, late: unknown): Promise<Got> {
    const l = late as { go?: string; stop?: string } | undefined;
    if (l?.go) { const m = this.mark(path); this.#resume(m); m.s = "left"; m.t = iso(this.#now()); m.go = l.go; m.says = "no answer in time"; await this.#save(); return { k: "next", skip: true, go: l.go }; }
    if (l?.stop) return this.#stops(path, l.stop, "no answer in time");
    return this.#fail(path, "no answer came in time");
  }
  async #stops(path: string, text: string, why: string): Promise<Got> { const says = this.#say(text, this.scope(this.places.get(path)!.sc)), m = this.mark(path); this.#resume(m); m.s = "left"; m.says = why; m.t = iso(this.#now()); await this.#save(); return { k: "stop", says }; }
  async #ask(s: FlowStep & { ask: string }, path: string, scope: Values): Promise<Got> {
    const one = s as Extract<FlowStep, { ask: string }>, m = this.mark(path);
    if (!m.questions) { const say = this.#say(one.ask, scope); m.questions = people(whoIn(one.who, scope)).map((who) => ({ who, say, within: one.within })); this.#pauses(m, one.pauses); }
    m.s = "waiting";
    const r = await this.#asking(m, path, m.questions, { ...one, late: this.#lateWho(one.late, scope) });
    if (r.k === "wait") return WAIT;
    if (r.k === "late") return this.#late(path, one.late);
    const last = r.answers.at(-1)!, no = !last.yes;
    const got = { ...Object.assign({}, ...r.answers.map((a) => a.form ?? {})), yes: !no, who: last.person.name, email: last.person.email ?? last.person.id, at: last.at, ...(r.answers.length > 1 ? { all: r.answers.map((a) => ({ who: a.person.name, email: a.person.email ?? a.person.id, at: a.at })) } : {}) };
    return no ? this.#no(path, got, last, one) : this.#done(path, got, last.at);
  }
  async #no(path: string, got: Values, a: { person: Person; at: string }, s: { id: string; no?: { go: string } | { stop: string }; form?: unknown }): Promise<Got> {
    if (s.no && "go" in s.no) return this.#done(path, got, a.at, s.no.go);
    if (s.no) { const says = s.no.stop; await this.#done(path, got, a.at); this.places.get(path)!.sc.steps[s.id] = plain(got); return { k: "stop", says: this.#say(says, this.scope(this.places.get(path)!.sc)) }; }
    // A no that a later step looks at is for that step to deal with.
    return s.form || new RegExp(`steps\\.${s.id}\\b`).test(this.#text) ? this.#done(path, got, a.at) : this.#fail(path, `${a.person.name} said no`);
  }
  async #hand(s: FlowStep & { hand: string }, path: string, scope: Values): Promise<Got> {
    const one = s as Extract<FlowStep, { hand: string }>, m = this.mark(path), thing = String(this.value(one.hand, scope)), from = one.from === undefined ? undefined : String(this.value(one.from, scope));
    if (!m.questions) m.questions = people(whoIn(one.to, scope)).map((who) => ({ who, say: this.#say(one.say, scope), within: one.within }));
    m.s = "waiting";
    const r = await this.#asking(m, path, m.questions, { ...one, late: this.#lateWho(one.late, scope) });
    if (r.k === "wait") return WAIT;
    if (r.k === "late") return this.#late(path, one.late);
    const a = r.answers.at(-1)!, to = a.person.email ?? a.person.id, got = { ...(a.form ?? {}), yes: a.yes, who: a.person.name, email: to, at: a.at };
    if (!a.yes) return this.#no(path, got, a, one);
    const link = await pass(this.#store, { thing, to, from, at: a.at, run: this.doc.id, step: path, form: a.form });
    return typeof link === "string" ? this.#fail(path, link) : this.#done(path, { ...got, n: link.n, ...(link.from ? { from: link.from } : {}) }, a.at);
  }

  // ---- time, events, clocks and other runs

  async #waits(s: FlowStep & { wait: unknown }, path: string, scope: Values, at: string | undefined): Promise<Got> {
    const one = s as Extract<FlowStep, { wait: unknown }>, w = one.wait, m = this.mark(path);
    this.#pauses(m, one.pauses);
    m.s = "waiting";
    if (!("event" in w)) {
      // A day that moves takes the wait with it, so this is worked out each time.
      const until = "for" in w ? after(Date.parse(m.b), w.for, this.#w) : moment(this.value(w.until, scope), this.#w);
      m.until = iso(until);
      return this.asof >= until ? this.#done(path, { at: m.until }, iso(Math.max(until, Date.parse(m.b)))) : this.#wait(path, "time", until);
    }
    const index = `flow/wait/${w.event}/${this.doc.id}`, end = w.within ? after(Date.parse(m.b), w.within, this.#w) : undefined;
    if (!m.tries) { m.tries = 1; await this.#store.set(index, 1); }
    // With a test, one that came at any time in this run counts; without, only from the step before on.
    const since = w.that ? this.doc.started : at ?? this.doc.started, used = new Set(Object.values(this.doc.marks).map((x) => x.event).filter(Boolean));
    for (const key of await this.#store.list(`flow/event/${w.event}/`)) {
      if (used.has(key)) continue;
      const e = (await this.#store.get(key))?.value as { at: string; body: unknown } | undefined;
      if (!e || e.at < since || Date.parse(e.at) > this.asof || (end !== undefined && Date.parse(e.at) > end)) continue;
      // One that lacks what the test reads is about something else.
      if (w.that && truth(this.#read(w.that, { ...scope, event: e.body })) !== true) continue;
      m.event = key; const r = await this.#done(path, e.body, e.at); await this.#unwait(index, path); return r;
    }
    if (end !== undefined && this.asof >= end) { const r = await this.#late(path, w.late); await this.#unwait(index, path); return r; }
    return this.#wait(path, "event", end);
  }
  async #unwait(index: string, path: string): Promise<void> { const name = (p: string) => { const s = this.places.get(p)?.step; return s && "wait" in s && "event" in s.wait ? s.wait.event : undefined; }; if (!Object.entries(this.doc.marks).some(([p, m]) => p !== path && m.s === "waiting" && name(p) === name(path))) await this.#store.delete(index); }

  async #clock(s: FlowStep & { clock: string }, path: string, scope: Values, at: string | undefined): Promise<Got> {
    const { clock: name, set } = s as Extract<FlowStep, { clock: string }>, c = this.#flow.clocks?.[name], t = this.doc.clocks[name], d = this.doc;
    // It counts from when the thing before it happened, not from when that was heard of.
    const when = at ? Math.min(Date.parse(at), this.#now()) : this.#now();
    if (!c) return this.#fail(path, `there is no clock "${name}"`);
    if (set === "start") d.clocks[name] = begin(c, c.from === undefined ? undefined : this.value(c.from, scope), when, this.#w);
    else if (!t) return this.#fail(path, `the clock "${name}" was never started`);
    else if (set === "pause" && t.state === "running") d.clocks[name] = pause(c, t, when, this.#w);
    else if (set === "go on" && t.state === "paused") d.clocks[name] = goOn(c, t, when, this.#w);
    else if (set === "stop" && t.state !== "out") d.clocks[name] = { ...(t.state === "running" ? pause(c, t, when, this.#w) : t), state: "stopped" };
    return this.#done(path, reading(c, d.clocks[name], when, this.#w), at);
  }
  /** The clock that runs out next. */
  soonest(): { name: string; at: number } | undefined {
    return Object.entries(this.doc.clocks).flatMap(([name, t]) => (t.state === "running" && t.due && this.#flow.clocks?.[name] ? [{ name, at: outAt(t.due, this.#w) }] : [])).sort((a, b) => a.at - b.at)[0];
  }

  async #run(s: FlowStep & { run: string }, path: string, scope: Values): Promise<Got> {
    const one = s as Extract<FlowStep, { run: string }>, m = this.mark(path);
    if (!m.run) { m.run = `${one.run}-${short([this.doc.id, path])}`; m.s = "waiting"; await this.#save(); }
    const r = await this.#uses.child(one.run, m.run, fill(one.with ?? {}, scope) as Values, { run: this.doc.id, path }, !!one.ends);
    if (!one.ends) return this.#done(path, { run: m.run });
    if (r.state === "done") return this.#done(path, { run: m.run, state: r.state, steps: r.steps });
    if (r.state === "stuck" || r.state === "stopped") return this.#fail(path, `the run of "${one.run}" it waited for ${r.state === "stuck" ? "got stuck" : "was stopped"}${r.says ? `: ${r.says}` : ""}`);
    return this.#wait(path, "event", undefined, undefined);
  }

  // ---- undoing, and moving what was arranged

  /** Steps done so far that say how to undo or move them: the last first for undoing, the first first for moving. */
  async doneWith(what: "undo" | "moved"): Promise<string[]> {
    await this.look();
    return [...this.places.values()].filter((p) => p.step[what]?.length && this.doc.marks[p.path]?.s === "done").map((p) => p.path).sort((a, b) => (this.doc.marks[a]!.n! - this.doc.marks[b]!.n!) * (what === "undo" ? -1 : 1));
  }
  /** Goes over what is marked and changes nothing. */
  async look(): Promise<void> { const dry = this.dry; this.dry = true; try { await this.list(this.#flow.steps, "", { steps: {} }); } finally { this.dry = dry; } }
  async after(path: string, what: "undo" | "moved", base: string, was?: Record<string, string>): Promise<Got> {
    const p = this.places.get(path);
    if (!p?.step[what]) return { k: "next" };
    try { return await this.calls(p.step[what]!, base, { ...p.sc, ...(was ? { was } : {}) }, p.step.again, p.step.title); }
    catch (e) { if (!named(e, "FlowError") && !named(e, "ValueError")) throw e; return { k: "fail", says: (e as Error).message, at: path }; }
  }
}
