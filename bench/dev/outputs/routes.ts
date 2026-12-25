// The outputs screen's share of the stand-in. One line in dev/server.ts mounts it. /a/invoice-chaser/outputs
import type { IncomingMessage, ServerResponse } from "node:http";
import { shelfAt } from "../../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Operation } from "../../../src/catalogue/types.ts";
import type { Carry, Login, Out, OutId, Whole, Written } from "../../../src/exports/types.ts";
import type { Event, Logo } from "../../../src/server/api.ts";
import { exporterOf } from "../../../src/exports/all.ts";
import { carriesOf, loginsOf, nextOf } from "./carries.ts";
import { filesOf } from "./files.ts";
import { LOGO, OUTS } from "./targets.ts";

type Body<T> = T extends unknown ? Omit<T, "n" | "at"> : never;
interface Has { agents: Map<string, { blueprint: Blueprint; revision: number }>; call: (id: string) => Operation | undefined; logo: (id: string) => Logo; tell: (e: Body<Event>) => void }
interface Kept extends Written { at: string; revision: string; path: string; options?: Record<string, unknown> }
const root = new URL("../../../", import.meta.url).pathname;

export function outputs(has: Has) {
  const kept = new Map<string, { now: Kept; before?: Kept }>(), shelf = shelfAt(decodeURIComponent(root)), wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const wholeOf = (b: Blueprint): Whole => { const ids = b.platforms.map((p) => p.id), calls = b.tools.flatMap((t) => t.steps.flatMap((s) => ("call" in s ? [s.call] : []))); return { blueprint: b, books: [], bases: [], team: [], calls: Object.fromEntries(calls.flatMap((c) => { const o = shelf.get(c) ?? has.call(c); return o ? [[c, o]] : []; })), platforms: Object.fromEntries(ids.flatMap((i) => { const p = shelf.platform(i); return p ? [[i, p]] : []; })), facts: {}, code: {} }; };
  /** Where the real way of writing it is there, its own words; else made up. */
  const carriedBy = (out: Out, whole: Whole): Carry[] => { const real = exporterOf(out.id); return real ? real.plan(whole) : carriesOf(out, whole); }, loginsBy = (out: Out, whole: Whole): Login[] => { const real = exporterOf(out.id); return real ? real.logins(whole) : loginsOf(out, whole); };
  const count = (all: Carry[]) => { const n = { own: 0, code: 0, back: 0, not: 0 }; for (const c of all) n[c.how]++; return n; }, told = (k?: Kept) => k && { at: k.at, revision: k.revision, path: k.path };
  return async (req: IncomingMessage, res: ServerResponse, path: string, body: () => Promise<unknown>): Promise<boolean> => {
    const m = path.match(/^\/api\/agents\/([^/]+)\/outs(?:\/([^/]+)(?:\/(written|save))?)?$/); if (!m) return false;
    const send = (v: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v)); return true; }, [, name, id, what] = m, h = has.agents.get(name!); if (!h) return send({ error: "No such agent" }, 404);
    const whole = wholeOf(h.blueprint), out = OUTS.find((o) => o.id === id), key = `${name}/${id}`;
    const cannot = (x: string) => x === "flowise" ? "Two of its actions have the same name once Flowise has shortened them. Rename one of them." : "";
    if (!id) return send(OUTS.map((o) => { const w = told(kept.get(`${name}/${o.id}`)?.now); return { ...o, logo: o.id === "handbook" ? { colour: "#8a8a8a" } : has.logo(LOGO[o.id] ?? o.id), carries: cannot(o.id) ? count([]) : count(carriedBy(o, whole)), ...(cannot(o.id) ? { cannot: cannot(o.id) } : {}), ...(w ? { written: w } : {}) }; }));
    if (!out) return send({ error: "Nothing is written for that yet." }, 404); const at = kept.get(key), carries = carriedBy(out, whole);
    if (what === "written") return at ? send({ ...at.now, ...(at.before ? { before: { at: at.before.at, revision: at.before.revision, files: at.before.files, carries: at.before.carries } } : {}) }) : send({ error: "It has not been written yet." }, 404);
    if (what === "save") { const b = (await body()) as { to?: string; over?: boolean }; if (!at) return send({ error: "Write it first." }, 409); if (!/^[~/]/.test(b.to ?? "")) return send({ error: "Give the whole path of the folder, from ~ or /." }, 422); if (/again/.test(b.to!) && !b.over) return send({ error: "Files are there already.", clash: at.now.files.slice(0, 3).map((f) => f.path) }, 409); return send({ path: b.to, files: at.now.files.length }); }
    if (req.method === "POST") {
      await wait(900); let files: Written["files"]; try { files = filesOf(out, whole); } catch (e) { return send({ error: `Not written. ${(e as Error).message}` }, 422); }
      const chosen = ((await body()) as { options?: Record<string, unknown> } | undefined)?.options, now: Kept = { ...(chosen ? { options: chosen } : {}), at: new Date().toISOString(), revision: String(h.revision), path: `out/${name}/${id as OutId}`, files, carries, logins: loginsBy(out, whole), next: nextOf(out, name!, files.map((f) => f.path)), checked: [out.proved.level === "run" ? { how: "run", says: `The ${h.blueprint.tests.length} tests of this agent were run in ${out.for}, against practice platforms` } : out.proved.level === "opened" ? { how: "opened", says: `${out.name} took the files in without an error. Nothing was run there` } : { how: "shape", says: `The files fit ${out.name}'s published description. They have not been brought in or run there` }] };
      kept.set(key, { now, ...(at ? { before: at.now } : {}) }); has.tell({ type: "wrote", agent: name!, out: id as OutId, path: now.path, files: files.map((f) => ({ path: f.path, bytes: f.text.length })), next: [], secrets: [] }); return send(now);
    }
    if (cannot(id)) return send({ error: cannot(id), problems: [] }, 422);
    return send({ out, carries, options: (exporterOf(id)?.options ?? []).map(({ usual, ...o }) => ({ ...o, usual: usual.is, why: usual.why, used: true })), logins: loginsBy(out, whole), ...(at ? { written: told(at.now) } : {}) });
  };
}
