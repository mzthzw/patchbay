// The start as a small piece of physics: a plug on its cable, a plate that gives, and a camera. It knows nothing of the
// page. The same steps give the same picture, so it can be run slowly, stopped at a time, and tried in Node.
import { advance, spring, type Spring } from "../../lib/spring.ts";

/** A place in the window is a place in the world times `s`, plus (x, y). At the end s is 1 and both are 0. */
export interface Camera { s: number; x: number; y: number }
export interface Set {
  w: number; h: number;
  /** Middle of the sign in the bar, its width there, and the width of sign and name together. */
  mark: { x: number; y: number; w: number }; brand: number;
  /** How the page drew it first: the middle of the sign in the window, and its size against the bar's. */
  from: { x: number; y: number; s: number };
  /** day: from an open socket. short: the mark is whole from the first moment. */
  kind: "day" | "short";
}
/** The sign is drawn on 32 by 32: two rings and the cable hanging between them. */
export const SIGN = 32, A = { x: 7.5, y: 9 }, B = { x: 24.5, y: 9 }, R = 4.6, HANG = 17;
/** A plug: where it is on the sign, and how far it is from the plate, 0 being in. */
export interface Plug { x: Spring; y: Spring; lift: Spring; in: boolean }
export type Curve = [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number];

const FAR = -96, OUT = 1, near = 1e-3;
const plug = (x: number, y: number, lift: number): Plug => ({ x: spring(x), y: spring(y), lift: spring(lift), in: lift === 0 });
const kick = (s: Spring, v: number) => { s.v += v; };

export class Scene {
  /** Milliseconds since it began. */
  t = 0;
  a: Plug; b: Plug;
  /** When the first plug touched, the second one was let go, both were in, and the view began to draw back. 0: not yet. */
  touched = 0; sent = 0; joined = 0; back = 0;
  /** The plate under a push, the way the cable leaves the first plug (-90 is up, 90 down), how far it hangs, and the pull on its way along it. */
  dip = spring(0); turn: Spring; hang: Spring; pull = -1;
  /** How much of the name is cut into the plate, and how much of the second socket can be seen. */
  name = spring(0); other: Spring;
  fast = false;
  private ls: Spring; private mx: Spring; private my: Spring; private readonly set: Set; private readonly middle: { x: number; y: number };

  constructor(set: Set) {
    this.set = set; const whole = set.kind === "short"; this.a = whole ? plug(A.x, A.y, 0) : plug(A.x + 1.5, FAR, OUT); this.b = whole ? plug(B.x, B.y, 0) : plug(A.x + 6, FAR * 1.6, OUT); this.turn = spring(whole ? 90 : -90); this.hang = spring(whole ? HANG : 0); this.other = spring(whole ? 1 : 0);
    this.ls = spring(Math.log(set.from.s)); this.mx = spring(set.from.x); this.my = spring(set.from.y); this.middle = whole ? { x: set.from.x, y: set.from.y } : { x: set.w / 2, y: set.h * .46 }; if (whole) this.touched = this.sent = this.joined = 1e-3;
  }
  /** Close enough for sign and name to fill the middle of the window. */
  private get close() { return Math.min(5.6, this.set.w * .0075); }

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
    if (this.touched) { this.turn.to = 90; this.hang.to = HANG; this.other.to = 1; } advance(this.turn, dt, 12, .72, near); advance(this.hang, dt, 14, .42, near); advance(this.other, dt, 14, 1, near); advance(this.dip, dt, 34, .5, near);
    // The name follows once the second plug is on its way. Where the bar has no room for it, it goes as the view draws back.
    this.name.to = this.back && set.brand <= set.mark.w + 1 ? 0 : this.joined || this.sent && t > this.sent + 110 ? 1 : 0; advance(this.name, dt, !this.name.to ? 26 : set.kind === "short" ? 16 : 11, 1, near);

    if (!this.back && this.joined && t > this.joined + (set.kind === "day" ? 50 : 0) && go && !lost) this.back = t;
    if (this.back) { this.ls.to = 0; this.mx.to = set.mark.x; this.my.to = set.mark.y; }
    else if (set.kind === "day" && this.touched && t > this.touched + 30) { const s = this.close, all = Math.max(set.brand, set.mark.w * (set.brand > set.mark.w + 1 ? 1 : 4.4)); this.ls.to = Math.log(s); this.mx.to = this.middle.x - all / 2 * s + half * s; this.my.to = this.middle.y; }
    const w = this.back ? (set.kind === "day" ? 11 : 22) : 8; advance(this.ls, dt, w, 1, 4e-4); advance(this.mx, dt, w, 1, .05); advance(this.my, dt, w, 1, .05);
  }
  /** Somebody wants to get on: everything goes to its end from where it is, in about a fifth of a second. */
  hurry() { if (this.fast) return; this.fast = true; const { a, b } = this, t = this.t || 1e-3; this.touched ||= t; this.sent ||= t; this.joined ||= t; this.back ||= t; a.in = b.in = true; a.x.to = A.x; a.y.to = A.y; b.x.to = B.x; b.y.to = B.y; a.lift.to = b.lift.to = this.dip.to = 0; this.pull = -1; this.turn.to = 90; this.hang.to = HANG; this.other.to = 1; this.name.to = this.set.brand <= this.set.mark.w + 1 ? 0 : 1; this.ls.to = 0; this.mx.to = this.set.mark.x; this.my.to = this.set.mark.y; }
  private rush(dt: number) { const { a, b } = this; for (const s of [a.x, a.y, a.lift, b.x, b.y, b.lift, this.dip, this.turn, this.hang, this.other, this.name]) advance(s, dt, 34, 1, near); advance(this.ls, dt, 28, 1, 1e-3); advance(this.mx, dt, 28, 1, .2); advance(this.my, dt, 28, 1, .2); }
  /** The plate gives under a push, so all that is on it goes with it. */
  get camera(): Camera { const s = Math.exp(this.ls.x) * (1 - this.dip.x * .0045), { mark } = this.set; return { s, x: this.mx.x - mark.x * s, y: this.my.x + this.dip.x * .9 - mark.y * s }; }
  /** The sign comes into its corner, and the words of the bar with it. */
  get landing() { return !!this.back && this.ls.x < .055; }
  get home() { return !!this.back && this.ls.x === 0 && this.mx.x === this.set.mark.x && this.my.x === this.set.mark.y && this.dip.x === 0; }

  /** Where the cables to the page leave it, in the window: the lowest point of its own. */
  get foot() { const c = this.camera, [, y0, , y1, , y2, , y3] = this.cable(), k = this.set.mark.w / SIGN, y = (y0 + 3 * y1 + 3 * y2 + y3) / 8; return { x: (this.set.mark.x + ((this.a.x.x + this.b.x.x) / 2 - SIGN / 2) * k) * c.s + c.x, y: (this.set.mark.y + (y - SIGN / 2) * k) * c.s + c.y }; }

  /** The cable on the sign's own 32 by 32, from the first plug to the second or to the hand above the window. */
  cable(): Curve {
    const { a, b } = this, way = this.turn.x * Math.PI / 180, free = Math.min(1, Math.max(0, (this.turn.x + 90) / 150)), ax = a.x.x + Math.cos(way) * R, ay = a.y.x + Math.sin(way) * R, bx = b.x.x, by = b.y.x + (this.sent ? R : 0);
    const taut = Math.hypot(bx - ax, by - ay) / 3, one = taut + (Math.max(4, this.hang.x) - taut) * free, two = taut + (Math.max(4, this.hang.x) - taut) * free; return [ax, ay, ax + Math.cos(way) * one, ay + Math.sin(way) * one, bx, by + two, bx, by];
  }
}
