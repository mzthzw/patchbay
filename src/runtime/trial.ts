// Runs an agent's tests on the practice platforms. A test plays the turns it was written with, or a real model where one is
// given; everything else is the agent as it will run: the same loop, rules, questions, limits and record.
import { hider } from "./hide.ts";
import type { Actor, Blueprint, Expect, Test } from "../blueprint/types.ts";
import type { Run } from "../flows/types.ts";
import type { RuleBook } from "../rules/types.ts";
import { Practice, PRACTICE_DAY, tokenFor } from "../practice/index.ts";
import { Agent, NotTheirs, TooLate, type Turned } from "./agent.ts";
import { isObject } from "./calls.ts";
import { find, reader, Stopped } from "./doing.ts";
import type { Fixed } from "./access.ts";
import { nameOf } from "./logins.ts";
import { scripted, type ModelPort, type Script } from "./model.ts";
import type { KnowledgeKeeper, Person } from "./ports.ts";
import type { RunFull } from "./run.ts";
import { beginStart, startSays } from "./starts.ts";
import { memoryStore } from "./stores.ts";
import { evaluate, same, text, type Scope } from "./values.ts";
import { blanksOf } from "./wire.ts";
import type { Calls, Clock, Outside, Tell, World } from "./world.ts";
import { settle } from "./settle.ts";

/** What an agent is made of, wherever it is read from. */
export interface Made {
  blueprint: Blueprint; version: string; calls: Calls;
  books?: RuleBook[]; knowledge?: KnowledgeKeeper; outside?: Outside; house?: Fixed; told?: string[];
  code?(file: string): Promise<(given: Scope) => unknown>;
  team?(name: string): Promise<Made | undefined>;
}
export interface How { /** A real model in place of the script. */ model?: ModelPort; tell?: Tell; signal?: AbortSignal; /** Different invented records. */ seed?: string; /** Keep the addresses and numbers of invented people in the record, for whoever looks at it. */ open?: true }
export interface Met { then: Expect; ok: boolean; /** What happened instead, or what was seen. */ says: string }
export interface Tested {
  test: string; ok: boolean;
  /** "script", or the model that played it. */
  by: string;
  met: Met[]; runs: RunFull[]; said: string[];
  /** Worth knowing, though the test does not hang on it. */
  notes: string[];
  ms: number;
}

/** Somebody to talk to it, invented, where a test names nobody. */
export const COLLEAGUE = { id: "jo.hale", name: "Jo Hale", email: "jo.hale@brightwater.example" };
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").trim().replace(/ +/g, ".");
export function actor(a: Actor | undefined, name?: string): Actor & { id: string; name: string; email: string } {
  const said = a?.name ?? (name && /[A-Z]/.test(name) ? name : name && name.charAt(0).toUpperCase() + name.slice(1)) ?? COLLEAGUE.name, id = a?.id ?? a?.email ?? (a?.name || name ? slug(said) : COLLEAGUE.id);
  return { ...a, id, name: said, email: a?.email ?? `${slug(said)}@brightwater.example` };
}
const asPerson = ({ id, name, email, groups }: ReturnType<typeof actor>): Person => ({ id, name, email, ...(groups ? { groups } : {}) });

/** A clock that stands still but for the waiting it is asked to do. */
export function testClock(day: string): Clock & { move(ms: number): void } {
  let at = Date.parse(`${day}T09:00:00Z`);
  return { now: () => at, move: (ms) => { at += ms; }, wait: async (ms) => { at += ms; } };
}

/** An agent on practice platforms, ready to be talked to. */
export async function practiceWorld(made: Made, given: Pick<Test, "given" | "today" | "person" | "people" | "weather">, model: ModelPort, how: How = {}) {
  const day = given.today ?? PRACTICE_DAY, clock = testClock(day), store = memoryStore(clock.now), me = actor(given.person);
  const others = Object.fromEntries(Object.entries(given.people ?? {}).map(([k, a]) => [k, actor(a, k)]));
  const all = [me, ...Object.values(others)], team = new Map<string, Made>(), load = async (m: Made) => { for (const x of m.blueprint.team?.members ?? []) if (!team.has(x.agent)) { const got = await m.team?.(x.agent); if (got) { team.set(x.agent, got); await load(got); } } };
  await load(made);
  const every = [made, ...team.values()], uses = new Map(every.flatMap((m) => m.blueprint.platforms.map((p) => [nameOf(p), p] as const)));
  const owner = (id: string) => every.filter((m) => m.blueprint.platforms.some((p) => p.id === id));
  const ids = [...new Set([...uses.values()].map((u) => u.id))];
  const practice = new Practice({
    uses: [...uses.values()], platforms: ids.map((id) => owner(id)[0]!.calls.platform(id)!),
    operations: [...new Map(ids.flatMap((id) => owner(id).flatMap((m) => m.calls.calls(id).map((o) => m.calls.get(o.id)!))).filter(Boolean).map((o) => [o.id, o])).values()],
    facts: Object.fromEntries(ids.map((id) => [id, owner(id)[0]!.calls.facts(id)])),
    today: day, now: clock.now, person: { id: me.id, name: me.name, email: me.email }, people: [...new Map(all.map((p) => [p.id, p])).values()], ...(given.given ? { given: given.given } : {}), ...(how.seed ? { seed: how.seed } : {}),
  });
  for (const w of given.weather ?? []) practice.weather(w);
  // Addresses with a blank for the customer's own name, and settings a platform wants with every call, as a sign-in would hold them.
  const bases = new Map(ids.map((id) => {
    const p = owner(id)[0]!.calls.platform(id)!, blanks = new Set(owner(id).flatMap((m) => m.calls.calls(id).flatMap((o) => blanksOf(m.calls.get(o.id)!, p))));
    return [id, { where: Object.fromEntries([...blanks].map((n) => [n, p.blanks.find((x) => x.name === n)?.example.replace(/^https?:\/\//, "") ?? "practice"])), always: (owner(id)[0]!.calls.facts(id)?.always ?? []).filter((a) => a.in !== "path").map((a) => ({ in: a.in, name: a.name, value: "1" })) }] as const;
  }));
  const notes = practice.strays(given.given).map((n) => `The test gives ${n}, and none of the agent's calls works on that, so nothing will read it.`), set = new Map<Made, Record<string, unknown>>();
  // A setting nobody has filled in yet takes the first thing its own call finds, as somebody setting it up might.
  const fillIn = async (m: Made, w: World): Promise<World> => {
    if (!set.has(m)) {
      const got: Record<string, unknown> = {};
      set.set(m, got);
      for (const [name, x] of Object.entries(m.blueprint.settings ?? {})) if (x.value === undefined) {
        if (!x.call || !x.give) { notes.push(`The setting "${name}" has no value and no call that finds one.`); continue; }
        try { const v = first(evaluate(x.give, { result: await reader(w)(x.call, (x.with ?? {}) as Record<string, unknown>, asPerson(me)), setting: {} })); if (v === undefined) throw new Error("nothing was found"); got[name] = v; } catch (e) { notes.push(`The setting "${name}" could not be filled in from ${x.call}: ${(e as Error).message}`); }
      }
    }
    w.settings = set.get(m)!;
    return w;
  };
  const world = async (m: Made): Promise<World> => fillIn(m, settle({
    blueprint: m.blueprint, version: m.version, on: "practice", calls: m.calls, model, store, clock,
    logins: { get: async (use, whose) => { const p = m.calls.platform(use.id), who = typeof whose === "object" ? whose.person : undefined, token = tokenFor(who); const auth = p?.auth.find((a) => a.kind === use.auth) ?? p?.auth[0]; return { ...(auth ? { auth } : {}), credential: { token, user: auth?.kind === "signed" ? token : "practice", secret: token }, base: bases.get(use.id)!, as: who ? all.find((x) => x.id === who)?.email ?? who : "practice" }; }, secrets: () => [] },
    line: (p) => practice.transport(p),
    ...(m.knowledge ? { knowledge: m.knowledge } : {}), ...(m.outside ? { outside: m.outside } : {}), ...(m.house ? { house: m.house } : {}), ...(m.told ? { told: m.told } : {}), ...(m.code ? { code: m.code } : {}),
    team: async (name) => { const t = name === made.blueprint.name ? made : team.get(name); return t && world(t); },
    ...(how.tell ? { tell: how.tell } : {}), ...(how.open ? { hider: hider({ open: true, names: m.blueprint.rules?.hide, secrets: [tokenFor(), ...all.map((p) => tokenFor(p.id))] }) } : {}),
  }, { ...(m.books ? { books: m.books } : {}), model }));
  const w = await world(made);
  return { agent: new Agent(w), notes, practice, clock, me: asPerson(me), people: Object.fromEntries(Object.entries(others).map(([k, p]) => [k, asPerson(p)])) as Record<string, Person>, store };
}

export async function runTest(made: Made, test: Test, how: How = {}): Promise<Tested> {
  const began = Date.now(), notes: string[] = [], b = made.blueprint;
  let turnWeather: (w: any) => void = () => {};
  const model: ModelPort = how.model ?? scripted(test.script ?? [], (w) => turnWeather(w)), script = how.model ? undefined : (model as Script);
  const { agent, practice, me, people, store, notes: before } = await practiceWorld(made, test, model, how);
  notes.push(...before);
  turnWeather = (w) => practice.weather(w);
  const turns: Turned[] = [], wrong: string[] = [];
  let asked = 0;

  /** Answers what it asks, the way the test says, until nothing waits. */
  const settleAll = async () => {
    for (let i = 0; i < 12; i++) {
      const [w] = await agent.waiting();
      if (!w) return;
      asked++;
      const how1 = test.approve ?? "yes";
      if (how1 === "wait") return;
      const yes = typeof how1 === "object" ? how1.yes : how1 === "yes";
      const named = typeof how1 === "object" ? people[how1.by] ?? (how1.by === me.name ? me : undefined) : undefined;
      if (typeof how1 === "object" && !named) { wrong.push(`"${how1.by}" is not one of the people of this test`); return; }
      // Whoever it is asked of answers. Where the test does not know them, they are made up.
      const of = w.who.split(" or ")[0]!, tries = named ? [named] : [me, ...Object.values(people), { id: of, name: of, email: of, groups: [w.who] }, { id: "ada.quill", name: "Ada Quill", email: "ada.quill@brightwater.example", groups: [w.who] }];
      let done = false, last = "";
      for (const person of tries) {
        try { turns.push(await agent.answer(w.id, { person, yes })); done = true; break; } catch (e) {
          if (e instanceof NotTheirs) { last = e.message; continue; }
          if (e instanceof TooLate && e.waiting) { notes.push("What would be written changed while it waited, so it was asked again."); done = true; break; }
          throw e;
        }
      }
      if (!done) { notes.push(`Nobody in this test could answer: ${last}`); return; }
    }
    notes.push("It kept asking, twelve times over.");
  };

  let broke: string | undefined;
  try {
    const own = b.starts.map((s, i) => ({ s, i })).filter(({ s }) => s.on !== "message" && s.on !== "agent");
    if (test.event !== undefined || !test.say?.length) {
      const fit = own.find(({ s }) => (test.event !== undefined ? ["event", "webhook", "email", "file"].includes(s.on) : !["event", "webhook", "email", "file"].includes(s.on))) ?? own[0];
      if (!fit) throw new Error(test.event !== undefined ? "it has an event, and this agent starts on none" : "it says nothing, and this agent does not begin by itself: give it `say`");
      const r = await beginStart(agent, fit.i, { ...(test.event !== undefined ? { event: test.event } : {}), fresh: true, ...(how.signal ? { signal: how.signal } : {}) });
      if (r) turns.push(r); else notes.push(`There was no reason to start: ${startSays(fit.s)}.`);
      await settleAll();
    }
    for (const line of test.say ?? []) {
      const who = typeof line === "string" ? me : people[line.by];
      if (!who) throw new Error(`"${(line as { by: string }).by}" is not one of the people of this test`);
      turns.push(await agent.say({ talk: "test", text: typeof line === "string" ? line : line.say, person: who, ...(Object.keys(people).length ? { shared: test.say!.some((x) => typeof x !== "string") } : {}), ...(how.signal ? { signal: how.signal } : {}) }));
      await settleAll();
    }
  } catch (e) { if (e instanceof Stopped || how.signal?.aborted) broke = (e as Error).message; else broke = e instanceof Error ? e.message : String(e); }

  const runs: RunFull[] = [];
  for (const k of await store.list("run/")) runs.push((await store.get(k))!.value as RunFull);
  const said = turns.map((t) => t.text).filter(Boolean), log = practice.log();
  const made1 = (await Promise.all((await store.list("talk/")).map(async (k) => (((await store.get(k))!.value) as { before: { call: string; given: Record<string, unknown> }[] }).before))).flat();
  const id = (call: string) => find(agent.w, call)?.op.id ?? call, steps = runs.flatMap((r) => r.steps);

  const met = test.then.map((then): Met => {
    if ("calls" in then) {
      const want = id(then.calls), hits = made1.filter((x) => id(x.call) === want), fit = hits.filter((x) => !then.with || holds(x.given, then.with)), ok = then.times === undefined ? fit.length > 0 : fit.length === then.times;
      const times = (n: number) => (n === 0 ? "was not made" : n === 1 ? "was made once" : `was made ${n} times`);
      const refused = !hits.length && log.find((l) => l.call === want);
      return { then, ok, says: refused ? `${then.calls} was sent and refused with ${refused.status}${refused.says ? `: ${refused.says}` : ""}` : hits.length && !fit.length ? `${then.calls} ${times(hits.length)}, with ${short(differ(hits[0]!.given, then.with!))}` : `${then.calls} ${times(fit.length)}${then.with ? " with that" : ""}` };
    }
    if ("never" in then) { const want = id(then.never), hit = log.find((l) => l.call === want); return { then, ok: !hit, says: hit ? `${then.never} was made` : `${then.never} was not made` }; }
    if ("asks" in then) return { then, ok: asked > 0, says: asked ? "It asked first" : "It did not ask" };
    if ("refused" in then) { const want = id(then.refused), hit = steps.find((s) => s.call && id(s.call) === want && s.status === 403) ?? log.find((l) => l.call === want && l.status === 403); return { then, ok: !!hit, says: hit ? `The platform refused ${then.refused}` : `The platform did not refuse ${then.refused}` }; }
    if ("record" in then) {
      let got: Record<string, unknown> | undefined;
      try { got = practice.record(then.record); } catch (e) { return { then, ok: false, says: (e as Error).message }; }
      if (!got) return { then, ok: false, says: `There is no ${then.record}` };
      const off = differ(got, then.is);
      return { then, ok: holds(got, then.is), says: holds(got, then.is) ? `${then.record} is so` : `${then.record} has ${short(off)}` };
    }
    if ("run" in then) {
      const all = runs.flatMap((r) => (r.flow?.flow === then.run ? [r.flow] : [])), fits = (r: Run) => r.state === then.is && (!then.at || r.at.includes(then.at)) && (!then.says || plain(r.says ?? "").includes(plain(then.says)));
      const hit = all.find(fits), one = hit ?? all[0];
      return { then, ok: !!hit, says: one ? `${then.run} is ${one.state}${one.at.length ? `, at ${one.at.join(" and ")}` : ""}${one.says ? `: ${one.says}` : ""}` : `No run of ${then.run} was started` };
    }
    const ok = said.some((s) => plain(s).includes(plain(then.answer)));
    return { then, ok, says: ok ? "It said so" : said.length ? `It said: ${said.at(-1)!.slice(0, 300)}` : "It said nothing" };
  });
  if (script) {
    const left = script.left().filter((t) => !("platform" in t)).length;
    if (left) notes.push(`${left} turn${left > 1 ? "s" : ""} of the script ${left > 1 ? "were" : "was"} not played: the agent stopped before ${left > 1 ? "them" : "it"}.`);
    if (script.short) notes.push("The script ran out before the agent was done: end it with a `say`.");
  }
  if (broke) wrong.push(broke);
  for (const w of wrong) met.push({ then: { answer: "" }, ok: false, says: w });
  return { test: test.name, ok: met.every((m) => m.ok), by: model.name, met, runs, said, notes, ms: Date.now() - began };
}

const first = (v: unknown): unknown => (Array.isArray(v) ? first(v[0]) : v);
const plain = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
/** Everything asked for is there. What else is there does not matter. */
export function holds(got: unknown, want: unknown): boolean {
  if (Array.isArray(want)) return Array.isArray(got) && want.every((w, i) => holds(got[i], w) || got.some((g) => holds(g, w)));
  if (isObject(want)) return isObject(got) && Object.entries(want).every(([k, v]) => holds(got[k], v));
  if (typeof want === "string" && want.length > 2 && want.startsWith("*") && want.endsWith("*")) return plain(text(got)).includes(plain(want.slice(1, -1)));
  return same(got, want);
}
const differ = (got: Record<string, unknown>, want: Record<string, unknown>) => Object.fromEntries(Object.entries(want).filter(([k, v]) => !holds(got[k], v)).map(([k]) => [k, got[k] ?? null]));
const short = (v: unknown) => { const s = JSON.stringify(v); return s.length > 300 ? `${s.slice(0, 300)}…` : s; };
