// The routes that are about no one agent: the platforms and their calls, the library, the jobs to start from, and who is asking.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { agentsIn, basesIn, openAgent } from "../blueprint/agents.ts";
import type { Effect, Operation, PlatformEvent } from "../catalogue/types.ts";
import { heard, type Heard } from "../guide/heard.ts";
import type { CallRow, CallsOf, JobRow, Jobs, Library, Logo, Parts, PlatformRow, Settings } from "./api.ts";
import { hereFor } from "../cli/engine.ts";
import { openBase } from "../knowledge/base.ts";
import { readIt } from "../knowledge/commands.ts";
import { copyExample, examplesIn, readBases, Taken, type BaseRead, type Example } from "./examples.ts";
import { job, library, like, shelf as jobShelf } from "./jobs.ts";
import { marksAt, type Marks } from "./marks.ts";
import { partsWith, workersHere } from "./parts.ts";
import { peopleAt } from "./people.ts";
import { rowsOf } from "./rules.ts";
import { nowhere, Refusal, type Route, type World } from "./route.ts";
import { Mistake } from "../cli/types.ts";

const marks = new Map<string, Marks>(), marksOf = (w: World) => marks.get(w.root) ?? marks.set(w.root, marksAt(w.root)).get(w.root)!;
const NONE: Record<Effect, number> = { read: 0, create: 0, change: 0, delete: 0, send: 0, money: 0, access: 0 };
const list = (v: string | null) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const most = (v: string | null, usual: number, top: number) => { const n = Number(v); return v && Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), top) : usual; };
const json = <T,>(at: string, otherwise: T): T => { try { return existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as T) : otherwise; } catch { return otherwise; } };

function platforms(w: World): PlatformRow[] {
  const own = new Set(json<{ platform: string }[]>(join(w.root, "catalogue/own.json"), []).map((x) => x.platform)), m = marksOf(w);
  return w.shelf.platforms().map((p) => { const s = w.catalogue.summary(p.id); return { id: p.id, name: p.name, vendor: p.vendor, category: p.category, does: p.does, logo: m.of(p.id), calls: s?.effects ?? NONE, auth: [...new Set(p.auth.map((a) => a.kind))], ...(s?.operations ? {} : { need: own.has(p.id) ? "own" as const : "pull" as const }) }; });
}
const titleOfBase = (root: string, name: string) => { try { return openBase(root, name)?.raw.title || name; } catch { return name; } };
function libraryOf(w: World): Library {
  const all = agentsIn(w.root).flatMap((n) => { try { return [openAgent(w.root, n).sheet.blueprint]; } catch { return []; } }), index = w.catalogue.index();
  return {
    platforms: w.shelf.platforms().length, calls: index.operations, jobs: jobShelf().length,
    bases: basesIn(w.root).map((b) => ({ ...b, title: titleOfBase(w.root, b.name), agents: all.filter((a) => (a.knowledge ?? []).some((k) => k.base === b.name)).map((a) => a.name) }) as unknown as Library["bases"][number]),
    books: rowsOf(w.root).map((b) => ({ ...b, agents: all.filter((a) => (a.rules?.books ?? []).includes(b.name)).map((a) => a.name) })),
    flows: all.flatMap((a) => (a.flows ?? []).map((f) => ({ id: f.id, title: f.title ?? f.id, about: f.about ?? "", agent: a.name, steps: f.steps.length }))),
  };
}
type Heard1 = Heard & { logo?: Logo };

export const about: Route[] = [
  { at: "GET /api/platforms", run: (_, w) => platforms(w) },
  { at: "GET /api/platforms/:id/events", run({ at }, w): PlatformEvent[] { if (!w.shelf.platform(at.id!)) throw nowhere(`There is no platform "${at.id}"`); return w.shelf.events?.(at.id!) ?? []; } },
  {
    at: "GET /api/platforms/:id/calls", run({ at, q }, w): CallsOf[] | CallRow[] {
      if (!w.shelf.platform(at.id!)) throw nowhere(`There is no platform "${at.id}"`);
      const all = w.shelf.calls(at.id!), record = q.get("record"), words = q.get("q"), row = (o: Operation): CallRow => ({ id: o.id, title: o.title, effect: o.effect, method: o.call.method, path: o.call.path, record: o.record, ...(o.deprecated ? { deprecated: true as const } : {}) });
      if (words) return w.shelf.find(words, { platforms: [at.id!], limit: 400 }).flatMap((h) => { const o = w.shelf.get(h.id); return o && (!record || o.record === record) ? [row(o)] : []; });
      if (record) return all.filter((o) => o.record === record).slice(0, 400).map(row);
      const by = new Map<string, CallsOf>(); for (const o of all) { const r = by.get(o.record) ?? by.set(o.record, { record: o.record, calls: {} }).get(o.record)!; r.calls[o.effect] = (r.calls[o.effect] ?? 0) + 1; }
      return [...by.values()].sort((a, b) => a.record.localeCompare(b.record));
    },
  },
  { at: "GET /api/parts", run: async ({ q }, w): Promise<Parts> => partsWith(marksOf(w), await workersHere(q.has("again"))) },
  { at: "GET /api/find", apart: "look", run: ({ q }, w) => w.shelf.find(q.get("q") ?? "", { limit: most(q.get("limit"), 20, 200), ...(q.get("platforms") ? { platforms: list(q.get("platforms")) } : {}), ...(q.get("effects") ? { effects: list(q.get("effects")) as Effect[] } : {}) }) },
  {
    at: "GET /api/calls/:id", run({ at }, w) {
      const op = w.shelf.get(at.id!), docs = op && w.catalogue.sources().find((s) => s.id === op.source)?.docs;
      if (!op) throw nowhere(`There is no call "${at.id}"`, w.shelf.near(at.id!).slice(0, 3).map((x) => `patchbay show ${x}`));
      return { ...op, ...(docs ? { docs } : {}) };
    },
  },
  { at: "GET /api/library", apart: "look", run: (_, w) => libraryOf(w) },
  {
    at: "GET /api/library/jobs", run({ q }, w): Jobs {
      const say = q.get("like"), all = library(q.get("q") ?? "", q.get("area") ?? "", most(q.get("limit"), 24, 1000));
      if (!say) return all;
      const jobs = like(say.slice(0, 2000), w.shelf.named(say.slice(0, 2000)).map((x) => x.platform)); return { ...all, jobs, of: jobs.length };
    },
  },
  { at: "GET /api/library/examples", apart: "look", run: (_, w): Example[] => examplesIn(w.root) },
  {
    // Answered once the knowledge that came along has been read. The event "built" tells how far that is.
    at: "POST /api/library/examples/:id", apart: "work", async run({ at, body }, w): Promise<{ name: string; title: string; read: BaseRead[] }> {
      const instead = Object.fromEntries(Object.entries(body.instead && typeof body.instead === "object" ? body.instead as Record<string, unknown> : {}).map(([k, v]) => [k, String(v)]));
      let made: ReturnType<typeof copyExample>;
      try { made = copyExample(w.root, at.id!, { ...(body.title ? { title: String(body.title) } : {}), instead }, w.shelf, "page"); }
      catch (e) { if (e instanceof Taken) throw new Refusal(409, e.message, { taken: e.taken }); if (e instanceof Mistake && /^there (is no example|are no examples)/.test(e.message)) throw nowhere(e.message); throw e; }
      const { name, bases } = made, { blueprint, revision } = openAgent(w.root, name).sheet; w.books.stale(); w.tell({ type: "changed", agent: name, revision, by: "page", paths: [] }); w.books.told(name);
      const here = bases.length ? await hereFor(w, { caller: "person", signal: w.signal }) : undefined, read = here ? await readBases(w.root, bases, (b) => readIt(here, b)) : []; if (read.length) w.books.stale();
      return { name, title: blueprint.title || name, read };
    },
  },
  { at: "GET /api/library/jobs/*id", run: ({ at }): JobRow => { const j = job(at.id!); if (!j) throw nowhere(`There is no job "${at.id}"`); return j; } },
  { at: "POST /api/heard", apart: "look", may: "try", run: ({ body }, w): Heard1[] => { const m = marksOf(w); return heard(String(body.say ?? "").slice(0, 8000), w.shelf).map((h) => { const logo = h.kind === "platform" ? m.named(h.says) ?? (h.platform ? m.of(h.platform) : undefined) : undefined; return { ...h, ...(logo ? { logo } : {}) }; }); } },

  { at: "GET /api/me", run: ({ who }) => who },
  { at: "GET /api/people", may: "owner", run: (_, w) => peopleAt(w.vault.home).all() },
  { at: "POST /api/people", may: "owner", run: ({ body }, w) => peopleAt(w.vault.home).add(body, agentsIn(w.root)) },
  { at: "PATCH /api/people/:id", may: "owner", run: ({ at, body }, w) => peopleAt(w.vault.home).change(at.id!, body, agentsIn(w.root)) },
  { at: "DELETE /api/people/:id", may: "owner", run: ({ at }, w) => { peopleAt(w.vault.home).remove(at.id!); return {}; } },

  {
    at: "POST /api/own", apart: "work", async run({ body }, w) {
      const name = String(body.name ?? "").trim().toLowerCase().replace(/[^a-z\d]+/g, "-").replace(/^-|-$/g, ""), text = String(body.text ?? "");
      if (!name) throw new Mistake("Say what the platform is called"); if (!text.trim()) throw new Mistake("There is no description in that");
      const { ownPlatform } = await import("./own.ts"); return ownPlatform(w, name, String(body.name).trim(), text);
    }, most: 60_000_000,
  },
];
