// Long reckoning, away from the thread that answers the page. Checking a large agent, playing its tests or copying an example can
// take seconds, and while one thread does that it answers nobody. So it is done on two threads beside it: "look" for what a page
// waits for, "work" for what goes on by itself. Each has the whole repo at hand and runs the same routes; what they tell goes on.
import { Worker } from "node:worker_threads";
import { Stale } from "../blueprint/agents.ts";
import { NoSuch } from "../blueprint/file.ts";
import type { Clash } from "../blueprint/versions.ts";
import { Mistake, type Told } from "../cli/types.ts";
import type { Books, Stood } from "./books.ts";
import { Bytes, Json, Refusal, type Ask, type Route } from "./route.ts";

export type Lane = "look" | "work";
/** An ask as it goes over. A function cannot, so the revision goes as it was sent. */
export interface Sent { id: number; at: string; ask: Omit<Ask, "from" | "q"> & { q: string; from?: string }; turn: number; fresh: number }
/** What the books of the "look" thread are told besides: a file moved, or a coding agent began or ended. */
export interface Hint { hint: "look" | "began" | "worked" | "stop"; agent: string; was?: Stood }
export type Failed = { kind: "Mistake" | "Stale" | "Refusal" | "NoSuch" | "Error"; says: string; next?: string[]; clash?: Clash; status?: number; more?: Record<string, unknown>; waiting?: unknown };
export type Back = { id: number; json?: string; bytes?: Uint8Array; type?: string; failed?: Failed } | { tell: Told } | { known: Record<string, string> } | { stale: true } | { fresh: true };
export interface Beside { root: string; home: string; plain: boolean; lane: Lane }

/** What went wrong over there, as the same kind of thing here: the door answers each kind in its own way. */
function again(f: Failed): Error {
  if (f.kind === "Refusal") return new Refusal(f.status!, f.says, f.more);
  if (f.kind === "NoSuch") return Object.assign(Object.create(NoSuch.prototype) as Error, { message: f.says });
  if (f.kind === "Stale") return Object.assign(Object.create(Stale.prototype) as Error, { message: f.says, next: f.next ?? [], clash: f.clash });
  return Object.assign(f.kind === "Mistake" ? new Mistake(f.says, f.next) : new Error(f.says), f.waiting === undefined ? {} : { waiting: f.waiting });
}
export function failed(e: unknown): Failed {
  const x = e as Error & { next?: string[]; clash?: Clash; waiting?: unknown }, says = x?.message ?? String(e);
  if (e instanceof Refusal) return { kind: "Refusal", says, status: e.status, more: e.more };
  if (e instanceof Stale) return { kind: "Stale", says, next: x.next!, clash: x.clash! };
  if (e instanceof NoSuch) return { kind: "NoSuch", says };
  return { kind: e instanceof Mistake ? "Mistake" : "Error", says, ...(x.next?.length ? { next: x.next } : {}), ...(x.waiting === undefined ? {} : { waiting: x.waiting }) };
}

interface Going { worker: Worker; asked: Map<number, { yes: (v: unknown) => void; no: (e: Error) => void }> }
export class Apart {
  #o: Omit<Beside, "lane"> & { books: Books; fresh: () => void; tell: (e: Told) => void }; #lanes = new Map<Lane, Going>(); #n = 0; #shut = false;
  constructor(o: Omit<Beside, "lane"> & { books: Books; fresh: () => void; tell: (e: Told) => void }) { this.#o = o; this.#lane("look"); }

  #lane(lane: Lane): Going {
    const had = this.#lanes.get(lane); if (had) return had;
    const { root, home, plain, books } = this.#o, worker = new Worker(new URL("./aside.ts", import.meta.url), { workerData: { root, home, plain, lane } satisfies Beside, execArgv: ["--import", new URL("../cli/strip.js", import.meta.url).href] }), g: Going = { worker, asked: new Map() };
    worker.unref();
    worker.on("message", (m: Back) => {
      if ("tell" in m) { if (m.tell.type !== "changed" || books.heard(m.tell.agent!, m.tell.revision ?? "")) this.#o.tell(m.tell); return; }
      if ("known" in m) { for (const [agent, revision] of Object.entries(m.known)) books.heard(agent, revision); return; }
      if ("stale" in m) return books.stale(); if ("fresh" in m) return this.#o.fresh();
      const a = g.asked.get(m.id); if (!a) return; g.asked.delete(m.id);
      if (m.failed) a.no(again(m.failed)); else a.yes(m.bytes ? new Bytes(m.bytes, m.type) : new Json(m.json!));
    });
    // It is started again at the next ask. Whoever waits hears of it.
    const gone = (says: string) => { if (this.#lanes.get(lane) === g) this.#lanes.delete(lane); for (const a of g.asked.values()) a.no(new Error(says)); g.asked.clear(); };
    worker.on("error", (e) => gone((e as Error)?.message ?? "It stopped")); worker.on("exit", () => gone(this.#shut ? "Patchbay was closed" : "It stopped before it was done"));
    this.#lanes.set(lane, g); return g;
  }
  run(lane: Lane, route: Route, ask: Ask): Promise<unknown> {
    const { from, q, ...rest } = ask; let revision: string | undefined; try { revision = from(); } catch { /* The route says so, where it needs one. */ }
    const g = this.#lane(lane), id = ++this.#n, { turn, turns } = this.#o.books;
    return new Promise((yes, no) => { g.asked.set(id, { yes, no }); g.worker.postMessage({ id, at: route.at, ask: { ...rest, q: q.toString(), ...(revision === undefined ? {} : { from: revision }) }, turn, fresh: turns } satisfies Sent); });
  }
  hint(hint: "look" | "began" | "worked", agent: string, was?: Stood): void { this.#lane("look").worker.postMessage({ hint, agent, ...(was ? { was } : {}) } satisfies Hint); }
  /** What is being written is written to its end, for as long as somebody closing a window would wait. */
  async close(): Promise<void> {
    this.#shut = true; await Promise.all([...this.#lanes.values()].map((g) => new Promise<void>((done) => { const t = setTimeout(() => void g.worker.terminate(), 3000); g.worker.once("exit", () => { clearTimeout(t); done(); }); g.worker.postMessage({ hint: "stop", agent: "" } satisfies Hint); })));
  }
}
