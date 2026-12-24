// The agent at work: a message or a start comes in, the model and the tools take turns, and it ends in an answer, in a
// question to somebody, or in a plain word about why it could not go on. Everything it needs to go on later is in the store,
// so a yes may come days after the question and to another copy of the agent.
import { randomUUID } from "node:crypto";
import type { Effect } from "../catalogue/types.ts";
import { isObject, strongest } from "./calls.ts";
import { find, nobody, settingsOf, Stopped, todayOf, zoneOf, clockOf, type Scene } from "./doing.ts";
import { hider, type Hider } from "./hide.ts";
import { cutTo, findCalls, kit, readCall } from "./kit.ts";
import { nameOf } from "./logins.ts";
import { memoryOf } from "./memory.ts";
import { fitted, ModelError, type Block, type Message, type ToolShape } from "./model.ts";
import { OWN } from "./names.ts";
import type { Part } from "./parts.ts";
import type { Moment, Person } from "./ports.ts";
import { around, plainOutside, systemOf } from "./prompt.ts";
import { Recorder, runId } from "./record.ts";
import type { RunFull, Waiting } from "./run.ts";
import { freshen, keyOf, nothingYet, runSteps, type Kept, type Planned, type Yeses } from "./steps.ts";
import { fill, text, ValueError, type Scope } from "./values.ts";
import type { FileValue } from "./wire.ts";
import { counts, needsFor, type Need } from "./who.ts";
import type { Known, Origin, Out, Tell, World } from "./world.ts";

/** A question that waits, with all that is needed to go on. */
interface Pending {
  id: string; use: string; tool: string; input: Record<string, unknown>; run: string; step: string;
  since: number; until?: number;
  kept: Kept;
  /** sign in: the person has to sign in to this platform. member: another agent of the team waits for a yes. */
  kind: "yes" | "sign in" | "member"; platform?: string; member?: { agent: string; talk: string };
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
  last: number;
}
export interface Turned { run: RunFull; text: string; waiting: Waiting[]; parts: Part[] }
export class Busy extends Error { override name = "Busy"; constructor() { super("It is still working on the last message."); } }
/** The question is gone, was answered, or what would be written has changed since it was shown. */
export class TooLate extends Error { override name = "TooLate"; waiting: Waiting | undefined; constructor(says: string, waiting?: Waiting) { super(says); this.waiting = waiting; } }
export class NotTheirs extends Error { override name = "NotTheirs"; }

const TURNS = 60, STALE = 10 * 6e4, MONTH = 30 * 86400, BUSY = 900;
const span = (s?: string): number | undefined => { const m = /^(\d+(?:\.\d+)?)\s*(minute|hour|day|week)s?$/.exec(s?.trim() ?? ""); return m ? Number(m[1]) * { minute: 6e4, hour: 36e5, day: 864e5, week: 6048e5 }[m[2] as "day"] : undefined; };

export class Agent {
  readonly w: World;
  readonly hider: Hider;
  constructor(w: World) { this.w = w; this.hider = w.hider ?? hider({ names: w.blueprint.rules?.hide, secrets: { [Symbol.iterator]: () => w.logins.secrets()[Symbol.iterator]() } }); }

  /** Somebody says something. */
  say(m: { talk: string; text: string; person?: Person; files?: FileValue[]; front?: string; /** Several people write in it. */ shared?: boolean; signal?: AbortSignal }, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    return this.#alone(m.talk, async (t) => {
      const talk = t ?? this.#fresh(m.talk, m.person, m.front), rec = this.#record({ on: "message", says: m.text.slice(0, 120), ...(m.front ? { front: m.front as never } : {}) }, m.person, tell);
      rec.step({ kind: "person", says: m.text, ...(m.person ? { as: m.person.name } : {}) });
      const content: Block[] = [...this.#cutShort(talk, m.person, tell)];
      if (m.person) talk.person = m.person;
      await this.#now(talk, content, m.person);
      for (const f of m.files ?? []) content.push(...await this.#file(talk, f));
      talk.said.push(m.text);
      content.push({ type: "text", text: m.shared && m.person ? `${m.person.name}: ${m.text}` : m.text });
      talk.messages.push({ role: "user", content });
      return this.#go(talk, rec, tell, m.person, m.signal);
    });
  }

  /** Work that begins by itself, on a timetable or an event. Nobody is there. */
  begin(s: { start: RunFull["start"]; do: string; event?: unknown; result?: unknown; talk?: string; signal?: AbortSignal; /** Another agent asked, on behalf of this person. */ person?: Person; parent?: Talk["parent"] }, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    return this.#alone(s.talk ?? randomUUID(), async (t, id) => {
      const talk = t ?? this.#fresh(id, s.person), rec = this.#record(s.start, s.person, tell), content: Block[] = [];
      if (s.parent) talk.parent = s.parent;
      if (s.event !== undefined) { talk.event = s.event; talk.read.push({ from: "event", at: this.#iso(), value: s.event }); }
      const scope = { event: s.event, result: s.result, setting: settingsOf(this.w), today: talk.day, now: this.#iso() };
      await this.#now(talk, content, s.person);
      const out = this.w.outside ?? plainOutside, say = s.start.on === "agent" ? s.do : text(fill(s.do, scope));
      rec.step({ kind: "person", says: say });
      if (s.event !== undefined) content.push({ type: "text", text: out.shown(s.event, { from: "event", ...(s.start.platform ? { call: s.start.platform } : {}) }) });
      if (s.result !== undefined) content.push({ type: "text", text: out.shown(s.result, { from: "answer" }) });
      if (s.start.on === "agent") talk.said.push(say);
      content.push({ type: "text", text: s.start.on === "agent" ? say : `This began by itself (${s.start.says}), and nobody is there to answer you. Do this now: ${say}` });
      talk.messages.push({ role: "user", content });
      const v = await this.w.rules?.judge(this.#moment(this.#scene(talk, rec, s.person), { start: true }, { event: s.event }));
      if (v?.rulings.length) rec.step({ kind: "rule", rulings: v.rulings });
      if (v && v.go !== "yes") return this.#end(talk, rec, tell, "stopped", v.tell ?? "A rule keeps this from starting.");
      return this.#go(talk, rec, tell, s.person, s.signal);
    });
  }

  /** Somebody answers a question. */
  async answer(id: string, a: { person: Person; yes: boolean; says?: string }, tell: Tell = this.w.tell ?? (() => {})): Promise<Turned> {
    const at = (await this.w.store.get(`waiting/${this.w.blueprint.name}/${id}`))?.value as { talk: string } | undefined;
    if (!at) {
      for (const m of await this.#members()) if ((await m.waiting([this.w.blueprint.name])).some((x) => x.id === id)) return m.answer(id, a, tell);
      throw new TooLate("That is no longer waiting: it was answered, or something else was said since.");
    }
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
          throw new TooLate("What would be written has changed since you were asked, so nothing was written. Look at it again.", this.#waiting(talk, r.pending));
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
        const p = talk?.open?.pending.find((x) => key.endsWith(`/${x.id}`));
        if (!talk || !p) throw new TooLate("That is no longer waiting.");
        const rec = await this.#again(p.run, tell);
        rec.more(p.step, { state: "running" });
        const r = await this.#tool(talk, this.#scene(talk, rec, p.asker), rec, tell, { type: "tool_use", id: p.use, name: p.tool, input: p.input }, p);
        if ("pending" in r) { talk.open!.pending.splice(talk.open!.pending.indexOf(p), 1, r.pending); await this.w.store.delete(key); await this.#keep(talk, rec); return { run: rec.run, text: "", waiting: [this.#waiting(talk, r.pending)], parts: [] }; }
        return this.#settled(talk, rec, tell, p, false, r);
      }));
    }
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
    for (const m of this.w.blueprint.team?.members ?? []) if (m.agent !== this.w.blueprint.name && !seen.includes(m.agent)) { const w = await this.w.team?.(m.agent); if (w) out.push(new Agent(w)); }
    return out;
  }
  /** Questions nobody answered in time: they end, or go to whoever is next. */
  async late(tell?: Tell): Promise<Turned[]> {
    const out: Turned[] = [];
    for (const m of await this.#members()) out.push(...await m.late(tell));
    for (const w of await this.waiting()) if (w.agent === this.w.blueprint.name && w.until && Date.parse(w.until) <= this.#now_()) out.push(await this.#alone(w.conversation!, async (talk) => {
      const t = tell ?? this.w.tell ?? (() => {}), away = talk?.away.find((x) => x.id === w.id), p = away ?? talk?.open?.pending.find((x) => x.id === w.id);
      if (!talk || !p) throw new TooLate("That is no longer waiting.");
      const rec = await this.#again(p.run, t), need = p.needs[0]!, late = need.late as { do?: string; who?: Need["who"] } | undefined;
      if (late?.do === "ask" && late.who) {
        const [next] = await needsFor(this.#scene(talk, rec, p.asker), [{ rule: need.rules[0]!.rule, says: `${need.rules[0]!.says} (${need.label} did not answer in time)`, who: late.who }]);
        p.needs[0] = { ...next!, rules: need.rules };
        const waiting = await this.#ask(talk, p, rec, t);
        await this.#keep(talk, rec);
        return { run: rec.run, text: "", waiting: [waiting], parts: [] };
      }
      rec.more(p.step, { asked: { who: need.label, answer: "too late", at: this.#iso() } });
      return this.#settled(talk, rec, t, p, !!away, { content: `Not done: ${need.label} did not answer in time. Say so.`, error: true });
    }));
    return out;
  }

  // ---- the turns

  async #go(talk: Talk, rec: Recorder, tell: Tell, person?: Person, signal?: AbortSignal): Promise<Turned> {
    const { w } = this, scene = this.#scene(talk, rec, person, signal), parts: Part[] = [], out: Tell = (o) => { if (o.type === "part") parts.push(o.part); tell(o); };
    // What a rule may still stop is not shown piece by piece.
    const held = !!w.rules || !!w.blueprint.guards?.links;
    let most = 64_000, paused = 0, sent = 0, lost = 0;
    for (let turn = 0; turn < TURNS; turn++) {
      signal?.throwIfAborted();
      const id = rec.step({ kind: "think", state: "running" });
      let a;
      try {
        a = await w.model.turn({ system: talk.system, tools: talk.tools, messages: talk.messages, model: w.blueprint.model, abilities: w.blueprint.abilities, key: talk.id, most, results: talk.results, kept: talk.kit }, (s) => { if (!held) out({ type: "text", text: s }); }, signal);
      } catch (e) {
        if (!(e instanceof ModelError)) { rec.more(id, { state: "failed", says: signal?.aborted ? "It was stopped." : (e as Error).message }); if (signal?.aborted) return this.#end(talk, rec, out, "stopped", "It was stopped.", parts); throw e; }
        rec.more(id, { state: "failed", says: e.message });
        out({ type: "part", part: { kind: "problem", says: "I cannot answer just now, because the model behind me cannot be reached. Nothing was lost: try again in a while.", next: e.message } });
        return this.#end(talk, rec, out, "failed", e.message, parts);
      }
      rec.used(a.used, a.model);
      if (a.kept) talk.kit = { ...talk.kit, ...a.kept };
      rec.more(id, { state: "done", says: a.model });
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
        if (said) { rec.step({ kind: "agent", says: said }); if (held) out({ type: "text", text: said }); }
        out({ type: "break" });
        const pending = await this.#tools(talk, scene, rec, out, uses);
        if (pending.length) {
          rec.end("waiting", pending[0]!.kind === "sign in" ? `Waits for ${person?.name ?? "somebody"} to sign in to ${pending[0]!.platform}` : `Waits for ${pending[0]!.needs[0]?.label ?? "a yes"}`);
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
        if (sent++ < 2) { talk.messages.push({ role: "user", content: [{ type: "text", text: `[This answer was not sent. ${judged.again} Write it again so that it can be.]` }] }); continue; }
        const says = "I cannot give an answer to that which our rules allow.";
        out({ type: "text", text: says });
        talk.messages.push({ role: "user", content: [{ type: "text", text: "[It was still not sent. The person was told that you cannot answer this.]" }] });
        return this.#end(talk, rec, out, "stopped", judged.again, parts, says);
      }
      if (!judged.text && !lost++ && w.model.name !== "script") { talk.messages.push({ role: "user", content: [{ type: "text", text: "[Nothing was said. Tell the person how it stands.]" }] }); continue; }
      if (held) { if (judged.text) out({ type: "text", text: judged.text }); } else if (judged.text.length > said.length) out({ type: "text", text: judged.text.slice(said.length) });
      if (judged.text) rec.step({ kind: "agent", says: judged.text });
      if (a.stop === "max_tokens") out({ type: "part", part: { kind: "problem", says: "This answer was cut off because it became too long." } });
      return this.#end(talk, rec, out, "done", judged.text, parts, judged.text);
    }
    out({ type: "part", part: { kind: "problem", says: "I went round in circles on this and stopped. Nothing more was done." } });
    return this.#end(talk, rec, out, "failed", `It stopped after ${TURNS} turns without an answer.`, parts);
  }

  /** Whether an answer may be sent as it is. */
  async #judged(scene: Scene, rec: Recorder, said: string): Promise<{ text: string } | { again: string }> {
    const { w } = this;
    if (!said) return { text: said };
    const links = w.blueprint.guards?.links;
    if (links) {
      const known = JSON.stringify([scene.known.read.map((r) => (r.from === "answer" ? r.value : "")), scene.known.said]);
      const odd = [...said.matchAll(/\bhttps?:\/\/([^\s/)\]>"']+)[^\s)\]>"']*/g)].filter((m) => !links.some((l) => m[1]!.toLowerCase() === l.toLowerCase() || m[1]!.toLowerCase().endsWith(`.${l.toLowerCase()}`)) && !(links.length === 0 && known.includes(m[0])));
      if (odd.length) return { again: `It holds an address that may not be given: ${odd[0]![0]}.` };
    }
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
    const kept = was?.kept ?? (talk.kept[u.id] = nothingYet());
    try {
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
        const steps = (own?.steps ?? [{ id: "call" }]).filter((s) => !("stop" in s)), scoped = { ...scope, steps: ran.steps };
        const value = own?.give ? fill(own.give, scoped) : ran.steps[steps.findLast((s) => ran.steps[s.id] !== undefined)?.id ?? ""];
        return done(value ?? "Done.", { from: "answer", call: own ? u.name : call }, ran.notes);
      }
      if (u.name === "find_call") { const got = findCalls(w, scene.person, String(input.words ?? ""), input.platform ? String(input.platform) : undefined); rec.more(step, { state: "done", got }); return { content: got }; }
      if (u.name === "read_call") { const got = readCall(w, scene.person, String(input.call ?? "")); rec.more(step, { state: "done", got }); return { content: got }; }
      if (u.name === "look_up" && w.knowledge) {
        const got = await w.knowledge.look(input, scene.person ?? nobody);
        talk.results[u.name] = got.pieces;
        scene.known.read.push({ from: "knowledge", at: this.#iso(), value: got.pieces.map((p) => p.text) });
        rec.more(step, { state: "done", got: got.pieces.map((p) => ({ from: p.id, title: p.title })) });
        return { content: got.text };
      }
      if (u.name === "remember" || u.name === "forget") {
        const m = memoryOf(b, w.store, () => this.#now_()), of = input.case ? this.#case(String(input.case)) : undefined;
        const got = u.name === "remember" ? await m.remember(String(input.about ?? ""), String(input.text ?? ""), scene.person, of) : await m.forget(String(input.id ?? ""), scene.person, of);
        rec.more(step, { state: "done", got });
        return { content: got };
      }
      const member = b.team?.members.find((m) => OWN.team(m.agent) === u.name);
      if (member) return await this.#hand(talk, scene, rec, tell, u, step, member.agent, String(input.say ?? ""), done, no);
      return no(`"${u.name}" cannot be used here.`);
    } catch (e) {
      if (e instanceof ValueError) return no(`Not run: ${e.message}.`, "failed");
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
      return no(`${e.message}${some ? ` Before that, ${some === 1 ? "one write" : `${some} writes`} of this tool had been done and still stand${some === 1 ? "s" : ""}.` : ""}`, e.kind === "failed" || e.kind === "not known" || e.kind === "wrong" ? "failed" : "refused");
    }
  }

  /** Gives a part of the work to another agent of the team, as the same person and with its own tools and rules. */
  async #hand(talk: Talk, scene: Scene, rec: Recorder, tell: Tell, u: { id: string; name: string; input: unknown }, step: string, agent: string, say: string, done: (v: unknown, f: { from: Origin; call?: string }) => { content: string }, no: (s: string) => { content: string; error?: boolean }): Promise<{ content: string; error?: boolean } | { pending: Pending }> {
    const world = await this.w.team?.(agent);
    if (!world) return no(`"${agent}" is not there to help.`);
    const id = `${talk.id}/${u.id}`, p: Pending = { id: randomUUID(), use: u.id, tool: u.name, input: { say }, run: rec.run.id, step, since: this.#now_(), kept: nothingYet(), kind: "member", member: { agent, talk: id }, writes: [], needs: [], by: [], ...(scene.person ? { asker: scene.person } : {}) };
    const got = await new Agent(world).begin({ start: { on: "agent", says: `${this.w.blueprint.name} asked` }, do: say, talk: id, ...(scene.person ? { person: scene.person } : {}), parent: { agent: this.w.blueprint.name, talk: talk.id, pending: p.id } }, (o) => { if (o.type !== "text" && o.type !== "break") tell(o); });
    if (got.run.state === "waiting") { rec.more(step, { state: "asking", says: `${agent}: ${got.run.says}` }); return { pending: p }; }
    if (got.run.state !== "done") return no(`${agent} could not do it: ${got.run.says}`);
    return done(got.text, { from: "agent", call: agent });
  }
  /** Another agent that waited has finished, and this one goes on with what it said. */
  async #memberDone(at: NonNullable<Talk["parent"]>, r: Turned, tell: Tell): Promise<Turned | undefined> {
    return this.#alone(at.talk, async (talk): Promise<Turned | undefined> => {
      const p = talk?.open?.pending.find((x) => x.id === at.pending) ?? talk?.away.find((x) => x.id === at.pending);
      if (!talk || !p) return undefined;
      const rec = await this.#again(p.run, tell), ok = r.run.state === "done", out = this.w.outside ?? plainOutside;
      rec.more(p.step, { state: ok ? "done" : "failed", got: r.text });
      return this.#settled(talk, rec, tell, p, talk.away.includes(p), ok ? { content: out.shown(r.text, { from: "agent", call: p.member!.agent }) } : { content: `${p.member!.agent} could not do it: ${r.run.says}`, error: true });
    });
  }

  /** A question has its answer. The turn it belongs to goes on when no other of its tools waits. */
  async #settled(talk: Talk, rec: Recorder, tell: Tell, p: Pending, away: boolean, result: { content: string; error?: boolean }): Promise<Turned> {
    await this.w.store.delete(`waiting/${this.w.blueprint.name}/${p.id}`);
    if (away) {
      talk.away = talk.away.filter((x) => x.id !== p.id);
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
        if (theirs || p.kind === "member") { talk.away.push(p); o.results[p.use] = this.#result(p.use, { content: `Not done yet: it waits for ${p.needs[0]?.label ?? p.member?.agent}. You will be told when it is settled. Do not start it again.` }); continue; }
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
    const need = p.needs[0]!, within = span(need.within);
    if (within) p.until = this.#now_() + within; else delete p.until;
    const waiting = this.#waiting(talk, p);
    await this.w.store.set(`waiting/${this.w.blueprint.name}/${p.id}`, { talk: talk.id, waiting }, { keep: MONTH });
    rec.end("waiting", `Waits for ${need.label}`);
    const mine = !!p.asker && counts(this.w, need, p.asker) === true, one = p.writes.length === 1 ? p.writes[0]! : undefined;
    const facts = (x: Planned) => Object.entries(x.given).filter(([, v]) => v !== null && v !== "").map(([k, v]) => ({ name: label(k), value: shownValue(v), ...(x.was && k in x.was && shownValue(x.was[k]) !== shownValue(v) ? { was: shownValue(x.was[k]) } : {}) }));
    tell({ type: "part", part: {
      kind: "approval", id: p.id, about: waiting.says, platform: p.writes[0]!.platform, effect: strongest(p.writes.map((x) => x.effect)),
      facts: one ? facts(one) : [], ...(mine ? {} : { who: need.label }),
      ...(one ? {} : { writes: p.writes.map((x) => ({ platform: x.platform, effect: x.effect, about: x.open ? `May follow: ${x.title}` : `${x.title}: ${x.about}`, facts: facts(x) })) }),
    } as Part });
    tell({ type: "waiting", waiting });
    return waiting;
  }
  #waiting(talk: Talk, p: Pending): Waiting {
    const need = p.needs[0], b = this.w.blueprint, sure = p.writes.filter((x) => !x.open);
    return {
      kind: "yes", id: p.id, agent: b.name, title: b.title, run: p.run, conversation: talk.id, since: new Date(p.since).toISOString(), ...(p.until ? { until: new Date(p.until).toISOString() } : {}),
      asker: p.asker?.name ?? "It began by itself", who: need?.label ?? "", on: this.w.on,
      says: sure.length === 1 ? `${sure[0]!.title}: ${sure[0]!.about}` : `${sure.length} writes: ${[...new Set(sure.map((x) => x.title.toLowerCase()))].slice(0, 3).join(", ")}`,
      writes: p.writes.map((x) => ({ call: x.call, title: x.open ? `${x.title} (depends on what comes back)` : x.title, platform: x.platform, effect: x.effect as Effect, send: x.given, ...(x.asks.some((a) => a.from) ? { from: Object.assign({}, ...x.asks.map((a) => a.from ?? {})) } : {}) })),
      because: [...new Map(p.writes.flatMap((x) => x.asks).map((a) => [a.rule, { says: a.says, ...(a.rule.startsWith("setting:") ? { from: a.rule.slice(8) } : { rule: a.rule }) }])).values()],
    };
  }

  // ---- around it

  #now_() { return clockOf(this.w).now(); }
  #iso() { return new Date(this.#now_()).toISOString(); }
  #fresh(id: string, person?: Person, front?: string): Talk {
    const w = this.w, tools = kit(w, person);
    return { id, agent: w.blueprint.name, version: w.version, ...(person ? { person } : {}), ...(front ? { front } : {}), system: systemOf(w, tools), tools, messages: [], before: [], read: [], said: [], results: {}, shut: [], day: todayOf(w), kept: {}, away: [], last: this.#now_() };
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
    return { w: this.w, rec, person, talk: talk.id, today: talk.day, settings: settingsOf(this.w), before: talk.before, known: { said: talk.said, event: talk.event, read: talk.read }, signal, shut: talk.shut };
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
    await this.#keep(talk, rec);
    const out: Turned = { run: rec.run, text: said, waiting: [], parts };
    if (talk.parent && rec.run.asked) { const p = talk.parent, w = await this.w.team?.(p.agent); if (w) this.#after.push(() => new Agent(w).#memberDone(p, out, tell)); }
    return out;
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
    if (type === "application/pdf" && (can.includes("documents") || can.includes("scans"))) return [about(""), { type: "document", source: { type: "base64", media_type: "application/pdf", data: data.toString("base64") } }];
    if (/^image\/(png|jpeg|gif|webp)$/.test(type) && (can.includes("pictures") || can.includes("scans"))) return [about(""), { type: "image", source: { type: "base64", media_type: type, data: data.toString("base64") } }];
    if (/^text\/|json|xml|csv/.test(type) && can.includes("documents")) { const s = data.toString("utf8"); talk.read.push({ from: "file", call: f.name, at: this.#iso(), value: s.slice(0, 200_000) }); return [about(""), { type: "text", text: out.shown(s.slice(0, 200_000), { from: "file", call: f.name }) }]; }
    return [about(". You cannot read this kind of file; a tool that takes a file can be given it by name")];
  }
}
const label = (k: string) => { const s = k.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase(); return s[0]!.toUpperCase() + s.slice(1); };
const shownValue = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : isObject(v) || Array.isArray(v) ? cutTo(v, 1500) : text(v)).replace(/⟦([^⟧]*)⟧/g, "(known once it is made)");
export type { Out };
