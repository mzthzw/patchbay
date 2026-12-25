// Runs an agent's tests on the practice platforms. A test plays the turns it was written with, or a real model where one is
// given; everything else is the agent as it will run: the same loop, rules, questions, limits and record.
import { hider } from "./hide.ts";
import type { Actor, Blueprint, Expect, Later, Test } from "../blueprint/types.ts";
import { after, moment, working } from "../flows/time.ts";
import type { Run } from "../flows/types.ts";
import type { RuleBook } from "../rules/types.ts";
import { Practice, PRACTICE_DAY, tokenFor } from "../practice/index.ts";
import { Agent, NotTheirs, TooLate, type Turned } from "./agent.ts";
import { isObject } from "./calls.ts";
import { find, reader, Stopped } from "./doing.ts";
import type { Fixed } from "./access.ts";
import { helpersOf } from "./flows.ts";
import { nameOf } from "./logins.ts";
import { scripted, type ModelPort, type Script } from "./model.ts";
import type { KnowledgeKeeper, Person } from "./ports.ts";
import { thoughtOf, type RunFull, type Waiting } from "./run.ts";
import { beginStart, begun, fallsDue, happened, nextStart, startSays, startsOf, straight, type WayIn } from "./starts.ts";
import { memoryStore } from "./stores.ts";
import { allHanded } from "./handover.ts";
import { placeSays, toldBy } from "./telling.ts";
import { evaluate, same, text, type Scope } from "./values.ts";
import { blanksOf } from "./wire.ts";
import type { Calls, Clock, Outside, Tell, World } from "./world.ts";
import { settle, type Proved } from "./settle.ts";

/** What an agent is made of, wherever it is read from. */
export interface Made {
  blueprint: Blueprint; version: string; calls: Calls;
  /** `knows`: made once the world is there, because it needs the store, the clock and reads through it. */
  books?: RuleBook[]; knowledge?: KnowledgeKeeper; knows?(w: World): KnowledgeKeeper; outside?: Outside; house?: Fixed; told?: string[];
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
  /** `unread`: rules that are a sentence, which nobody judged since no model played it. `empty` and `found`: the calls rules went by, and whether anything came back. */
  rules?: { unread?: string[]; empty?: string[]; found?: string[] };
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
export function testClock(day: string, time = "09:00"): Clock & { move(ms: number): void } {
  let at = Date.parse(`${day}T${time}:00Z`);
  return { now: () => at, move: (ms) => { at += ms; }, wait: async (ms) => { at += ms; } };
}

/** An agent on practice platforms, ready to be talked to. */
export async function practiceWorld(made: Made, given: Pick<Test, "given" | "today" | "at" | "person" | "people" | "weather">, model: ModelPort, how: How = {}) {
  const day = given.today ?? PRACTICE_DAY, clock = testClock(day, given.at), store = memoryStore(clock.now), me = actor(given.person);
  const others = Object.fromEntries(Object.entries(given.people ?? {}).map(([k, a]) => [k, actor(a, k)]));
  const all = [me, ...Object.values(others)], team = new Map<string, Made>(), load = async (m: Made) => { for (const x of helpersOf(m.blueprint)) if (!team.has(x)) { const got = await m.team?.(x); if (got) { team.set(x, got); await load(got); } } };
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
  const proved: Proved = { unread: new Set(), read: new Map() };
  /** `over`: those that gave it the work, first to last. Their rule books hold for it as well, and its own never loosen them. */
  const world = async (m: Made, over: Made[] = []): Promise<World> => { const lead = over.flatMap((x) => x.books ?? []), books = [...new Map([...lead, ...(m.books ?? [])].map((x) => [x.name, x])).values()]; return fillIn(m, settle({
    blueprint: m.blueprint, version: m.version, on: "practice", calls: m.calls, model, store, clock,
    logins: { get: async (use, whose) => { const p = m.calls.platform(use.id), who = typeof whose === "object" ? whose.person : undefined, token = tokenFor(who); const auth = p?.auth.find((a) => a.kind === use.auth) ?? p?.auth[0]; return { ...(auth ? { auth } : {}), credential: { token, user: auth?.kind === "signed" ? token : "practice", secret: token }, base: bases.get(use.id)!, as: who ? all.find((x) => x.id === who)?.email ?? who : "practice" }; }, secrets: () => [] },
    line: (p) => practice.transport(p),
    ...(m.knowledge ? { knowledge: m.knowledge } : {}), ...(m.outside ? { outside: m.outside } : {}), ...(m.house ? { house: m.house } : {}), ...(m.told ? { told: m.told } : {}), ...(m.code ? { code: m.code } : {}),
    team: async (name) => { const up = over.findIndex((x) => x.blueprint.name === name); if (up >= 0) return world(over[up]!, over.slice(0, up)); const t = name === made.blueprint.name ? made : team.get(name); return t && world(t, [...over, m]); },
    stand: asPerson(me),
    // Every channel is there on practice, and what is answered in it comes back where the blueprint says how the agent behaves meanwhile.
    post: async (to, _text, more) => ({ thread: more?.thread ?? `${to.channel}/${clock.now().toString(36)}`, ...(m.blueprint.handover?.meanwhile ? { live: true as const } : {}) }),
    ...(how.tell ? { tell: how.tell } : {}), ...(how.open ? { hider: hider({ open: true, names: m.blueprint.rules?.hide, secrets: [tokenFor(), ...all.map((p) => tokenFor(p.id))] }) } : {}),
  }, { ...(m.knows ? { knows: m.knows } : {}), ...(books.length ? { books } : {}), ...(lead.length ? { lead: [...new Set(lead.map((x) => x.name))] } : {}), model, proved })); };
  const w = await world(made);
  return { agent: new Agent(w), notes, proved, practice, clock, me: asPerson(me), people: Object.fromEntries(Object.entries(others).map(([k, p]) => [k, asPerson(p)])) as Record<string, Person>, store };
}

/** Runs of its flows, and of those of the agents that work for it, that are not over. */
export const flowing = async (agent: Agent): Promise<Run[]> => (await Promise.all((await agent.all()).filter((a) => a.w.blueprint.flows?.length).map((a) => a.flows().keeper.runs()))).flat().filter((r) => r.state === "running" || r.state === "waiting");
/** Lets time pass on a practice clock, stopping wherever something falls due. No end given: until nothing does. What starts by the clock starts on the way, in its turn, where an end is given: without one it would never stop. Gives the turns that came of those, and of questions nobody answered in time. `reads`: how many starts that a model has to read are played at most, as each is a turn of the model; `unread` hears of those that were not. */
export async function letPass(agent: Agent, clock: { now(): number; move(ms: number): void }, o: { until?: number; between?: () => Promise<void>; signal?: AbortSignal; reads?: number; unread?: (ways: WayIn[]) => void } = {}): Promise<Turned[]> {
  const until = o.until ?? Infinity, ran: Turned[] = [], starts = until !== Infinity;
  let left = o.reads ?? Infinity, shut = left > 0 ? undefined : clock.now();
  const only = (way: WayIn) => left > 0 || straight(way), on = async () => { if (starts) { const got = await begun(agent, undefined, only); ran.push(...got.ran); left -= got.ways.filter((x) => !straight(x)).length; if (left <= 0) shut ??= clock.now(); } await agent.goOn(); ran.push(...await agent.late(), ...await agent.lookAfter()); await o.between?.(); };
  const over = () => { const missed = starts && shut !== undefined ? startsOf(agent.w.blueprint).filter((x) => !straight(x) && fallsDue(x, shut!, until)) : []; if (missed.length) o.unread?.(missed); return ran; };
  if (starts) await begun(agent, undefined, only);
  for (let i = 0; i < 2000; i++) {
    o.signal?.throwIfAborted();
    const due = Math.min(...(await flowing(agent)).map((r) => (r.next ? Date.parse(r.next) : Infinity)), ...(await agent.waiting()).filter((w) => !w.flow && w.until).map((w) => Date.parse(w.until!)), await agent.nextLook(), ...(starts ? [await nextStart(agent, only)] : []));
    if (due > until || due === Infinity) { if (until !== Infinity && until > clock.now()) { clock.move(until - clock.now()); await on(); } return over(); }
    clock.move(Math.max(due - clock.now(), 0));
    await on();
  }
  throw new Error("Time went on and on for it, two thousand times over");
}

export async function runTest(made: Made, test: Test, how: How = {}): Promise<Tested> {
  const began = Date.now(), notes: string[] = [], b = made.blueprint;
  let turnWeather: (w: any) => void = () => {};
  const model: ModelPort = how.model ?? scripted(test.script ?? [], (w) => turnWeather(w)), script = how.model ? undefined : (model as Script);
  const { agent, practice, clock, me, people, store, proved, notes: before } = await practiceWorld(made, test, model, how);
  notes.push(...before);
  turnWeather = (w) => practice.weather(w);
  const turns: Turned[] = [], wrong: string[] = [];
  let asked = 0;

  /** Those lines of `later` that are still to come. */
  const later = [...(test.later ?? [])], left = new Set<string>();
  /** The step of a flow that asks, by its own name. */
  /** The step it is asked in. What takes a step back, or is done when a date moves, asks under the name of its own call: "~book.gone" is "gone", as the run says too. */
  const stepIn = (w: Waiting) => { const at = (w.flow?.step ?? thoughtOf(w.conversation))?.split("/").at(-1)!; return at === undefined ? undefined : (/^~.*?\.([\w-]+)/.exec(at)?.[1] ?? at.replace(/^~(\d+~)?/, "").replace(/[#[.].*$/, "")); };
  /** Whoever it is asked of answers. Where the test does not know them, they are made up. */
  const answer = async (w: Waiting, named: Person | undefined, yes: boolean, form?: Record<string, unknown>): Promise<boolean> => {
    const of = w.who.split(" or ")[0]!, tries = named ? [named] : [me, ...Object.values(people), { id: of, name: of, email: of, groups: [w.who, ...w.who.split(" or ")] }, { id: "ada.quill", name: "Ada Quill", email: "ada.quill@brightwater.example", groups: [w.who, ...w.who.split(" or ")] }];
    let last = "";
    for (const person of tries) {
      try { turns.push(await agent.answer(w.id, { person, yes, ...(form ? { form } : {}) })); return true; } catch (e) {
        if (e instanceof NotTheirs) { last = e.message; continue; }
        if (e instanceof TooLate && e.waiting) { notes.push(e.message.replace(/ Look at it again\.$/, " It was asked again.")); return true; }
        throw e;
      }
    }
    notes.push(`Nobody in this test could answer: ${last}`);
    return false;
  };
  const byName = (n: string) => people[n] ?? (n === me.name ? me : undefined);
  /** Answers what it asks, the way the test says, until nothing waits. */
  const settleAll = async () => {
    for (let i = 0; i < 12;) {
      // A question that a line further down answers is left for it, and one nobody answers is left alone.
      const w = (await agent.waiting()).find((x) => !left.has(x.id) && !later.some((l) => "answers" in l && l.answers === stepIn(x)));
      if (!w) return;
      asked++;
      const how1 = test.approve ?? "yes";
      if (how1 === "wait") { if (stepIn(w) === undefined) return; left.add(w.id); continue; }
      const lacks = Object.entries(w.form ?? {}).filter(([, f]) => f.required).map(([k]) => k), yes = typeof how1 === "object" ? how1.yes : how1 === "yes";
      if (lacks.length && yes) { wrong.push(`"${stepIn(w)}" asks ${w.who} for ${lacks.join(" and ")}, and the test does not give it: add { answers: ${stepIn(w)}, form: { ${lacks[0]}: … } } to \`later\``); left.add(w.id); continue; }
      const named = typeof how1 === "object" ? byName(how1.by) : undefined;
      if (typeof how1 === "object" && !named) { wrong.push(`"${how1.by}" is not one of the people of this test`); return; }
      if (!(await answer(w, named, yes))) { if (stepIn(w) === undefined) return; left.add(w.id); }
      // A flow may ask as often as it has reason to.
      if (stepIn(w) === undefined) i++; else if (asked > 500) break;
    }
    notes.push(asked > 500 ? "It kept asking, five hundred times over." : "It kept asking, twelve times over.");
  };

  // ---- time, for the runs of its flows

  // A start that the model has to read has no turn in the script, so it is not played on the way but told.
  const unread = new Map<string, WayIn>();
  /** What each conversation called. It is kept a month, and more than that may go by. */
  const calledIn = new Map<string, { call: string; given: Record<string, unknown> }[]>();
  const heard = async () => { for (const k of await store.list("talk/")) { const t = (await store.get(k))?.value as { before: { call: string; given: Record<string, unknown> }[] } | undefined; if (t && t.before.length >= (calledIn.get(k)?.length ?? 0)) calledIn.set(k, t.before); } };
  const pass = (until?: number) => letPass(agent, clock, { ...(script ? { reads: 0 } : {}), unread: (ways) => { for (const x of ways) unread.set(x.key, x); }, ...(until === undefined ? {} : { until }), between: async () => { await settleAll(); await heard(); }, ...(how.signal ? { signal: how.signal } : {}) }).then((r) => { turns.push(...r); });
  const happens = async (l: Later): Promise<void> => {
    if ("after" in l) return pass(after(clock.now(), l.after, working()));
    if ("until" in l) return pass(moment(l.until, working()));
    if ("event" in l) { const dot = l.event.indexOf("."); turns.push(...await happened(agent, l.event.slice(0, dot), l.event.slice(dot + 1), l.body ?? {})); }
    else if ("moves" in l) {
      let n = 0;
      for (const a of await agent.all()) for (const f of a.w.blueprint.flows ?? []) if (f.dates?.[l.moves]) for (const r of await a.flows().keeper.runs({ flow: f.id })) if (r.state === "waiting" || r.state === "running") { await a.flows().keeper.date(r.id, l.moves, l.to); n++; }
      if (!n) wrong.push(`"${l.moves}" could not move to ${l.to}: no run was under way`);
    } else {
      const w = (await agent.waiting()).find((x) => stepIn(x) === l.answers), who = l.by === undefined ? undefined : byName(l.by);
      if (l.by !== undefined && !who) throw new Error(`"${l.by}" is not one of the people of this test`);
      if (!w) { wrong.push(`Nobody was being asked "${l.answers}" by then`); return; }
      asked++;
      if (!(await answer(w, who, l.yes ?? true, l.form)) && who) wrong.push(`${who.name} could not answer "${l.answers}"`);
    }
  };

  let broke: string | undefined;
  try {
    const own = startsOf(b).map((x) => ({ s: x.start, i: x.key })).filter(({ s }) => s.on !== "message" && s.on !== "agent");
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
    if (later.length || b.flows?.length || (await flowing(agent)).length) {
      for (let l = later.shift(); l; l = later.shift()) { await happens(l); await settleAll(); await heard(); }
      if (!test.later) await pass();
    }
  } catch (e) { if (e instanceof Stopped || how.signal?.aborted) broke = (e as Error).message; else broke = e instanceof Error ? e.message : String(e); }

  if (unread.size) notes.push(`${[...unread.values()].map((x) => startSays(x.start)).join("; ")} it would also have started by itself, which needs a model to read it: this test did not play that.`);
  for (const says of new Set(script?.off)) wrong.unshift(says);
  const runs: RunFull[] = [];
  for (const k of await store.list("run/")) runs.push((await store.get(k))!.value as RunFull);
  const said = turns.map((t) => t.text).filter(Boolean), log = practice.log();
  await heard(); const made1 = [...calledIn.values()].flat();
  const id = (call: string) => find(agent.w, call)?.op.id ?? call, steps = runs.flatMap((r) => r.steps);

  const told = await toldBy(agent.w), handed = await allHanded(agent.w);
  const met = test.then.map((then): Met => {
    if ("calls" in then) {
      const want = id(then.calls), hits = made1.filter((x) => id(x.call) === want), fit = hits.filter((x) => !then.with || holds(x.given, then.with)), ok = then.times === undefined ? fit.length > 0 : fit.length === then.times;
      const times = (n: number) => (n === 0 ? "was not made" : n === 1 ? "was made once" : `was made ${n} times`);
      const refused = !hits.length && log.find((l) => l.call === want && l.status >= 400);
      return { then, ok, says: refused ? `${then.calls} was sent and refused with ${refused.status}${refused.says ? `: ${refused.says}` : ""}` : hits.length && !fit.length ? `${then.calls} ${times(hits.length)}, with ${short(differ(hits[0]!.given, then.with!))}` : `${then.calls} ${times(fit.length)}${then.with ? " with that" : ""}` };
    }
    if ("never" in then) { const want = id(then.never), hit = log.find((l) => l.call === want); return { then, ok: !hit, says: hit ? `${then.never} was made` : `${then.never} was not made` }; }
    if ("asks" in then) return { then, ok: asked > 0 === then.asks, says: asked ? "It asked first" : "It did not ask" };
    if ("told" in then) {
      const at = (t: (typeof told)[number]) => [t.who, placeSays(t.where), ...("front" in t.where ? [t.where.front] : [])].some((x) => plain(x) === plain(then.told)), to = told.filter(at), fit = to.filter((t) => !then.says || plain(`${t.title} ${t.text}`).includes(plain(then.says)));
      return { then, ok: then.times === undefined ? fit.length > 0 : fit.length === then.times, says: fit.length ? `${then.told} was told${fit.length > 1 ? ` ${fit.length} times` : ""}: ${fit.at(-1)!.text.slice(0, 200)}` : to.length ? `${then.told} was told: ${to.at(-1)!.text.slice(0, 200)}` : told.length ? `${then.told} was not told, but ${[...new Set(told.map((t) => t.who))].join(" and ")}` : "Nobody was told" };
    }
    if ("handed" in then) {
      const fit = handed.filter((h) => (!then.to || plain(h.who) === plain(then.to)) && (!then.because || h.because.kind === then.because)), one = fit[0] ?? handed[0];
      return { then, ok: fit.length > 0 === then.handed, says: one ? `It was handed to ${one.who}, because ${one.because.kind === "asked" ? "they asked" : `of "${one.because.kind}"`}: ${one.because.says}` : "It was not handed to anybody" };
    }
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
  // What practice could not narrow down by: the real platform gives back fewer.
  for (const says of new Set(log.flatMap((l) => l.ignored.filter((n) => !VIEW.test(n)).map((n) => `${l.call} was asked by "${n}", which the made-up platform takes no notice of: it gave back records the real one may leave out.`)))) notes.push(says);
  if (script) {
    const left = script.left().filter((t) => !("platform" in t)).length;
    if (left) notes.push(`${left} turn${left > 1 ? "s" : ""} of the script ${left > 1 ? "were" : "was"} not played: the agent stopped before ${left > 1 ? "them" : "it"}.`);
    if (script.short) notes.push("The script ran out before the agent was done: end it with a `say`.");
  }
  if (broke) wrong.push(broke);
  for (const w of wrong) met.push({ then: { answer: "" }, ok: false, says: w });
  return { test: test.name, ok: met.every((m) => m.ok), by: model.name, met, runs, said, notes, ...ruled(proved), ms: Date.now() - began };
}

/** Parameters that say how an answer looks and not what is in it. */
const VIEW = /^(\$?expand|include|with|show|summary|unit|format|time_?zone|supports|view|corpora|corpus|spaces|locale|lang|currency|fresh|return|response|date_?time_?render|value_?render)/i;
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
function ruled(p: Proved): Pick<Tested, "rules"> {
  const of = (some: boolean) => [...p.read].filter(([, x]) => x === some).map(([c]) => c), all = Object.entries({ unread: [...p.unread], empty: of(false), found: of(true) }).filter(([, x]) => x.length);
  return all.length ? { rules: Object.fromEntries(all) } : {};
}
/** What a round of tests leaves open though it passes, in words, or nothing. */
export function unproved(tests: Tested[]): string[] {
  const all = (k: "unread" | "empty" | "found") => [...new Set(tests.flatMap((t) => t.rules?.[k] ?? []))], unread = all("unread"), found = all("found"), empty = all("empty").filter((x) => !found.includes(x));
  return [
    ...(unread.length ? [`Not judged by anybody: ${unread.join(", ")}. ${unread.length > 1 ? "They are sentences" : "It is a sentence"}, and a test played from its script has no model to read ${unread.length > 1 ? "them" : "it"}. Judge an answer with \`patchbay rules try <book> --answer "…"\`, or play the tests with --model`] : []),
    ...(empty.length ? [`Rules read ${empty.join(", ")}, and nothing came back in any test. A rule that never saw a record has not been shown to hold: give a test the records it should find`] : []),
  ];
}
