// Trying an agent on a real account while it is made. A platform nobody is signed in to stays on practice, so one real
// account can be tried beside three that are not. Every change in a live account is asked first, whatever the agent's own
// settings say. What comes back is held against the vendor's description, and the difference is kept without its values.
import type { Operation, Shape } from "../catalogue/types.ts";
import { approver, reader } from "./doing.ts";
import type { Lesson } from "./facts.ts";
import { hider } from "./hide.ts";
import { nameOf, type Logins } from "./logins.ts";
import type { ModelPort } from "./model.ts";
import type { RuleKeeper, Store } from "./ports.ts";
import type { On } from "./run.ts";
import { practiceWorld, type How, type Made } from "./trial.ts";
import { evaluate } from "./values.ts";
import type { Reply, Transport, Wire } from "./wire.ts";
import { realClock, type World } from "./world.ts";

export type To = Exclude<On, "practice">;
export interface Real {
  /** By the platform's name in the blueprint. What is not here is on practice. */
  on: ReadonlyMap<string, To>;
  logins(to: To): Logins;
  line(platform: string): Transport;
  /** Where what has been used of a limit is kept. Money that moved in a real account has moved, whichever conversation moved it. */
  counts?: Store;
  /** An answer of a real address. */
  heard?(to: To, op: Operation, wire: Wire, reply: Reply): void;
}

/** What counts towards a limit: of a rule book, of the guards, and the money of a day. */
const COUNTED = /^(rules\/limit|limit|spent)\//;
/** The one person who can sign in on this machine. */
export const OWNER = "owner";
export async function realWorld(made: Made, given: Parameters<typeof practiceWorld>[1], model: ModelPort, how: How, real: Real) {
  const { given: _, weather: __, ...who } = given, world = await practiceWorld(made, { ...who, today: new Date().toISOString().slice(0, 10) }, model, how), seen = new Map<World, World>();
  const live = [...real.on.values()].includes("live"), all = (["sandbox", "live"] as const).map((to) => real.logins(to));
  const over = async (w: World): Promise<World> => {
    if (seen.has(w)) return w;
    seen.set(w, w);
    const practice = { logins: w.logins, line: w.line.bind(w) }, team = w.team, to = (name: string) => real.on.get(name);
    // Only the person at this machine is signed in. Somebody a test plays has no account, and gets no other person's.
    const of = (x: Parameters<Logins["get"]>[1]) => typeof x === "object" ? { person: x.person === world.me.id ? OWNER : "" } : x;
    w.on = live ? "live" : "sandbox"; w.clock = realClock;
    w.logins = {
      get: (use, x) => { const t = to(nameOf(use)); return t ? real.logins(t).get(use, of(x)) : practice.logins.get(use, x); },
      renew: async (use, x, old) => { const t = to(nameOf(use)); return t ? real.logins(t).renew?.(use, of(x), old) : practice.logins.renew?.(use, x, old); },
      link: async (use, p) => { const t = to(nameOf(use)); return t ? real.logins(t).link?.(use, p) : practice.logins.link?.(use, p); },
      *secrets() { yield* practice.logins.secrets(); for (const l of all) yield* l.secrets(); },
    };
    w.line = (name) => {
      const t = to(name); if (!t) return practice.line(name);
      const id = w.blueprint.platforms.find((p) => nameOf(p) === name)?.id ?? name, line = real.line(id);
      return { send: async (wire, op, signal) => { const r = await line.send(wire, op, signal); real.heard?.(t, op, wire, r); return r; } };
    };
    const secrets = { [Symbol.iterator]: () => w.logins.secrets()[Symbol.iterator]() };
    w.hider = hider({ names: w.blueprint.rules?.hide, secrets });
    if (live) w.rules = asksAlways(w, to);
    if (team) w.team = async (name) => { const t = await team(name); return t && over(t); };
    // A setting that a call finds was found on practice. Here it is what this account has.
    const settings = { ...w.settings };
    for (const [name, x] of Object.entries(w.blueprint.settings ?? {})) if (x.value === undefined && x.call && x.give && w.blueprint.platforms.some((p) => to(nameOf(p)) && x.call!.startsWith(`${nameOf(p)}.`))) {
      delete settings[name];
      try { const all = evaluate(x.give, { result: await reader(w)(x.call, (x.with ?? {}) as Record<string, unknown>, world.me), setting: {} }), v = Array.isArray(all) ? all[0] : all; if (v === undefined) throw new Error("nothing was found"); settings[name] = v; }
      catch (e) { world.notes.push(`The setting "${name}" could not be filled in from the account: ${(e as Error).message}`); }
    }
    w.settings = settings;
    return w;
  };
  if (real.counts) {
    // Everything that was opened on practice holds this one store, the rule books among them, so it changes where it stands.
    const own = { ...world.store }, of = (key: string) => (COUNTED.test(key) ? real.counts! : own);
    Object.assign(world.store, { get: (k) => of(k).get(k), set: (k, v, o) => of(k).set(k, v, o), delete: (k) => of(k).delete(k), list: (p) => of(p).list(p) } satisfies Store);
  }
  // The agent takes what hides things when it is opened, so it is opened again on the world as it now is.
  await over(world.agent.w);
  const agent = new (world.agent.constructor as new (w: World) => typeof world.agent)(world.agent.w);
  return { ...world, agent };
}

/** On a live account every change waits for a yes of its own. */
function asksAlways(w: World, to: (platform: string) => On | undefined): RuleKeeper {
  const base = w.rules, who = approver(w.blueprint);
  return new Proxy((base ?? {}) as RuleKeeper, {
    get(t, k) {
      if (k === "judge") return async (m: Parameters<RuleKeeper["judge"]>[0]) => {
        const v = base ? await base.judge(m) : { go: "yes" as const, rulings: [] };
        const on = m.on as Partial<{ effect: string; platform: string }>;
        if (v.go === "stop" || v.go === "ask" || !on.effect || on.effect === "read" || !on.platform || to(on.platform) !== "live") return v;
        return { ...v, go: "ask" as const, free: false, ask: [{ rule: "real", says: `This is the real account of ${w.calls.platform(w.blueprint.platforms.find((p) => nameOf(p) === on.platform)?.id ?? "")?.name ?? on.platform}, so every change is asked first.`, who }] };
      };
      if (k === "done" && !base) return async () => {};
      const v = Reflect.get(t, k) as unknown; return typeof v === "function" ? v.bind(t) : v;
    },
  });
}

// ---- what a real answer teaches
const kind = (v: unknown) => (v === null || v === undefined ? undefined : Array.isArray(v) ? "array" : typeof v === "number" ? (Number.isInteger(v) ? "integer" : "number") : typeof v);
/** A name of a field, and not a value somebody used as one: an id, an address, a customer. */
const named = (s: string) => /^[A-Za-z_@$][\w.$@-]{0,60}$/.test(s) && !/\d{4}|@.+\./.test(s);
/** How an answer differs from its description. Names and types only: nothing that stood in it. */
export function differs(op: Operation, got: unknown): Lesson[] {
  const out = new Map<string, Lesson>(), add = (l: Omit<Lesson, "call">) => { if (out.size < 40) out.set(`${l.differs} ${l.where}`, { call: op.id, ...l }); };
  const walk = (s: Shape | undefined, v: unknown, at: string, deep: number) => {
    const is = kind(v); if (!s || !is || deep > 6 || s.type === "any") return;
    const fits = s.type === is || (s.type === "number" && is === "integer");
    if (!fits) { if (at !== "result" && !at.endsWith(".*")) add({ differs: "type", where: at, described: s.type, found: is }); return; }
    if (Array.isArray(v)) { for (const x of v.slice(0, 25)) walk(s.items, x, `${at}.*`, deep + 1); return; }
    if (is !== "object" || !s.fields) return;
    const rec = v as Record<string, unknown>;
    for (const [k, x] of Object.entries(rec)) if (s.fields[k]) walk(s.fields[k], x, `${at}.${k}`, deep + 1); else if (!s.other && !s.more && named(k) && kind(x)) add({ differs: "field added", where: `${at}.${k}`, described: "", found: kind(x)! });
    for (const k of s.required ?? []) if (!(k in rec) && s.fields[k]) add({ differs: "field missing", where: `${at}.${k}`, described: s.fields[k]!.type, found: "" });
  };
  walk(op.result, got, "result", 0);
  return [...out.values()];
}
/** A field its service insists on and the description does not. Only the name of the field and that it is wanted are kept. */
export function refused(op: Operation, says: string): Lesson[] {
  if (!op.body?.fields || !/required|mandatory|must (?:be|have|not be (?:blank|empty|null))|missing/i.test(says)) return [];
  return Object.keys(op.body.fields).filter((f) => !op.body!.required?.includes(f) && new RegExp(`(^|[^\\w])${f.replace(/[^\w]/g, "\\$&")}([^\\w]|$)`, "i").test(says)).slice(0, 4)
    .map((f) => ({ call: op.id, differs: "refused" as const, where: `body.${f}`, described: "not required", found: "required" }));
}
