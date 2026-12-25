// How every agent stands: read, checked and told about once for each version of it, whoever changed it and from where. The files
// are the truth. They are watched, so a change made in an editor or a terminal reaches an open page as one made in the page does.
import { existsSync, statSync, watch, type FSWatcher } from "node:fs";
import { join } from "node:path";
import { agentsIn, basesIn, booksIn, keepAgent, openAgent, patchAgent, type Agent } from "../blueprint/agents.ts";
import { between, placesOf, shelfOfCopies, type By } from "../blueprint/versions.ts";
import type { Blueprint } from "../blueprint/types.ts";
import { problemsOf } from "../blueprint/used.ts";
import { houseOf } from "../options/house.ts";
import type { Shop } from "../cli/engine.ts";
import type { Told } from "../cli/types.ts";
import { marks } from "../guide/parts.ts";
import type { Seen } from "../guide/types.ts";
import { where } from "../guide/where.ts";
import type { AgentFull, AgentRow, Problem, State } from "./api.ts";
import type { Connection } from "./connect.ts";
import { writtenOf } from "./written.ts";

type Look = ReturnType<typeof problemsOf>;
export interface Stand { agent: Agent; problems: Problem[]; look: Look; state: State }
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** An agent as it was at one moment. */
export interface Stood { revision: string; blueprint: Blueprint }
export class Books {
  #shop: Shop; #tell: (e: Told) => void; #had = new Map<string, { key: string; stand: Stand }>(); #known = new Map<string, { revision: string; blueprint: Blueprint | undefined }>();
  #watch: FSWatcher[] = []; #due = new Map<string, NodeJS.Timeout>(); #turn = 0; #working = new Map<string, Blueprint>();
  /** Set by the part that keeps sign-ins. */
  connections: (agent: string) => Connection[] = () => [];
  /** Where agents are read and checked, if not here: see apart.ts. What is told of them then comes from there. */
  away: { hint(what: "look" | "began" | "worked", agent: string, was?: Stood): void } | undefined;
  /** How often the catalogue was read again. */
  turns = 0;
  /** Somebody else holds agents against the same things and has to hear of it. */
  onStale: (() => void) | undefined;
  constructor(shop: Shop, tell: (e: Told) => void, away = false) { this.#shop = shop; this.#tell = tell; if (!away) for (const n of agentsIn(shop.root)) this.#note(n); }

  /** Something every agent is held against has changed: a rule book, a base, the catalogue, a sign-in. */
  stale(): void { this.older(); this.onStale?.(); }
  older(): void { this.#turn++; }
  get turn(): number { return this.#turn; }
  known(): Record<string, string> { return Object.fromEntries([...this.#known].map(([n, k]) => [n, k.revision])); }
  /** Told of from elsewhere. False where it was heard already. */
  heard(name: string, revision: string): boolean {
    const had = this.#known.get(name)?.revision; if (revision ? had === revision : had === undefined) return false;
    if (revision) this.#known.set(name, { revision, blueprint: undefined }); else { this.#known.delete(name); this.#had.delete(name); } return true;
  }
  seen(name: string, look: Pick<Look, "problems"> & { agent: Agent }): Seen {
    const t = this.#shop.tries.tests(name), root = this.#shop.root, connections = this.connections(name), b = look.agent.sheet.blueprint, house = houseOf(root);
    return {
      blueprint: b, problems: look.problems, zone, ...(house ? { house } : {}), there: { bases: basesIn(root).map((x) => ({ name: x.name })), books: booksIn(root), agents: agentsIn(root).filter((n) => n !== name) },
      ...(connections.length ? { connections } : {}), ...(t && t.revision === look.agent.sheet.revision ? { tests: Object.entries(t.by).map(([n, passed]) => ({ name: n, passed })) } : {}), ...(writtenOf(root, name)[0] ? { written: writtenOf(root, name)[0]!.path } : {}),
    };
  }
  stand(name: string): Stand {
    const { root, shelf, tries } = this.#shop, agent = openAgent(root, name), t = tries.tests(name), now = t?.revision === agent.sheet.revision ? t : undefined, wrote = writtenOf(root, name);
    const key = JSON.stringify([agent.sheet.revision, this.#turn, now, wrote]), had = this.#had.get(name);
    if (had?.key === key) return had.stand;
    const look = problemsOf(root, name, shelf), stops = look.problems.filter((p) => p.level === "stop").length;
    let step: State["step"] = "job";
    if (!agent.sheet.faults.length) try { const w = where(this.seen(name, look), shelf); step = w.next?.step ?? w.steps.find((s) => s.state === "now")?.step ?? (stops ? look.problems.find((p) => p.level === "stop")!.step : now && Object.values(now.by).every(Boolean) ? "write" : "try"); } catch { step = look.problems[0]?.step ?? "job"; }
    const passed = now ? Object.values(now.by).filter(Boolean).length : 0;
    const stand: Stand = { agent, problems: look.problems, look, state: { step, problems: stops, ...(now ? { tests: { passed, of: now.of } } : {}), ...(wrote.length ? { written: wrote.map((w) => ({ ...w, changed: w.revision !== agent.sheet.revision })) } : {}) } };
    this.#had.set(name, { key, stand }); return stand;
  }
  full(name: string): AgentFull {
    const s = this.stand(name), reach = s.look.reach as AgentFull["reach"];
    return { blueprint: s.agent.sheet.blueprint, revision: s.agent.sheet.revision, problems: s.problems, state: s.state, files: listed(s.agent), ...(reach?.length ? { reach } : {}) };
  }
  row(name: string): AgentRow {
    const s = this.stand(name), b = s.agent.sheet.blueprint;
    return { name, title: b.title || name, job: b.job ?? "", platforms: (b.platforms ?? []).map((p) => p.id), fronts: (b.fronts ?? []).map((f) => f.id), host: b.host?.id ?? "docker", changed: statSync(join(s.agent.path, "agent.yaml")).mtime.toISOString(), state: s.state };
  }

  // ---- changes
  patch(name: string, patch: unknown, revision: string | undefined, by: By, why?: string): AgentFull {
    const { changed } = patchAgent(this.#shop.root, name, patch, revision, { by, ...(why ? { why } : {}) });
    if (changed.length) this.look(name);
    return this.full(name);
  }
  #note(name: string): void { try { const a = openAgent(this.#shop.root, name); this.#known.set(name, { revision: a.sheet.revision, blueprint: a.sheet.faults.length ? undefined : a.sheet.blueprint }); } catch { this.#known.delete(name); } }
  /** Tells what is different from what was last told, and nothing where nothing is. */
  look(name: string): void {
    if (this.away) return this.away.hint("look", name);
    const { root } = this.#shop, had = this.#known.get(name);
    if (!existsSync(join(root, "agents", name, "agent.yaml"))) { if (had) { this.#known.delete(name); this.#had.delete(name); this.#tell({ type: "changed", agent: name, revision: "", by: "file", paths: [] }); } return; }
    let agent: Agent; try { agent = openAgent(root, name); } catch { return; }
    if (had?.revision === agent.sheet.revision) return;
    const last = shelfOfCopies(root, "agents", name).all<Blueprint>()[0], mine = last?.revision === agent.sheet.revision, by: By = mine ? last.by : this.#working.has(name) ? "coding agent" : "file";
    if (!mine) keepAgent(root, agent, by);
    this.#note(name);
    const paths = had?.blueprint && !agent.sheet.faults.length ? placesOf(between(had.blueprint, agent.sheet.blueprint)).filter(Boolean) : [];
    this.#tell({ type: "changed", agent: name, revision: agent.sheet.revision, by, paths });
  }

  /** Its tests or tries moved on: what a page shows of it is no longer all of it. */
  told(name: string): void { if (!this.away) this.#note(name); }
  gone(name: string, by: By): void { this.#known.delete(name); this.#had.delete(name); this.#tell({ type: "changed", agent: name, revision: "", by, paths: [] }); }

  #stood(name: string): Stood { const { revision, blueprint } = openAgent(this.#shop.root, name).sheet; return { revision, blueprint: structuredClone(blueprint) }; }
  /** While a coding agent works on it, what is changed in the files is its doing: `stood` is how it was before the first of it. At the end each part it put in is marked so. */
  working(name: string, stood: Stood = this.#stood(name)): () => void {
    if (this.away) { const { away } = this; away.hint("began", name, stood); return () => away.hint("worked", name); }
    const was = stood.blueprint; this.#working.set(name, was);
    // Handed over from the server's thread, it may have been at work before this one first looked: then what was seen here is its doing already.
    const had = this.#known.get(name); if (had && had.revision !== stood.revision && had.revision === this.#stood(name).revision) { this.#known.set(name, stood); this.look(name); }
    return () => {
      this.look(name); this.#working.delete(name);
      try {
        const a = openAgent(this.#shop.root, name); if (a.sheet.faults.length) return;
        const now = a.sheet.blueprint, put = Object.fromEntries(Object.entries(marks(was, now, "agent", { now: new Date().toISOString() })).filter(([id]) => JSON.stringify(now.guide?.[id]) === JSON.stringify(was.guide?.[id])));
        if (Object.keys(put).length) this.patch(name, { guide: put }, undefined, "coding agent");
      } catch { /* It was taken away while it was worked on. */ }
    };
  }

  watch(): void {
    const { root } = this.#shop, soon = (key: string, then: () => void) => { clearTimeout(this.#due.get(key)); const t = setTimeout(() => { this.#due.delete(key); then(); }, 80); t.unref(); this.#due.set(key, t); };
    const on = (dir: string, heard: (file: string) => void) => { if (!existsSync(join(root, dir))) return; const w = watch(join(root, dir), { recursive: true, persistent: false }, (_, f) => heard(String(f ?? "").replaceAll("\\", "/"))); w.on("error", () => {}); this.#watch.push(w); };
    on("agents", (f) => {
      const [name, next] = f.split("/"); if (!name || name.startsWith(".")) return;
      // Its tries and what the pages keep beside it are not a change to it.
      if (next?.startsWith(".")) return;
      soon(name, () => this.look(name));
    });
    for (const d of ["catalogue", "catalogue/local"]) on(d, (f) => { if (f === "index.json" || f.endsWith(".json.gz") && !f.includes("data/")) soon("catalogue", () => this.onCatalogue()); });
    for (const d of ["rules", "knowledge", "options"]) on(d, (f) => { if (!f.split("/").some((x) => x.startsWith("."))) soon(d, () => { this.stale(); for (const n of agentsIn(root)) { const k = this.#known.get(n); if (k) this.#tell({ type: "changed", agent: n, revision: k.revision, by: "file", paths: [] }); } }); });
  }
  /** The catalogue was fetched or added to, here or in another terminal. */
  onCatalogue(): void { this.#shop.fresh(); this.stale(); }
  close(): void { for (const w of this.#watch) w.close(); for (const t of this.#due.values()) clearTimeout(t); }
}
export const listed = (a: Agent) => (a.folder as Agent["folder"] & { list(): { path: string; bytes: number }[] }).list?.() ?? [];
