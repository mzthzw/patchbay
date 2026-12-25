// Runs the steps of a tool or of a flow. What reads runs as it comes. At the first write it stops doing and works out the rest,
// so that one yes can cover everything that would be written, shown with its values. After the yes the same steps run again,
// those already done are not done twice, and a write that turns out different from what was shown is asked about anew.
import { createHash } from "node:crypto";
import type { Step, Tool } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import { isObject } from "./calls.ts";
import { clockOf, find, look, make, onOf, platformName, priced, Stopped, whatOf, zoneOf, type Asking, type Looked, type Scene, type Want } from "./doing.ts";
import { cutTo } from "./kit.ts";
import { repeatOf } from "./repeat.ts";
import { heardOf } from "./telling.ts";
import { evaluate, fill, gap, gaps, isLater, Later, truthy, ValueError, waits, type Scope } from "./values.ts";
import { TWO } from "./yeses.ts";
import { NotYet } from "../flows/uses.ts";
import { quietEnd, quietOf } from "./quiet.ts";

/** What is remembered of one run of the steps. Kept between a question and its answer, and after each write. */
export interface Kept { done: Record<string, { got: unknown; read?: true }>; /** Writes that were begun, so one that was cut short is known. */ begun: Record<string, /** When. */ number>; /** Steps that came to nothing and were gone on without, and why. */ lost?: Record<string, string> }
export const nothingYet = (): Kept => ({ done: {}, begun: {} });

/** One write that waits for a yes. `open`: it hangs on an answer that is not there yet, so its values cannot be shown. */
export interface Planned { at: string; step: string; turn?: number; call: string; title: string; platform: string; record: string; effect: Effect; given: Record<string, unknown>; was?: Record<string, unknown>; asks: Asking[]; about: string; open?: true; /** Amounts sent in pence, by their path, as people write them. */ coins?: Record<string, string> }
export interface Yeses { writes: Planned[]; by: { rule: string; by: { id: string; name: string; email?: string; groups?: string[] }; at: string }[] }

export interface Steps {
  steps: Step[]; scope: Scope; tool?: Tool | undefined;
  /** Makes the key of every write. The same for a second try at the same work. */
  key: string;
  kept: Kept;
  /** Where it stands in the blueprint: "tools.chase.steps". */
  place: string;
  in?: string | undefined;
  save?(): Promise<void>;
  /** The agent thought of this call by itself. */
  found?: boolean;
}
export type Ran = { stop?: string; steps: Record<string, unknown>; /** Steps gone on without, and why. */ failed: Record<string, unknown>; notes: string[] };

/** A write came up that no yes covers. The rest has to be worked out again and asked about. */
class Again extends Error {}

/** Until everything is done or somebody has to say yes. */
export async function runSteps(scene: Scene, s: Steps, yes?: Yeses): Promise<Ran | { ask: Planned[] }> {
  for (let i = 0; i < 6; i++) {
    const plan = new Going(scene, s, true, yes), ran = await plan.all();
    if (!plan.writes.length) return ran;
    if (plan.writes.some((w) => w.asks.length && !covered(w, yes))) return { ask: plan.writes };
    hushed(scene, plan.writes);
    try { return await new Going(scene, s, false, yes).all(); } catch (e) { if (!(e instanceof Again)) throw e; }
  }
  throw new Stopped("failed", "What would be written kept changing while it was being done, so it was left.");
}

/** Where what would be written now is not what was shown, in a line. */
export function changedIn(was: Planned[], now: Planned[]): string {
  for (const n of now) {
    const w = was.find((x) => x.at === n.at && x.call === n.call);
    if (!w) return `"${n.about}" is new`;
    if (w.open || fits(w.given, n.given)) continue;
    const at = [...new Set([...Object.keys(w.given), ...Object.keys(n.given)])].find((k) => !fits(w.given[k], n.given[k]))!, say = (v: unknown) => (v === undefined ? "nothing" : cutTo(typeof v === "string" ? v : JSON.stringify(v), 80));
    return `in "${n.about}", ${at} was ${say(w.given[at])} and is now ${say(n.given[at])}`;
  }
  const gone = was.find((w) => !w.open && !now.some((n) => n.at === w.at));
  return gone ? `"${gone.about}" is no longer there` : "";
}
/** What it sends by itself waits for the end of the quiet hours, and everything else the same tool or step would write with it. */
function hushed(scene: Scene, writes: Planned[]) {
  if (!scene.itself || scene.told || !writes.some((x) => x.effect === "send")) return;
  const rows = quietOf(scene.w.blueprint), own = zoneOf(scene.w), zone = rows.find((q) => q.zone)?.zone ?? own, until = quietEnd(rows, own, clockOf(scene.w).now());
  if (until === "never") throw new Stopped("rule", "It was not sent: the quiet hours of this agent have no end. Whoever looks after it can change them.");
  if (until) throw new NotYet(`Waits until ${new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(until)}, when the quiet hours end`, until);
}

/** Whether what was shown is what would be written now. A part that was still to come may be anything. */
export function fits(shown: unknown, now: unknown): boolean {
  if (typeof shown === "string" && /⟦[^⟧]*⟧/.test(shown)) return /^⟦[^⟧]*⟧$/.test(shown) || (typeof now === "string" && new RegExp(`^${shown.split(/⟦[^⟧]*⟧/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*")}$`).test(now));
  if (Array.isArray(shown)) return Array.isArray(now) && now.length === shown.length && shown.every((x, i) => fits(x, now[i]));
  if (isObject(shown)) return isObject(now) && Object.keys(now).every((k) => Object.hasOwn(shown, k)) && Object.entries(shown).every(([k, v]) => fits(v, now[k]) || (now[k] === undefined && waits(v)));
  return Object.is(shown, now);
}
const plainly = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));
// A rule's asking takes the place of the agent's own, so a yes to the first is a yes to the second.
const covered = (w: Planned, yes?: Yeses): boolean => {
  const was = yes?.writes.find((x) => x.at === w.at && x.call === w.call && !x.open);
  return !!was && fits(was.given, plainly(w.given)) && w.asks.every((a) => was.asks.some((b) => b.rule === a.rule) || (a.rule !== TWO && a.rule.startsWith("setting:") && was.asks.length > 0));
};

class Going {
  writes: Planned[] = []; notes: string[] = [];
  scene: Scene; s: Steps; planning: boolean; yes: Yeses | undefined;
  constructor(scene: Scene, s: Steps, planning: boolean, yes?: Yeses) { this.scene = scene; this.s = s; this.planning = planning; this.yes = yes; }

  async all(): Promise<Ran> {
    const steps: Record<string, unknown> = { ...(this.s.scope.steps as object | undefined) };
    const failed: Record<string, unknown> = { ...(this.s.scope.failed as object | undefined) }, stop = await this.go(this.s.steps, { ...this.s.scope, steps, failed }, steps, "", this.s.place, undefined, "");
    return { ...(stop !== undefined ? { stop } : {}), steps, failed, notes: this.notes };
  }

  /** `after`: the steps that follow, as text, to know which answers are still wanted. */
  async go(list: Step[], scope: Scope, into: Record<string, unknown>, path: string, place: string, turn: number | undefined, after: string): Promise<string | undefined> {
    for (const [i, step] of list.entries()) {
      const at = path + step.id, here = place && `${place}.${step.id}`, rest = JSON.stringify(list.slice(i + 1)) + after;
      if (step.when !== undefined && !("stop" in step)) {
        const v = evaluate(step.when, scope);
        if (isLater(v)) { this.maybe(step, scope, at, here, turn); into[step.id] = new Later(step.id); continue; }
        if (!truthy(v)) { const why = gap(step.when, scope); if (why) this.notes.push(`"${step.id}" was passed over, because ${why}. Say so.`); if (!this.planning) this.scene.rec.step({ kind: "call", state: "passed over", step: here, says: `Passed over: ${step.when} does not hold`, ...(this.s.in ? { in: this.s.in } : {}), ...(turn !== undefined ? { turn } : {}) }); continue; }
      }
      if ("stop" in step) {
        const v = evaluate(step.when, scope);
        // Worked out again when it is known; the yes then covers only what is really written.
        if (isLater(v)) continue;
        if (truthy(v)) return String(fill(step.stop, scope) ?? "");
        // What it was to stop at may well be so. Going on would take what is missing for an answer.
        const why = gap(step.when, scope); if (why) return `It went no further, because it cannot be told whether to stop here: ${why}. Tell the person that.`;
      } else if ("each" in step) {
        const v = evaluate(step.each, scope);
        if (isLater(v)) { this.maybe(step, scope, at, here, turn); into[step.id] = new Later(step.id); continue; }
        const why = gap(step.each, scope, true); if (why) this.notes.push(`"${step.id}": ${why}. Say so.`);
        const all = Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v], some = all.slice(0, step.most);
        if (all.length > some.length) this.notes.push(`${step.id}: only the first ${some.length} of ${all.length} were taken, which is the most for one go. Say so.`);
        const out: Record<string, unknown>[] = into[step.id] = [];
        for (const [n, item] of some.entries()) {
          const inner: Record<string, unknown> = { ...(scope.steps as object) }, own: Record<string, unknown> = {}, failed: Record<string, unknown> = {};
          const stop = await this.go(step.do, { ...scope, steps: inner, item, failed: new Proxy(failed, { get: (t, k: string) => t[k] ?? (scope.failed as Record<string, unknown>)[k], has: (t, k) => k in t || k in (scope.failed as object), getOwnPropertyDescriptor: (t, k) => Reflect.getOwnPropertyDescriptor(t, k) ?? Reflect.getOwnPropertyDescriptor(scope.failed as object, k) }) }, new Proxy(own, { set: (t, k: string, x) => { t[k] = x; inner[k] = x; return true; } }), `${at}[${n}].`, `${here}.do`, n, rest);
          out.push({ item, ...own, ...(Object.keys(failed).length ? { failed } : {}), ...(stop !== undefined ? { stop } : {}) });
        }
      } else if ("code" in step) into[step.id] = await this.code(step, scope, at);
      else {
        let lost = this.s.kept.lost?.[at];
        if (lost === undefined) try { into[step.id] = await this.call(step, scope, at, here, turn, rest); } catch (e) {
          // Only what the platform itself did not do. A rule, a limit, a no and a sign-in that is wanted still end it.
          if (step.failed !== "go on" || !(e instanceof Stopped) || e.status === undefined || e.kind === "sign in") throw e;
          (this.s.kept.lost ??= {})[at] = lost = e.message;
        }
        const failed = scope.failed as Record<string, unknown>;
        if (lost !== undefined) { failed[step.id] = lost; this.notes.push(`"${step.id}" did not work, and the rest went on without it: ${lost} Say that this part is missing.`); continue; }
        if (step.failed && isLater(into[step.id])) failed[step.id] = new Later(`failed.${step.id}`);
      }
      (scope.steps as Record<string, unknown>)[step.id] = into[step.id];
    }
    return undefined;
  }

  async code(step: Extract<Step, { code: string }>, scope: Scope, at: string): Promise<unknown> {
    const had = this.s.kept.done[at];
    if (had) return had.got;
    const { input, steps, person, today, item, setting, failed } = scope, now = scope.now ?? new Date(clockOf(this.scene.w).now()).toISOString();
    if (waits(steps)) return new Later(step.id);
    const run = await this.scene.w.code?.(step.code);
    if (!run) throw new Stopped("failed", `${step.code} is not there.`);
    let got: unknown;
    try { got = await run(structuredClone({ input, steps, failed: { ...(failed as object | undefined) }, person, today, now, item, setting })); } catch (e) { throw new Stopped("failed", `${step.code} could not work it out: ${(e as Error).message}`); }
    if (!this.writes.length) this.s.kept.done[at] = { got, read: true };
    return got;
  }

  async call(...of: Parameters<Going["called"]>): Promise<unknown> {
    try { return await this.called(...of); } catch (e) {
      const hit = e instanceof Stopped ? find(this.scene.w, of[0].call) : undefined;
      if (hit) await heardOf(this.scene, e as Stopped, hit.op.title, hit.use.id, platformName(this.scene.w, hit.use));
      throw e;
    }
  }
  async called(step: Extract<Step, { call: string }>, scope: Scope, at: string, place: string, turn: number | undefined, rest: string): Promise<unknown> {
    const { scene, s } = this, had = s.kept.done[at];
    if (had) return had.got;
    const hit = find(scene.w, step.call);
    if (!hit) throw new Stopped("failed", `"${step.call}" is not a call this agent knows.`);
    const { op, use } = hit, read = op.effect === "read";
    let given: Record<string, unknown>;
    try { given = (fill(step.with ?? {}, scope) ?? {}) as Record<string, unknown>; } catch (e) { if (e instanceof ValueError) throw new Stopped("wrong", `"${op.title}" was not sent: ${e.message}.`); throw e; }
    // Left out, a due date is today's and a filter lets everything through.
    const not = gaps(step.with ?? {}, scope); if (not.length) throw new Stopped("wrong", `"${op.title}" was not sent: ${not.join("; ")}.`);
    const want: Want = { op, use, given, tool: s.tool, ...(s.found ? { found: true } : {}), scope, key: keyOf(`${s.key}/${at}`), step: place || undefined, turn, in: s.in, pages: step.pages, set: step.with, yes: this.yes?.by };
    if (this.planning && this.writes.length && read) {
      // A read that follows a write is made again when the write is done. Now it is made only if a later write hangs on it.
      if (waits(given) || !new RegExp(`steps\\.${step.id.replace(/[^\w-]/g, "")}\\b`).test(rest)) return new Later(step.id);
      const looked = await look(scene, want);
      return looked.asks.length ? new Later(step.id) : make(scene, looked);
    }
    const looked = await look(scene, want);
    if (this.planning && (!read || looked.asks.length)) { this.writes.push(this.planned(looked, at, place, turn)); return new Later(step.id); }
    if (looked.asks.length && !covered(this.planned(looked, at, place, turn), this.yes)) throw new Again();
    if (!read) {
      const was = s.kept.begun[at], again = repeatOf(op, scene.w.calls.facts(use.id)), now = clockOf(scene.w).now();
      // Sent before, and cut short: again only while the service still knows it for the same.
      if (was !== undefined && !(again && now - was < again.lasts * 60_000)) throw new Stopped("not known", `It is not known whether "${op.title}" was done: this was cut short while it was being sent. Do not do it again: look first whether it is there.`);
      s.kept.begun[at] = was ?? now;
      await s.save?.();
    }
    let got: unknown;
    try { got = await make(scene, looked); } catch (e) { if (!read && e instanceof Stopped && e.kind !== "not known") delete s.kept.begun[at]; throw e; }
    if (looked.say.length) this.notes.push(...looked.say);
    s.kept.done[at] = { got, ...(read ? { read: true as const } : {}) };
    if (!read) await s.save?.();
    return got;
  }

  planned(l: Looked, at: string, step: string, turn?: number): Planned {
    const { op, use } = l.want, was = op.effect === "change" ? before(this.scene, l) : undefined;
    return { at, step, ...(turn !== undefined ? { turn } : {}), ...onOf(op, use), title: this.titleOf(op.title), given: plainly(l.given), ...(was ? { was } : {}), asks: l.asks, ...priced(this.scene, l, whatOf(op, l.given, was ?? {})) };
  }

  /** A tool that makes one write is known by its own name, which says more than the vendor's: "Send the reminder". */
  titleOf(call: string): string {
    const t = this.s.tool, writes = (all: Step[]): number => all.reduce((n, s) => n + ("each" in s ? writes(s.do) * 2 : "call" in s && find(this.scene.w, s.call)?.op.effect !== "read" ? 1 : 0), 0);
    return t && writes(t.steps) === 1 ? named(t.name) : call;
  }

  /** Writes that may follow, depending on an answer that is not there yet. */
  maybe(step: Step, scope: Scope, at: string, place: string, turn?: number) {
    if ("each" in step) { for (const x of step.do) this.maybe(x, scope, `${at}[].${x.id}`, `${place}.do.${x.id}`, turn); return; }
    if (!("call" in step)) return;
    const hit = find(this.scene.w, step.call);
    if (hit && hit.op.effect !== "read") this.writes.push({ at, step: place, ...onOf(hit.op, hit.use), title: hit.op.title, given: {}, asks: [], about: hit.op.title, open: true });
  }
}

/** How the fields that would change stand now, as far as they were read. */
function before(scene: Scene, l: Looked): Record<string, unknown> | undefined {
  const { op } = l.want, ids = op.params.filter((p) => p.in === "path").map((p) => String(l.given[p.name] ?? "")).filter(Boolean);
  if (!ids.length) return undefined;
  const walk = (v: unknown, deep = 4): Record<string, unknown> | undefined => {
    if (Array.isArray(v)) { for (const x of v) { const got = walk(x, deep); if (got) return got; } return undefined; }
    if (!isObject(v) || !deep) return undefined;
    if (Object.values(v).some((x) => typeof x !== "object" && ids.includes(String(x)))) return v;
    for (const x of Object.values(v)) { const got = walk(x, deep - 1); if (got) return got; }
    return undefined;
  };
  for (const x of [...scene.before].reverse()) if (scene.w.calls.get(x.call)?.record === op.record) { const got = walk(x.got); if (got) return Object.fromEntries(Object.keys(l.given).filter((k) => Object.hasOwn(got, k)).map((k) => [k, plainly(got[k])])); }
  return undefined;
}

/** A key a platform will take as one: the shape of a UUID, the same for the same words. */
export function keyOf(words: string): string {
  const h = createHash("sha256").update(words).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
/** Reads that are too old to rest a write on are made again. */
export function freshen(kept: Kept): void { for (const [k, v] of Object.entries(kept.done)) if (v.read) delete kept.done[k]; }
const named = (n: string) => { const s = n.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim(); return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase(); };
