// The agent at work: a message or a start comes in, the model and the tools take turns, and it ends in an answer, in a
// question to somebody, or in a plain word about why it could not go on. Everything it needs to go on later is in the store,
// so a yes may come days after the question and to another copy of the agent.
import { randomUUID } from "node:crypto";
import { openTeam, type Team, type TeamKeeper } from "../flows/index.ts";
import { Over, NotAsked } from "../flows/uses.ts";
import { after, working } from "../flows/time.ts";
import { approval, covers } from "./asking.ts";
import { isObject } from "./calls.ts";
import { find, nobody, settingsOf, Stopped, todayOf, zoneOf, clockOf, type Scene } from "./doing.ts";
import { strangeLink } from "../guards/outside.ts";
import type { Handed } from "../live/types.ts";
import { acted, allHanded, causeIn, changeHanded, handedOf, handOver, isOpen, noteOf, sentence, untaken, wants, type Act, type Cause } from "./handover.ts";
import { fieldsFrom, flowsOf, helpersOf, standing, type FlowAsk, type FlowsAtWork, type From, type Thought } from "./flows.ts";
import { hider, type Hider } from "./hide.ts";
import { basesIn, cutTo, findCalls, kit, readCall, sharedIn } from "./kit.ts";
import { nameOf } from "./logins.ts";
import { memoryOf } from "./memory.ts";
import { fitted, ModelError, pagesIn, type Block, type Message, type ToolShape } from "./model.ts";
import { OWN } from "./names.ts";
import type { Part } from "./parts.ts";
import type { Moment, Person } from "./ports.ts";
import { around, plainOutside, systemOf } from "./prompt.ts";
import { Recorder, runId } from "./record.ts";
import type { RunFull, Waiting } from "./run.ts";
import { changedIn, freshen, nothingYet, runSteps, type Kept, type Planned, type Yeses } from "./steps.ts";
import { update } from "./stores.ts";
import { deliver, hear, notices, tellWaiting } from "./telling.ts";
import { fill, gaps, text, told, ValueError, type Scope } from "./values.ts";
import type { FileValue } from "./wire.ts";
import { tooMany } from "./caps.ts";
import { NotYet } from "../flows/uses.ts";
import { calledAs, counts, needsFor, type Need } from "./who.ts";
import type { Known, Origin, Out, Tell, World } from "./world.ts";

/** A question that waits, with all that is needed to go on. */
interface Pending {
  id: string; use: string; tool: string; input: Record<string, unknown>; run: string; step: string;
  since: number; until?: number;
  kept: Kept;
  /** sign in: the person has to sign in to this platform. member: another agent of the team waits for a yes. */
  kind: "yes" | "sign in" | "member" | "time"; platform?: string; /** Nothing is wrong and nobody is asked: it goes on by itself then. */ time?: { until: number; says: string }; member?: { agent: string; talk: string };
  /** All were given the same work, and `left` are not done. */
  side?: { say: string; left: string[]; gave: Record<string, unknown>; missing: { agent: string; says: string }[] };
  writes: Planned[]; needs: Need[]; by: Yeses["by"];
  asker?: Person;
}
interface Talk {
  id: string; agent: string; version: string; person?: Person; front?: string;
  /** As they were on the first turn. The model is never shown a changed past. */
  system: string; tools: ToolShape[]; messages: Message[];
  before: Moment["before"]; read: Known["read"]; said: string[]; event?: unknown;
  results: Record<string, unknown>; shut: Scene["shut"]; day: string; who?: string;
  /** What the model wants back with the next turn. */
  kit?: Record<string, unknown>;
  /** Answers of the turn under way, until all of its tools have one. */
  open?: { run: string; uses: string[]; results: Record<string, Block>; pending: Pending[] };
  /** What each tool of the turn under way has done so far, for when it is cut short. */
  kept: Record<string, Kept>;
  /** Questions to somebody else, left behind while the talk went on. */
  away: Pending[];
  /** Another agent waits for this one's answer. */
  parent?: { agent: string; talk: string; pending: string };
  /** The conversation was passed on to this one: whose team it is, and where it began. */
  lead?: { agent: string; talk: string };
  /** It is to be passed on, once all tools of the turn have their answer. */
  passed?: { to: string; say: string };
  /** The only knowledge bases it may look in, where not all. */
  bases?: string[];
  /** A step of a flow waits for what this comes to. */
  thought?: { agent: string; key: string };
  /** A person has it, or had it last: the id of that handover. */
  handed?: string;
  /** The model is somebody else's, and only its tools are used here: what each use came to, and what was settled since and not told yet. */
  used?: Record<string, Used>; news?: string[]; turn?: string;
  /** Its runs, oldest first, and how often each tool came to nothing. */
  runs?: string[]; fails?: Record<string, number>;
  last: number;
}
export type Beginning = { start: RunFull["start"]; do: string; event?: unknown; result?: unknown; talk?: string; signal?: AbortSignal; /** Another agent asked, on behalf of this person. */ person?: Person; parent?: Talk["parent"]; lead?: Talk["lead"]; thought?: Talk["thought"]; /** Only these tools. */ only?: string[]; /** What people said and what was read before it came here. */ known?: Before };
/** What one use of a tool came to. `waiting`: a yes is wanted first. `signIn`: the platform the person has to sign in to first. */
export interface Used { text: string; error?: boolean; waiting?: Waiting; signIn?: string }
export interface Turned { run: RunFull; text: string; waiting: Waiting[]; parts: Part[] }
export class Busy extends Error { override name = "Busy"; constructor() { super("It is still working on the last message."); } }
/** The question is gone, was answered, or what would be written has changed since it was shown. */
export class TooLate extends Error { override name = "TooLate"; waiting: Waiting | undefined; constructor(says: string, waiting?: Waiting) { super(says); this.waiting = waiting; } }
export class NotTheirs extends Error { override name = "NotTheirs"; }
type Before = Pick<Known, "said" | "read">;

const TURNS = 60, STALE = 10 * 6e4, MONTH = 30 * 86400, BUSY = 900;

export class Agent {
  readonly w: World;
  readonly hider: Hider;
  constructor(w: World) { this.w = w; this.hider = w.hider ?? hider({ names: w.blueprint.rules?.hide, secrets: { [Symbol.iterator]: () => w.logins.secrets()[Symbol.iterator]() } }); }

  /** Somebody says something. */
  async say(m: { talk: string; text: string; person?: Person; files?: FileValue[]; front?: string; /** Several people write in it. */ shared?: boolean; signal?: AbortSignal }, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    const holder = await this.#holder(m.talk);
    if (holder) return holder.agent.say({ ...m, talk: holder.talk }, tell);
    return this.#alone(m.talk, async (t) => {
      const talk = t ?? this.#fresh(m.talk, m.person, m.front), rec = this.#record({ on: "message", says: m.text.slice(0, 120), ...(m.front ? { front: m.front as never } : {}) }, m.person, tell);
      rec.step({ kind: "person", says: m.text, ...(m.person ? { as: m.person.name } : {}) });
      const content: Block[] = [...this.#cutShort(talk, m.person, tell)];
      if (m.person) talk.person = m.person; delete talk.turn;
      const held = talk.handed ? await handedOf(this.w, talk.handed) : undefined;
      if (isOpen(held) && held.live && this.w.blueprint.handover?.meanwhile !== "draft") return this.#passes(talk, rec, held, m.text, content);
      if (held && !isOpen(held)) { content.push(givenBack(held)); delete talk.handed; }
      await this.#now(talk, content, m.person);
      for (const f of m.files ?? []) content.push(...await this.#file(talk, f));
      const no = await tooMany(this.w, talk, m.person) ?? await this.#starts(this.#scene(talk, rec, m.person), rec, { says: m.text });
      if (no !== undefined) {
        content.push({ type: "text", text: "[Somebody wrote, and a rule keeps this from starting for them. They were told so.]" });
        talk.messages.push({ role: "user", content }, { role: "assistant", content: [{ type: "text", text: no }] });
        tell({ type: "text", text: no }); rec.step({ kind: "agent", says: no });
        return this.#end(talk, rec, tell, "stopped", no, [], no);
      }
      talk.said.push(m.text);
      content.push({ type: "text", text: m.shared && m.person ? `${m.person.name}: ${m.text}` : m.text });
      const cause = this.w.blueprint.handover && !isOpen(held) ? causeIn(this.w.blueprint.handover, m.text) : undefined;
      if (cause) content.push({ type: "text", text: noteOf(await this.#handOver(talk, rec, m.person, cause)) });
      talk.messages.push({ role: "user", content });
      if (isOpen(held) && held.live) return this.#drafts(talk, rec, held, m.text, m.person, m.signal);
      return this.#go(talk, rec, tell, m.person, m.signal);
    });
  }

  /** Work that begins by itself, on a timetable or an event. Nobody is there. */
  begin(s: Beginning, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    return this.#alone(s.talk ?? randomUUID(), async (t, id) => {
      const { talk, rec, stop } = await this.#begun(t, id, s, tell);
      return stop === undefined ? this.#go(talk, rec, tell, s.person, s.signal) : this.#end(talk, rec, tell, "stopped", stop);
    });
  }
  /** Up to the first message of the turn. `stop`: a rule keeps it from starting. */
  async #begun(t: Talk | undefined, id: string, s: Beginning, tell: Tell): Promise<{ talk: Talk; rec: Recorder; stop?: string }> {
    const team = s.lead && (await this.#lead(s.lead.agent))?.team, talk = t ?? this.#fresh(id, s.person, undefined, s.only, team && { team, lead: s.lead!.agent }), rec = this.#record(s.start, s.person, tell), content: Block[] = [];
    if (t) content.push(...this.#cutShort(talk, s.person, tell));
    if (s.parent) talk.parent = s.parent; if (s.lead) talk.lead = s.lead; if (s.thought) talk.thought = s.thought;
    // Words of another agent are no person's words. What stands behind them is.
    if (s.known) { talk.said.push(...s.known.said.slice(-100)); talk.read.push(...s.known.read.slice(-100)); }
    if (s.event !== undefined) { talk.event = s.event; talk.read.push({ from: "event", at: this.#iso(), value: s.event }); }
    const scope = { event: s.event, result: s.result, setting: settingsOf(this.w), today: talk.day, now: this.#iso() };
    await this.#now(talk, content, s.person);
    const out = this.w.outside ?? plainOutside, say = s.start.on === "agent" ? s.do : text(fill(s.do, scope));
    rec.step({ kind: "person", says: say });
    if (s.event !== undefined) content.push({ type: "text", text: out.shown(s.event, { from: "event", ...(s.start.platform ? { call: s.start.platform } : {}) }) });
    if (s.result !== undefined) content.push({ type: "text", text: out.shown(s.result, { from: "answer" }) });
    if (s.start.on === "agent" && !s.known) talk.said.push(say);
    content.push({ type: "text", text: s.start.on === "agent" ? say : `This began by itself (${s.start.says}), and nobody is there to answer you. Do this now: ${say}` });
    talk.messages.push({ role: "user", content });
    const stop = await this.#starts(this.#scene(talk, rec, s.person), rec, { event: s.event });
    return { talk, rec, ...(stop === undefined ? {} : { stop }) };
  }
  /** Whether a rule lets it begin: by itself, or with what a person writes. The words to give where it does not. */
  async #starts(scene: Scene, rec: Recorder, fields: Record<string, unknown>): Promise<string | undefined> {
    const { rules } = this.w, m = this.#moment(scene, { start: true }, fields), v = await rules?.judge(m);
    if (!v) return undefined;
    if (v.rulings.length) rec.step({ kind: "rule", rulings: v.rulings, ...(v.tell ? { says: v.tell } : {}) });
    if (v.go !== "yes") return v.tell ?? "A rule keeps this from starting.";
    await rules!.done(m, null);
    return undefined;
  }

  // ---- where the model is somebody else's

  /** What such a model is told and given. Passing a conversation on needs the turns to be here, so that is not among them. */
  shown(person?: Person): { system: string; tools: ToolShape[] } { const tools = kit(this.w, person).filter((t) => t.name !== OWN.pass); return { system: systemOf(this.w, tools), tools }; }
  /**
   * One tool, with the same checks, rules, limits and record as in a turn of its own. The same `id` twice is one use. What
   * waits for somebody does not hold up the next one: `news` has what came of it. `said`: what the person wrote since the last.
   */
  async use(u: { talk: string; id: string; name: string; input: unknown; person?: Person; front?: string; said?: string[]; event?: unknown }, tell: Tell = this.w.tell ?? (() => {})): Promise<Used> {
    return this.#next(u.talk, async (t) => {
      const talk = t ?? this.#fresh(u.talk, u.person, u.front), had = talk.used?.[u.id], said = u.said ?? [], h = this.w.blueprint.handover;
      if (had) return had;
      if (u.person) talk.person = u.person;
      if (u.event !== undefined && talk.event === undefined) { talk.event = u.event; talk.read.push({ from: "event", at: this.#iso(), value: u.event }); }
      talk.said.push(...said); talk.day = todayOf(this.w);
      const first = !t || talk.used === undefined;
      if (first) { talk.used = {}; const { system, tools } = this.shown(u.person); talk.system = system; talk.tools = tools; }
      const rec = this.#record({ on: "message", says: (said.at(-1) ?? this.w.blueprint.tools.find((x) => x.name === u.name)?.use ?? u.name).slice(0, 120), ...(u.front ? { front: u.front as never } : {}) }, u.person, tell), going = `going/${talk.agent}/${rec.run.id}`;
      const anew = said.length > 0 || (first && !talk.turn); if (anew) talk.turn = rec.run.id;
      for (const s of said) rec.step({ kind: "person", says: s, ...(u.person ? { as: u.person.name } : {}) });
      const open = talk.handed ? await handedOf(this.w, talk.handed) : undefined, cause = h && !isOpen(open) ? said.map((s) => causeIn(h, s)).find(Boolean) : undefined;
      const passed = cause ? noteOf(await this.#handOver(talk, rec, u.person, cause)) : undefined, live = passed !== undefined || (isOpen(open) && open.live);
      const no = anew ? (said.length ? await tooMany(this.w, talk, u.person) : undefined) ?? await this.#starts(this.#scene(talk, rec, u.person), rec, { says: said.at(-1), event: u.event }) : undefined;
      if (no !== undefined) { rec.end("stopped", no); talk.used![u.id] = { text: no, error: true }; await this.#keep(talk, rec); return { text: no, error: true }; }
      try {
        const r = await this.#tool(talk, { ...this.#scene(talk, rec, u.person), ...(live ? { draft: true as const } : {}) }, rec, tell, { id: u.id, name: u.name, input: u.input });
        let out: Used;
        if ("pending" in r) {
          const p = r.pending, who = p.needs[0]?.label ?? p.member?.agent ?? u.person?.name ?? "somebody";
          talk.away.push(p);
          rec.end("waiting", p.time?.says ?? (p.kind === "sign in" ? `Waits for ${who} to sign in to ${p.platform}` : `Waits for ${who}`));
          out = p.kind === "sign in" ? { text: `Not done yet: ${who} has to sign in to ${p.platform} first. It is done once they have. Do not start it again.`, signIn: p.platform! }
            : { text: `Not done yet: ${p.time ? p.time.says.replace(/^W/, "it w") : `it waits for ${who}`}. You will be told when it is settled. Do not start it again.`, ...(p.kind === "yes" ? { waiting: this.#waiting(talk, p) } : {}) };
        } else { rec.end(r.error ? "failed" : "done", r.error ? r.content.split("\n")[0]! : `Used ${u.name}`); out = { text: r.content, ...(r.error ? { error: true } : {}) }; }
        const news = talk.news?.splice(0) ?? [], more = [...news, ...(passed ? [passed] : [])];
        if (more.length) out = { ...out, text: [...more, out.text].join("\n\n") };
        talk.used![u.id] = { text: out.text, ...(out.error ? { error: true } : {}), ...(out.waiting ? { waiting: out.waiting } : {}), ...(out.signIn ? { signIn: out.signIn } : {}) };
        for (const k of Object.keys(talk.used!).slice(0, -200)) delete talk.used![k];
        talk.kept = {};
        await this.#keep(talk, rec);
        return out;
      } finally { await this.w.store.delete(going); }
    });
  }
  /** An answer of that model, before it is sent: as it may go out, or why it has to be written again. */
  async may(a: { talk: string; text: string; person?: Person }, tell: Tell = this.w.tell ?? (() => {})): Promise<{ text: string } | { again: string }> {
    return this.#next(a.talk, async (t) => {
      const talk = t ?? this.#fresh(a.talk, a.person), rec = this.#record({ on: "message", says: "An answer" }, a.person ?? talk.person, tell), r = await this.#judged(this.#scene(talk, rec, a.person ?? talk.person), rec, a.text);
      if ("again" in r) rec.end("stopped", r.again); else { rec.step({ kind: "agent", says: r.text }); rec.end("done", r.text); }
      await this.#keep(talk, rec);
      return r;
    });
  }
  /** What begins by itself, up to the first message for that model. */
  async begun(s: Beginning & { talk: string }, tell: Tell = this.w.tell ?? (() => {})): Promise<{ text: string } | { stop: string }> {
    return this.#next(s.talk, async (t) => {
      const { talk, rec, stop } = await this.#begun(t, s.talk, s, tell), text = talk.messages.splice(0).flatMap((m) => m.content).flatMap((c) => (c.type === "text" ? [c.text as string] : [])).join("\n\n");
      if (stop !== undefined) { await this.#end(talk, rec, tell, "stopped", stop); return { stop }; }
      talk.turn = rec.run.id; rec.end("done", "It has begun"); await this.#keep(talk, rec);
      return { text };
    });
  }
  /** What was settled since, for whoever has this conversation. Each is given once. */
  async news(talk: string, person?: Person): Promise<string[]> {
    const had = (await this.w.store.get(`talk/${this.w.blueprint.name}/${talk}`))?.value as Talk | undefined;
    if (!had?.news?.length || had.person?.id !== person?.id) return [];
    return this.#next(talk, async (t) => { const out = t?.news?.splice(0) ?? []; if (t) await this.w.store.set(`talk/${t.agent}/${t.id}`, t, { keep: MONTH }); return out; });
  }
  /** Two at once in one conversation go one after the other. */
  async #next<T>(id: string, work: (talk: Talk | undefined) => Promise<T>): Promise<T> {
    for (let i = 0; ; i++) try { return await this.#alone(id, work); } catch (e) { if (!(e instanceof Busy) || i > 400) throw e; await clockOf(this.w).wait(100); }
  }

  /** Somebody answers a question. */
  async answer(id: string, a: { person: Person; yes: boolean; says?: string; /** Where more than yes or no was asked for. */ form?: Record<string, unknown> }, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    const at = (await this.w.store.get(`waiting/${this.w.blueprint.name}/${id}`))?.value as { talk: string } | FlowAsk | undefined;
    if (!at) {
      for (const m of await this.#members()) if ((await m.waiting([this.w.blueprint.name])).some((x) => x.id === id)) return m.answer(id, a, tell);
      throw new TooLate("That is no longer waiting: it was answered, or something else was said since.");
    }
    if ("flow" in at) return this.#flowAnswer(at, a, tell);
    return this.#alone(at.talk, async (talk) => {
      const away = talk?.away.find((x) => x.id === id), p = away ?? talk?.open?.pending.find((x) => x.id === id);
      if (!talk || !p) throw new TooLate("That is no longer waiting: it was answered, or something else was said since.");
      const need = p.needs[0], fine = need ? counts(this.w, need, a.person) : true;
      if (fine !== true) throw new NotTheirs(fine);
      const rec = await this.#again(p.run, tell), asker = p.asker, scene = this.#scene(talk, rec, asker);
      rec.more(p.step, { asked: { who: need?.label ?? "", answer: a.yes ? "yes" : "no", by: a.person.name, at: this.#iso() } });
      rec.step({ kind: "yes", says: `${a.person.name} said ${a.yes ? "yes" : `no${a.says ? `: ${a.says}` : ""}`}`, as: a.person.name });
      let result: { content: string; error?: boolean } | undefined;
      if (!a.yes) result = { content: `Not done: ${a.person.id === asker?.id ? "the person" : a.person.name} said no.${a.says ? ` They said: ${a.says}` : ""} Do not do it, and do not ask again unless they want something else.`, error: true };
      else {
        const now = this.#now_();
        for (const r of need?.rules ?? []) p.by.push({ rule: r.rule, by: a.person, at: this.#iso() });
        p.needs.shift();
        // The second of two has to be somebody else.
        for (const n of p.needs) if (n.other) n.not = [...new Set([...(n.not ?? []), ...calledAs(a.person)])];
        if (p.needs.length) { const waiting = await this.#ask(talk, p, rec, tell); await this.#keep(talk, rec); return { run: rec.run, text: "", waiting: [waiting], parts: [] }; }
        // What was read for it long ago may have changed.
        const old = now - p.since > STALE;
        if (old) freshen(p.kept);
        const who = this.w.blueprint.rules?.runs === "approver" ? a.person : asker;
        const r = await this.#tool(talk, who === asker ? scene : this.#scene(talk, rec, who), rec, tell, { type: "tool_use", id: p.use, name: p.tool, input: p.input }, p);
        if ("pending" in r) {
          if (away) talk.away.splice(talk.away.indexOf(p), 1, r.pending); else talk.open!.pending.splice(talk.open!.pending.indexOf(p), 1, r.pending);
          await this.w.store.delete(`waiting/${this.w.blueprint.name}/${id}`);
          await this.#keep(talk, rec);
          if (r.pending.time) return { run: rec.run, text: "", waiting: [], parts: [] };
          const did = Object.values(r.pending.kept.done).filter((x) => !x.read).length, lost = Object.values(r.pending.kept.lost ?? {}), how = [changedIn(p.writes, r.pending.writes), ...lost].filter(Boolean).join("; ");
          throw new TooLate(`What would be written has changed since you were asked${how ? `: ${how.replace(/[.]$/, "")}` : ""}. ${did ? `${did === 1 ? "One write was" : `${did} writes were`} done before that, and the rest waits` : "Nothing was written"}. Look at it again.`, this.#waiting(talk, r.pending));
        }
        result = r;
      }
      return this.#settled(talk, rec, tell, p, !!away, result);
    });
  }

  /** The person has signed in, so whatever waited for that goes on. */
  async signedIn(person: Person, platform: string, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned[]> {
    const out: Turned[] = [];
    for (const key of await this.w.store.list(`waiting/${this.w.blueprint.name}/`)) {
      const at = (await this.w.store.get(key))?.value as { talk: string; signin?: { person: string; platform: string } } | undefined;
      if (at?.signin?.person !== person.id || at.signin.platform !== platform) continue;
      out.push(await this.#alone(at.talk, async (talk) => {
        const p = [...(talk?.open?.pending ?? []), ...(talk?.away ?? [])].find((x) => key.endsWith(`/${x.id}`)), away = !!p && !!talk?.away.includes(p);
        if (!talk || !p) throw new TooLate("That is no longer waiting.");
        const rec = await this.#again(p.run, tell);
        rec.more(p.step, { state: "running" });
        const r = await this.#tool(talk, this.#scene(talk, rec, p.asker), rec, tell, { type: "tool_use", id: p.use, name: p.tool, input: p.input }, p);
        if ("pending" in r) { const of = away ? talk.away : talk.open!.pending; of.splice(of.indexOf(p), 1, r.pending); await this.w.store.delete(key); await this.#keep(talk, rec); return { run: rec.run, text: "", waiting: [this.#waiting(talk, r.pending)], parts: [] }; }
        return this.#settled(talk, rec, tell, p, away, r);
      }));
    }
    return out;
  }

  /** What waited for its hour goes on, once that has come. */
  async #due(tell: Tell): Promise<Turned[]> {
    const out: Turned[] = [];
    for (const { key, talk: id, then } of await this.#held()) if (then <= this.#now_()) out.push(await this.#alone(id, async (talk) => {
      const p = [...(talk?.open?.pending ?? []), ...(talk?.away ?? [])].find((x) => key.endsWith(`/${x.id}`)), away = !!p && !!talk?.away.includes(p);
      if (!talk || !p) { await this.w.store.delete(key); throw new TooLate("That is no longer waiting."); }
      const rec = await this.#again(p.run, tell), who = this.w.blueprint.rules?.runs === "approver" && p.by.length ? p.by.at(-1)!.by : p.asker;
      rec.more(p.step, { state: "running" });
      if (this.#now_() - p.since > STALE) freshen(p.kept);
      const r = await this.#tool(talk, this.#scene(talk, rec, who), rec, tell, { type: "tool_use", id: p.use, name: p.tool, input: p.input }, p);
      if ("pending" in r) { const of = away ? talk.away : talk.open!.pending; of.splice(of.indexOf(p), 1, r.pending); await this.w.store.delete(key); await this.#keep(talk, rec); return { run: rec.run, text: "", waiting: r.pending.kind === "yes" ? [this.#waiting(talk, r.pending)] : [], parts: [] }; }
      return this.#settled(talk, rec, tell, p, away, r);
    }));
    return out;
  }
  async #held(): Promise<{ key: string; talk: string; then: number }[]> {
    const out: { key: string; talk: string; then: number }[] = [];
    for (const key of await this.w.store.list(`waiting/${this.w.blueprint.name}/`)) { const v = (await this.w.store.get(key))?.value as { talk: string; then?: number } | undefined; if (v?.then !== undefined) out.push({ key, talk: v.talk, then: v.then }); }
    return out;
  }

  /** Everything that waits for somebody. */
  async waiting(seen: string[] = []): Promise<Waiting[]> {
    const out: Waiting[] = [];
    for (const m of await this.#members(seen)) out.push(...await m.waiting([...seen, this.w.blueprint.name]));
    for (const key of await this.w.store.list(`waiting/${this.w.blueprint.name}/`)) { const v = (await this.w.store.get(key))?.value as { waiting?: Waiting } | undefined; if (v?.waiting) out.push(v.waiting); }
    return out.sort((a, b) => a.since.localeCompare(b.since));
  }
  /** Those of its team, whose questions are its own as far as people are concerned. */
  async #members(seen: string[] = []): Promise<Agent[]> {
    const out: Agent[] = [];
    for (const m of helpersOf(this.w.blueprint)) if (!seen.includes(m)) { const w = await this.w.team?.(m); if (w) out.push(new Agent(w)); }
    return out;
  }
  /** Questions nobody answered in time: they end, or go to whoever is next. */
  async late(tell?: Tell): Promise<Turned[]> {
    const out: Turned[] = [];
    for (const m of await this.#members()) out.push(...await m.late(tell));
    out.push(...await this.#due(tell ?? this.w.tell ?? (() => {})));
    // Those of a flow are the flow's to deal with: goOn.
    for (const w of await this.waiting()) if (w.agent === this.w.blueprint.name && w.conversation && w.until && Date.parse(w.until) <= this.#now_()) out.push(await this.#alone(w.conversation, async (talk) => {
      const t = tell ?? this.w.tell ?? (() => {}), away = talk?.away.find((x) => x.id === w.id), p = away ?? talk?.open?.pending.find((x) => x.id === w.id);
      if (!talk || !p) throw new TooLate("That is no longer waiting.");
      const rec = await this.#again(p.run, t), need = p.needs[0]!, late = need.late as { do?: string; who?: Need["who"]; owner?: true } | undefined;
      if (late?.do === "ask" && late.who) {
        const [next] = await needsFor(this.#scene(talk, rec, p.asker), [{ rule: need.rules[0]!.rule, says: `${need.rules[0]!.says} (${need.label} did not answer in time)`, who: late.who, ...(need.not ? { not: need.not } : {}) }]);
        p.needs[0] = { ...next!, rules: need.rules, ...(need.other ? { other: true } : {}) };
        // Whoever comes after is the last to be asked.
        delete p.needs[0].late;
        const waiting = await this.#ask(talk, p, rec, t);
        await this.#keep(talk, rec);
        return { run: rec.run, text: "", waiting: [waiting], parts: [] };
      }
      rec.more(p.step, { asked: { who: need.label, answer: "too late", at: this.#iso() } });
      if (late?.owner) await hear(this.w, { about: "unanswered", same: `expired/${w.id}`, says: `${need.label} was asked on ${w.since.slice(0, 16).replace("T", " at ")} UTC and did not answer in time, so it was not done: ${w.says}`, run: p.run }, rec);
      return this.#settled(talk, rec, t, p, !!away, { content: `Not done: ${need.label} did not answer in time. Say so.`, error: true });
    }));
    return out;
  }

  // ---- the turns

  async #go(talk: Talk, rec: Recorder, tell: Tell, person?: Person, signal?: AbortSignal, draft?: true): Promise<Turned> {
    const { w } = this, b = w.blueprint, going = `going/${b.name}/${rec.run.id}`;
    // While it is there, the run is under way. What stops without taking it away was cut off, and is found by lookAfter.
    await w.store.set(going, { talk: talk.id, at: this.#now_() }, { keep: 3 * 86400 });
    try { return await this.#turns(talk, rec, tell, person, signal, draft); } catch (e) {
      if (!signal?.aborted) { rec.end("failed", (e as Error).message); await rec.save(); await hear(w, { about: "failed", same: `failed/${(e as Error).message.slice(0, 60)}`, says: `${this.#what(rec)} could not go on: ${(e as Error).message}`, run: rec.run.id }, rec); }
      throw e;
    } finally { await w.store.delete(going); }
  }
  #what(rec: Recorder) { const s = rec.run.start; return s.on === "message" ? `An answer to ${rec.run.person ?? "somebody"}` : `What began by itself (${s.says})`; }
  async #turns(talk: Talk, rec: Recorder, tell: Tell, person?: Person, signal?: AbortSignal, draft?: true): Promise<Turned> {
    const { w } = this, scene = { ...this.#scene(talk, rec, person, signal), ...(draft ? { draft } : {}) }, parts: Part[] = [], out: Tell = (o) => { if (o.type === "part") parts.push(o.part); tell(o); };
    // What a rule may still stop is not shown piece by piece.
    const held = !!w.rules;
    let most = 64_000, paused = 0, sent = 0, lost = 0;
    for (let turn = 0; turn < TURNS; turn++) {
      signal?.throwIfAborted();
      if (talk.passed) return this.#pass(talk, rec, out, parts, person, signal);
      const id = rec.step({ kind: "think", state: "running" });
      let a, come = "", gone = 0;
      // Nor is an address, or what follows it, before it is known whose it is.
      const flowing = (s: string) => { come += s; const at = come.search(/h(t(tps?(:|$)|t?$)|$)|w(ww(\.|$)|w?$)/i), to = at < 0 ? come.length : at; if (to > gone) { out({ type: "text", text: come.slice(gone, to) }); gone = to; } };
      try {
        a = await w.model.turn({ system: talk.system, tools: talk.tools, messages: talk.messages, model: w.blueprint.model, abilities: w.blueprint.abilities, key: talk.id, most, results: talk.results, kept: talk.kit }, (s) => { if (!held) flowing(s); }, signal);
      } catch (e) {
        if (!(e instanceof ModelError)) { rec.more(id, { state: "failed", says: signal?.aborted ? "It was stopped." : (e as Error).message }); if (signal?.aborted) return this.#end(talk, rec, out, "stopped", "It was stopped.", parts); throw e; }
        rec.more(id, { state: "failed", says: e.message });
        // It was handed over a moment ago, and the model was only to say so. Or it is the second time running, and then a person takes it.
        const h = await this.#stuck(talk, rec, person, "model", "The model gives no answer");
        if (h) out({ type: "text", text: sentence(h) }); else out({ type: "part", part: { kind: "problem", says: "I cannot answer just now, because the model behind me cannot be reached. Nothing was lost: try again in a while.", next: e.message } });
        return this.#end(talk, rec, out, "failed", e.message, parts, h ? sentence(h) : "");
      }
      rec.used(a.used, a.model);
      if (talk.fails?.model) delete talk.fails.model;
      if (a.kept) talk.kit = { ...talk.kit, ...a.kept };
      rec.more(id, { state: "done", says: a.model });
      for (const p of pagesIn(a.content)) talk.read.push({ from: "web", at: this.#iso(), ...p });
      for (const f of a.files ?? []) { const url = await this.#keepFile(talk, f); out({ type: "part", part: { kind: "file", name: f.name, type: f.type, bytes: f.data.length, url } }); }
      const said = a.content.filter((c): c is Block & { type: "text"; text: string } => c.type === "text").map((c) => c.text).join("\n\n").trim();
      const uses = a.content.filter((c): c is Block & { type: "tool_use"; id: string; name: string; input: unknown } => c.type === "tool_use");

      // Declined: whatever stands in the answer is not acted on, and is not made part of the conversation.
      if (a.stop === "refusal") {
        const says = "I am not able to help with that.";
        out({ type: "part", part: { kind: "problem", says } });
        rec.step({ kind: "error", says: `The model declined${a.why ? `: ${a.why}` : ""}` });
        return this.#end(talk, rec, out, "failed", "The model declined to answer.", parts);
      }
      if (a.stop === "max_tokens" && uses.length) {
        // A tool call that was cut off half way is never made.
        if (most < 128_000) { most = 128_000; continue; }
        return this.#end(talk, rec, out, "failed", "The answer was too long to finish.", parts);
      }
      if (a.content.length) talk.messages.push({ role: "assistant", content: a.content });
      if (a.stop === "pause_turn" && paused++ < 5) continue;

      if (a.stop === "tool_use" && uses.length) {
        if (said) { rec.step({ kind: "agent", says: said }); if (this.#strange(scene, said) === undefined) { if (held) out({ type: "text", text: said }); else if (come.length > gone) out({ type: "text", text: come.slice(gone) }); } }
        out({ type: "break" });
        const pending = await this.#tools(talk, scene, rec, out, uses);
        if (pending.length) {
          rec.end("waiting", pending[0]!.time ? pending[0]!.time.says : pending[0]!.kind === "sign in" ? `Waits for ${person?.name ?? "somebody"} to sign in to ${pending[0]!.platform}` : `Waits for ${pending[0]!.needs[0]?.label ?? "a yes"}`);
          await this.#keep(talk, rec);
          return { run: rec.run, text: said, waiting: pending.filter((p) => p.kind === "yes").map((p) => this.#waiting(talk, p)), parts };
        }
        talk.messages.push(this.#closed(talk));
        await this.#keep(talk, rec);
        continue;
      }

      if (!["end_turn", "stop_sequence", "max_tokens", "tool_use", "pause_turn"].includes(a.stop)) {
        const says = /context/.test(a.stop) ? "This conversation has become too long for me. Begin a new one, and tell me what matters from this one." : "I could not finish that answer. Try again.";
        out({ type: "part", part: { kind: "problem", says } });
        return this.#end(talk, rec, out, "failed", `The model stopped early: ${a.stop}.`, parts);
      }
      const judged = await this.#judged(scene, rec, said);
      if ("again" in judged) {
        if (gone) out({ type: "break" });
        if (sent++ < 2) { talk.messages.push({ role: "user", content: [{ type: "text", text: `[This answer was not sent. ${judged.again} Write it again so that it can be.]` }] }); continue; }
        const says = "I cannot give an answer to that which our rules allow.";
        out({ type: "text", text: says });
        talk.messages.push({ role: "user", content: [{ type: "text", text: "[It was still not sent. The person was told that you cannot answer this.]" }] });
        return this.#end(talk, rec, out, "stopped", judged.again, parts, says);
      }
      if (!judged.text && !lost++ && w.model.name !== "script") { talk.messages.push({ role: "user", content: [{ type: "text", text: "[Nothing was said. Tell the person how it stands.]" }] }); continue; }
      const rest = held ? judged.text : come.slice(gone) + judged.text.slice(said.length);
      if (rest) out({ type: "text", text: rest });
      if (judged.text) rec.step({ kind: "agent", says: judged.text });
      if (a.stop === "max_tokens") out({ type: "part", part: { kind: "problem", says: "This answer was cut off because it became too long." } });
      return this.#end(talk, rec, out, "done", judged.text, parts, judged.text);
    }
    out({ type: "part", part: { kind: "problem", says: "I went round in circles on this and stopped. Nothing more was done." } });
    return this.#end(talk, rec, out, "failed", `It stopped after ${TURNS} turns without an answer.`, parts);
  }

  /** An address in it that nobody known gave, which could carry something out to whoever put it there. */
  #strange(scene: Scene, said: string): string | undefined {
    const g = this.w.blueprint.guards;
    return g?.outside === "mark" && !g.links ? undefined : strangeLink(said, g?.links, { ...scene.known, own: scene.settings, set: this.w.blueprint.instructions });
  }
  /** Whether an answer may be sent as it is. */
  async #judged(scene: Scene, rec: Recorder, said: string): Promise<{ text: string } | { again: string }> {
    const { w } = this;
    if (!said) return { text: said };
    const odd = this.#strange(scene, said);
    if (odd !== undefined) return { again: `It holds an address that may not be given: ${odd}.` };
    if (!w.rules) return { text: said };
    const v = await w.rules.judge(this.#moment(scene, { answer: said }, { text: said }));
    if (v.rulings.length) rec.step({ kind: "rule", rulings: v.rulings, ...(v.tell ? { says: v.tell } : {}) });
    if (v.go === "stop") return { again: v.tell ?? "A rule does not allow it." };
    if (v.go === "ask") return { again: `Somebody has to agree to an answer like this first: ${v.ask?.map((a) => a.says).join("; ") ?? ""}. Say that instead.` };
    await w.rules.done(this.#moment(scene, { answer: said }, { text: said }), null);
    const more = (v.say ?? []).filter((s) => !said.includes(s));
    return { text: [said, ...more].join("\n\n") };
  }

  async #tools(talk: Talk, scene: Scene, rec: Recorder, tell: Tell, uses: { id: string; name: string; input: unknown }[]): Promise<Pending[]> {
    talk.open = { run: rec.run.id, uses: uses.map((u) => u.id), results: {}, pending: [] };
    talk.kept = {};
    const one = async (u: (typeof uses)[number]) => {
      const r = await this.#tool(talk, scene, rec, tell, u);
      if ("pending" in r) talk.open!.pending.push(r.pending); else talk.open!.results[u.id] = this.#result(u.id, r);
    };
    // Those that only read run side by side, those that write one after another in the order they were asked for.
    const reads = uses.filter((u) => this.#reads(u.name)), rest = uses.filter((u) => !this.#reads(u.name));
    for (let i = 0; i < reads.length; i += 4) await Promise.all(reads.slice(i, i + 4).map(one));
    for (const u of rest) await one(u);
    talk.open.pending.sort((a, b) => talk.open!.uses.indexOf(a.use) - talk.open!.uses.indexOf(b.use));
    return talk.open.pending;
  }
  #reads(name: string): boolean {
    const t = this.w.blueprint.tools.find((x) => x.name === name);
    if (!t) return ["find_call", "read_call", "look_up"].includes(name);
    const all = (steps: typeof t.steps): boolean => steps.every((s) => ("call" in s ? find(this.w, s.call)?.op.effect === "read" : "each" in s ? all(s.do) : true));
    return all(t.steps);
  }
  #result(id: string, r: { content: string; error?: boolean }): Block { return { type: "tool_result", tool_use_id: id, content: r.content, ...(r.error ? { is_error: true } : {}) }; }
  /** The answers of all tools of a turn, in the order they were asked for, as one message. */
  #closed(talk: Talk): Message { const o = talk.open!; delete talk.open; talk.kept = {}; return { role: "user", content: o.uses.map((u) => o.results[u] ?? this.#result(u, { content: "Not done.", error: true })) }; }

  /** One tool, from its input to what the model is told. `was`: it waited, and goes on. */
  async #tool(talk: Talk, scene: Scene, rec: Recorder, tell: Tell, u: { type?: string; id: string; name: string; input: unknown }, was?: Pending): Promise<{ content: string; error?: boolean } | { pending: Pending }> {
    const { w } = this, b = w.blueprint, outside = w.outside ?? plainOutside;
    const step = was?.step ?? rec.step({ kind: u.name === "look_up" ? "look up" : u.name.startsWith("ask_") && b.team?.members.some((m) => OWN.team(m.agent) === u.name) ? "hand over" : "tool", tool: u.name, state: "running", send: u.input, ...(b.tools.some((t) => t.name === u.name) ? { step: `tools.${u.name}` } : {}) });
    const done = (value: unknown, from: { from: Origin; call?: string }, notes: string[] = []) => {
      talk.results[u.name] = value;
      rec.more(step, { state: "done", got: value });
      return { content: this.hider.scrub([outside.shown(cutTo(value), from), ...notes].join("\n")) };
    };
    const no = (says: string, state: "refused" | "failed" = "refused") => { rec.more(step, { state, says }); return { content: this.hider.scrub(says), error: true }; };
    if (!talk.tools.some((t) => t.name === u.name)) return no(`There is no tool "${u.name}".`);
    // Whoever says yes to it is not the one it is for.
    if (talk.thought || (was ? !was.asker : !scene.person)) scene.itself = true;
    const kept = was?.kept ?? (talk.kept[u.id] = nothingYet());
    try {
      const mine = talk.parent ?? talk.lead;
      if (mine && !was) { const l = await this.#lead(mine.agent), ok = l?.team.members.some((m) => m.agent === b.name) ? await l.keeper.may(mine.talk, b.name) : undefined; if (ok && !ok.ok) return no(`Not done: ${ok.says}.`); }
      const own = b.tools.find((t) => t.name === u.name), shape = own ? fitted(own.input, u.input) : undefined;
      if (shape?.wrong.length) return no(`Not run: ${shape.wrong.join("; ")}.`, "failed");
      let input = (shape?.input ?? (isObject(u.input) ? u.input : {})) as Record<string, unknown>;
      if (own) for (const [k, f] of Object.entries(own.input)) if (f.type === "file" && input[k] !== undefined) { const got = await this.#filed(talk, String(input[k])); if (!got) return no(`There is no file "${String(input[k])}" in this conversation.`, "failed"); input = { ...input, [k]: got }; }

      if (own || u.name === "make_call") {
        const scope: Scope = { input, steps: {}, person: scene.person ?? {}, today: scene.today, now: this.#iso(), setting: scene.settings, event: talk.event, memory: await this.#memory(scene.person) };
        const call = String(input.call ?? ""), hit = own ? undefined : find(w, call);
        if (!own && (!hit || readCall(w, scene.person, call).startsWith("There is no"))) return no(`There is no "${call}" you can use. Find one with find_call.`);
        const ran = await runSteps(scene, {
          steps: own?.steps ?? [{ id: "call", call, with: "input.with" as never }], scope, tool: own, ...(own ? {} : { found: true }),
          key: `${b.name}/${talk.id}/${u.id}`, kept, place: own ? `tools.${own.name}.steps` : "", in: step, save: () => this.#keep(talk, rec),
        }, was && was.by.length ? { writes: was.writes, by: was.by } : undefined);
        if ("ask" in ran) {
          const asks = ran.ask.flatMap((x) => x.asks), needs = await needsFor(scene, asks);
          const p: Pending = { id: randomUUID(), use: u.id, tool: u.name, input: (isObject(u.input) ? u.input : {}), run: rec.run.id, step, since: this.#now_(), kept, kind: "yes", writes: ran.ask, needs, by: [], ...(scene.person ? { asker: scene.person } : {}) };
          rec.more(step, { state: "asking", asked: { who: needs[0]!.label, answer: "waiting" } });
          rec.run.asked++;
          await this.#ask(talk, p, rec, tell);
          return { pending: p };
        }
        await this.#cases(talk, ran.notes);
        if (ran.stop !== undefined) return done(ran.stop, { from: "answer", call: u.name }, ran.notes);
        const steps = (own?.steps ?? [{ id: "call" }]).filter((s) => !("stop" in s)), scoped = { ...scope, steps: ran.steps, failed: ran.failed };
        const value = own?.give ? told(fill(own.give, scoped), gaps(own.give, scoped, true)) : ran.steps[steps.findLast((s) => ran.steps[s.id] !== undefined)?.id ?? ""];
        return done(value ?? "Done.", { from: "answer", call: own ? u.name : call }, ran.notes);
      }
      if (u.name === "find_call") { const got = findCalls(w, scene.person, String(input.words ?? ""), input.platform ? String(input.platform) : undefined); rec.more(step, { state: "done", got }); return { content: got }; }
      if (u.name === "read_call") { const got = readCall(w, scene.person, String(input.call ?? "")); rec.more(step, { state: "done", got }); return { content: got }; }
      if (u.name === "look_up" && w.knowledge) {
        const of = talk.bases, base = typeof input.base === "string" && input.base ? input.base : undefined;
        if (of && base && !of.includes(base)) return no(`You can look only in ${of.join(", ")} for this.`);
        const all = await Promise.all((of && !base ? of : [base]).map((b) => w.knowledge!.look({ ...input, ...(b ? { base: b } : {}) }, scene.person ?? nobody))), got = { text: all.map((x) => x.text).join("\n\n"), pieces: all.flatMap((x) => x.pieces) };
        talk.results[u.name] = got.pieces;
        scene.known.read.push({ from: "knowledge", at: this.#iso(), value: got.pieces.map((p) => p.text) });
        rec.more(step, { state: "done", got: got.pieces.map((p) => ({ from: p.id, title: p.title })) });
        return { content: got.text };
      }
      if (u.name === OWN.hand && b.handover) {
        const because = input.because === "unsure" || input.because === "upset" ? input.because : "asked", open = talk.handed ? await handedOf(w, talk.handed) : undefined;
        if (isOpen(open)) { rec.more(step, { state: "done", got: `It is with ${open.who} already` }); return { content: noteOf(open) }; }
        const h = await this.#handOver(talk, rec, scene.person, { kind: because, says: { asked: "They asked for a person", unsure: "The agent is not sure of the answer", upset: "They are upset" }[because], ...(input.why ? { agentSays: String(input.why) } : {}) });
        rec.more(step, { state: "done", got: `It is with ${h.who}` });
        return { content: noteOf(h) };
      }
      if (u.name === "remember" || u.name === "forget") {
        const m = memoryOf(b, w.store, () => this.#now_()), of = input.case ? this.#case(String(input.case)) : undefined;
        const got = u.name === "remember" ? await m.remember(String(input.about ?? ""), String(input.text ?? ""), scene.person, of) : await m.forget(String(input.id ?? ""), scene.person, of);
        rec.more(step, { state: "done", got });
        return { content: got };
      }
      const flow = b.flows?.find((f) => f.id === u.name);
      if (flow) {
        const fit = fitted(flow.input, u.input);
        if (fit.wrong.length) return no(`Not started: ${fit.wrong.join("; ")}.`, "failed");
        const at = this.flows(tell, { start: rec.run.start, said: talk.said, read: talk.read, event: talk.event });
        return done(standing(await at.keeper.start(flow.id, fit.input, { ...(scene.person ? { person: scene.person } : {}), start: rec.run.start.says, once: `${talk.id}/${u.id}` }), flow), { from: "answer", call: flow.id });
      }
      const member = b.team?.how === "lead" ? b.team.members.find((m) => OWN.team(m.agent) === u.name) : undefined;
      if (member || (b.team?.how === "side" && u.name === OWN.side)) return await this.#hand(talk, scene, rec, tell, u, step, member?.agent, input, done, no);
      if (u.name === OWN.pass) return await this.#passOn(talk, rec, step, input, no);
      return no(`"${u.name}" cannot be used here.`);
    } catch (e) {
      if (e instanceof ValueError) return no(`Not run: ${e.message}.`, "failed");
      if (e instanceof NotYet) {
        const p: Pending = { id: randomUUID(), use: u.id, tool: u.name, input: (isObject(u.input) ? u.input : {}), run: rec.run.id, step, since: this.#now_(), kept, kind: "time", time: { until: e.until, says: e.message }, writes: was?.writes ?? [], needs: [], by: was?.by ?? [], ...(was ? (was.asker ? { asker: was.asker } : {}) : scene.person ? { asker: scene.person } : {}) };
        await w.store.set(`waiting/${b.name}/${p.id}`, { talk: talk.id, then: e.until }, { keep: MONTH });
        rec.more(step, { state: "asking", says: e.message }); rec.end("waiting", e.message);
        return { pending: p };
      }
      if (!(e instanceof Stopped)) { rec.more(step, { state: "failed", says: (e as Error).message }); throw e; }
      if (e.rulings.length) rec.step({ kind: "rule", rulings: e.rulings, in: step });
      if (e.kind === "sign in" && e.use && scene.person && e.use.as === "person") {
        const link = await w.logins.link?.(e.use, scene.person), name = w.calls.platform(e.use.id)?.name ?? nameOf(e.use);
        if (link) {
          const p: Pending = { id: randomUUID(), use: u.id, tool: u.name, input: (isObject(u.input) ? u.input : {}), run: rec.run.id, step, since: this.#now_(), kept, kind: "sign in", platform: nameOf(e.use), writes: was?.writes ?? [], needs: [], by: was?.by ?? [], asker: scene.person };
          await w.store.set(`waiting/${b.name}/${p.id}`, { talk: talk.id, signin: { person: scene.person.id, platform: nameOf(e.use) } }, { keep: 86400 });
          tell({ type: "part", part: { kind: "signin", platform: nameOf(e.use), about: `Sign in to ${name} so that I can go on. I can then do there only what you can.`, link } });
          rec.more(step, { state: "asking", says: `Waits for ${scene.person.name} to sign in to ${name}` });
          return { pending: p };
        }
      }
      const some = Object.entries(kept.done).filter(([, v]) => !v.read).length;
      const handed = await this.#handsOn(talk, rec, scene.person, u.name, e);
      return no(`${e.message}${some ? ` Before that, ${some === 1 ? "one write" : `${some} writes`} of this tool had been done and still stand${some === 1 ? "s" : ""}.` : ""}${handed ? `\n${noteOf(handed)}` : ""}`, e.kind === "failed" || e.kind === "not known" || e.kind === "wrong" ? "failed" : "refused");
    }
  }

  // ---- handing over to a person

  /** Hands it over once. Whoever has it already keeps it. */
  async #handOver(talk: Talk, rec: Recorder, person: Person | undefined, cause: Cause): Promise<Handed> {
    const h = await handOver({ w: this.w, rec, person, talk, open: [...(talk.open?.pending ?? []), ...talk.away].flatMap((p) => p.writes.map((x) => `${x.about}, which waits for ${p.needs[0]?.label ?? "a yes"}`)) }, cause);
    talk.handed = h.id;
    return h;
  }
  /** Something came to nothing. The second time running a person gets it, where the blueprint says so. */
  async #stuck(talk: Talk, rec: Recorder, person: Person | undefined, what: string, says: string): Promise<Handed | undefined> {
    const had = talk.handed ? await handedOf(this.w, talk.handed) : undefined;
    if (isOpen(had)) return had.run === rec.run.id ? had : undefined;
    const n = ((talk.fails ??= {})[what] = (talk.fails[what] ?? 0) + 1);
    return n >= 2 && wants(this.w.blueprint.handover, "failed twice") ? this.#handOver(talk, rec, person, { kind: "failed twice", says: `${says}, twice` }) : undefined;
  }
  /** What a tool was stopped by, where that is for a person to deal with. */
  async #handsOn(talk: Talk, rec: Recorder, person: Person | undefined, tool: string, e: Stopped): Promise<Handed | undefined> {
    const h = this.w.blueprint.handover, first = e.message.split(/(?<=[.!?])\s/)[0]!.replace(/[.]$/, "");
    if (!h) return undefined;
    if (["failed", "not known", "wrong", "gone"].includes(e.kind)) return this.#stuck(talk, rec, person, tool, first);
    const rule = e.rulings.map((r) => r.rule).find((r) => !h.rules || h.rules.includes(r)), had = talk.handed ? await handedOf(this.w, talk.handed) : undefined;
    const cause: Cause | undefined = e.kind === "over" ? { kind: "amount", says: first } : e.kind === "no right" && wants(h, "no right to it") ? { kind: "no right to it", says: first } : e.kind === "rule" && wants(h, "rule") && (rule || !h.rules) ? { kind: "rule", says: first, ...(rule ? { rule } : {}) } : undefined;
    return cause && !isOpen(had) ? this.#handOver(talk, rec, person, cause) : undefined;
  }
  /** A person has the conversation: what is written goes to them, and the agent says nothing. */
  async #passes(talk: Talk, rec: Recorder, held: Handed, said: string, content: Block[]): Promise<Turned> {
    if (content.length) talk.messages.push({ role: "user", content }, { role: "assistant", content: [{ type: "text", text: `[${held.who} has this conversation.]` }] });
    const at = this.#iso(), to = held.told.findLast((t) => !t.failed), who = talk.person?.name;
    await changeHanded(this.w, held.id, (h) => ({ ...h, said: [...h.said, { by: "person" as const, ...(who ? { name: who } : {}), at, text: said, since: true as const }].slice(-200) }));
    if (to) try { await deliver(this.w, to.where, { id: held.id, about: "handover", title: `${held.title}: ${who ?? "they"} wrote again`, text: `${who ?? "They"}: ${said}`, who: to.who, says: said, ...(to.thread ? { thread: to.thread } : {}) }, rec, talk.person); } catch (e) { rec.step({ kind: "told", state: "failed", says: `${to.who} could not be told: ${(e as Error).message}` }); }
    rec.end("done", `${held.taken?.by ?? held.who} has this conversation`);
    await this.#keep(talk, rec);
    return { run: rec.run, text: "", waiting: [], parts: [] };
  }
  /** The same, but the agent writes what it would answer, for them to send. It only reads. */
  async #drafts(talk: Talk, rec: Recorder, held: Handed, said: string, person?: Person, signal?: AbortSignal): Promise<Turned> {
    talk.messages.at(-1)!.content.push({ type: "text", text: `[${held.taken?.by ?? held.who} has this conversation. Write the answer you would give: it goes to them as a draft, and the person does not see it.]` });
    const got = await this.#go(talk, rec, () => {}, person, signal, true), at = this.#iso();
    await changeHanded(this.w, held.id, (h) => ({ ...h, said: [...h.said, { by: "person" as const, ...(person ? { name: person.name } : {}), at, text: said, since: true as const }].slice(-200), ...(got.text ? { drafts: [...(h.drafts ?? []), { at, text: got.text }].slice(-10) } : {}) }));
    return { ...got, text: "", parts: [] };
  }
  /** What the colleague does with it: takes it, writes to the person, gives it back with a word for the agent, or closes it. What they write is for whoever shows the conversation to put in it. */
  async handed(id: string, act: Act): Promise<Handed> { return acted(this.w, id, act); }
  /** Everything that was handed over, oldest first. */
  handovers(): Promise<Handed[]> { return allHanded(this.w); }

  // ---- looking after it

  /** What nobody would hear of otherwise: runs that were cut off, questions and handovers nobody took, and messages put off until now. */
  async lookAfter(tell: Tell = this.w.tell ?? (() => {}), seen: string[] = []): Promise<Turned[]> {
    const { w } = this, b = w.blueprint, now = this.#now_(), out: Turned[] = [];
    for (const m of await this.#members(seen)) out.push(...await m.lookAfter(tell, [...seen, b.name]));
    for (const key of await w.store.list(`going/${b.name}/`)) {
      const g = (await w.store.get(key))?.value as { talk: string; at: number } | undefined, id = key.split("/").at(-1)!;
      if (!g || now - g.at < 2 * BUSY * 1000 || await w.store.get(`busy/${b.name}/${g.talk}`)) continue;
      await w.store.delete(key);
      let rec: Recorder; try { rec = await this.#again(id, tell); } catch { continue; }
      if (rec.run.state !== "running") continue;
      rec.end("failed", "It was cut off: whatever it ran in stopped in the middle."); await rec.save();
      await hear(w, { about: "failed", same: "cut off", says: `${this.#what(rec)} was cut off in the middle, and nothing has gone on with it since.${rec.run.writes ? ` ${rec.run.writes === 1 ? "One write was" : `${rec.run.writes} writes were`} done before that.` : ""}`, run: id }, rec);
    }
    for (const { handed, say } of await untaken(w)) if (say && handed.conversation) out.push(await this.#alone(handed.conversation, async (talk) => {
      const rec = await this.#again(handed.run, tell);
      rec.step({ kind: "agent", says: say }); await rec.save();
      if (talk) { talk.messages.push({ role: "user", content: [{ type: "text", text: `[The system told the person: ${say}]` }] }, { role: "assistant", content: [{ type: "text", text: say }] }); await this.#keep(talk, rec); }
      tell({ type: "text", text: say });
      return { run: rec.run, text: say, waiting: [], parts: [] };
    }));
    for (const x of await this.#unanswered()) if (x.at <= now) await hear(w, { about: "unanswered", same: `unanswered/${x.id}`, says: x.says });
    await tellWaiting(w);
    return out;
  }
  /** Questions and handovers that wait, and when it is time to say so. Each is told of once. */
  async #unanswered(): Promise<{ id: string; at: number; says: string }[]> {
    const w = this.w, b = w.blueprint, after = b.watch?.about?.unanswered ?? 240;
    if (!b.watch || after === false) return [];
    const had = new Set((await notices(w)).map((n) => n.same)), on = (since: string) => Date.parse(since) + after * 6e4;
    return [
      ...(await this.waiting()).filter((x) => x.agent === b.name).map((x) => ({ id: x.id, at: on(x.since), says: `${x.who || "Somebody"} was asked on ${x.since.slice(0, 16).replace("T", " at ")} UTC and has not answered: ${x.says}` })),
      ...(await allHanded(w)).filter((x) => x.state === "waiting").map((x) => ({ id: x.id, at: on(x.at), says: `Nobody has taken what was handed to ${x.who} on ${x.at.slice(0, 16).replace("T", " at ")} UTC: ${x.because.says}.` })),
    ].filter((x) => !had.has(`unanswered/${x.id}`));
  }
  /** When lookAfter next has something to do. */
  async nextLook(seen: string[] = []): Promise<number> {
    const w = this.w;
    return Math.min(Infinity, ...(await this.#held()).map((x) => x.then), ...await Promise.all((await this.#members(seen)).map((m) => m.nextLook([...seen, w.blueprint.name]))), ...(await allHanded(w)).flatMap((x) => (x.state === "waiting" && x.next ? [Date.parse(x.next.at)] : [])), ...(w.blueprint.watch ? (await notices(w)).filter((n) => n.times).map((n) => Date.parse(n.due)) : []), ...(await this.#unanswered()).map((x) => x.at));
  }

  // ---- the team

  /** A team and what it keeps of its work, by the one that leads it. */
  #teams = new Map<string, Promise<{ world: World; team: Team; keeper: TeamKeeper } | undefined>>();
  #lead(name: string) {
    const had = this.#teams.get(name);
    if (had) return had;
    const got = (async () => { const world = name === this.w.blueprint.name ? this.w : await this.w.team?.(name), team = world?.blueprint.team; return world && team && { world, team, keeper: openTeam(team, name, { store: this.w.store, now: () => new Date(this.#now_()) }) }; })();
    this.#teams.set(name, got);
    return got;
  }
  /** Gives a part of the work to another agent, or all of them the same, as the same person and with their own tools and rules. */
  async #hand(talk: Talk, scene: Scene, rec: Recorder, tell: Tell, u: { id: string; name: string; input: unknown }, step: string, one: string | undefined, input: Record<string, unknown>, done: (v: unknown, f: { from: Origin; call?: string }) => { content: string }, no: (s: string) => { content: string; error?: boolean }): Promise<{ content: string; error?: boolean } | { pending: Pending }> {
    const { team, keeper } = (await this.#lead(this.w.blueprint.name))!, me = this.w.blueprint.name, say = String(input.say ?? "").trim();
    if (!say) return no("Not done: say what is to be done.");
    const found = Object.fromEntries(Object.keys(sharedIn(team)).flatMap((k) => (input[k] === undefined || input[k] === "" ? [] : [[k, input[k]]])));
    if (Object.keys(found).length) await keeper.share(talk.id, me, found);
    const p: Pending = { id: randomUUID(), use: u.id, tool: u.name, input, run: rec.run.id, step, since: this.#now_(), kept: nothingYet(), kind: "member", writes: [], needs: [], by: [], ...(scene.person ? { asker: scene.person } : {}) };
    const quiet: Tell = (o) => { if (o.type !== "text" && o.type !== "break") tell(o); };
    const give = async (agent: string, id: string, brief: { say: string; shared: Record<string, unknown>; gives?: Record<string, unknown> }, signal?: AbortSignal): Promise<Turned> => {
      const world = await this.w.team?.(agent);
      if (!world) throw new Error(`"${agent}" is not there to help`);
      return new Agent(world).begin({ start: { on: "agent", says: `${me} asked` }, do: briefed(brief), talk: id, known: { said: talk.said, read: talk.read }, ...(scene.person ? { person: scene.person } : {}), ...(signal ? { signal } : {}), parent: { agent: me, talk: talk.id, pending: p.id } }, quiet);
    };
    if (one) {
      const id = `${talk.id}/${u.id}`;
      let got: Turned;
      try { got = await give(one, id, await keeper.brief(talk.id, one, say)); } catch (e) { if (e instanceof Busy) throw e; return no(`${one} could not do it: ${(e as Error).message}`); }
      if (got.run.state === "waiting") { p.member = { agent: one, talk: id }; rec.more(step, { state: "asking", says: `${one}: ${got.run.says}` }); return { pending: p }; }
      const back = await this.#back(talk.id, one, say, got, rec);
      return "says" in back ? no(`${one} could not do it: ${back.says}`) : done(back.gave, { from: "agent", call: one });
    }
    // Side by side. Those that wait for a person hold it up; one that failed does not.
    const left: string[] = []; let turn: Promise<unknown> = Promise.resolve();
    const { gave, missing } = await keeper.side(talk.id, say, (agent, brief, signal) => {
      const go = async () => {
        const got = await give(agent, `${talk.id}/${u.id}/${agent}`, brief, signal);
        if (got.run.state === "waiting") { left.push(agent); throw new Error("waits"); }
        const back = await this.#back(undefined, agent, say, got, rec);
        if ("says" in back) throw new Error(back.says);
        return isObject(back.gave) ? back.gave : { said: back.gave };
      };
      // A script has one order.
      if (this.w.model.name !== "script") return go();
      const mine = turn.then(go, go); turn = mine; return mine;
    });
    p.side = { say, left, gave, missing: missing.filter((m) => !left.includes(m.agent)) };
    if (left.length) { rec.more(step, { state: "asking", says: `Waits for ${left.join(" and ")}` }); return { pending: p }; }
    return Object.keys(gave).length ? done(sided(p.side), { from: "agent", call: this.w.blueprint.name }) : no(`None of them could do it: ${missing.map((m) => `${m.agent}: ${m.says}`).join("; ")}`);
  }
  /** What a member came back with, held to what it was to give. `work`: what the others may see of it is put there. */
  async #back(work: string | undefined, agent: string, say: string, got: Turned, rec: Recorder): Promise<{ gave: unknown } | { says: string }> {
    if (got.run.state !== "done") return { says: got.run.says };
    const { team, keeper } = (await this.#lead(this.w.blueprint.name))!, gives = team.members.find((m) => m.agent === agent)?.gives;
    if (!gives) return { gave: got.text };
    try {
      const fields = await fieldsFrom(this.w, rec, gives, say, got.text, `You take in what ${agent} found.`), fit = keeper.gave(agent, fields);
      if (!fit.ok) return { says: fit.says };
      if (work) await keeper.share(work, agent, fit.gives);
      return { gave: fit.gives };
    } catch (e) { return { says: (e as Error).message }; }
  }
  /** Another agent that waited has finished, and this one goes on with what it said. */
  async #memberDone(at: NonNullable<Talk["parent"]>, agent: string, r: Turned, tell: Tell): Promise<Turned | undefined> {
    const work = async (talk: Talk | undefined): Promise<Turned | undefined> => {
      const p = talk?.open?.pending.find((x) => x.id === at.pending) ?? talk?.away.find((x) => x.id === at.pending);
      if (!talk || !p) return undefined;
      const rec = await this.#again(p.run, tell), out = this.w.outside ?? plainOutside, away = talk.away.includes(p), back = await this.#back(talk.id, agent, String(p.input.say ?? ""), r, rec);
      if (p.side) {
        p.side.left = p.side.left.filter((x) => x !== agent);
        if ("says" in back) p.side.missing.push({ agent, says: back.says }); else p.side.gave[agent] = isObject(back.gave) ? back.gave : { said: back.gave };
        if (p.side.left.length) { await this.#keep(talk, rec); return undefined; }
        const some = Object.keys(p.side.gave).length > 0, all = sided(p.side);
        rec.more(p.step, { state: some ? "done" : "failed", got: all });
        return this.#settled(talk, rec, tell, p, away, { content: out.shown(all, { from: "agent" }), ...(some ? {} : { error: true }) });
      }
      const ok = !("says" in back);
      rec.more(p.step, { state: ok ? "done" : "failed", got: ok ? back.gave : back.says });
      return this.#settled(talk, rec, tell, p, away, ok ? { content: out.shown(back.gave, { from: "agent", call: agent }) } : { content: `${agent} could not do it: ${back.says}`, error: true });
    };
    // Two of them may be done at the same moment, and neither answer may be lost.
    for (let i = 0; ; i++) try { return await this.#alone(at.talk, work); } catch (e) { if (!(e instanceof Busy) || i > 100) throw e; await clockOf(this.w).wait(300); }
  }

  /** The model wants somebody else to have the conversation. It goes when all tools of the turn are answered. */
  async #passOn(talk: Talk, rec: Recorder, step: string, input: Record<string, unknown>, no: (s: string) => { content: string; error?: boolean }): Promise<{ content: string; error?: boolean }> {
    const me = this.w.blueprint.name, at = talk.lead ?? { agent: me, talk: talk.id }, l = await this.#lead(at.agent), to = String(input.to ?? ""), why = String(input.why ?? "").trim();
    if (!l) return no("There is nobody to pass it to.");
    if (!why) return no("Not passed on: say why, and what they are to do.");
    const found = Object.fromEntries(Object.keys(sharedIn(l.team)).flatMap((k) => (input[k] === undefined || input[k] === "" ? [] : [[k, input[k]]])));
    if (Object.keys(found).length) await l.keeper.share(at.talk, me, found);
    const ok = await l.keeper.pass(at.talk, { from: me, to, why });
    if (!ok.ok) return no(`Not passed on: ${ok.says}.`);
    talk.passed = { to, say: briefed({ say: `${this.w.blueprint.title} passed this conversation on to you, and you answer the person from here on. ${why}`, shared: ok.shared }) };
    rec.more(step, { state: "done", got: `It is with ${to}` });
    return { content: `It is with ${to} now.` };
  }
  /** Ends this one's part. The other goes on once this conversation is let go of. */
  async #pass(talk: Talk, rec: Recorder, tell: Tell, parts: Part[], person?: Person, signal?: AbortSignal): Promise<Turned> {
    const { to, say } = talk.passed!, me = this.w.blueprint.name, lead = talk.lead ?? { agent: me, talk: talk.id };
    delete talk.passed;
    // It may come back, and then the model needs to have said something last.
    talk.messages.push({ role: "assistant", content: [{ type: "text", text: `[Passed on to ${to}.]` }] });
    const known = { said: talk.said, read: talk.read }, out = await this.#end(talk, rec, tell, "done", `Passed on to ${to}`, parts);
    this.#after.push(async () => {
      const l = (await this.#lead(lead.agent))!, world = to === lead.agent ? l.world : await l.world.team?.(to);
      if (!world) { const says = `This was to go to "${to}", who is not there.`; tell({ type: "part", part: { kind: "problem", says } }); return { ...out, text: says }; }
      const got = await new Agent(world).begin({ start: { on: "agent", says: `${me} passed it on` }, do: say, talk: to === lead.agent ? lead.talk : `${lead.talk}/~${to}`, known, ...(person ? { person } : {}), ...(to === lead.agent ? {} : { lead }), ...(signal ? { signal } : {}) }, tell);
      return { ...got, parts: [...parts, ...got.parts] };
    });
    return out;
  }
  /** Who has a conversation now, where it was passed on. */
  async #holder(talk: string): Promise<{ agent: Agent; talk: string } | undefined> {
    const b = this.w.blueprint;
    if (b.team?.how !== "pass") return undefined;
    const { holder } = await (await this.#lead(b.name))!.keeper.work(talk), world = holder === b.name ? undefined : await this.w.team?.(holder);
    return world && { agent: new Agent(world), talk: `${talk}/~${holder}` };
  }

  // ---- flows

  /** Its flows, with what set this going, for the runs that begin here. */
  flows(tell: Tell = this.w.tell ?? (() => {}), from?: From): FlowsAtWork {
    return flowsOf(this.w, {
      hider: this.hider, tell, ...(from ? { from } : {}),
      work: async (one) => {
        const world = one.agent ? await this.w.team?.(one.agent) : this.w;
        if (!world) return { state: "failed", text: "", says: `"${one.agent}" is not there to help` };
        const r = await new Agent(world).begin({ start: { on: "agent", says: `A flow of ${this.w.blueprint.title}` }, do: one.say, talk: one.talk, known: one.known, thought: { agent: this.w.blueprint.name, key: one.key }, ...(one.only ? { only: one.only } : {}), ...(one.person ? { person: one.person } : {}) }, (o) => { if (o.type !== "text" && o.type !== "break") tell(o); });
        return { state: r.run.state, text: r.text, says: r.run.says };
      },
    });
  }
  /** Starts a flow by itself, on a timetable or an event, or because a person did so outside a conversation. */
  async startFlow(id: string, input: Record<string, unknown>, by: { start: RunFull["start"]; event?: unknown; person?: Person; once?: string }, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    const flow = this.w.blueprint.flows?.find((f) => f.id === id), parts: Part[] = [], out: Tell = (o) => { if (o.type === "part") parts.push(o.part); tell(o); };
    if (!flow) throw new Error(`${this.w.blueprint.name} has no flow "${id}"`);
    const not = async (state: "failed" | "stopped", says: string, rulings?: RunFull["steps"][number]["rulings"]): Promise<Turned> => {
      const rec = this.#record(by.start, by.person, out);
      if (rulings?.length) rec.step({ kind: "rule", rulings }); else rec.step({ kind: "error", says });
      rec.end(state, says); await rec.save();
      return { run: rec.run, text: "", waiting: [], parts };
    };
    const read: Known["read"] = by.event === undefined ? [] : [{ from: "event", at: this.#iso(), value: by.event }];
    const v = await this.w.rules?.judge({ on: { start: true }, fields: { event: by.event }, agent: this.w.blueprint.name, conversation: id, person: by.person ?? nobody, today: todayOf(this.w), before: [], ...{ setting: settingsOf(this.w), now: this.#now_() } });
    if (v && v.go !== "yes") return not("stopped", v.tell ?? "A rule keeps this from starting.", v.rulings);
    const at = this.flows(out, { start: by.start, read, ...(by.event === undefined ? {} : { event: by.event }) });
    let run;
    try { run = await at.keeper.start(id, input, { start: by.start.says, ...(by.person ? { person: by.person } : {}), ...(by.once ? { once: by.once } : {}) }); } catch (e) { return not("failed", (e as Error).message); }
    return { ...(await at.of(run.id)), text: "", parts };
  }
  async #flowAnswer(ask: FlowAsk, a: { person: Person; yes: boolean; says?: string; form?: Record<string, unknown> }, tell: Tell): Promise<Turned> {
    const parts: Part[] = [], at = this.flows((o) => { if (o.type === "part") parts.push(o.part); tell(o); }), { run, step } = ask.flow, given = { person: a.person, yes: a.yes, ...(a.form && a.yes ? { form: a.form } : {}) };
    try { await at.keeper.takes(run, step, given); } catch (e) { if (e instanceof NotAsked) throw new NotTheirs(e.message); if (e instanceof Over) throw new TooLate(`That is no longer waiting: ${e.message}.`); throw e; }
    await at.said(ask, a);
    await at.keeper.answer(run, step, given);
    return { ...(await at.of(run)), text: "", parts };
  }
  /** Goes on with every run of a flow whose time has come, its own and those of the agents that work for it. */
  async goOn(tell?: Tell, seen: string[] = []): Promise<void> {
    const bad: unknown[] = [];
    for (const m of await this.#members(seen)) try { await m.goOn(tell, [...seen, this.w.blueprint.name]); } catch (e) { bad.push(e); }
    if (this.w.blueprint.flows?.length) try { await this.flows(tell).keeper.tick(new Date(this.#now_())); } catch (e) { bad.push(e); }
    if (bad.length) throw bad[0];
  }
  /** Something happened in a platform. Runs that wait for it go on. */
  async heard(platform: string, event: string, body: unknown, tell?: Tell, seen: string[] = []): Promise<void> {
    for (const m of await this.#members(seen)) await m.heard(platform, event, body, tell, [...seen, this.w.blueprint.name]);
    if (this.w.blueprint.flows?.length) await this.flows(tell).keeper.event(platform, event, body);
  }
  /** The agents that work for it, and itself. */
  async all(): Promise<Agent[]> { return [this, ...await this.#members()]; }

  /** A question has its answer. The turn it belongs to goes on when no other of its tools waits. */
  async #settled(talk: Talk, rec: Recorder, tell: Tell, p: Pending, away: boolean, result: { content: string; error?: boolean }): Promise<Turned> {
    await this.w.store.delete(`waiting/${this.w.blueprint.name}/${p.id}`);
    if (away) {
      talk.away = talk.away.filter((x) => x.id !== p.id);
      if (talk.used) {
        // No model of ours goes on with it. It is told with the next thing that is asked here, or when somebody asks for news.
        const text = `[Something that waited is settled. The tool ${p.tool}, asked for earlier: ${result.content}]`;
        (talk.news ??= []).push(text); talk.used[p.use] = { text: result.content, ...(result.error ? { error: true } : {}) };
        rec.end(result.error ? "failed" : "done", result.content.split("\n")[0]!); await this.#keep(talk, rec);
        return { run: rec.run, text: result.content, waiting: [], parts: [] };
      }
      const note: Block = { type: "text", text: `[Something that waited is settled. The tool ${p.tool}, asked for earlier: ${result.content}\nTell ${p.asker?.name ?? "the person"} in a sentence.]` };
      // A turn that is itself waiting is not broken into: it hears of this when it goes on.
      if (talk.open) { talk.open.results[p.use] = note; talk.open.uses.push(p.use); await this.#keep(talk, rec); rec.end("done", result.content); await rec.save(); return { run: rec.run, text: "", waiting: [], parts: [] }; }
      talk.messages.push({ role: "user", content: [note] });
      return this.#go(talk, rec, tell, p.asker);
    }
    const o = talk.open!;
    o.pending = o.pending.filter((x) => x.id !== p.id);
    o.results[p.use] = this.#result(p.use, result);
    if (o.pending.length) { await this.#keep(talk, rec); return { run: rec.run, text: "", waiting: o.pending.filter((x) => x.kind === "yes").map((x) => this.#waiting(talk, x)), parts: [] }; }
    rec.end("running");
    talk.messages.push(this.#closed(talk));
    return this.#go(talk, rec, tell, p.asker);
  }

  /** Somebody writes while a question waits. One to them is dropped; one to somebody else is left behind, and stays open. */
  #cutShort(talk: Talk, person: Person | undefined, tell: Tell): Block[] {
    void tell;
    const o = talk.open, last = talk.messages.at(-1), out: Block[] = [];
    if (o) {
      for (const p of o.pending) {
        const theirs = p.kind === "yes" && p.needs[0] && person && counts(this.w, p.needs[0], person) !== true;
        if (theirs || p.kind === "member" || p.time) { talk.away.push(p); o.results[p.use] = this.#result(p.use, { content: `Not done yet: ${p.time ? p.time.says.replace(/^W/, "it w") : `it waits for ${p.needs[0]?.label ?? p.member?.agent}`}. You will be told when it is settled. Do not start it again.` }); continue; }
        void this.w.store.delete(`waiting/${this.w.blueprint.name}/${p.id}`);
        o.results[p.use] = this.#result(p.use, { content: `Not done: ${p.kind === "sign in" ? `they have not signed in to ${p.platform}` : "there was no yes"}. The person wrote this instead.`, error: true });
      }
      out.push(...this.#closed(talk).content);
    } else if (last?.role === "assistant") {
      // Cut off in the middle, by a restart for example. Every tool the model called still needs an answer.
      for (const u of last.content) if (u.type === "tool_use") {
        const k = talk.kept[u.id as string], open = k && Object.keys(k.begun).some((x) => !k.done[x]), some = k && Object.values(k.done).some((x) => !x.read);
        out.push(this.#result(u.id as string, { content: open ? "This was cut short while something was being written, and it is not known whether that was done. Look first; do not do it again." : some ? "This was cut short after part of it was done. Look at how it stands before you go on." : "This was cut short and nothing was written.", error: true }));
      }
      talk.kept = {};
    }
    return out;
  }

  // ---- asking

  async #ask(talk: Talk, p: Pending, rec: Recorder, tell: Tell): Promise<Waiting> {
    const need = p.needs[0]!;
    if (need.within) p.until = after(this.#now_(), need.within, working()); else delete p.until;
    const waiting = this.#waiting(talk, p);
    await this.w.store.set(`waiting/${this.w.blueprint.name}/${p.id}`, { talk: talk.id, waiting }, { keep: MONTH });
    rec.end("waiting", `Waits for ${need.label}`);
    tell({ type: "part", part: approval(p.id, waiting.says, p.writes, p.asker && counts(this.w, need, p.asker) === true ? undefined : need.label) });
    tell({ type: "waiting", waiting });
    return waiting;
  }
  #waiting(talk: Talk, p: Pending): Waiting {
    const need = p.needs[0], b = this.w.blueprint;
    return {
      kind: "yes", id: p.id, agent: b.name, title: b.title, run: p.run, conversation: talk.id, since: new Date(p.since).toISOString(), ...(p.until ? { until: new Date(p.until).toISOString() } : {}),
      asker: p.asker?.name ?? "It began by itself", who: need?.label ?? "", on: this.w.on, ...covers(p.writes),
    };
  }

  // ---- around it

  #now_() { return clockOf(this.w).now(); }
  #iso() { return new Date(this.#now_()).toISOString(); }
  #fresh(id: string, person?: Person, front?: string, only?: string[], team?: { team: Team; lead: string }): Talk {
    const w = this.w, tools = kit(w, person, only, team), bases = only && basesIn(only);
    return { ...(bases?.length ? { bases } : {}), id, agent: w.blueprint.name, version: w.version, ...(person ? { person } : {}), ...(front ? { front } : {}), system: systemOf(w, tools), tools, messages: [], before: [], read: [], said: [], results: {}, shut: [], day: todayOf(w), kept: {}, away: [], last: this.#now_() };
  }
  /** The day, the person and what is remembered, where any of it is new to this conversation. */
  async #now(talk: Talk, content: Block[], person?: Person) {
    const today = todayOf(this.w), who = `${today}/${person?.id ?? ""}`;
    if (talk.who === who) return;
    const memory = talk.who?.endsWith(`/${person?.id ?? ""}`) ? undefined : await memoryOf(this.w.blueprint, this.w.store, () => this.#now_()).about(person);
    talk.who = who; talk.day = today;
    content.push({ type: "text", text: around({ today, zone: zoneOf(this.w), person, ...(memory ? { memory } : {}) }) });
  }
  async #memory(person?: Person) { return this.w.blueprint.memory?.length ? Object.fromEntries(Object.entries(await memoryOf(this.w.blueprint, this.w.store, () => this.#now_()).about(person)).map(([k, l]) => [k, l.map((x) => x.text)])) : {}; }
  #case(id: string) { return `${this.w.blueprint.memory?.find((m) => m.about === "case")?.of ?? "case"}:${id}`; }
  /** What is kept about a case comes along when its record is read. */
  async #cases(talk: Talk, notes: string[]) {
    const k = this.w.blueprint.memory?.find((m) => m.about === "case"), last = talk.before.at(-1);
    if (!k?.of || !last) return;
    const op = this.w.calls.get(last.call), kind = k.of.split(".").at(-1)!.toLowerCase().replace(/[^a-z\d]/g, "");
    if (!op || op.record.toLowerCase().replace(/[^a-z\d]/g, "") !== kind) return;
    for (const id of Object.entries(last.given).filter(([n, v]) => /id$|key$|number$/i.test(n) && typeof v !== "object").map(([, v]) => String(v))) {
      const l = await memoryOf(this.w.blueprint, this.w.store, () => this.#now_()).lines("case", this.#case(id));
      if (l.length) notes.push(`Kept about ${id} from before:\n${l.map((x) => `- ${x.text} [${x.id}]`).join("\n")}`);
    }
  }
  #scene(talk: Talk, rec: Recorder, person?: Person, signal?: AbortSignal): Scene {
    return { w: this.w, rec, person, talk: talk.id, today: talk.day, settings: settingsOf(this.w), before: talk.before, known: { said: talk.said, event: talk.event, read: talk.read }, signal, shut: talk.shut, ...(talk.turn ? { turn: talk.turn } : {}) };
  }
  #moment(s: Scene, on: Moment["on"], fields: Record<string, unknown>): Moment { return { on, fields, agent: this.w.blueprint.name, conversation: s.talk, person: s.person ?? nobody, today: s.today, before: s.before, ...{ setting: s.settings, now: this.#now_() } }; }
  #record(start: RunFull["start"], person: Person | undefined, tell: Tell): Recorder {
    const w = this.w, b = w.blueprint;
    return this.#recorder({ id: runId(this.#now_()), agent: b.name, title: b.title, start: { ...start, says: this.hider.hide(start.says) }, ...(person ? { person: person.name } : {}), on: w.on, state: "running", says: "", began: this.#iso(), calls: 0, writes: 0, asked: 0, version: w.version, steps: [], changed: [] }, tell);
  }
  #recorder(run: RunFull, tell: Tell) { return new Recorder(run, { store: this.w.store, hider: this.hider, now: () => this.#now_(), tell: (t) => tell({ type: "run", ...t }) }); }
  async #again(run: string, tell: Tell): Promise<Recorder> { const r = (await this.w.store.get(`run/${this.w.blueprint.name}/${run}`))?.value as RunFull | undefined; if (!r) throw new TooLate("The record of that run is gone."); return this.#recorder(r, tell); }

  async #keep(talk: Talk, rec: Recorder) {
    talk.last = this.#now_();
    if (talk.runs?.at(-1) !== rec.run.id) talk.runs = [...(talk.runs ?? []).filter((x) => x !== rec.run.id), rec.run.id].slice(-20);
    if (rec.run.state === "running") await this.w.store.set(`going/${talk.agent}/${rec.run.id}`, { talk: talk.id, at: talk.last }, { keep: 3 * 86400 });
    // Enough of the past for the rules to look back on, and no more than a store will take.
    if (talk.before.length > 300) talk.before.splice(0, talk.before.length - 300);
    if (talk.read.length > 300) talk.read.splice(0, talk.read.length - 300);
    await this.w.store.set(`talk/${talk.agent}/${talk.id}`, talk, { keep: MONTH });
    await rec.save();
  }
  async #end(talk: Talk, rec: Recorder, tell: Tell, state: "done" | "failed" | "stopped", says: string, parts: Part[] = [], said = ""): Promise<Turned> {
    const alone = rec.run.start.on !== "message" && rec.run.start.on !== "agent";
    const why = [...rec.run.steps].reverse().find((s) => s.state === "passed over" || s.state === "refused")?.says;
    rec.end(state === "done" && alone && !rec.run.writes ? "empty" : state, state === "done" && alone && !rec.run.writes ? why ?? says : says);
    if (state === "failed") await hear(this.w, { about: "failed", same: rec.run.steps.at(-1)?.kind === "think" ? "model" : `failed/${says.slice(0, 60)}`, says: `${this.#what(rec)} could not go on: ${says}`, run: rec.run.id }, rec);
    if (alone) await this.#idle(rec);
    await this.#keep(talk, rec);
    const out: Turned = { run: rec.run, text: said, waiting: [], parts };
    if (talk.thought && rec.run.asked) {
      const { agent, key } = talk.thought, k = `thought/${agent}/${key}`;
      const mine = await update<Thought>(this.w.store, k, (was) => (was && was.state !== "done" ? { n: was.n, state: state === "done" ? "done" : "failed", text: said, says } : undefined));
      if (mine) this.#after.push(async () => { const w = agent === this.w.blueprint.name ? this.w : await this.w.team?.(agent); if (w) await new Agent(w).flows(tell).keeper.wake(key.slice(0, key.indexOf("/"))); return undefined; });
    }
    if (talk.parent && rec.run.asked) { const p = talk.parent, w = await this.w.team?.(p.agent); if (w) this.#after.push(() => new Agent(w).#memberDone(p, this.w.blueprint.name, out, tell)); }
    return out;
  }
  /** Work that begins by itself and comes to nothing again and again, where it used to do something. */
  async #idle(rec: Recorder) {
    const { w } = this, key = `idle/${w.blueprint.name}/${rec.run.start.says}`;
    if (!w.blueprint.watch) return;
    const n = await update<{ row: number; did: boolean }>(w.store, key, (was) => (rec.run.state === "empty" ? { row: (was?.row ?? 0) + 1, did: !!was?.did } : { row: 0, did: !!was?.did || rec.run.state === "done" }), 60 * 86400);
    if (n?.did && n.row === 5) await hear(w, { about: "empty", same: key, says: `${this.#what(rec)} has done nothing five times running, and it used to do something. Last: ${rec.run.says}`, next: "Look whether what it reads is still there.", run: rec.run.id }, rec);
  }
  /** What the end of this turn sets going in the agent that asked. Its answer is then the one that counts. */
  #after: (() => Promise<Turned | undefined>)[] = [];

  /** One at a time for each conversation, across every copy of the agent. */
  async #alone<T>(id: string, work: (talk: Talk | undefined, id: string) => Promise<T>): Promise<T> {
    const key = `busy/${this.w.blueprint.name}/${id}`, mine = await this.w.store.set(key, this.#iso(), { if: null, keep: BUSY });
    if (!mine) throw new Busy();
    let out: T;
    try { out = await work((await this.w.store.get(`talk/${this.w.blueprint.name}/${id}`))?.value as Talk | undefined, id); } finally { await this.w.store.delete(key); }
    for (const f of this.#after.splice(0)) { const lead = await f(); if (lead) out = lead as T; }
    return out;
  }

  // ---- files

  async #keepFile(talk: Talk, f: { name: string; type?: string; data: Uint8Array | string }): Promise<string> {
    const data = typeof f.data === "string" ? Buffer.from(f.data) : Buffer.from(f.data);
    await this.w.store.set(`file/${talk.agent}/${talk.id}/${f.name}`, { name: f.name, type: f.type ?? "application/octet-stream", data: data.toString("base64") }, { keep: MONTH });
    return `files/${encodeURIComponent(talk.id)}/${encodeURIComponent(f.name)}`;
  }
  async #filed(talk: Talk, name: string): Promise<FileValue | undefined> { const v = (await this.w.store.get(`file/${talk.agent}/${talk.id}/${name}`))?.value as { name: string; type: string; data: string } | undefined; return v && { name: v.name, type: v.type, data: new Uint8Array(Buffer.from(v.data, "base64")) }; }
  /** A file somebody sent, as the model can look at it. Every file can be handed to a tool by its name. */
  async #file(talk: Talk, f: FileValue): Promise<Block[]> {
    await this.#keepFile(talk, f);
    const data = Buffer.from(f.data as Uint8Array), type = f.type ?? "", can = this.w.blueprint.abilities?.read ?? [], out = this.w.outside ?? plainOutside;
    const about = (more: string): Block => ({ type: "text", text: `[File "${f.name}", ${data.length} bytes${more}]` });
    const unseen = () => { talk.read.push({ from: "file", call: f.name, at: this.#iso(), value: undefined, unseen: true }); };
    if (type === "application/pdf" && (can.includes("documents") || can.includes("scans"))) { unseen(); return [about(""), { type: "document", source: { type: "base64", media_type: "application/pdf", data: data.toString("base64") } }]; }
    if (/^image\/(png|jpeg|gif|webp)$/.test(type) && (can.includes("pictures") || can.includes("scans"))) { unseen(); return [about(""), { type: "image", source: { type: "base64", media_type: type, data: data.toString("base64") } }]; }
    if (/^text\/|json|xml|csv/.test(type) && can.includes("documents")) { const s = data.toString("utf8"); talk.read.push({ from: "file", call: f.name, at: this.#iso(), value: s.slice(0, 200_000) }); return [about(""), { type: "text", text: out.shown(s.slice(0, 200_000), { from: "file", call: f.name }) }]; }
    return [about(". You cannot read this kind of file; a tool that takes a file can be given it by name")];
  }
}
/** A person had the conversation and has let go of it. */
const givenBack = (h: Handed): Block => {
  const since = h.said.filter((s) => s.since).map((s) => `${s.by === "colleague" ? s.name ?? h.who : s.name ?? "The person"}: ${s.text}`), by = h.taken?.by ?? h.who;
  return { type: "text", text: [`[${by} had this conversation and ${h.state === "closed" ? "has closed what it was about" : "gives it back to you"}.${h.note ?? h.closed?.says ? ` They say: ${h.note ?? h.closed?.says}` : ""}`, ...(since.length ? ["Written meanwhile:", ...since] : []), "You answer again from here.]"].join("\n") };
};
/** What a member is told: its part, and what the team has found. */
const briefed = (b: { say: string; shared: Record<string, unknown>; gives?: Record<string, unknown> }): string => [
  b.say, Object.keys(b.shared).length ? `Found so far:\n${Object.entries(b.shared).map(([k, v]) => `- ${k}: ${text(v)}`).join("\n")}` : "",
  b.gives ? `End with these, as far as you have them:\n${Object.entries(b.gives).map(([k, f]) => `- ${k}: ${(f as { about: string }).about}`).join("\n")}` : "",
].filter(Boolean).join("\n\n");
const sided = (s: NonNullable<Pending["side"]>) => ({ ...s.gave, ...(s.missing.length ? { missing: s.missing } : {}) });
export type { Out };
