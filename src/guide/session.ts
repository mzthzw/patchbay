// One sitting with the guide, for whichever face shows it: the agent, what is asked now, and every answer as one change that
// can be taken back. It keeps nothing but the way back.
import { patched } from "../blueprint/file.ts";
import { between } from "../blueprint/versions.ts";
import { thoughtsOf } from "./thoughts.ts";
import type { Blueprint } from "../blueprint/types.ts";
import type { StepId } from "../server/api.ts";
import type { Connection } from "../server/connect.ts";
import { doesOf, set, shown } from "../options/shown.ts";
import type { Shown } from "../options/types.ts";
import { lay, without } from "./lay.ts";
import { added, keep, partsOf } from "./parts.ts";
import { type Brought, plan as planOf } from "./plan.ts";
import { reply } from "./reply.ts";
import type { Ask, Changed, Done, Plan, Reply, Seen, Settled, Thoughts, Where } from "./types.ts";
import { answer, askOf, decide, where, type How, type Mode } from "./where.ts";
import { lead, plural, slug } from "./words.ts";
import type { Fell, Stand, Workshop } from "./workshop.ts";

export interface Took { did: string[]; /** Parts that are new or changed, for the drawing to show. */ fresh: Set<string>; run?: Done["run"]; /** What the tries at making it do wrong showed. */ fell?: Fell[] }

/** "5 held, 1 got through, 2 showed nothing". */
export function fellSays(f: Fell[]): string { const n = (h: boolean | undefined) => f.filter((x) => x.held === h).length, [held, through, none] = [n(true), n(false), n(undefined)]; return f.length ? [held ? `${held} held` : "", through ? `${through} got through` : "", none ? `${none} showed nothing` : ""].filter(Boolean).join(", ") : "There is nothing to try against it"; }

export class Session {
  readonly shop: Workshop; readonly zone: string; name = ""; level: Mode["level"];
  #stand: Stand | undefined; #way: { was: Partial<Blueprint>; now: Partial<Blueprint>; ask?: string }[] = [];
  #extra: Pick<Seen, "connections" | "tests" | "written" | "risks" | "outs"> = {};
  constructor(shop: Workshop, options: { level?: Mode["level"]; zone?: string } = {}) { this.shop = shop; this.level = options.level; this.zone = options.zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone; }

  // ---- a new one
  plan(asked: string, thoughts?: Thoughts, brought?: Brought): Plan { return planOf(asked, this.shop.shelf, { ...(brought ? { brought } : {}), zone: this.zone, house: this.shop.house?.(), bases: this.shop.bases(), ...(thoughts ? { thoughts: thoughtsOf(thoughts, this.shop.shelf) } : {}) }); }
  /** Makes the agent of a plan the person has looked over. */
  async begin(plan: Plan, off: string[] = [], by: "person" | "agent" = "person"): Promise<void> {
    const base = { patchbay: 1, asked: plan.asked } as Partial<Blueprint>;
    const b = patched(base, lay(plan, this.shop.shelf, { base, without: off, by, bases: this.shop.bases().map((x) => x.name), zone: this.zone, now: new Date().toISOString() })) as Partial<Blueprint>;
    await this.open((await this.shop.create(slug(plan.title).slice(0, 48).replace(/-+$/, "") || "agent", b)).name);
  }
  /** The plan of what was kept from files, before anything is made. */
  planRead(reading: string): { plan: Plan; rules: number } { const b = this.shop.files!.brought(reading); return { plan: this.plan(b.asked, undefined, b.brought), rules: b.rules }; }
  /** Makes the agent of what was kept, its rule book with it, and lays the plan over it. */
  async beginRead(reading: string, plan: Plan, off: string[] = []): Promise<void> {
    await this.open(this.shop.files!.make(reading));
    await this.change(lay(plan, this.shop.shelf, { base: this.blueprint, without: off, by: "person", bases: this.shop.bases().map((x) => x.name), zone: this.zone, now: new Date().toISOString() })); this.#way = []; await this.look();
  }
  async open(name: string): Promise<void> { this.#stand = await this.shop.read(name); this.name = name; this.#way = []; await this.look(); }
  /** Reads again what may have changed elsewhere. */
  async look(): Promise<void> {
    this.#stand = await this.shop.read(this.name);
    const quiet = async <T>(p: Promise<T> | undefined) => { try { return await p; } catch { return undefined; } };
    const [connections, risks, outs] = await Promise.all([quiet<Connection[]>(this.shop.connections?.(this.name)), quiet(this.shop.risks?.(this.name)), quiet(this.shop.outs?.(this.name))]);
    this.#extra = { ...this.#extra, ...(connections ? { connections } : {}), ...(risks ? { risks } : {}), ...(outs ? { outs } : {}) };
  }

  /** The platform a question waits for, where it can be signed in to from here. */
  waits(ask: string): string | undefined { const id = /^connect\.(.+)\.wait$/.exec(ask)?.[1]; return this.shop.signIn && id ? this.blueprint.platforms.find((p) => (p.alias ?? p.id) === id)?.id : undefined; }
  async signIn(ask: string): Promise<{ ok: boolean; says: string }> {
    const id = ask.slice(8, -5), p = this.blueprint.platforms.find((x) => (x.alias ?? x.id) === id)!, by = this.blueprint.guide?.[`connect.${id}`]?.value === "keys" ? "keys" as const : "sign-in" as const;
    const r = await this.shop.signIn!(p.id, { by, service: p.as === "service" }); await this.look(); return { ...r, says: r.says.replace(/[.]$/, "") };
  }

  get stand(): Stand { return this.#stand!; }
  get blueprint(): Blueprint { return this.#stand!.blueprint; }
  get tests() { return this.#extra.tests; }
  seen(): Seen { return { blueprint: this.blueprint, problems: this.stand.problems, zone: this.zone, there: { bases: this.shop.bases() }, ...(this.shop.attack ? { attacks: true as const } : {}), ...(this.shop.house?.() ? { house: this.shop.house() } : {}), ...this.#extra }; }
  /** Kept while nothing has changed: a screen asks for it at every key. */
  where(step?: StepId): Where {
    const of = [this.#stand, this.#extra, this.level]; if (this.#at.of.some((x, i) => x !== of[i])) this.#at = { of, by: new Map() };
    const key = step ?? "", had = this.#at.by.get(key); if (had) return had;
    const w = where(this.seen(), this.shop.shelf, { level: this.level, ...(step ? { step } : {}) }); this.#at.by.set(key, w); return w;
  }
  #at: { of: unknown[]; by: Map<string, Where> } = { of: [undefined, undefined, undefined], by: new Map() };
  ask(id: string): Ask { return askOf(this.seen(), this.shop.shelf, id, this.level); }

  // ---- answers
  answer(id: string, value: unknown, how: Pick<How, "by" | "why"> = {}) { return this.#take(answer(this.seen(), this.shop.shelf, id, value, { level: this.level, ...how }), id); }
  decide(which: string, how: Pick<How, "by" | "why"> = {}) { return this.#take(decide(this.seen(), this.shop.shelf, which, how), which); }
  async say(text: string, here: { ask?: string; step?: StepId; at?: string } = {}): Promise<Reply> {
    const r = reply(text, this.seen(), { ...here, level: this.level }, this.shop.shelf);
    if (r.undo) { if (!(await this.back())) return { ...r, says: "There is nothing to take back." }; }
    else if (r.patch) await this.change(r.patch, here.ask);
    return r;
  }
  /** Does the work, and runs what has to come first, such as fetching what a platform can do. `stuck` says why it stopped. */
  async through(work: () => Promise<Took>, note: (line: string) => void): Promise<Took & { stuck?: string }> {
    const did: string[] = [], fresh = new Set<string>(), ran = new Set<string>();
    for (;;) {
      const t = await work(); did.push(...t.did); for (const f of t.fresh) fresh.add(f);
      const run = t.run?.again ? t.run : undefined; if (!run) {
        if (!t.run?.attack || !this.shop.attack) return { ...t, did, fresh };
        note(t.run.says); let n = 0;
        try { const fell = await this.shop.attack(this.name, (f) => note(`${++n} tried, the last: ${lead(f.says)}`)); await this.look(); return { ...t, did, fresh, fell }; }
        catch (e) { return { ...t, did, fresh, stuck: `It could not be tried: ${lead(e instanceof Error ? e.message : String(e)).replace(/[.]$/, "")}` }; }
      }
      if (!this.shop.run) return { did, fresh, stuck: `Run “patchbay ${run.command}” first. It ${lead(run.says)}` };
      if (ran.has(run.command)) return { did, fresh, stuck: `“patchbay ${run.command}” ended, and it is still not here` };
      ran.add(run.command); note(run.says); let last = ""; const open = this.name;
      if (!(await this.shop.run(run.command, (l) => { last = l; note(l); }))) return { did, fresh, stuck: `“patchbay ${run.command}” did not end well${last ? `: ${last.replace(/[.]$/, "")}` : ""}` };
      if (open) await this.look(); // What ran may have changed the agent itself.
    }
  }
  async #take(c: Changed, ask: string): Promise<Took> {
    const run = (c.done.find((d) => d.run?.again) ?? c.done.find((d) => d.run))?.run; // What has to come first goes first.
    const fresh = Object.keys(c.patch).length ? await this.change(c.patch, ask) : new Set<string>();
    return { did: c.done.filter((d) => !d.run?.again).map((d) => d.did), fresh, ...(run ? { run } : {}) };
  }
  /** One change, kept so that it can be taken back. */
  async change(patch: Record<string, unknown>, ask?: string, by: "guide" | "terminal" = "guide"): Promise<Set<string>> {
    const was = structuredClone(this.blueprint);
    this.#stand = await this.shop.patch(this.name, patch, by);
    if (JSON.stringify(was) !== JSON.stringify(this.blueprint)) this.#way.push({ was, now: structuredClone(this.blueprint), ...(ask ? { ask } : {}) });
    const before = new Map(partsOf(was).map((p) => [p.id, JSON.stringify(p.value)]));
    return new Set(partsOf(this.blueprint).filter((p) => before.get(p.id) !== JSON.stringify(p.value)).map((p) => p.id));
  }
  /** What went in unasked: the ones named are taken out, and all the others count as seen and kept. */
  async sift(out: string[], stay?: string[]): Promise<string[]> {
    const was = this.blueprint, r = out.length ? without(was, out, this.shop.shelf) : { blueprint: was, also: [] as string[] };
    const ids = stay ?? added(was).map((a) => a.at).filter((id) => !out.includes(id)), kept = keep(r.blueprint, ids, new Date().toISOString()).guide as Record<string, Settled>;
    const after = { ...r.blueprint, guide: { ...r.blueprint.guide, ...Object.fromEntries(Object.entries(kept).map(([id, v]) => [id, { ...r.blueprint.guide?.[id], ...v }])) } };
    const p = between(was, after) as Record<string, unknown>; if (Object.keys(p).length) await this.change(p, "added"); return r.also.map(String);
  }
  // ---- settings
  /** Every setting that applies, as it stands for this agent. */
  settings(): Shown[] { return shown(this.#about()); }
  /** null: back to what the company says, or the usual. */
  async setting(id: string, value: unknown): Promise<{ did: string; mind?: string }> { const a = this.#about(), r = set(a, id, value), p = between(a.blueprint, r.blueprint) as Record<string, unknown>; if (Object.keys(p).length) await this.change(p); return { did: r.did, ...(r.mind ? { mind: r.mind } : {}) }; }
  #about() { return { blueprint: this.blueprint, house: this.shop.house?.(), does: doesOf(this.blueprint, (c) => this.shop.shelf.get(c)?.effect) }; }

  /** Takes back the last change made here, and nothing anybody else did since. */
  async back(): Promise<{ ask?: string } | undefined> {
    const last = this.#way.pop(); if (!last) return undefined;
    this.#stand = await this.shop.patch(this.name, between(last.now, last.was), "guide");
    return last.ask ? { ask: last.ask } : {};
  }
  get canGoBack() { return this.#way.length > 0; }

  async test() { if (!this.shop.test) return undefined; const tests = await this.shop.test(this.name, { on: "practice" }); this.#extra = { ...this.#extra, tests }; return tests; }
  async write(to?: string) { if (!this.shop.write) return undefined; const w = await this.shop.write(this.name, to); this.#extra.written = w.path; return w; }
}
