// Reading over HTTP, for the page: files go up one by one, and reading begins by itself once they stop coming. What was brought
// holds real people's words, so every address here is for the owner alone, and nothing told in an event or an error repeats it.
import { Mistake } from "../cli/types.ts";
import { plan } from "../guide/index.ts";
import { houseOf } from "../options/house.ts";
import { basesIn } from "../blueprint/agents.ts";
import { nowhere, Refusal, type Ask, type Route, type World } from "../server/route.ts";
import { broughtFor, begin, GO_ON, Learner, learnerOf, Moved, names, rowOf, Shelf, whoCan } from "./index.ts";
import type { Decide } from "./types.ts";

const R = "/api/readings/:name", MOST = 60_000_000, QUIET = 700;
const shelfOf = (a: Ask, w: World): Shelf => { const n = a.at.name!; if (!names(w.root).includes(n)) throw nowhere("There is no reading under that name"); return new Shelf(w.root, n); };
const learner = (a: Ask, w: World): Learner => { const s = shelfOf(a, w); return learnerOf(w.root, s.name, { catalogue: w.catalogue, tell: (e) => w.tell(e), signal: w.signal }); };

/** Begins a moment after the last file, so that forty calls dropped at once are read once. */
const due = new Map<Learner, NodeJS.Timeout>(), coming = new Map<Learner, number>();
function soon(l: Learner, w: World): void {
  clearTimeout(due.get(l)); if (w.signal.aborted) return;
  const t = setTimeout(() => { due.delete(l); if (w.signal.aborted) return; if (coming.get(l)) return soon(l, w); void whoCan(w.models).then((who) => l.read(who)).catch(() => { /* It is told where it stopped, and the reading says so. */ }); }, QUIET); t.unref(); due.set(l, t);
}

export const routes: Route[] = [
  { at: "GET /api/readings", may: "owner", run: (_, w) => names(w.root).flatMap((n) => { try { return [rowOf(new Shelf(w.root, n).now())]; } catch { return []; } }).sort((a, b) => b.begun.localeCompare(a.begun)) },
  { at: "POST /api/readings", may: "owner", run({ body }, w) { for (const k of ["title", "asked"]) if (body[k] !== undefined && typeof body[k] !== "string") throw new Mistake(`"${k}" is words`); return new Shelf(w.root, begin(w.root, { ...(body.title ? { title: body.title } : {}), ...(body.asked ? { asked: body.asked } : {}) }).name).now(); } },
  { at: `GET ${R}`, may: "owner", run: (a, w) => shelfOf(a, w).now() },
  { at: `PUT ${R}/files/*path`, may: "owner", most: MOST, async run(a, w) {
    const l = learner(a, w); coming.set(l, (coming.get(l) ?? 0) + 1); let got;
    try { got = await l.add(a.at.path!, new Uint8Array(a.bytes)); } finally { coming.set(l, coming.get(l)! - 1); } soon(l, w); return got[0]!;
  } },
  { at: `GET ${R}/sources/:id`, may: "owner", run(a, w) { const o = shelfOf(a, w).text(a.at.id!); if (!o) throw nowhere("There is no such file in this reading"); return o; } },
  { at: `PATCH ${R}`, may: "owner", run(a, w) {
    const what = a.body as Decide, from = a.from(), l = learner(a, w); let revision: string;
    try { revision = l.shelf.decide(what, from, "page"); } catch (e) { if (e instanceof Moved) throw new Refusal(409, e.message, { clash: e.clash }); throw e; }
    w.tell({ type: "decided", reading: l.shelf.name, revision }); if (Object.keys(what.sources ?? {}).length || what.open?.price === GO_ON) soon(l, w);
    const { found, sources, open, untaken } = l.shelf.now(); return { found, sources, open, ...(untaken ? { untaken } : {}), revision };
  } },
  { at: `POST ${R}/try`, may: "owner", run(a, w) { const got = learner(a, w).tryOn(String(a.body.found ?? ""), String(a.body.case ?? "")); if (!got) throw nowhere("There is no such finding or call in this reading"); return got; } },
  { at: `POST ${R}/agent`, may: "owner", run(a, w) {
    const name = learner(a, w).agent({ today: new Date().toISOString().slice(0, 10) }), agent = w.books.full(name); w.books.stale(); w.tell({ type: "changed", agent: name, revision: agent.revision, by: "page", paths: [] }); w.books.told(name);
    const b = agent.blueprint, brought = broughtFor(w.root, name);
    return { agent: { ...agent, may: "owner" as const }, plan: plan(String((b as { asked?: string }).asked ?? b.job), w.shelf, { zone: Intl.DateTimeFormat().resolvedOptions().timeZone, house: houseOf(w.root), bases: basesIn(w.root).map((x) => ({ name: x.name })), ...(brought ? { brought } : {}) }) };
  } },
];
