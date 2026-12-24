// An agent made of several. Who has the work, what each may see of what the others found, how much each may do, and that
// it does not go back and forth without anything new. It calls no model: whoever runs the agents asks it first.
import type { Field } from "../blueprint/types.ts";
import type { Store } from "../runtime/ports.ts";
import { sha } from "./kept.ts";
import type { Team } from "./types.ts";

export interface TeamWork {
  /** Who has it now. */
  holder: string;
  /** What they all see. */
  shared: Record<string, unknown>;
  passes: { from: string; to: string; at: string; why: string; knew: string }[];
  used: Record<string, { calls: number; began: string }>;
}
export type Yes<T> = ({ ok: true } & T) | { ok: false; says: string };
export interface TeamKeeper {
  /** What is kept of one piece of work. */
  work(id: string): Promise<TeamWork>;
  /** pass: the work goes to another. Refused past the limit, and back to one that had it when nothing new was found since. */
  pass(id: string, one: { from: string; to: string; why: string }): Promise<Yes<{ holder: string; shared: Record<string, unknown> }>>;
  /** What a member found. Only what the team shares is kept; `kept back` names the rest. */
  share(id: string, from: string, found: Record<string, unknown>): Promise<{ shared: string[]; "kept back": string[] }>;
  /** Before a member makes a call, or thinks again. Counts it where it is allowed. */
  may(id: string, member: string): Promise<Yes<{ left?: number }>>;
  /** What the lead tells a member: the part it is to do and what is shared, and nothing else of the conversation. */
  brief(id: string, member: string, say: string): Promise<{ say: string; shared: Record<string, unknown>; gives?: Record<string, Field> }>;
  /** Whether what a member gave back is what it was to give. */
  gave(member: string, back: Record<string, unknown>): Yes<{ gives: Record<string, unknown> }>;
  /** side: all at once. One that fails or takes too long is named, and the others still count. */
  side(id: string, say: string | Record<string, string>, run: (member: string, brief: { say: string; shared: Record<string, unknown>; gives?: Record<string, Field> }, signal: AbortSignal) => Promise<Record<string, unknown>>): Promise<{ gave: Record<string, Record<string, unknown>>; missing: { agent: string; says: string }[] }>;
}

/** The books a member works under: the lead's first, which its own add to and never loosen. Give both to openRules. */
export const booksOf = (lead: string[], member: string[]): { books: string[]; lead: string[] } => ({ books: [...lead, ...member.filter((b) => !lead.includes(b))], lead });
export const PASSES = 6;

export function openTeam(team: Team, lead: string, uses: { store: Store; now(): Date }): TeamKeeper {
  const members = new Map(team.members.map((m) => [m.agent, m])), names = [lead, ...members.keys()], most = team.passes ?? PASSES, shares = new Set(team.shares ?? []), key = (id: string) => `flow/team/${lead}/${id}`;
  const fresh = (): TeamWork => ({ holder: lead, shared: {}, passes: [], used: {} });
  const memberOf = (n: string) => { const m = members.get(n); if (!m) throw new Error(`"${n}" is not in the team of ${lead}: ${[...members.keys()].join(", ")}`); return m; };
  async function change<T>(id: string, f: (w: TeamWork) => T): Promise<T> {
    for (let i = 0; i < 100; i++) {
      const had = await uses.store.get(key(id)), w = (had?.value as TeamWork | undefined) ?? fresh(), before = JSON.stringify(w), out = f(w);
      if (JSON.stringify(w) === before || (await uses.store.set(key(id), w, { if: had?.version ?? null }))) return out;
    }
    throw new Error(`the work ${id} is changed faster than it can be written down`);
  }
  const over = (w: TeamWork, name: string): string | undefined => {
    const m = members.get(name)?.most, u = w.used[name];
    if (!m || !u) return undefined;
    if (m.calls !== undefined && u.calls >= m.calls) return `${name} has made its ${m.calls} calls on this`;
    if (m.minutes !== undefined && uses.now().getTime() - Date.parse(u.began) >= m.minutes * 6e4) return `${name} has had its ${m.minutes} minutes on this`;
    return undefined;
  };
  const keeper: TeamKeeper = {
    work: async (id) => ((await uses.store.get(key(id)))?.value as TeamWork | undefined) ?? fresh(),
    pass: (id, { from, to, why }) => change(id, (w): Yes<{ holder: string; shared: Record<string, unknown> }> => {
      const no = (says: string) => ({ ok: false as const, says });
      if (team.how !== "pass") return no("this team does not pass work on: the lead hands out parts");
      if (!names.includes(to)) return no(`there is no "${to}" here; there is ${names.filter((n) => n !== from).join(", ")}`);
      if (from !== w.holder) return no(`${from} does not have it: ${w.holder} does`);
      if (to === from) return no(`${to} has it already`);
      if (w.passes.length >= most) return no(`it has changed hands ${w.passes.length} times, which is as often as it may: finish it, or give it to a person`);
      const stop = over(w, to); if (stop) return no(stop);
      const knew = sha(w.shared), left = w.passes.filter((p) => p.from === to).at(-1);
      if (left && left.knew === knew) return no(`${to} had this and passed it on, and nothing new was found since: finish it, share what is new first, or give it to a person`);
      w.passes.push({ from, to, at: uses.now().toISOString(), why, knew }); w.holder = to;
      return { ok: true, holder: to, shared: w.shared };
    }),
    share: (id, from, found) => change(id, (w) => {
      if (!names.includes(from)) throw new Error(`"${from}" is not in the team of ${lead}`);
      const yes = Object.keys(found).filter((k) => shares.has(k)); for (const k of yes) w.shared[k] = found[k];
      return { shared: yes, "kept back": Object.keys(found).filter((k) => !shares.has(k)) };
    }),
    may: (id, name) => change(id, (w) => {
      if (name === lead) return { ok: true };
      const m = memberOf(name).most; w.used[name] ??= { calls: 0, began: uses.now().toISOString() };
      const stop = over(w, name); if (stop) return { ok: false, says: `${stop}: give back what it has` };
      w.used[name].calls++;
      return { ok: true, ...(m?.calls === undefined ? {} : { left: m.calls - w.used[name].calls }) };
    }),
    async brief(id, name, say) { const m = memberOf(name); return { say, shared: (await keeper.work(id)).shared, ...(m.gives ? { gives: m.gives } : {}) }; },
    gave(name, back) {
      const g = memberOf(name).gives; if (!g) return { ok: true, gives: back };
      const lacks = Object.entries(g).filter(([k, f]) => f.required && (back[k] === undefined || back[k] === null || back[k] === "")).map(([k]) => k);
      return lacks.length ? { ok: false, says: `${name} did not give ${lacks.join(", ")}` } : { ok: true, gives: Object.fromEntries(Object.keys(g).filter((k) => k in back).map((k) => [k, back[k]])) };
    },
    async side(id, say, run) {
      const gave: Record<string, Record<string, unknown>> = {}, missing: { agent: string; says: string }[] = [], parts = [...members.values()].filter((m) => typeof say === "string" || say[m.agent]);
      await Promise.all(parts.map(async (m) => {
        const stop = new AbortController(); let clock: ReturnType<typeof setTimeout> | undefined;
        try {
          const brief = await keeper.brief(id, m.agent, typeof say === "string" ? say : say[m.agent]!);
          const late = new Promise<never>((_, no) => { if (m.most?.minutes) clock = setTimeout(() => { stop.abort(); no(new Error(`it took more than ${m.most!.minutes} minutes`)); }, m.most.minutes * 6e4); });
          const got = keeper.gave(m.agent, await Promise.race([run(m.agent, brief, stop.signal), late]));
          if (got.ok) { gave[m.agent] = got.gives; await keeper.share(id, m.agent, got.gives); } else missing.push({ agent: m.agent, says: got.says });
        } catch (e) { missing.push({ agent: m.agent, says: (e as Error).message }); } finally { clearTimeout(clock); }
      }));
      return { gave, missing };
    },
  };
  return keeper;
}

export interface TeamFinding { level: "stop" | "note"; at: string[]; says: string }
/** `teams`: the teams of all agents here, by the agent that leads. */
export function checkTeam(team: Team, lead: string, teams: Record<string, Team> = {}, agents?: string[]): TeamFinding[] {
  const out: TeamFinding[] = [], add = (level: "stop" | "note", at: string[], says: string) => out.push({ level, at, says }), seen = new Set<string>(), whens = new Map<string, string>();
  if (!["lead", "pass", "side"].includes(team.how)) add("stop", ["how"], "a team works in one of three ways: lead, pass or side");
  if (!team.members?.length) add("stop", ["members"], "it has no members");
  for (const m of team.members ?? []) {
    const at = ["members", m.agent];
    if (m.agent === lead) add("stop", at, `${lead} is the one that leads, and cannot be its own member`);
    if (seen.has(m.agent)) add("stop", at, `${m.agent} is in it twice`); seen.add(m.agent);
    if (agents && !agents.includes(m.agent)) add("stop", at, `there is no agent "${m.agent}"`);
    if (!m.when?.trim()) add("stop", at, "say when work is for it");
    const w = m.when?.trim().toLowerCase(), same = w && whens.get(w); if (same) add("stop", at, `it is for the same work as ${same}, so nothing says which to choose`); if (w) whens.set(w, m.agent);
    if (team.how !== "pass" && !m.gives) add("note", at, "it does not say what it gives back, so the lead gets whatever it writes");
    if (!m.most) add("note", at, "nothing limits how much it may do");
    const path = round(m.agent, [lead]); if (path) add("stop", at, `the teams go round: ${path.join(" leads ")}`);
  }
  if (team.how === "pass" && !team.shares?.length) add("note", ["shares"], "nothing is shared, so whoever takes the work over is told nothing, and it can never go back to one that had it");
  if (team.passes !== undefined && (!Number.isInteger(team.passes) || team.passes < 1)) add("stop", ["passes"], "passes is a whole number, one or more");
  if (team.how === "side" && (team.members?.length ?? 0) < 2) add("note", ["members"], "side by side needs two or more");
  function round(a: string, path: string[]): string[] | undefined { if (a === lead && path.length > 1) return [...path, a]; if (path.includes(a)) return undefined; for (const m of teams[a]?.members ?? []) { const r = round(m.agent, [...path, a]); if (r) return r; } return undefined; }
  return out;
}
