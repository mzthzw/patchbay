// The routes of one agent: what it is made of, the guide, trying it, its versions, and the coding agent at work on it.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { accessCalls, accessTree } from "../blueprint/access.ts";
import { AGENT_NAME, agentsIn, around, basesIn, folderAt, makeAgent, openAgent } from "../blueprint/agents.ts";
import { check } from "../blueprint/check.ts";
import type { Blueprint, Test } from "../blueprint/types.ts";
import { between, inWords, shelfOfCopies, type Kept } from "../blueprint/versions.ts";
import { nearest } from "../blueprint/words.ts";
import { Mistake } from "../cli/types.ts";
import { fetched } from "../guide/local.ts";
import { plan } from "../guide/plan.ts";
import { lay, without } from "../guide/lay.ts";
import { settleTool, toolFor } from "../guide/tools.ts";
import type { Operation } from "../catalogue/types.ts";
import type { Changed, Done } from "../guide/types.ts";
import { answer, decide, where, type Mode } from "../guide/where.ts";
import { added, keep, leaveOut } from "../guide/parts.ts";
import type { Act } from "../runtime/handover.ts";
import type { On } from "../runtime/run.ts";
import { slug } from "../guide/words.ts";
import { broughtFor } from "../learn/brought.ts";
import { path, planned, play, taken, whatIf } from "../path/index.ts";
import type { AgentFull, StepId, Suggestion, Version, VersionFull } from "./api.ts";
import type { Made } from "./connect.ts";
import { job } from "./jobs.ts";
import { knownFor } from "./paths.ts";
import { mayOf } from "./people.ts";
import { houseOf } from "../options/house.ts";
import { Bytes, nowhere, Refusal, type Ask, type Route, type World } from "./route.ts";
import { writtenOf } from "./written.ts";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone, now = () => new Date().toISOString();
const A = "/api/agents/:name", nameIn = (a: Ask) => a.at.name!;
const full = (a: Ask, w: World): AgentFull => ({ ...w.books.full(nameIn(a)), may: mayOf(a.who, nameIn(a)) ?? "try" });
const text = (v: unknown, what: string): string => { if (typeof v !== "string" || !v.trim()) throw new Mistake(`Say ${what}`); return v; };
const list = (v: unknown, what: string): string[] => { if (v === undefined) return []; if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) throw new Mistake(`${what} is a list of names`); return v as string[]; };
const levelOf = (v: unknown): Mode => (v === "basic" || v === "advanced" ? { level: v } : {});

// ---- the guide
const stand = (a: Ask, w: World) => { const s = w.books.stand(nameIn(a)); return { s, seen: w.books.seen(nameIn(a), { agent: s.agent, problems: s.problems }) }; };
const asked = (b: Blueprint) => String((b as { asked?: string }).asked ?? b.job ?? "");
/** How this platform counts money here, and in which currency the company does, for a tool that takes an amount. */
const counts = (b: Blueprint, op: Operation, w: World) => { const money = b.platforms.find((p) => p.id === op.id.split(".")[0])?.money, currency = houseOf(w.root)?.set["company.currency"]; return { ...(money ? { money } : {}), ...(typeof currency === "string" ? { currency } : {}) }; };
export const planOf = (b: Blueprint, w: World) => { const brought = b.name ? broughtFor(w.root, b.name) : undefined; return plan(asked(b), w.shelf, { zone, house: houseOf(w.root), bases: basesIn(w.root).map((x) => ({ name: x.name })), ...(brought ? { brought } : {}) }); };
async function settled(a: Ask, w: World) {
  const { body } = a, mode = levelOf(body.level), from = a.from();
  const act = (): Changed => { const { seen } = stand(a, w); return body.decide === true ? decide(seen, w.shelf, String(body.ask ?? body.step ?? "all"), mode) : answer(seen, w.shelf, text(body.ask, "which question this answers"), body.value, mode); };
  let c = act(); const first: Done | undefined = c.done.find((d) => d.run?.again);
  if (first?.run) {
    // The answer needs something fetched first. Then it is given again.
    const id = /^pull (\S+)$/.exec(first.run.command)?.[1], tell = (state: "pulling" | "ready" | "failed", done: number) => { if (id) w.tell({ type: "catalogue", platforms: [id], state, done, of: 1 }); }, said: string[] = [];
    tell("pulling", 0); const ok = await fetched({ root: w.root, signal: w.signal })(first.run.command, (l) => said.push(l)); tell(ok ? "ready" : "failed", ok ? 1 : 0);
    if (!ok) throw new Mistake(`It could not be fetched: ${said.at(-1) ?? "nothing was said about why"}`, [`patchbay ${first.run.command}`]);
    w.fresh(); w.books.stale(); c = act();
  }
  if (Object.keys(c.patch).length) w.books.patch(nameIn(a), c.patch, from, "guide");
  return guided(a, w, mode, c.done.map((d) => d.did));
}
const guided = (a: Ask, w: World, mode: Mode, did: string[]) => ({ agent: full(a, w), where: where(stand(a, w).seen, w.shelf, mode), did });

// ---- versions
const problems = new Map<string, number>();
function count(w: World, name: string, k: Pick<Kept<Blueprint>, "revision" | "value">): number {
  const key = `${name}/${k.revision}`; let n = problems.get(key);
  if (n === undefined) { try { n = check(k.value, w.shelf, around(w.root)).filter((p) => p.level === "stop").length; } catch { n = 1; } problems.set(key, n); }
  return n;
}
function kept(w: World, name: string): Kept<Blueprint>[] {
  const a = openAgent(w.root, name), all = shelfOfCopies(w.root, "agents", name).all<Blueprint>();
  return all[0]?.revision === a.sheet.revision || a.sheet.faults.length ? all : [{ revision: a.sheet.revision, at: now(), by: "file", value: a.sheet.blueprint }, ...all];
}
function versions(w: World, name: string): (Version & { value: Blueprint })[] {
  const all = kept(w, name), out = writtenOf(w.root, name), tests = new Map<string, Map<string, boolean>>();
  for (const t of w.tries.list(name, { kind: "test" })) { const by = tests.get(t.revision) ?? tests.set(t.revision, new Map()).get(t.revision)!; if (!by.has(t.says)) by.set(t.says, t.ok === true); }
  return all.map((k, i) => {
    const t = tests.get(k.revision), to = out.filter((x) => x.revision === k.revision).map((x) => x.path);
    return { revision: k.revision, at: k.at, by: k.by, ...(k.why ? { why: k.why } : {}), says: all[i + 1] ? inWords(all[i + 1]!.value, k.value) : ["Started"], problems: i < 60 ? count(w, name, k) : 0, ...(t ? { tests: { passed: [...t.values()].filter(Boolean).length, of: k.value.tests?.length ?? t.size } } : {}), ...(to.length ? { written: to } : {}), value: k.value };
  });
}
function backTo(a: Ask, w: World, revision: string, from: string): AgentFull {
  const all = kept(w, nameIn(a)), it = all.find((k) => k.revision === revision); if (!it) throw nowhere("That version is not kept here any more");
  w.books.patch(nameIn(a), between(all[0]!.value, it.value), from, "page", `Went back to ${it.at.slice(0, 16).replace("T", " ")}`);
  return full(a, w);
}

// ---- its path
function pathOf(w: World, name: string, revision?: string | null) {
  const s = w.books.stand(name), old = revision && revision !== s.agent.sheet.revision ? kept(w, name).find((k) => k.revision === revision) : undefined;
  if (revision && !old && revision !== s.agent.sheet.revision) throw nowhere("That version is not kept here any more");
  const agent = old ? { ...s.agent, sheet: { ...s.agent.sheet, blueprint: old.value, revision: old.revision } } : s.agent, known = knownFor(w.root, agent, w.shelf, old ? undefined : s.problems);
  return { b: agent.sheet.blueprint, known, p: path(agent.sheet.blueprint, known) };
}
const b_ = (w: World, name: string) => w.books.stand(name).agent.sheet.revision;
const runsOf = (w: World, name: string) => w.tries.list(name).flatMap((t) => { try { return w.tries.get(name, t.id).runs.slice(0, 1); } catch { return []; } });

// ---- files of its own
const TEXT = /\.(ya?ml|md|txt|ts|js|json|csv|html|xml|sql)$/i;
/** The sign-ins are the owner's, so nobody else tries an agent with them. */
function onOf({ body, who }: Ask): { on?: On } {
  const on = body.on as unknown; if (on !== undefined && on !== "practice" && on !== "sandbox" && on !== "live") throw new Mistake("It is tried on practice, sandbox or live");
  if (!who.owner && (on === "sandbox" || on === "live")) throw new Refusal(403, "Only whoever is signed in tries it on their account"); return who.owner ? (on ? { on } : {}) : { on: "practice" };
}
const actOf = (b: any): Act => {
  const by = String(b.by ?? "").trim() || "A colleague", says = b.text === undefined ? undefined : String(b.text).trim();
  if (b.act === "take") return { act: "take", by };
  if (b.act === "say") { if (!says) throw new Mistake("There is nothing to say"); return { act: "say", by, text: says }; }
  if (b.act === "back") return { act: "back", by, ...(says ? { note: says } : {}) };
  if (b.act === "close") return { act: "close", by, ...(says ? { says } : {}) };
  throw new Mistake("`act` is take, say, back or close");
};
const sayOf = (b: any) => ({ ...(b.conversation ? { conversation: String(b.conversation) } : {}), ...(b.text === undefined ? {} : { text: String(b.text) }), ...(b.as ? { as: String(b.as) } : {}), ...(b.on ? { on: b.on } : {}), ...(b.approve ? { approve: String(b.approve), yes: b.yes === true, ...(b.form && typeof b.form === "object" ? { form: b.form } : {}) } : {}), ...(b.after ? { after: String(b.after) } : {}), ...(b.handed ? { handed: String(b.handed), act: actOf(b) } : {}), ...(b.says ? { says: String(b.says) } : {}), ...(b.stop ? { stop: true as const } : {}) });

export const agents: Route[] = [
  { at: "GET /api/agents", apart: "look", run: ({ who }, w) => agentsIn(w.root).filter((n) => mayOf(who, n)).flatMap((n) => { try { return [w.books.row(n)]; } catch { return []; } }).sort((a, b) => b.changed.localeCompare(a.changed)) },
  {
    at: "POST /api/agents", apart: "look", run({ body }, w): AgentFull {
      const from = body.from ? job(String(body.from)) : undefined; if (body.from && !from) throw nowhere(`There is no job "${body.from}"`);
      const says = String(body.job ?? "").trim() || from?.ask; if (!says) throw new Mistake("Say what the agent is for");
      const p = plan(says, w.shelf, { zone }), taken = new Set(agentsIn(w.root)), s = slug(p.title).slice(0, 48).replace(/-+$/, ""), base = AGENT_NAME.test(s) ? s : "agent";
      let name = base; for (let i = 2; taken.has(name) || existsSync(join(w.root, "agents", name)); i++) name = `${base}-${i}`;
      makeAgent(w.root, name, { patchbay: 1, title: p.title, job: p.job, asked: says, instructions: "", model: { id: "claude-opus-5-6", through: "anthropic" }, starts: [], platforms: [], tools: [], rules: { ask: {} }, fronts: [], host: { id: "docker" }, tests: [] } as unknown as Partial<Blueprint>, "page");
      const got = w.books.full(name); w.tell({ type: "changed", agent: name, revision: got.revision, by: "page", paths: [] }); w.books.told(name); return got;
    },
  },
  { at: `GET ${A}`, apart: "look", run: full },
  { at: `PATCH ${A}`, apart: "look", run(a, w) { if (typeof a.body !== "object" || Array.isArray(a.body)) throw new Mistake("A change is a set of named parts"); w.books.patch(nameIn(a), a.body, a.from(), "page"); return full(a, w); } },
  {
    at: `DELETE ${A}`, may: "owner", run(a, w) {
      const name = nameIn(a), was = openAgent(w.root, name).path, to = join(w.root, "agents/.removed", `${name}-${now().slice(0, 19).replace(/[T:]/g, "-")}`);
      w.work.stop(name); mkdirSync(dirname(to), { recursive: true }); renameSync(was, to); w.books.gone(name, "page"); return { removed: name, to: `agents/.removed/${to.split(/[\\/]/).at(-1)}` };
    },
  },
  {
    at: `GET ${A}/files/*path`, run(a, w) {
      const f = a.at.path!, at = openAgent(w.root, nameIn(a)).path, there = folderAt(at).read(f);
      if (there === undefined) throw nowhere(`There is no file ${f}`);
      return TEXT.test(extname(f)) ? { path: f, text: there } : new Bytes(readFileSync(join(at, f)));
    },
  },
  {
    // What is given as an answer in the guide goes under files/. The files it is made of are changed by a patch.
    at: `PUT ${A}/files/*path`, most: 50_000_000, run(a, w) {
      const path = `files/${a.at.path!.replace(/^files\//, "")}`, at = openAgent(w.root, nameIn(a)).path;
      if (!a.bytes.length) throw new Mistake("That file is empty"); if (path.length > 200) throw new Mistake("That name is too long");
      // It answers for a path that leads outside before anything is written.
      folderAt(at).read(path); mkdirSync(dirname(join(at, path)), { recursive: true }); folderAt(at).read(path); writeFileSync(join(at, path), a.bytes);
      return { path, bytes: a.bytes.length };
    },
  },

  // ---- the guide
  { at: `GET ${A}/plan`, apart: "look", run: (a, w) => planOf(w.books.stand(nameIn(a)).agent.sheet.blueprint, w) },
  {
    at: `POST ${A}/plan`, apart: "look", run(a, w) {
      const from = a.from(), b = w.books.stand(nameIn(a)).agent.sheet.blueprint;
      w.books.patch(nameIn(a), lay(planOf(b, w), w.shelf, { base: b, without: list(a.body.without, "What to leave out"), by: "person", bases: basesIn(w.root).map((x) => x.name), zone, now: now() }), from, "guide");
      return guided(a, w, levelOf(a.body.level), []);
    },
  },
  { at: `GET ${A}/guide`, apart: "look", run: (a, w) => where(stand(a, w).seen, w.shelf, { ...levelOf(a.q.get("level")), ...(a.q.get("step") ? { step: a.q.get("step") as StepId } : {}) }) },
  { at: `POST ${A}/guide`, apart: "look", run: settled },
  { at: `GET ${A}/added`, apart: "look", run: (a, w) => added(w.books.stand(nameIn(a)).agent.sheet.blueprint) },
  {
    at: `PATCH ${A}/added`, apart: "look", run(a, w) {
      const from = a.from(), b = w.books.stand(nameIn(a)).agent.sheet.blueprint, out = list(a.body.leaveOut, "What to leave out"), kept = list(a.body.keep, "What to keep"), known = added(b, { all: true }).map((x) => x.at);
      for (const id of [...out, ...kept]) if (!known.includes(id)) throw new Mistake(`"${id}" is not on the list${known.length ? `; nearest: ${nearest(id, known, 3, 0).join(", ")}` : ""}`);
      const less = out.length ? without(b, out, w.shelf) : undefined, patch = less ? (between(b, less.blueprint) as Record<string, unknown>) : {}, marks = kept.length ? (keep(b, kept, now()).guide as object) : {};
      w.books.patch(nameIn(a), { ...patch, guide: { ...(patch.guide as object | undefined), ...marks } }, from, "guide");
      return { agent: full(a, w), also: out.length ? leaveOut(b, out).also : [] };
    },
  },
  { at: `POST ${A}/suggest`, apart: "look", may: "try", run: (a, w) => suggest(w.books.stand(nameIn(a)).agent.sheet.blueprint, a.body.step as StepId, w) },

  // ---- what it may do
  { at: `GET ${A}/access/:platform`, apart: "look", run(a, w) { const b = w.books.stand(nameIn(a)).agent.sheet.blueprint, record = a.q.get("record"), q = a.q.get("q"); if (!b.platforms.some((p) => (p.alias ?? p.id) === a.at.platform)) throw nowhere(`${nameIn(a)} does not use ${a.at.platform}`); return record || q ? accessCalls(b, w.shelf, a.at.platform!, { ...(record ? { record } : {}), ...(q ? { q } : {}), limit: 400 }) : accessTree(b, w.shelf, a.at.platform!); } },
  {
    at: `POST ${A}/tool`, apart: "look", may: "try", run(a, w) {
      const b = w.books.stand(nameIn(a)).agent.sheet.blueprint, id = text(a.body.call, "which call"), op = w.shelf.get(id); if (!op) throw nowhere(`There is no call "${id}"`, w.shelf.near(id).slice(0, 3).map((x) => `patchbay show ${x}`));
      const tool = toolFor(op, w.shelf, { taken: b.tools.map((t) => t.name), zone, ...counts(b, op, w) }), p = op.id.split(".")[0]!;
      try { return settleTool(tool, b.platforms.find((x) => x.id === p) ?? { id: p, as: "service", auth: "" } as never, w.shelf); } catch { return tool; }
    },
  },

  // ---- trying it
  { at: `GET ${A}/tries`, apart: "look", run: (a, w) => w.tries.list(nameIn(a), { ...(a.q.get("kind") ? { kind: a.q.get("kind")! } : {}), ...(Number(a.q.get("limit")) > 0 ? { limit: Number(a.q.get("limit")) } : {}) }) },
  { at: `GET ${A}/tries/:id`, run: (a, w) => w.tries.get(nameIn(a), a.at.id!) },
  { at: `DELETE ${A}/tries/:id`, run(a, w) { w.tries.remove(nameIn(a), a.at.id!); return {}; } },
  { at: `POST ${A}/tries/:id/stop`, may: "try", async run(a, w) { const t = w.tries.get(nameIn(a), a.at.id!); await w.tries.say(nameIn(a), { conversation: t.conversation, stop: true }); return {}; } },
  { at: `GET ${A}/tries/:id/test`, run: (a, w): Test => w.tries.testOf(nameIn(a), a.at.id!, a.q.get("name") ?? undefined) },
  { at: `POST ${A}/say`, may: "try", async run(a, w) { const r = await w.tries.say(nameIn(a), { ...sayOf(a.body), ...onOf(a), whose: a.who.id }); return { conversation: r.conversation, run: r.run }; } },
  { at: `POST ${A}/start`, may: "try", async run(a, w) { const n = String(a.body.start ?? 0); const r = await w.tries.start(nameIn(a), n, { ...(a.body.event === undefined ? {} : { event: a.body.event }), ...onOf(a), whose: a.who.id }); return "says" in r ? r : { conversation: r.conversation, run: r.run }; } },
  { at: `POST ${A}/test`, apart: ({ body }) => (body.model || (body.on && body.on !== "practice") ? undefined : "work"), may: "try", async run(a, w) {
    const { on } = onOf(a);
    if (on && on !== "practice") { const h = await w.tries.hold(nameIn(a), on, { ...(a.body.writes === true ? { writes: true } : {}), signal: w.signal }); w.books.told(nameIn(a)); return h; }
    const r = await w.tries.test(nameIn(a), { tests: list(a.body.tests, "Which tests"), ...(a.body.model ? { model: true } : {}), signal: w.signal }); w.books.told(nameIn(a)); return { tested: r.tested, by: r.by }; } },
  { at: `POST ${A}/try`, may: "try", run: (a, w) => w.tries.one(nameIn(a), text(a.body.call, "which call"), a.body.with ?? {}) },
  // ---- on a real account
  { at: `GET ${A}/proof`, run: (a, w) => w.accounts.proof(nameIn(a), w.tries.practised(nameIn(a))) },
  { at: `GET ${A}/made`, run: (a, w): Made[] => { openAgent(w.root, nameIn(a)); return w.accounts.made(nameIn(a)).map(({ take: _, agent: __, call: ___, cannot: ____, ...m }) => m); } },
  { at: `POST ${A}/made/clear`, may: "owner", run: (a, w) => w.tries.takeOut(nameIn(a), list(a.body.ids, "Which of what it made") ?? []) },

  // ---- its path
  { at: `GET ${A}/path`, apart: (a, w) => (w.tries.holds(nameIn(a)) ? undefined : "look"), run(a, w) { const { b, p, known } = pathOf(w, nameIn(a), a.q.get("version")); return { path: p, known, taken: taken(p, runsOf(w, nameIn(a)), b.tests) }; } },
  {
    // A try as it went. A test as it last went on this version, or as it is written to go where it was not run yet.
    at: `GET ${A}/path/play`, apart: (a, w) => (w.tries.holds(nameIn(a)) ? undefined : "look"), run(a, w) {
      const name = nameIn(a), { b, p } = pathOf(w, name), id = a.q.get("try"), test = a.q.get("test");
      const t = id ? undefined : b.tests.find((x) => x.name === test); if (!id && !t) throw nowhere(`There is no test "${test ?? ""}"`);
      const row = id ? { id } : w.tries.list(name, { kind: "test" }).find((x) => x.says === t!.name && x.revision === b_(w, name)), run = row && w.tries.get(name, row.id).runs[0];
      if (run) return play(p, run); if (t) return planned(p, t); throw new Mistake("Nothing was done in that try");
    },
  },
  {
    at: `POST ${A}/path/try`, apart: ({ body }) => (body.whatIf || body.test ? "work" : undefined), may: "try", async run(a, w) {
      const name = nameIn(a), b = a.body, tests = w.books.stand(name).agent.sheet.blueprint.tests;
      if (b.whatIf) { const t = tests.find((x) => x.name === b.test) ?? tests[0]; if (!t) throw new Mistake("It has no test to change. Make one first."); const r = await w.tries.once(name, whatIf(w.books.stand(name).agent.sheet.blueprint, t, b.whatIf, pathOf(w, name).known)); return { run: r.id }; }
      if (b.test) { await w.tries.test(name, { tests: [String(b.test)], signal: w.signal }); return { run: w.tries.list(name, { kind: "test" }).find((x) => x.says === b.test)?.id ?? "" }; }
      if (b.event !== undefined) { const starts = w.books.stand(name).agent.sheet.blueprint.starts, r = await w.tries.start(name, Math.max(0, starts.findIndex((s) => s.on !== "message" && s.on !== "agent")), { event: b.event, whose: a.who.id }); return "says" in r ? r : { run: r.run }; }
      return { run: (await w.tries.say(name, { text: text(b.say, "something to it"), whose: a.who.id })).run };
    },
  },

  // ---- versions
  { at: `GET ${A}/versions`, apart: "look", run: (a, w): Version[] => versions(w, nameIn(a)).map(({ value: _, ...v }) => v) },
  { at: `GET ${A}/versions/:revision`, apart: "look", run(a, w): VersionFull { const all = versions(w, nameIn(a)), it = all.find((v) => v.revision === a.at.revision); if (!it) throw nowhere("That version is not kept here any more"); const { value, ...v } = it; return { ...v, blueprint: value, back: { says: inWords(all[0]!.value, value), patch: between(all[0]!.value, value) } }; } },
  { at: `POST ${A}/versions/:revision/back`, apart: "look", run: (a, w) => backTo(a, w, a.at.revision!, a.from()) },
  { at: `POST ${A}/undo`, apart: "look", run(a, w) { const from = a.from(), last = kept(w, nameIn(a))[1]; if (!last) throw new Mistake("There is no change to take back"); return backTo(a, w, last.revision, from); } },

  // ---- the coding agent
  { at: `POST ${A}/work`, async run(a, w) { openAgent(w.root, nameIn(a)); return { run: await w.work.start(nameIn(a), text(a.body.say, "what to do"), a.body.worker) }; } },
  { at: `POST ${A}/stop`, run(a, w) { w.work.stop(nameIn(a)); return {}; } },
];

/** From search alone: calls near the job that it has no tool for yet, and what the check would put right. */
function suggest(b: Blueprint, step: StepId, w: World): Suggestion[] {
  const out: Suggestion[] = [], stop = w.books.stand(b.name).problems.filter((p) => p.step === step && p.fixes?.length);
  for (const p of stop.slice(0, 4)) for (const f of p.fixes!.slice(0, 1)) out.push({ id: `fix:${p.at}:${out.length}`, step, label: f.label, why: p.says, patch: f.patch });
  const p = planOf(b, w), have = new Set(b.tools.flatMap((t) => t.steps.flatMap((s) => ("call" in s ? [s.call] : []))));
  if (step === "platforms") for (const x of p.platforms) if (!x.missing && !b.platforms.some((y) => y.id === x.platform)) out.push({ id: x.id, step, label: x.name, why: x.why, patch: { platforms: { [x.platform]: { id: x.platform, as: "service", auth: w.shelf.platform(x.platform)?.auth[0]?.kind ?? "key" } } } });
  if (step === "actions") {
    const mine = b.platforms.map((x) => x.id), put = (id: string, why: string) => { const op = w.shelf.get(id); if (!op || have.has(id) || !mine.includes(op.id.split(".")[0]!)) return; have.add(id); const t = toolFor(op, w.shelf, { taken: b.tools.map((x) => x.name), zone, ...counts(b, op, w) }); out.push({ id: `actions.${id}`, step, label: op.title, why, patch: { tools: { [t.name]: t } }, effect: op.effect, calls: [id] }); };
    for (const x of p.actions) put(x.call, x.why);
    if (mine.length) for (const h of w.shelf.find(b.job || b.title, { platforms: mine, limit: 12 })) if (out.length < 8) put(h.id, `Close to what it is for, in ${w.shelf.platform(h.platform)?.name ?? h.platform}`);
  }
  return out.slice(0, 8);
}
