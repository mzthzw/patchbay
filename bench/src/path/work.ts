// What is heavy about a path: making it from a blueprint, and arranging it in the room it has. Plain data in and out, so it
// runs beside the page. Without a worker (in a test, or where one cannot start) the page does the same itself.
import { arrange, layout, path, unfolded, type Fit, type Known, type Layout, type Path } from "../../../src/path/index.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";

/** How wide each letter is at one pixel: plain and bold, from the 32nd on, and those outside of that. The page measures, the worker adds up. */
export interface Letters { n: number; plain: number[]; bold: number[]; other: number }
/** What is unfolded, in what room. `flat`: no air for its height. `room`: arranged as it was, only laid out again. */
export interface Room { open: string[]; w: number; h: number; flat: boolean; room?: Fit }
export interface Laid { room: Room; fit: Fit; plan: Layout }
export type Job = { do: "hello" } | { do: "letters"; letters: Letters } | { do: "make"; id: number; as: number; blueprint: Blueprint; known: Known; /** `agent`: only for what was unfolded in it; else as it is at first. */ rooms: Room[] } | { do: "take"; as: number; path: Path } | { do: "lay"; id: number; as: number; room: Room };
export type Answer = { id: number; path?: Path; laid?: Laid[]; /** The letters it was arranged by. */ n?: number; bad?: string };
export type Measure = NonNullable<Fit["measure"]>;

export function lays(p: Path, room: Room, measure?: Measure): Laid {
  const open = new Set(room.open), had = new Map<string, string[]>(), by = { had, ...(measure ? { measure } : {}) }, fit: Fit = room.room ? { ...room.room, ...by } : { ...arrange(p, open, room.w, room.h, measure), ...by }; if (room.flat && !room.room) fit.air = 0;
  const { had: _, measure: __, ...plain } = fit; return { room, fit: plain, plan: layout(p, open, fit) };
}
/** How high a window for this drawing is, as part of a page: what it needs at full size, within what the page has for it. */
export const tallFor = (l: Laid, least: number, most: number) => Math.round(Math.max(least, Math.min(most, l.plan.h)));
export const adds = (l: Letters, px: number): Measure => (s, bold) => { const all = bold ? l.bold : l.plain; let n = 0; for (const c of s) n += all[c.codePointAt(0)! - 32] ?? l.other; return n * px; };

/** The other side of the wall. */
export function works(px: number): (j: Job) => Answer | undefined {
  const paths = new Map<number, Path>(); let measure: Measure | undefined, n = -1;
  const put = (as: number, p: Path) => { paths.set(as, p); if (paths.size > 14) paths.delete(paths.keys().next().value!); };
  return (j) => {
    if (j.do === "hello") return { id: 0 }; if (j.do === "letters") { measure = adds(j.letters, px); n = j.letters.n; return undefined; } if (j.do === "take") { put(j.as, j.path); return undefined; }
    try {
      if (j.do === "lay") { const p = paths.get(j.as); return p ? { id: j.id, n, laid: [lays(p, j.room, measure)] } : { id: j.id, bad: "gone" }; }
      const p = path(j.blueprint, j.known), first = [...unfolded(p)]; put(j.as, p);
      return { id: j.id, n, path: p, laid: j.rooms.map((r) => lays(p, r.open.length ? r : { ...r, open: first }, measure)) };
    } catch (e) { return { id: j.id, bad: e instanceof Error ? e.message : String(e) }; }
  };
}

export interface Port { post(j: Job): void; /** Set by the desk. */ got: (a: Answer) => void }
/** One question at a time for each matter, and of those that wait only the newest is asked. An answer that a newer question has overtaken is dropped. */
export class Desk {
  /** It has answered once. Starting one takes far longer than any path does, so until then the page does not wait for it. */ up = false; readonly begun: Promise<void>; private n = 0; private lanes = new Map<string, { last: number; out: number; next: (() => void) | null }>(); private done = new Map<number, { lane: string; then: (a: Answer) => void }>(); private port: Port;
  constructor(port: Port) { this.port = port; let begun = () => {}; this.begun = new Promise((go) => { begun = go; }); port.got = (a) => { this.up = true; begun(); this.got(a); }; port.post({ do: "hello" }); }
  /** Made on the page: from now on it can be arranged here as well. */ take(as: number, path: Path) { this.port.post({ do: "take", as, path }); }
  letters(letters: Letters) { this.port.post({ do: "letters", letters }); }
  ask(lane: string, job: { do: "make"; as: number; blueprint: Blueprint; known: Known; rooms: Room[] } | { do: "lay"; as: number; room: Room }, then: (a: Answer) => void) {
    const id = ++this.n, l = this.lanes.get(lane) ?? { last: 0, out: 0, next: null }; this.lanes.set(lane, l); l.last = id;
    const go = () => { l.out = id; l.next = null; this.done.set(id, { lane, then }); this.port.post({ ...job, id }); }; if (l.out) l.next = go; else go();
  }
  /** What is asked is no longer wanted. */
  drop(lane: string) { const l = this.lanes.get(lane); if (l) { l.last = ++this.n; l.next = null; } }
  private got(a: Answer) { const q = this.done.get(a.id); if (!q) return; this.done.delete(a.id); const l = this.lanes.get(q.lane)!; l.out = 0; const { next } = l; next?.(); if (l.last === a.id) q.then(a); }
}
