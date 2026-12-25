// What the Outputs page asks of the server: where an agent can go, how each part of it is carried there, and writing it.
import { openAgent } from "../blueprint/agents.ts";
import { Mistake } from "../cli/types.ts";
import type { Option, Shown } from "../options/types.ts";
import type { Logo, OutPlan } from "../server/api.ts";
import { marksAt, type Marks } from "../server/marks.ts";
import { nowhere, Refusal, type Route, type World } from "../server/route.ts";
import { exporterOf, exporters, logoOf } from "./all.ts";
import { folderNamed, keptOf, saveTo, writeOut, type Kept } from "./keep.ts";
import { Unwritable } from "./parts.ts";
import type { Carry, Exporter, Out, Whole } from "./types.ts";
import { wholeOf } from "./whole.ts";

/** `cannot`: it cannot be written there as the agent stands, and why. `carries` is then empty. */
export type OutRow = Out & { logo: Logo; carries: Record<Carry["how"], number>; written?: ReturnType<typeof stamp>; cannot?: string };

const marks = new Map<string, Marks>(), logo = (w: World, id: Out["id"]): Logo => (marks.get(w.root) ?? marks.set(w.root, marksAt(w.root)).get(w.root)!).of(logoOf(id));
const stamp = (k: Kept) => ({ at: k.at, revision: k.revision, path: k.path, options: k.options ?? {} }), said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const count = (all: Carry[]) => { const n = { own: 0, code: 0, back: 0, not: 0 }; for (const c of all) n[c.how]++; return n; };
const to = (id: string): Exporter => { const e = exporterOf(id); if (!e) throw nowhere("Nothing is written for that yet."); return e; };
/** As its own settings stand before anybody has touched them. */
const usual = (o: Option): Shown => { const { usual: u, ...rest } = o; return { ...rest, usual: u.is, why: u.why, used: true }; };

/** Only the settings the output has, and only values they take. */
function chosen(e: Exporter, given: unknown): Record<string, unknown> {
  if (given === undefined || given === null) return {};
  if (typeof given !== "object" || Array.isArray(given)) throw new Refusal(422, "Give the settings by their names.");
  for (const [k, v] of Object.entries(given)) {
    const o = e.options?.find((x) => x.id === k); if (!o) throw new Refusal(422, `${e.out.name} has no setting "${k}".`);
    if (o.value.is === "choice" && !o.value.of.some((c) => c.id === v)) throw new Refusal(422, `${o.label} is one of: ${o.value.of.map((c) => c.id).join(", ")}.`);
  }
  return given as Record<string, unknown>;
}
/** Not every fault is one: what an output cannot hold is said with 422, and where in the agent it is. */
const refusing = (e: unknown): never => { if (e instanceof Mistake || e instanceof Refusal) throw e; throw new Refusal(422, said(e), { problems: e instanceof Unwritable ? e.problems : [] }); };
const read = (w: World, name: string): Whole => wholeOf(w.root, name, w.shelf, { anyway: true });

export const routes: Route[] = [
  { at: "GET /api/outs", may: "try", run: (_, w) => exporters.map((e) => ({ ...e.out, logo: logo(w, e.out.id) })) },
  { at: "GET /api/agents/:name/outs", may: "try", run({ at }, w): OutRow[] {
    const whole = read(w, at.name!);
    return exporters.map((e) => {
      const had = keptOf(w.root, at.name!, e.out.id), row = { ...e.out, logo: logo(w, e.out.id), ...(had ? { written: stamp(had) } : {}) };
      try { return { ...row, carries: count(e.plan(whole)) }; } catch (x) { return { ...row, carries: count([]), cannot: said(x) }; }
    });
  } },
  { at: "GET /api/agents/:name/outs/:out", may: "try", run({ at }, w): OutPlan {
    const e = to(at.out!), whole = read(w, at.name!), had = keptOf(w.root, at.name!, e.out.id);
    try { return { out: e.out, carries: e.plan(whole), options: (e.options ?? []).map(usual), logins: e.logins(whole), ...(had ? { written: stamp(had) } : {}) }; } catch (x) { return refusing(x); }
  } },
  { at: "POST /api/agents/:name/outs/:out", async run({ at, body }, w): Promise<Kept> {
    const e = to(at.out!), options = chosen(e, body?.options);
    let kept: Kept; try { kept = await writeOut(w.root, at.name!, w.shelf, e, options); } catch (x) { return refusing(x); }
    w.tell({ type: "wrote", agent: at.name!, out: e.out.id, path: kept.path, files: kept.files.map((f) => ({ path: f.path, bytes: Buffer.byteLength(f.text) })), next: kept.next.map((n) => ({ say: n.says, command: n.command ?? "" })), secrets: [] });
    return kept;
  } },
  { at: "GET /api/agents/:name/outs/:out/written", may: "try", run({ at }, w): Kept {
    const e = to(at.out!); openAgent(w.root, at.name!);
    const had = keptOf(w.root, at.name!, e.out.id); if (!had) throw nowhere("It has not been written yet.");
    return had;
  } },
  { at: "POST /api/agents/:name/outs/:out/save", may: "owner", run({ at, body }, w) {
    const e = to(at.out!), had = keptOf(w.root, at.name!, e.out.id); if (!had) throw new Refusal(409, "Write it first.");
    const folder = folderNamed(body?.to); if (!folder) throw new Refusal(422, "Give the whole path of the folder, from ~ or /.");
    let clash: string[]; try { ({ clash } = saveTo(folder, had.files, body?.over === true)); } catch (x) { throw new Refusal(422, `Nothing could be written there. ${said(x)}`); }
    if (clash.length) throw new Refusal(409, "Files are there already.", { clash });
    return { path: folder, files: had.files.length };
  } },
];
