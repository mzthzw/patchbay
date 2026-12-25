// Trying an agent while it is being made: said something to, set going, its tests played, or one call of it made. A conversation
// lives in this process, on practice platforms of its own; what happened in it is kept in the agent's folder, the last hundred.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentsIn, openAgent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Test, Turn } from "../blueprint/types.ts";
import { madeOf, problemsOf } from "../blueprint/used.ts";
import { nearest } from "../blueprint/words.ts";
import { Mistake, type Told } from "../cli/types.ts";
import { after, working } from "../flows/time.ts";
import { Unfit } from "../flows/index.ts";
import { Busy, NotTheirs, TooLate, type Turned } from "../runtime/agent.ts";
import { find, send, settingsOf, Stopped } from "../runtime/doing.ts";
import { ModelError, scripted, type ModelPort } from "../runtime/model.ts";
import { nameOf } from "../runtime/logins.ts";
import { realWorld, type To } from "../runtime/real.ts";
import type { Person } from "../runtime/ports.ts";
import type { On, RunFull, Waiting } from "../runtime/run.ts";
import { startSays, startsOf, beginStart } from "../runtime/starts.ts";
import { flowing, letPass, practiceWorld, runTest, type Made, type Tested } from "../runtime/trial.ts";
import { NotSo, type Act } from "../runtime/handover.ts";
import { toldBy } from "../runtime/telling.ts";
import type { Out } from "../runtime/world.ts";
import { WireError } from "../runtime/wire.ts";
import type { Tried1, TryFull, TryRow } from "./api.ts";
import type { Accounts } from "./account.ts";
import type { Models } from "./models.ts";
import { holdTo, type Held } from "./really.ts";
import type { SignIns } from "./signin.ts";
import { begins, testOf } from "./keep.ts";
import { plainModel } from "./plain.ts";

const MOST = 100;
type World = Awaited<ReturnType<typeof practiceWorld>>;
interface Going { id: string; agent: string; made: Made; world: World; by: string; on: On; stop?: AbortController; hear: { tell?: (o: Out) => void }; /** The try each run is kept as: one that waited and went on is still one. */ kept: Map<string, string>; last?: RunFull; /** Who began it, where more than one person uses this. */ whose?: string | undefined }
export interface SayOptions { whose?: string; conversation?: string; text?: string; as?: string; on?: On; files?: { name: string; type: string; data: Uint8Array }[]; approve?: string; yes?: boolean; says?: string; /** Where a flow asks for more than a yes. */ form?: Record<string, unknown>; /** Lets this much time pass, on practice: "3 days", "2 working days". */ after?: string; /** What the colleague it was handed to does. */ handed?: string; act?: Act; stop?: true }

export const idNow = () => `${Date.now().toString(36)}${randomBytes(3).toString("hex")}`;

export class Tries {
  #root: string; #shelf: Shelf; #models: Models; #tell: (e: Told) => void; #going = new Map<string, Going>(); #signins: SignIns | undefined; #accounts: Accounts | undefined;
  /** What a live account answered, while this process lasts. On the disk only that it happened is kept. */
  #live = new Map<string, TryFull>();
  constructor(o: { root: string; shelf: Shelf; models: Models; signins?: SignIns; accounts?: Accounts; tell?: (e: Told) => void }) { this.#signins = o.signins; this.#accounts = o.accounts; this.#root = o.root; this.#shelf = o.shelf; this.#models = o.models; this.#tell = o.tell ?? (() => {}); }

  // ---- kept
  #dir(agent: string) { return join(openAgent(this.#root, agent).path, ".tries"); }
  list(agent: string, o: { kind?: string; limit?: number } = {}): TryRow[] {
    const dir = this.#dir(agent);
    return (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort().reverse() : []).flatMap((f) => { try { const { runs: _, tested: __, waiting: ___, ...row } = JSON.parse(readFileSync(join(dir, f), "utf8")) as TryFull; return !o.kind || row.kind === o.kind ? [row] : []; } catch { return []; } }).slice(0, o.limit ?? MOST);
  }
  get(agent: string, id: string): TryFull {
    const at = join(this.#dir(agent), `${id}.json`), held = this.#live.get(`${agent}/${id}`); if (held) return held;
    if (!/^[\w-]+$/.test(id) || !existsSync(at)) throw new Mistake(`${agent} has no try "${id}"`, [`patchbay try list ${agent}`]);
    return JSON.parse(readFileSync(at, "utf8")) as TryFull;
  }
  /** Whether what a live account answered is held here, and nowhere else. */
  holds(agent: string, id?: string): boolean { return id ? this.#live.has(`${agent}/${id}`) : [...this.#live.keys()].some((k) => k.startsWith(`${agent}/`)); }
  remove(agent: string, id: string): void { this.get(agent, id); rmSync(join(this.#dir(agent), `${id}.json`), { force: true }); }
  #keep(agent: string, t: TryFull): TryFull {
    const dir = this.#dir(agent), at = join(dir, `${t.id}.json`); mkdirSync(dir, { recursive: true });
    if (t.on === "live") { this.#live.set(`${agent}/${t.id}`, t); for (const k of [...this.#live.keys()].slice(0, -40)) this.#live.delete(k); }
    writeFileSync(`${at}.part`, JSON.stringify(t.on === "live" ? bare(t) : t)); renameSync(`${at}.part`, at);
    for (const f of readdirSync(dir).filter((f) => f.endsWith(".json")).sort().reverse().slice(MOST)) rmSync(join(dir, f), { force: true });
    return t;
  }
  async #kept(g: Going, kind: TryRow["kind"], run: RunFull): Promise<TryFull> {
    const all = (await Promise.all((await g.world.store.list("run/")).map(async (k) => (await g.world.store.get(k))!.value as RunFull))).filter((r) => r.began >= run.began).sort((a, b) => a.began.localeCompare(b.began));
    const runs = [run, ...all.filter((r) => r.id !== run.id && r.agent !== run.agent)];
    const id = g.kept.get(run.id) ?? idNow(); g.kept.set(run.id, id); g.last = run;
    return this.#keep(g.agent, { id, kind, says: run.start.says, at: new Date().toISOString(), on: g.on, state: run.state, conversation: g.id, revision: g.made.version, calls: runs.reduce((n, r) => n + r.calls, 0), writes: runs.reduce((n, r) => n + r.writes, 0), by: g.by, runs, waiting: await g.world.agent.waiting(), ...(await this.#heard(g)) });
  }

  /** Who was told by code, and what a person was given to go on with. */
  async #heard(g: Going): Promise<Pick<TryFull, "told" | "handed">> {
    const all = await g.world.agent.all(), told = (await Promise.all(all.map((a) => toldBy(a.w)))).flat(), handed = (await Promise.all(all.map((a) => a.handovers()))).flat();
    return { ...(told.length ? { told } : {}), ...(handed.length ? { handed } : {}) };
  }

  /** A test that holds it to what came of a try. Nothing is saved: it goes into the agent like any other change. */
  testOf(agent: string, id: string, name?: string): Test { const t = this.get(agent, id); if (t.tested) throw new Mistake("That was a test already"); return testOf(t.runs, openAgent(this.#root, agent).sheet.blueprint, name ? { name } : {}); }

  // ---- going
  /** Which platforms are real in a try: all of them on one kind of account, or, with nothing said, each on what was chosen for it. */
  #where(b: Made["blueprint"], on?: On): Map<string, To> {
    if (on === "practice") return new Map();
    if (on) {
      const gone = this.#signins?.missing(b.platforms, on) ?? b.platforms.map((p) => p.id), name = (id: string) => this.#shelf.platform(id)?.name ?? id;
      if (gone.length) throw new Mistake(`Nobody has signed in to ${on === "live" ? "the real account" : "a sandbox"} of ${gone.map(name).join(", ")}`, gone.map((id) => `patchbay connect ${id} --to ${on}`));
      return new Map(b.platforms.map((p) => [nameOf(p), on]));
    }
    return new Map(b.platforms.flatMap((p) => (p.on && p.on !== "practice" && this.#signins && !this.#signins.missing([p], p.on).length ? [[nameOf(p), p.on] as const] : [])));
  }
  async #open(agent: string, on: On | undefined, port?: ModelPort, whose?: string): Promise<Going> {
    const made = madeOf(this.#root, agent, this.#shelf), b = made.blueprint, model = port ?? (await this.#models.portOf(b)) ?? plainModel(b), hear: Going["hear"] = {};
    const real = this.#where(b, on), to = real.size ? ([...real.values()].includes("live") ? "live" : "sandbox") : "practice", tell = (o: Out) => { hear.tell?.(o); };
    const world = to === "practice" ? await practiceWorld(made, begins(b), model, { open: true, tell }) : await this.#real(agent, made, model, real, tell);
    const g: Going = { id: idNow(), agent, made, world, by: model.name, on: to, hear, kept: new Map(), whose };
    this.#going.set(g.id, g);
    // Conversations nobody has gone back to for a while are let go.
    for (const id of [...this.#going.keys()].slice(0, -40)) if (!this.#going.get(id)!.stop) this.#going.delete(id);
    return g;
  }
  #real(agent: string, made: Made, model: ModelPort, on: Map<string, To>, tell: (o: Out) => void) {
    const keep = (o: Out) => { if (o.type === "changed") { const t = on.get(o.changed.platform); if (t) this.#accounts?.changed(agent, t, o.changed); } tell(o); };
    return realWorld(made, begins(made.blueprint), model, { tell: keep }, { on, ...(this.#accounts ? { counts: this.#accounts.counts(agent, [...on.values()].includes("live") ? "live" : "sandbox") } : {}), logins: (t) => this.#signins!.logins(t), line: (id) => this.#signins!.line(id), heard: (t, op, _, reply) => this.#accounts?.heard(agent, t, op, reply) });
  }
  #of(agent: string, id: string, whose?: string): Going { const g = this.#going.get(id); if (g?.agent !== agent || (whose !== undefined && g.whose !== undefined && g.whose !== whose)) throw new Mistake("That conversation has ended here. Begin a new one; what was said is kept with its tries.", [`patchbay try list ${agent}`]); return g; }
  #person(g: Going, as?: string): Person {
    if (!as || as === g.world.me.name || as === g.world.me.id) return g.world.me;
    const p = g.world.people[as] ?? Object.values(g.world.people).find((x) => x.name === as || x.id === as || x.email === as);
    if (!p) { const all = [g.world.me.name, ...Object.keys(g.world.people)]; throw new Mistake(`Its tests know no "${as}"; they know ${all.join(", ")}`); }
    return p;
  }
  /** Puts what goes on into events, and the text of an answer together as it comes. */
  #listen(g: Going, more?: (o: Out) => void): () => void {
    let id = idNow(), text = "", part = 0;
    const say = (done: boolean) => { if (text) this.#tell({ type: "say", agent: g.agent, conversation: g.id, id, text, done }); if (done) { id = idNow(); text = ""; } };
    g.hear.tell = (o) => {
      more?.(o);
      if (o.type === "text") { text += o.text; say(false); }
      else if (o.type === "break") say(true);
      else if (o.type === "part") { say(true); this.#tell({ type: "part", agent: g.agent, conversation: g.id, id: `${id}p${++part}`, part: o.part }); }
      else if (o.type === "told") this.#tell({ type: "told", agent: g.agent, conversation: g.id, notice: o.notice });
      else if (o.type === "handed") this.#tell({ type: "handed", agent: g.agent, conversation: g.id, handed: o.handed });
      else if (o.type === "waiting") this.#tell({ type: "waiting", agent: g.agent, waiting: o.waiting, state: "asked" });
      else if (o.type === "run") {
        this.#tell({ type: "ran", agent: g.agent, run: o.run, ...(o.step ? { step: o.step } : {}) });
        const s = o.step;
        if (s?.kind === "call" && s.call) this.#tell({ type: "call", agent: g.agent, conversation: g.id, id: s.id, call: s.call, platform: s.platform ?? s.call.split(".")[0]!, effect: s.effect ?? "read", state: s.state === "passed over" || !s.state ? "done" : s.state, ...(s.send === undefined ? {} : { send: s.send }), ...(s.got === undefined ? {} : { got: s.got }), ...(s.ms === undefined ? {} : { ms: s.ms }), ...(s.says ? { says: s.says } : {}) });
      }
    };
    return () => { say(true); delete g.hear.tell; };
  }
  async #within<T>(g: Going, work: (signal: AbortSignal) => Promise<T>, more?: (o: Out) => void): Promise<T> {
    if (g.stop) throw new Mistake("It is still working on the last message. Wait, or stop it.");
    const c = (g.stop = new AbortController()), end = this.#listen(g, more);
    try { return await work(c.signal); } catch (e) { throw plainly(e); } finally { end(); delete g.stop; }
  }

  async say(agent: string, o: SayOptions, hear?: (o: Out) => void): Promise<{ conversation: string; run: string; turned?: Turned; full?: TryFull; /** What time going by did not play. */ unread?: string }> {
    if (o.stop) { const g = this.#of(agent, o.conversation ?? "", o.whose); g.stop?.abort(new Error("stopped by the person")); return { conversation: g.id, run: "" }; }
    const g = o.conversation ? this.#of(agent, o.conversation, o.whose) : await this.#open(agent, o.on, undefined, o.whose), person = this.#person(g, o.as);
    if (o.after !== undefined) return this.#after(g, o.after, hear);
    if (o.handed) {
      const mine = (await Promise.all((await g.world.agent.all()).map(async (a) => ((await a.handovers()).some((h) => h.id === o.handed) ? a : undefined)))).find(Boolean);
      if (!mine || !o.act) throw new Mistake("There is no such handover in this conversation");
      try { await this.#within(g, () => mine.handed(o.handed!, o.act!), hear); } catch (e) { throw e instanceof NotSo ? new Mistake(e.message) : e; }
      const run = (await g.world.store.get(`run/${mine.w.blueprint.name}/${(await mine.handovers()).find((h) => h.id === o.handed)!.run}`))!.value as RunFull, full = await this.#kept(g, "say", run);
      return { conversation: g.id, run: full.id, full };
    }
    const turned = await this.#within(g, async (signal) => {
      if (o.approve) {
        const w = (await g.world.agent.waiting()).find((x) => x.id === o.approve);
        // Whoever is trying it answers for everybody its tests know, or for the one it names. The sign-in stays that of whoever asked.
        const all = o.as ? [person] : [person, ...Object.values(g.world.people).filter((p) => p !== person), ...(w ? [{ id: w.who.split(" or ")[0]!, name: w.who, email: w.who.split(" or ")[0]!, groups: [w.who, ...w.who.split(" or ")] }] : [])];
        let r: Turned | undefined, no: unknown;
        for (const p of all) try { r = await g.world.agent.answer(o.approve, { person: p, yes: o.yes === true, ...(o.says ? { says: o.says } : {}), ...(o.form ? { form: o.form } : {}) }, g.hear.tell); break; } catch (e) { if (!(e instanceof NotTheirs)) throw e; no ??= e; }
        if (!r) throw no;
        if (w) this.#tell({ type: "waiting", agent, waiting: w, state: o.yes ? "yes" : "no" });
        return r;
      }
      if (!o.text?.trim()) throw new Mistake("There is nothing to say");
      return g.world.agent.say({ talk: g.id, text: o.text, person, signal, ...(Object.keys(g.world.people).length ? { shared: true } : {}), ...(o.files?.length ? { files: o.files.map((f) => ({ ...f, bytes: f.data.byteLength })) as never } : {}) }, g.hear.tell);
    }, hear);
    const full = await this.#kept(g, "say", turned.run);
    return { conversation: g.id, run: full.id, turned, full };
  }
  /** Time goes by for its flows and its questions. What came of it is kept with the try each run began as. */
  async #after(g: Going, span: string, hear?: (o: Out) => void): Promise<{ conversation: string; run: string; turned: Turned; full: TryFull; unread?: string }> {
    const { agent, clock } = g.world;
    if (g.on !== "practice") throw new Mistake("Time can only be moved on practice");
    let until: number, unread: string | undefined;
    try { until = after(clock.now(), span, working()); } catch (e) { throw new Mistake((e as Error).message); }
    const was = new Set((await flowing(agent)).map((r) => r.id)), late = await this.#within(g, (signal) => letPass(agent, clock, { until, signal, reads: 12, unread: (ways) => { unread = `It began by itself twelve times with a model reading what came. Later times were not played: ${ways.map((x) => startSays(x.start)).join("; ")}`; } }), hear);
    const all: Turned[] = [...late];
    for (const a of await agent.all()) if (a.w.blueprint.flows?.length) for (const r of await a.flows().keeper.runs()) if (was.has(r.id)) all.push({ ...(await a.flows().of(r.id)), text: "", parts: [] });
    // Somebody was told, and no run came of it: it stands with the last one.
    const { told } = await this.#heard(g), had = g.last && this.get(g.agent, g.kept.get(g.last.id)!).told?.length;
    if (!all.length && g.last && (told?.length ?? 0) > (had ?? 0)) all.push({ run: g.last, text: "", waiting: [], parts: [] });
    if (!all.length) throw new Mistake("Nothing in this conversation waits for time to pass");
    let full!: TryFull;
    for (const t of all) full = await this.#kept(g, "say", t.run);
    return { conversation: g.id, run: full.id, turned: all.at(-1)!, full, ...(unread ? { unread } : {}) };
  }
  /** Everybody a conversation knows, whoever began it first. */
  whoIn(agent: string, conversation: string): string[] { const g = this.#of(agent, conversation); return [g.world.me.name, ...Object.keys(g.world.people)]; }
  /** What still waits in a conversation. */
  async waiting(agent: string, conversation: string): Promise<Waiting[]> { return this.#of(agent, conversation).world.agent.waiting(); }

  /** `start`: its number from 0, or "hire.0" for the first start of the flow "hire". */
  async start(agent: string, start: number | string, o: { event?: unknown; on?: On; whose?: string } = {}): Promise<{ conversation: string; run: string; turned: Turned } | { says: string }> {
    const g = await this.#open(agent, o.on, undefined, o.whose), all = startsOf(g.made.blueprint), s = all.find((x) => x.key === String(start))?.start;
    if (!s) throw new Mistake(`${agent} has no start "${start}"; it has ${all.map((x) => `${x.key} (${startSays(x.start)})`).join(", ")}`);
    if (s.on === "message" || s.on === "agent") throw new Mistake(s.on === "message" ? "That start is a message: say something to it" : "That start is another agent's");
    const r = await this.#within(g, (signal) => beginStart(g.world.agent, start, { ...(o.event === undefined ? {} : { event: o.event }), fresh: true, signal }, g.hear.tell));
    if (!r) return { says: `There was no reason to start: ${startSays(s)}.` };
    const full = await this.#kept(g, "start", r.run);
    return { conversation: g.id, run: full.id, turned: r };
  }

  /** Plays tools by name, with no model in between. Not on a live account: there a person talks to it and answers each change. */
  async plays(agent: string, turns: Turn[], o: { yes?: boolean; on?: Exclude<On, "live"> } = {}): Promise<{ turned: Turned[]; full: TryFull; waiting: Waiting[] }> {
    const g = await this.#open(agent, o.on ?? "practice", scripted([...turns, { say: "" }])), all: Turned[] = [];
    all.push(await this.#within(g, (signal) => g.world.agent.say({ talk: g.id, text: turns.map((t) => ("use" in t ? t.use : "say" in t ? t.say : "give" in t ? "what it thought" : "model" in t ? "the model is down" : t.platform)).join(", "), person: g.world.me, signal }, g.hear.tell)));
    if (o.yes !== undefined) for (let i = 0; i < 12; i++) { const [w] = await g.world.agent.waiting(); if (!w) break; const r = await this.say(agent, { conversation: g.id, approve: w.id, yes: o.yes }); if (r.turned) all.push(r.turned); }
    return { turned: all, full: await this.#kept(g, "say", all.at(-1)!.run), waiting: await g.world.agent.waiting() };
  }

  async test(agent: string, o: { tests?: string[]; model?: boolean; signal?: AbortSignal; seed?: string; each?: (t: Tested) => void } = {}): Promise<{ tested: Tested[]; by: string }> {
    const made = madeOf(this.#root, agent, this.#shelf), all = made.blueprint.tests ?? [];
    if (!all.length) throw new Mistake(`${agent} has no tests`, ["Write one under `tests` in its agent.yaml"]);
    const picked = o.tests?.length ? o.tests.map((n) => all.find((t) => t.name === n) ?? all.find((t) => t.name.toLowerCase().includes(n.toLowerCase())) ?? (() => { throw new Mistake(`${agent} has no test "${n}"; it has ${nearest(n, all.map((t) => t.name), 4, 0).map((x) => `"${x}"`).join(", ")}`); })()) : all;
    const model = o.model ? await this.#models.portOf(made.blueprint) : undefined;
    if (o.model && !model) throw new Mistake("No model is signed in, so the tests can only be played from their scripts", ["patchbay connect anthropic", `patchbay test ${agent}`]);
    const out: Tested[] = [];
    for (const t of picked) {
      if (o.signal?.aborted) break;
      const r = await this.#play(agent, made, t, model, o);
      out.push(r); o.each?.(r);
    }
    this.#sum(agent, made.version, all, out);
    return { tested: out, by: model?.name ?? "script" };
  }
  async #play(agent: string, made: Made, t: Test, model: ModelPort | undefined, o: { signal?: AbortSignal; seed?: string }): Promise<Tested & { id: string }> {
    this.#tell({ type: "test", agent, name: t.name, state: "running" });
    const r = !model && !t.script?.length && t.say?.length ? { test: t.name, ok: false, by: "script", met: [{ then: { answer: "" }, ok: false, says: "It has no `script`, so it can only be played with a real model" }], runs: [], said: [], notes: [], ms: 0 } satisfies Tested
      : await runTest(made, t, { open: true, ...(model ? { model } : {}), ...(o.signal ? { signal: o.signal } : {}), ...(o.seed ? { seed: o.seed } : {}) });
    const wrong = r.met.find((m) => !m.ok), run = r.runs[0], id = `${idNow()}t`;
    this.#keep(agent, { id, kind: "test", says: t.name, at: new Date().toISOString(), on: "practice", ok: r.ok, state: run?.state ?? "failed", conversation: id, revision: made.version, calls: r.runs.reduce((n, x) => n + x.calls, 0), writes: r.runs.reduce((n, x) => n + x.writes, 0), by: r.by, runs: r.runs, tested: r, waiting: [] });
    this.#tell({ type: "test", agent, name: t.name, state: r.ok ? "passed" : "failed", ...(wrong ? { says: wrong.says } : {}) });
    return Object.assign(r, { id });
  }
  /** Plays a test the agent does not have: one of its own with something about it changed. */
  async once(agent: string, t: Test): Promise<Tested & { id: string }> { return this.#play(agent, madeOf(this.#root, agent, this.#shelf), t, undefined, {}); }
  /** How its tests stand: by name, for the version they were last played on. */
  #sum(agent: string, revision: string, all: Test[], out: Tested[]): void {
    const at = join(this.#dir(agent), "tests"), had = this.tests(agent), now = had?.revision === revision ? had.by : {};
    for (const t of out) now[t.test] = t.ok;
    mkdirSync(this.#dir(agent), { recursive: true });
    writeFileSync(at, JSON.stringify({ revision, of: all.length, by: Object.fromEntries(Object.entries(now).filter(([n]) => all.some((t) => t.name === n))) }));
  }
  tests(agent: string): { revision: string; of: number; by: Record<string, boolean> } | undefined { const at = join(this.#dir(agent), "tests"); try { return existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) as { revision: string; of: number; by: Record<string, boolean> } : undefined; } catch { return undefined; } }

  /** Its calls on a real account, reads first, and what its tests create there when `writes` says so. */
  async hold(agent: string, on: On | undefined, o: { writes?: boolean; signal?: AbortSignal; each?: (h: Held) => void } = {}): Promise<{ held: Held[]; on: On; notes: string[] }> {
    const { calls: used } = problemsOf(this.#root, agent, this.#shelf), made = madeOf(this.#root, agent, this.#shelf);
    const wide: Made = { ...made, calls: { ...made.calls, get: (id) => made.calls.get(id) ?? this.#shelf.get(id) } }, where = this.#where(made.blueprint, on);
    if (!where.size) throw new Mistake(`${agent} has no platform that is signed in to and chosen to be tried on`, made.blueprint.platforms.map((p) => `patchbay connect ${p.id}`));
    const practised: RunFull[] = [];
    if (o.writes) for (const t of made.blueprint.tests ?? []) if (t.script?.length) practised.push(...(await runTest(made, t, { open: true, ...(o.signal ? { signal: o.signal } : {}) })).runs);
    const world = await this.#real(agent, wide, scripted([]), where, () => {}), held = await holdTo({ agent: world.agent, me: world.me, shelf: this.#shelf, used, on: where, practised, ...(o.writes ? { writes: true } : {}), ...(o.signal ? { signal: o.signal } : {}), ...(o.each ? { each: o.each } : {}) });
    return { held, on: [...where.values()].includes("live") ? "live" : "sandbox", notes: world.notes };
  }
  /** Takes out again what was made in a real account. A person asked for these by name. */
  async takeOut(agent: string, ids: string[]): Promise<{ id: string; name: string; ok: boolean; says: string }[]> {
    const all = this.#accounts?.made(agent) ?? [], out: { id: string; name: string; ok: boolean; says: string }[] = [], made = madeOf(this.#root, agent, this.#shelf, { anyway: true });
    const wide: Made = { ...made, calls: { ...made.calls, get: (id) => made.calls.get(id) ?? this.#shelf.get(id) } };
    for (const id of ids) if (!all.some((m) => m.id === id)) throw new Mistake(`${agent} made nothing with the id "${id}"`, [`patchbay made ${agent}`]);
    // The last thing made goes first: what was made on top of another cannot outlive it.
    for (const m of all.filter((m) => ids.includes(m.id)).reverse()) {
      if (m.undone) { out.push({ id: m.id, name: m.name, ok: true, says: "It was taken out before" }); continue; }
      if (!m.take) { out.push({ id: m.id, name: m.name, ok: false, says: m.cannot ?? "It cannot be taken out from here" }); continue; }
      try {
        const world = await this.#real(agent, wide, scripted([]), this.#where({ ...made.blueprint, platforms: made.blueprint.platforms.filter((p) => nameOf(p) === m.platform) }, m.to), () => {}), w = world.agent.w, op = w.calls.get(m.take.call), use = w.blueprint.platforms.find((p) => nameOf(p) === m.platform);
        if (!op || !use) throw new Stopped("failed", "The agent no longer has this platform.");
        await send({ w, person: world.me, settings: settingsOf(w) }, op, use, m.take.with, { key: `out-${m.id}` });
        this.#accounts!.taken(agent, [m.id]); out.push({ id: m.id, name: m.name, ok: true, says: "Taken out" });
      } catch (e) {
        if (e instanceof Stopped && e.kind === "gone") { this.#accounts!.taken(agent, [m.id]); out.push({ id: m.id, name: m.name, ok: true, says: "It was not there any more" }); continue; }
        if (!(e instanceof Stopped || e instanceof WireError || e instanceof Mistake)) throw e; out.push({ id: m.id, name: m.name, ok: false, says: e.message });
      }
    }
    return out;
  }
  /** Its tests, with the calls each made, newest first. */
  practised(agent: string): { row: TryRow; calls: Set<string> }[] { return this.list(agent, { kind: "test" }).slice(0, 40).map((row) => ({ row, calls: new Set(this.get(agent, row.id).runs.flatMap((r) => r.steps.flatMap((s) => (s.call && s.state === "done" ? [s.call] : [])))) })); }

  /** One call of an agent, on its practice platforms, exactly as it would be sent. */
  async one(agent: string, call: string, given: Record<string, unknown>): Promise<Tried1> {
    const made = madeOf(this.#root, agent, this.#shelf, { anyway: true });
    return tryCall({ ...made, calls: { ...made.calls, get: (id) => made.calls.get(id) ?? this.#shelf.get(id) } }, call, given);
  }
  async close(): Promise<void> { for (const g of this.#going.values()) g.stop?.abort(new Error("Patchbay was closed")); this.#going.clear(); }
  /** Agents with nothing that stops them, for a check of the whole folder. */
  agents(): string[] { return agentsIn(this.#root); }
}

export async function tryCall(made: Made, call: string, given: Record<string, unknown>): Promise<Tried1> {
  const { agent, practice } = await practiceWorld(made, {}, scripted([])), w = agent.w, hit = find(w, call);
  if (!hit) throw new Mistake(`There is no call "${call}" on its platforms`, ["patchbay find <words>"]);
  const line = w.line, seen: { method: string; url: string; body?: unknown }[] = [], began = Date.now();
  w.line = (p) => { const t = line(p); return { send: (wire, op) => { seen.push({ method: wire.method, url: wire.url, ...(wire.body === undefined ? {} : { body: opened(wire.body) }) }); return t.send(wire, op); } }; };
  const scene = { w, person: { id: "jo.hale", name: "Jo Hale", email: "jo.hale@brightwater.example" }, settings: settingsOf(w) };
  const last = () => practice.log().at(-1), sent = () => seen.at(-1) ?? { method: hit.op.call.method, url: hit.op.call.path };
  try { const { value } = await send(scene, hit.op, hit.use, given, { key: idNow() }); return { ms: Date.now() - began, sent: sent(), status: last()?.status ?? 200, got: value }; } catch (e) {
    if (e instanceof Stopped || e instanceof WireError) return { ms: Date.now() - began, sent: sent(), status: last()?.status ?? 0, got: null, says: e.message };
    throw e;
  }
}
/** What happened, without what a live account answered or was sent. */
const bare = (t: TryFull): TryFull => ({ ...t, waiting: t.waiting.map((w) => ({ id: w.id, run: w.run, says: "Kept without what stood in it, since it was a live account" }) as unknown as Waiting), runs: t.runs.map(({ flow, ...r }) => ({ ...r, ...(flow ? { flow: { ...flow, steps: flow.steps.map(({ got: _, says: __, ...s }) => s) } } : {}), steps: r.steps.map(({ send: _, got: __, says, ...s }) => ({ ...s, ...(says && (s.kind === "error" || s.kind === "rule") ? { says } : {}) })) })) });
const opened = (body: unknown) => { if (typeof body !== "string") return body instanceof Uint8Array ? `${body.byteLength} bytes` : body; try { return JSON.parse(body) as unknown; } catch { return body; } };
export function plainly(e: unknown): unknown {
  if (e instanceof Mistake) return e;
  if (e instanceof ModelError) return new Mistake(e.message, e.next ? [e.next] : []);
  if (e instanceof Busy || e instanceof NotTheirs || e instanceof Unfit || (e instanceof TooLate && !e.waiting)) return new Mistake(e.message);
  return e;
}
