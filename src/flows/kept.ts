// What is kept of a run, and who is working on it. One document for each run, written only by the worker that holds it.
//
//   flow/run/<run>              the run: its marks, clocks and dates, and the worker that has it
//   flow/due/<time>/<run>       when to look at it next. Written before the run is, so none is ever forgotten
//   flow/note/<run>/<id>        an answer, a new date or a stop, waiting to be taken in
//   flow/one/<flow>/<value>     which run has this value
//   flow/def/<flow>/<version>   the flow as it was when a run began
//   flow/got/<run>/<step>       an answer too long to keep in the run
//   flow/wait/<event>/<run>     runs that wait for an event
//   flow/event/<event>/<id>     events that came, kept for a while in case the run is not waiting yet
//   flow/held/<thing>/<n>       the chain of who held it
//   flow/device/<device>        how far the notes of a device have been taken in
import { createHash, randomUUID } from "node:crypto";
import type { Person, Store } from "../runtime/ports.ts";
import type { Who } from "../rules/types.ts";
import type { Ticking } from "./time.ts";
import { iso } from "./time.ts";
import type { Run, RunMark } from "./types.ts";

export interface Answer { person: Person; yes: boolean; form?: Record<string, unknown>; at: string; note: string }
export interface Asked {
  /** Which of those who must answer it has got to. */
  i: number;
  answers: Answer[];
  since?: string; until?: string;
  /** The question is out. */
  sent?: true;
  /** Times it was sent again. */
  again: number;
  /** Asked as well, once it was late. */
  more?: Who; told?: true;
  label?: string; ids?: string[];
  /** Tries that failed to reach them. */
  missed?: number; retry?: string;
}
export interface Question { who: Who; say: string; within?: string | undefined; late?: { ask: Who } | undefined; not?: string[] | undefined; rule?: string | undefined }
export interface Mark {
  /** `sending`: it may have been done, and nobody knows yet. `unsure`: a person is asked whether it was. `left`: given up for something else. */
  s: "begun" | "sending" | "unsure" | "waiting" | "again" | "done" | "skipped" | "failed" | "undone" | "left";
  /** When it began, and when it was over. */
  b: string; t?: string;
  /** The order things were done in. */
  n?: number;
  got?: unknown; kept?: string;
  says?: string; go?: string;
  tries?: number; until?: string; maybe?: true;
  /** When it was first sent, and how often since then with nothing said in between. */
  sent?: string; twice?: number;
  asks?: Asked; questions?: Question[];
  yes?: { rule?: string; by: Person; at: string }[];
  event?: string; run?: string;
  /** Clocks it stopped, to be set going after it. */
  paused?: string[];
}
export interface Doc {
  id: string; flow: string; version: string; key?: string;
  input: Record<string, unknown>; person?: Person; start: string;
  /** The run that started it, and the step there. */
  parent?: { run: string; path: string };
  state: Run["state"]; started: string; /** Its days count from here, once it was set going again. */ since?: string; ended?: string; says?: string;
  marks: Record<string, Mark>;
  n: number; calls: number;
  dates: Record<string, string>;
  moves: { name: string; was: Record<string, string>; paths: string[]; done?: true }[];
  clocks: Record<string, Ticking>;
  undo?: { says: string; at: string; paths: string[]; bad: string[]; done?: true };
  /** Answers that came before their question. */
  early: (Answer & { step: string })[];
  /** Notes that were taken in, so that none counts twice. */
  notes: string[];
  clash: { step: string; person: string; at: string; says: string; note: string }[];
  waits: { path: string; on: "person" | "time" | "event"; who?: string; until?: string }[];
  next?: string; due?: string;
  lease?: { by: string; until: string };
}
export type Note = { id: string; at: string } & ({ answer: string; person: Person; yes: boolean; form?: Record<string, unknown>; from?: string } | { stop: string } | { date: string; to: string; by?: string } | { again: string } | { moveTo: string });

export const sha = (v: unknown): string => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
export const short = (v: unknown): string => sha(v).slice(0, 20);
export const runKey = (id: string) => `flow/run/${id}`;
export const dueKey = (at: string, id: string) => `flow/due/${at}/${id}`;
export const LEASE = 60_000;

/** Somebody else has the run now: nothing more may be done here. */
export class Lost extends Error { override name = "Lost"; constructor() { super("another worker has this run"); } }

/** One worker's hold on one run. Every write says which version it changes, so a worker that was away too long writes nothing. */
export class Hold {
  doc: Doc; #store: Store; #version: string; #now: () => number; #by: string; #lost: unknown; #writing: Promise<void> = Promise.resolve(); #queued: Promise<void> | undefined; #beat: ReturnType<typeof setInterval>;
  constructor(store: Store, doc: Doc, version: string, now: () => number, by: string) {
    this.#store = store; this.doc = doc; this.#version = version; this.#now = now; this.#by = by;
    // A long call keeps its hold while it runs.
    this.#beat = setInterval(() => { this.save().catch(() => {}); }, LEASE / 3); this.#beat.unref?.();
  }
  static async take(store: Store, id: string, now: () => number): Promise<Hold | { doc: Doc } | undefined> {
    for (let tries = 0; tries < 5; tries++) {
      const had = await store.get(runKey(id));
      if (!had) return undefined;
      const doc = had.value as Doc, at = now();
      if (doc.lease && Date.parse(doc.lease.until) > at) return { doc };
      const by = randomUUID(), until = iso(at + LEASE);
      await store.set(dueKey(until, id), 1);
      const version = await store.set(runKey(id), { ...doc, lease: { by, until }, due: until }, { if: had.version });
      if (version) { if (doc.due && doc.due !== until) await store.delete(dueKey(doc.due, id)); return new Hold(store, { ...doc, lease: { by, until }, due: until }, version, now, by); }
      // The key just written stays: whoever got there first may have written the same one. One too many does no harm.
    }
    const had = await store.get(runKey(id));
    return had && { doc: had.value as Doc };
  }
  /** Saves what the run is now. Calls that come while one is being written share the next. */
  save(): Promise<void> { return (this.#queued ??= this.#writing.then(() => { this.#queued = undefined; return (this.#writing = this.#write()); })); }
  async #write(): Promise<void> {
    if (this.#lost) throw this.#lost;
    try {
      if (this.doc.lease) this.doc.lease = { by: this.#by, until: iso(this.#now() + LEASE) };
      const v = await this.#store.set(runKey(this.doc.id), this.doc, { if: this.#version });
      if (!v) throw new Lost();
      this.#version = v;
    } catch (e) { this.#lost = e; clearInterval(this.#beat); throw e; }
  }
  /** Lets go of it, to be looked at again at `next`. */
  async release(next: string | undefined): Promise<void> {
    clearInterval(this.#beat);
    const old = this.doc.due;
    if (next) { await this.#store.set(dueKey(next, this.doc.id), 1); this.doc.due = next; this.doc.next = next; } else { delete this.doc.due; delete this.doc.next; }
    delete this.doc.lease;
    await this.save();
    if (old && old !== next) await this.#store.delete(dueKey(old, this.doc.id));
  }
  drop(): void { clearInterval(this.#beat); }
}

const SHOWN: Record<Mark["s"], RunMark["state"]> = { begun: "running", sending: "running", unsure: "waiting", waiting: "waiting", again: "waiting", done: "done", skipped: "skipped", failed: "failed", undone: "undone", left: "skipped" };
export const idOf = (path: string) => path.split(/[/.]/).at(-1)!.replace(/[#[].*$/, "").replace(/^~+(\d+~)?/, "");
export function view(d: Doc, clocks: Run["clocks"]): Run {
  /** What was left because something in it failed has failed. */
  const broke = (path: string, m: Mark) => m.s === "left" && !m.go && d.state === "stuck" && Object.entries(d.marks).some(([p, x]) => x.s === "failed" && p.startsWith(path) && /^[./#[]/.test(p.slice(path.length)));
  const steps = Object.entries(d.marks).map(([path, m]): RunMark => ({
    id: idOf(path), path, state: broke(path, m) ? "failed" : SHOWN[m.s], at: m.t ?? m.b, ...(m.t ? { ms: Date.parse(m.t) - Date.parse(m.b) } : {}), ...(m.got === undefined ? {} : { got: m.got }), ...(m.says ? { says: m.says } : {}),
  }));
  const w = d.waits.find((x) => x.on === "person") ?? d.waits[0], over = d.state === "done" || d.state === "stuck" || d.state === "stopped";
  return {
    id: d.id, flow: d.flow, ...(d.key === undefined ? {} : { key: d.key }), state: d.state, at: over ? [] : [...new Set(d.waits.map((x) => idOf(x.path)))], started: d.started, version: d.version, steps,
    ...(!over && d.next ? { next: d.next } : {}), ...(!over && w ? { waits: { on: w.on, ...(w.who ? { who: w.who } : {}), ...(w.until ? { until: w.until } : {}) } } : {}),
    ...(d.says ? { says: d.says } : {}), ...(d.ended ? { ended: d.ended } : {}), ...(Object.keys(d.dates).length ? { dates: d.dates } : {}), ...(clocks && Object.keys(clocks).length ? { clocks } : {}),
  };
}
