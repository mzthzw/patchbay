// The start as a small piece of physics: a plug on its cable, a plate that gives, and a camera. It knows nothing of the
// page. The same steps give the same picture, so it can be run slowly, stopped at a time, and tried in Node.
import { advance, spring, type Spring } from "../../lib/spring.ts";

/** A place in the window is a place in the world times `s`, plus (x, y). At the end s is 1 and both are 0. */
export interface Camera { s: number; x: number; y: number }
export interface Set {
  w: number; h: number;
  /** Middle of the sign in the bar, its width there, and the width of sign and name together. */
  mark: { x: number; y: number; w: number }; brand: number;
  /** How wide sign and name are together when both can be seen, on the size of the bar. */
  word: number;
  /** How the page drew it first: the middle of the sign in the window, and its size against the bar's. */
  from: { x: number; y: number; s: number };
  /** day: from an open socket. short: the mark is whole from the first moment. */
  kind: "day" | "short";
}
/** The sign is drawn on 32 by 32: a plug at the lower left, an open socket at the upper right, and the cable in an S between them, down out of the one and into the other from above. */
export const SIGN = 32, A = { x: 5.6, y: 18.4 }, B = { x: 26.4, y: 13.6 }, R = 3.7, HANG = 24, LINE = 2.8;
/** Kept free on both sides of the name when it is large. */
const SIDE = 20;
/** A plug: where it is on the sign, and how far it is from the plate, 0 being in. */
export interface Plug { x: Spring; y: Spring; lift: Spring; in: boolean }
export type Curve = [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number];

/** How long sign and name stand together before the view draws back, so they can be read. */
export const READ = 440;
const FAR = -96, OUT = 1, near = 1e-3;
const plug = (x: number, y: number, lift: number): Plug => ({ x: spring(x), y: spring(y), lift: spring(lift), in: lift === 0 });
/** Where a cable first turns round on its way down, given how its height goes from point to point. Without a turn: near its start. */
const turn = (a: number, b: number, c: number) => { const q = a - 2 * b + c, h = a - b, d = h * h - q * a; if (d < 0 || Math.abs(q) < 1e-6) return .2; const p = (h - Math.sqrt(d)) / q; return p > 0 && p < 1 ? p : .2; };
export interface Point { x: number; y: number }
export const along = ([x0, y0, x1, y1, x2, y2, x3, y3]: Curve, p: number): Point => { const q = 1 - p, a = q * q * q, b = 3 * q * q * p, c = 3 * q * p * p, d = p * p * p; return { x: a * x0 + b * x1 + c * x2 + d * x3, y: a * y0 + b * y1 + c * y2 + d * y3 }; };
const kick = (s: Spring, v: number) => { s.v += v; };

export class Scene {
  /** Milliseconds since it began. */
  t = 0;
  a: Plug; b: Plug;
  /** When the first plug touched, the second one was let go, both were in, and the view began to draw back. 0: not yet. */
  touched = 0; sent = 0; joined = 0; back = 0;
  /** The plate under a push, the way the cable leaves the first plug (-90 is up, 90 down) and the way it comes to the second (90 from below, 270 from above), how far it bends, and the pull on its way along it. */
  dip = spring(0); turn: Spring; end: Spring; hang: Spring; pull = -1;
  /** How much of the name is cut into the plate, and how much of the second socket can be seen. */
  name = spring(0); other: Spring;
  fast = false;
  private ls: Spring; private mx: Spring; private my: Spring; /** Where the view is being taken. It moves too, so the view sets off as gently as it arrives. */ private readonly aim: { ls: Spring; mx: Spring; my: Spring }; private readonly set: Set; private readonly middle: { x: number; y: number };

  constructor(set: Set) {
    this.set = set; const whole = set.kind === "short"; this.a = whole ? plug(A.x, A.y, 0) : plug(A.x + 1.5, FAR, OUT); this.b = whole ? plug(B.x, B.y, 0) : plug(A.x + 6, FAR * 1.6, OUT); this.turn = spring(whole ? 90 : -90); this.end = spring(whole ? 270 : 90); this.hang = spring(whole ? HANG : 0); this.other = spring(whole ? 1 : 0);
    this.ls = spring(Math.log(set.from.s)); this.mx = spring(set.from.x); this.my = spring(set.from.y); this.aim = { ls: spring(this.ls.x), mx: spring(set.from.x), my: spring(set.from.y) }; this.middle = whole ? { x: set.from.x, y: set.from.y } : { x: set.w / 2, y: set.h * .46 }; if (whole) this.touched = this.sent = this.joined = 1e-3;
  }
  /** Close enough for sign and name to fill the middle of the window. */
  private get close() { return Math.min(5.6, (this.set.w - 2 * SIDE) / this.set.word); }
  /** Whether all of the name is inside the window where the view stands now. */
  private get fits() { const { mark, word, w } = this.set, c = this.camera; return (mark.x - mark.w / 2 + word) * c.s + c.x < w - SIDE + 3; }

  /** `go`: all the page needs is there. `lost`: nothing answers, so the cable stays out. */
  step(dt: number, { go, lost }: { go: boolean; lost: boolean }) {
    this.t += dt * 1000; if (this.fast) { this.rush(dt); return; } const { t, a, b, set } = this, half = set.mark.w / 2;
    if (set.kind === "day") {
      // The first comes down, stops short of the plate, and goes in.
      if (!a.in) { if (lost) { a.x.to = A.x + 5; a.y.to = A.y - 4; a.lift.to = OUT; } else { a.x.to = A.x; a.y.to = t < 400 ? A.y - 2.4 : A.y; a.lift.to = t < 400 ? OUT : 0; if (t > 400 && a.lift.x < .06) { a.in = true; a.lift.x = a.lift.to = a.lift.v = 0; a.x.x = A.x; this.touched = t; this.pull = 0; kick(this.dip, 46); } } }
      // The pull runs along the cable and brings the other end down.
      else if (!this.sent && t > this.touched + 100) { this.sent = t; b.x.to = B.x; b.y.to = B.y - 3; kick(b.x, 60); }
    }
    if (this.sent && !b.in) { if (lost) { b.x.to = B.x + 4.5; b.y.to = B.y - 5; b.lift.to = OUT; } else { const down = t > this.sent + 150; b.x.to = B.x; b.y.to = down ? B.y : B.y - 3; b.lift.to = down ? 0 : OUT; if (down && b.lift.x < .06) { b.in = true; b.lift.x = b.lift.to = b.lift.v = 0; this.joined = t; kick(this.dip, 30); kick(this.hang, 70); } } }
    else if (b.in && lost && !this.back) { b.in = false; this.joined = 0; }
    const still = !a.in && lost ? 9 : 17; advance(a.x, dt, still, .7, near); advance(a.y, dt, still, .8, near); advance(a.lift, dt, 30, 1, near); advance(b.x, dt, 13, .8, near); advance(b.y, dt, lost ? 9 : 16, .82, near); advance(b.lift, dt, 30, 1, near);
    if (this.pull >= 0 && (this.pull += dt / .15) > 1.3) this.pull = -1;
    if (this.touched) { this.turn.to = 90; this.hang.to = HANG; this.other.to = 1; } if (this.sent) this.end.to = 270; advance(this.turn, dt, 12, .72, near); advance(this.end, dt, 13, .8, near); advance(this.hang, dt, 14, .42, near); advance(this.other, dt, 14, 1, near); advance(this.dip, dt, 34, .5, near);
    // The name follows once the second plug is on its way. Where the bar has no room for it, it goes as the view draws back.
    const alone = set.brand <= set.mark.w + 1; this.name.to = this.back && alone ? 0 : (this.joined || this.sent && t > this.sent + 110) && (this.name.to || this.fits) ? 1 : 0; advance(this.name, dt, !this.name.to ? 26 : set.kind === "short" || alone ? 17 : 11, 1, near);

    if (!this.back && this.joined && t > this.joined + (set.kind === "day" ? READ : 0) && (set.kind === "short" || !alone || this.name.x > .95) && go && !lost) this.back = t;
    const { aim } = this; if (this.back) { aim.ls.to = 0; aim.mx.to = set.mark.x; aim.my.to = set.mark.y; }
    else if (set.kind === "day" && this.touched && t > this.touched + 30) { const s = this.close, all = set.word; aim.ls.to = Math.log(s); aim.mx.to = this.middle.x - all / 2 * s + half * s; aim.my.to = this.middle.y; }
    const w = this.back ? (set.kind === "day" ? 15 : 34) : alone ? 24 : 13; advance(aim.ls, dt, w, 1, 4e-4); advance(aim.mx, dt, w, 1, .05); advance(aim.my, dt, w, 1, .05); this.ls.to = aim.ls.x; this.mx.to = aim.mx.x; this.my.to = aim.my.x; advance(this.ls, dt, w, 1, 4e-4); advance(this.mx, dt, w, 1, .05); advance(this.my, dt, w, 1, .05);
  }
  /** Somebody wants to get on: everything goes to its end from where it is, in about a fifth of a second. */
  hurry() { if (this.fast) return; this.fast = true; const { a, b } = this, t = this.t || 1e-3; this.touched ||= t; this.sent ||= t; this.joined ||= t; this.back ||= t; a.in = b.in = true; a.x.to = A.x; a.y.to = A.y; b.x.to = B.x; b.y.to = B.y; a.lift.to = b.lift.to = this.dip.to = 0; this.pull = -1; this.turn.to = 90; this.end.to = 270; this.hang.to = HANG; this.other.to = 1; this.name.to = this.set.brand <= this.set.mark.w + 1 ? 0 : 1; this.ls.to = this.aim.ls.x = this.aim.ls.to = 0; this.mx.to = this.set.mark.x; this.my.to = this.set.mark.y; }
  private rush(dt: number) { const { a, b } = this; for (const s of [a.x, a.y, a.lift, b.x, b.y, b.lift, this.dip, this.turn, this.end, this.hang, this.other, this.name]) advance(s, dt, 34, 1, near); advance(this.ls, dt, 28, 1, 1e-3); advance(this.mx, dt, 28, 1, .2); advance(this.my, dt, 28, 1, .2); }
  /** The plate gives under a push, so all that is on it goes with it. */
  get camera(): Camera { const s = Math.exp(this.ls.x) * (1 - this.dip.x * .0045), { mark } = this.set; return { s, x: this.mx.x - mark.x * s, y: this.my.x + this.dip.x * .9 - mark.y * s }; }
  /** How far its colours have gone back to ink. */
  get rest() { return this.back ? Math.max(0, 1 - Math.max(0, this.ls.x) / 1.1) : 0; }
  /** The sign comes into its corner, and the words of the bar with it. */
  get landing() { return !!this.back && this.ls.x < .055; }
  /** Near enough to its corner for the cables to go down the margin and cross no word. */
  get near() { return !!this.back && this.ls.x < .3; }
  get home() { return !!this.back && this.ls.x === 0 && this.mx.x === this.set.mark.x && this.my.x === this.set.mark.y && this.dip.x === 0; }

  /** Where the cables to the page leave it, in the window: the lowest point of its own. */
  get foot() { const c = this.camera, line = this.cable(), [, y0, , y1, , y2, , y3] = line, k = this.set.mark.w / SIGN, p = turn(y1 - y0, y2 - y1, y3 - y2), { x, y } = along(line, p); return { x: (this.set.mark.x + (x - SIGN / 2) * k) * c.s + c.x, y: (this.set.mark.y + (y - SIGN / 2) * k) * c.s + c.y }; }

  /** The cable on the sign's own 32 by 32, from the first plug to the second or to the hand above the window. */
  cable(): Curve {
    const { a, b } = this, way = this.turn.x * Math.PI / 180, free = Math.min(1, Math.max(0, (this.turn.x + 90) / 150)), ax = a.x.x + Math.cos(way) * R, ay = a.y.x + Math.sin(way) * R, from = this.end.x * Math.PI / 180, on = Math.min(1, Math.max(0, (this.end.x - 90) / 60)) * R, bx = b.x.x + Math.cos(from) * on, by = b.y.x + Math.sin(from) * on;
    const taut = Math.hypot(bx - ax, by - ay) / 3, one = taut + (Math.max(4, this.hang.x) - taut) * free, two = taut + (Math.max(4, this.hang.x) - taut) * free; return [ax, ay, ax + Math.cos(way) * one, ay + Math.sin(way) * one, bx + Math.cos(from) * two, by + Math.sin(from) * two, bx, by];
  }
}
