// A case going its way through the picture: a signal at an even pace, standing where something is done, and stopping where a
// person is asked until somebody answers. The scene takes it along with its own frames.
import type { Test } from "../../../src/blueprint/types.ts";
import type { Beat, Play, WhatIf } from "../../../src/path/index.ts";
import { store } from "../lib/store.ts";
import type { Scene } from "./scene.ts";

export interface Slot { from: number; go: number; stand: number }
export type Says = "yes" | "no" | "nobody";
export interface Shown { play: Play | null; test: Test | null; what: WhatIf | null; i: number; on: boolean; waiting: boolean; end: boolean; speed: number; /** Where each place stands on the time line, 0 to 1. */ ticks: number[] }
/** After what was just changed is on the screen. */
export const soon = (f: () => void) => typeof requestAnimationFrame === "undefined" ? void setTimeout(f) : void requestAnimationFrame(() => setTimeout(f));
const PACE = 460, clamp = (a: number, v: number, b: number) => Math.max(a, Math.min(b, v));
/** How a person answered in a case as it is now. */
export const answered = (b: Beat): Says => b.state === "refused" ? "no" : b.state === "asking" || b.state === "failed" ? "nobody" : "yes";
/** Seconds for each beat: the way there by its length, then a moment at the place itself. */
export function cut(beats: Beat[], long: (line: string) => number): Slot[] {
  let t = 0; return beats.map((b) => { const way = b.lines.reduce((n, l) => n + long(l), 0), go = way ? clamp(.22, way / PACE, 1.5) : 0, stand = b.takes !== undefined || b.gives !== undefined || b.says ? .75 : .4, s = { from: t, go, stand }; t += go + stand; return s; });
}

export class Player {
  readonly shown = store<Shown>({ play: null, test: null, what: null, i: 0, on: false, waiting: false, end: false, speed: 1, ticks: [] });
  at = 0; slots: Slot[] = []; private passed = new Set<number>(); private walked = { play: null as Play | null, i: -1 }; private follow = true; private scene: Scene;
  /** How far along the whole of it, 0 to 1: at every frame it moves. */ moved: (share: number) => void = () => {}; /** A place is reached, or left. */ reached: (b: Beat, how: "in" | "out", i: number) => void = () => {};
  constructor(scene: Scene) { this.scene = scene; this.begin(); }
  begin() { this.scene.lead = (dt) => this.frame(dt); this.scene.byHand = () => this.loose(); }
  /** Nothing drives the picture any more. */
  end() { this.stop(); this.scene.lead = null; this.scene.byHand = () => {}; }
  get all() { const s = this.slots.at(-1); return s ? s.from + s.go + s.stand : 0; }

  /** Another case, or the same one gone another way: then it goes on from where it is. */
  load(play: Play, more: { test?: Test | null; what?: WhatIf | null; keep?: number; still?: boolean } = {}) {
    const { scene } = this, ids = play.beats.map((b) => b.station), i = clamp(0, more.keep ?? 0, Math.max(0, play.beats.length - 1)), n = ++this.n; scene.reveal(ids); this.follow = true; this.walked.i = -1;
    const lay = () => { this.slots = cut(play.beats, (l) => scene.long(l)); const s = this.slots[i], all = this.all || 1; this.at = more.keep !== undefined && s ? s.from + s.go + .16 : 0; this.shown.set({ ticks: this.slots.map((q) => (q.from + q.go) / all) }); };
    lay(); this.passed = new Set(more.keep !== undefined ? Array.from({ length: i + 1 }, (_, n) => n) : []);
    this.shown.set({ play, test: more.test ?? null, what: more.what ?? null, i, waiting: false, end: false, on: false }); this.put();
    // It sets off once everything it goes through is unfolded.
    scene.ready(() => { if (n !== this.n) return; lay(); this.walked.i = -1; this.shown.set({ on: !more.still && play.beats.length > 0 }); this.put(); });
  }
  private n = 0;
  stop() { this.n++; this.shown.set({ play: null, test: null, what: null, i: 0, on: false, waiting: false, end: false, ticks: [] }); this.slots = []; this.at = 0; this.scene.trail = null; this.scene.touch(); }
  play() { const s = this.shown.get(); if (!s.play) return; if (s.end) { this.at = 0; this.passed.clear(); } if (s.waiting) this.passed.add(s.i); this.follow = true; this.shown.set({ on: true, waiting: false, end: false }); this.scene.touch(); }
  /** Somebody has answered: that is seen first, and it goes on a frame later. */
  answer() { const s = this.shown.get(), n = this.n; if (!s.waiting) return this.play(); this.passed.add(s.i); this.shown.set({ waiting: false }); soon(() => { const now = this.shown.get(); if (n === this.n && !now.on && !now.waiting && now.i === s.i) this.play(); }); }
  pause() { this.shown.set({ on: false }); }
  toggle() { this.shown.get().on ? this.pause() : this.play(); }
  /** To a place in it: it stands there. */
  to(i: number) { const n = clamp(0, i, this.slots.length - 1), s = this.slots[n]; if (!s) return; this.at = s.from + s.go; this.stood(n); }
  by(n: number) { this.to(this.shown.get().i + n); }
  /** Pulled along the time line. */
  pull(share: number) { this.at = clamp(0, share, 1) * this.all; this.stood(this.index()); }
  private stood(i: number) { this.passed = new Set(Array.from({ length: i }, (_, n) => n)); this.follow = true; const b = this.shown.get().play?.beats[i], there = !!b && this.at >= (this.slots[i]?.from ?? 0) + (this.slots[i]?.go ?? 0) - 1e-6; this.shown.set({ on: false, end: false, waiting: there && this.asks(i) }); this.put(); }
  speed(n: number) { this.shown.set({ speed: n }); }
  /** Moved by hand: the picture is left where the hand put it. */
  loose() { this.follow = false; }

  private asks(i: number) { const b = this.shown.get().play?.beats[i]; return !!b && this.scene.path?.stations.find((s) => s.id === b.station)?.kind === "ask"; }
  private index() { let i = this.shown.get().i; const s = this.slots; if (!s[i] || s[i]!.from > this.at) i = 0; while (i < s.length - 1 && s[i + 1]!.from <= this.at) i++; return i; }
  private frame(dt: number): boolean {
    const s = this.shown.get(); if (!s.play || !s.on || !this.slots.length) return false; const was = s.i, before = this.at; this.at = Math.min(this.all, this.at + dt * s.speed); let i = this.index();
    // It stops at each person on the way, however long the frame was.
    for (let n = was; n <= i; n++) { const q = this.slots[n]!, there = q.from + q.go + .15; if (this.at >= there && !this.passed.has(n) && this.asks(n)) { this.at = there; i = n; this.shown.set({ i, on: false, waiting: true }); this.put(); this.reached(s.play.beats[n]!, "in", n); return true; } }
    for (let n = was; n <= i; n++) { const q = this.slots[n]!, there = q.from + q.go, b = s.play.beats[n]!; if (before <= there && this.at > there) this.reached(b, "in", n); if (n < i) this.reached(b, "out", n); }
    const end = this.at >= this.all; if (end) this.reached(s.play.beats[i]!, "out", i); if (i !== was || end) this.shown.set({ i, ...(end ? { on: false, end } : {}) }); this.put(); return true;
  }
  /** Shows where it is in the picture. */
  private put() {
    const { scene } = this, s = this.shown.get(); if (!s.play || !this.slots.length) return; const i = this.index(), b = s.play.beats[i]!, q = this.slots[i]!, share = q.go && !scene.calm ? clamp(0, (this.at - q.from) / q.go, 1) : 1; if (s.i !== i) this.shown.set({ i });
    if (this.walked.play !== s.play || this.walked.i !== i || !scene.trail) { const done = new Set<string>(), states = new Map<string, Beat["state"]>(); for (let n = 0; n < i; n++) { const x = s.play.beats[n]!; for (const l of x.lines) done.add(l); states.set(x.station, x.state); } this.walked = { play: s.play, i }; scene.trail = { done, states, lines: b.lines, share, here: b.station, state: b.state }; }
    scene.trail.share = share; if (this.follow) scene.follow(); this.moved(this.all ? (scene.calm ? q.from + q.go : this.at) / this.all : 0); scene.touch();
  }
}
