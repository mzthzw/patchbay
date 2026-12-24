// The page's side of the worker, and what came of it: every path with the ways it was arranged, so coming back to one costs nothing.
import { SIZE, type Path } from "../../../src/path/index.ts";
import { face, width } from "../lib/measure.ts";
import { Desk, lays, type Laid, type Letters, type Measure, type Port, type Room } from "./work.ts";

const FS = SIZE.font; export const measure: Measure = (s, bold) => width(s, bold ? 600 : 400) * FS;
function table(): Letters { const all = Array.from({ length: 352 }, (_, i) => String.fromCodePoint(32 + i)), of = (w: number) => all.map((c) => width(c, w)); return { n: face.get().n, plain: of(400), bold: of(600), other: width("—", 400) }; }

let desk_: Desk | null | undefined, sent = -1; const numbers = new WeakMap<Path, number>(), kept = new WeakMap<Path, Map<string, Laid>>(); let count = 0;
/** Null where there is no worker, or once it has failed: then the page works things out itself. */
export function desk(): Desk | null {
  if (desk_ === undefined) { desk_ = null; if (typeof Worker !== "undefined") try { const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }), port: Port = { post: (j) => w.postMessage(j), got: () => {} }; w.onmessage = (e) => port.got(e.data); w.onerror = () => { desk_ = null; w.terminate(); for (const f of [...failed]) f(); }; desk_ = new Desk(port); } catch { /* It is done here. */ } }
  if (desk_ && sent !== face.get().n) { sent = face.get().n; desk_.letters(table()); } return desk_;
}
/** Told when the worker is no more: what was asked of it has to be done here. */
export const failed = new Set<() => void>();
export const nextNumber = () => ++count; export const numbered = (p: Path, n: number) => { numbers.set(p, n); }; export const numberOf = (p: Path) => numbers.get(p);

const key = (r: Room, n = face.get().n) => `${n}|${Math.round(r.w)}|${Math.round(r.h)}|${r.flat}|${r.room ? `${r.room.rows},${r.room.air},${r.room.wide},${r.room.down}` : ""}|${r.open.toSorted()}`;
export function keep(p: Path, l: Laid, n?: number) { let m = kept.get(p); if (!m) kept.set(p, m = new Map()); if (m.size > 10) m.delete(m.keys().next().value!); m.set(key(l.room, n), l); }
export const had = (p: Path, r: Room): Laid | undefined => kept.get(p)?.get(key(r));
/** The same things unfolded in another room, to show until it is arranged for this one. */
export const nearly = (p: Path, r: Room): Laid | undefined => { const open = `${r.open.toSorted()}`; return [...kept.get(p)?.values() ?? []].find((l) => `${l.room.open.toSorted()}` === open); };
export function here(p: Path, r: Room): Laid { const was = had(p, r); if (was) return was; const l = lays(p, r, measure); keep(p, l); return l; }
/** Arranged beside the page. False: it cannot be, so do it here. */
export function away(lane: string, p: Path, r: Room, then: (l: Laid) => void): boolean {
  const d = desk(), as = numberOf(p); if (!d?.up || as === undefined) return false; const self = () => { failed.delete(self); then(here(p, r)); }; failed.add(self);
  d.ask(lane, { do: "lay", as, room: r }, (a) => { failed.delete(self); const l = a.laid?.[0]; if (l) keep(p, l, a.n); then(l ?? here(p, r)); }); return true;
}
