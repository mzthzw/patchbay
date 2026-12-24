// The last part of the start: three cables leave the sign, each plugs in at its name on the home page, and when the sign
// is in its corner they let go and are drawn back in. It knows nothing of the page and gives the same picture each time.
import { advance, spring, type Spring } from "../../lib/spring.ts";
import type { Curve, Point } from "./scene.ts";

export interface Lead { x: Spring; y: Spring; /** 1 above the plate, 0 in. */ lift: Spring; /** How much of its row can be seen, and how far the push moves it. */ shown: Spring; dip: Spring; /** How much of the cable is out. */ out: Spring; left: boolean; in: boolean }
/** `from`: where the cables leave the sign this moment. `off`: they may leave. `landed`: the sign is in its corner. `ready`: what each stands for has answered. */
export interface Now { from: Point; off: boolean; landed: boolean; ready: boolean[] }

const NEAR = 1e-3, PATIENCE = 1400;
export class Leads {
  t = 0; all: Lead[]; going = 0; fast = false; private began = 0; private last = 0; private readonly to: Point[]; private readonly short: boolean; private readonly half: number;
  /** `half`: from the middle of a socket to its edge, where the page begins. */
  constructor(to: Point[], short: boolean, half = 7) { this.half = half; this.to = to; this.short = short; this.all = to.map(() => ({ x: spring(0), y: spring(0), lift: spring(1), shown: spring(0), dip: spring(0), out: spring(1), left: false, in: false })); }

  step(dt: number, { from, off, landed, ready }: Now) {
    this.t += dt * 1000; const { t, short } = this; if (off) this.began ||= t;
    this.all.forEach((l, i) => {
      const to = this.to[i]!;
      if (!l.left) { l.x.x = from.x; l.y.x = from.y; if (this.began && !this.fast && t >= this.began + i * (short ? 10 : 105)) { l.left = true; l.x.v = (to.x - from.x) * 2; l.y.v = 260; } }
      if (l.left && !this.going) {
        // It stops just short of its place until there is something to plug in to.
        const has = ready[i]!, margin = !short && Math.abs(l.y.x - to.y) > 54; l.x.to = margin ? this.lane(i) : to.x + (has ? 0 : 9); l.y.to = to.y - (has ? 0 : 9); const near = Math.hypot(l.x.x - to.x, l.y.x - to.y); if (near < 46) l.shown.to = 1;
        if (has && !l.in) { l.lift.to = near < 26 ? 0 : 1; if (near < 4 && l.lift.x < .08) { l.in = true; l.lift.x = l.lift.v = l.lift.to = 0; l.dip.v = 60; this.last = t; } }
        const w = short ? 34 : 15; advance(l.x, dt, margin ? 46 : short ? w : 20, short ? .86 : 1, .02); advance(l.y, dt, w * .92, short ? .84 : .96, .02);
      }
      advance(l.lift, dt, 32, 1, NEAR); advance(l.shown, dt, this.fast ? 34 : 20, 1, NEAR); advance(l.dip, dt, 34, .55, .01); if (this.going) { l.out.to = 0; advance(l.out, dt, this.fast ? 32 : short ? 32 : 17, 1, .004); }
    });
    // One that never got its answer is not waited for longer than this: the page says itself what is missing.
    if (!this.going && landed && this.all.every((l) => l.in || l.left && t > this.began + PATIENCE) && t > this.last + (short ? 0 : 90)) this.let(t);
  }
  private let(t: number) { this.going = t; for (const l of this.all) { l.shown.to = 1; l.lift.to = 1; } }
  hurry() { if (this.fast) return; this.fast = true; if (!this.going) this.let(this.t || 1e-3); }
  get done() { return !!this.going && this.all.every((l) => (!l.left || l.out.x === 0) && l.shown.x === 1 && l.lift.x === 1 && l.dip.x === 0); }

  /** Where the cable of one goes down the margin. */
  private lane(i: number) { const x = this.to[i]!.x - this.half; return x - Math.min(9, x * .27) * (i + 1); }
  /** The cable of one, from the sign to its plug. They end side by side in the margin left of the page, the longest outermost, and come to their sockets from the left, so none crosses a word. */
  curve(i: number, from: Point): Curve {
    const l = this.all[i]!, x = l.x.x, y = l.y.x, to = this.to[i]!, wide = Math.abs(x - from.x), down = y - from.y, here = Math.max(0, 1 - Math.hypot(x - to.x, y - to.y) / 160), settled = (this.short ? here : Math.min(1, Math.max(0, down) / 110)) * Math.max(0, 1 - Math.max(0, from.x - to.x) / 260), lane = this.lane(i), out = (lane - .125 * (from.x + x)) / .75, mix = (a: number, b: number) => a + (b - a) * settled;
    return part([from.x, from.y, mix(from.x, out), mix(from.y + Math.min(170, 22 + wide * .42 + Math.abs(down) * .2), from.y + down * .08), mix(x - Math.min(26, wide * .08), out), mix(y - Math.min(300, Math.abs(down) * .5), y - down * .02), x, y], l.out.x);
  }
}
/** The first part of a curve, up to `p`. */
export function part([x0, y0, x1, y1, x2, y2, x3, y3]: Curve, p: number): Curve {
  if (p >= 1) return [x0, y0, x1, y1, x2, y2, x3, y3]; const m = (a: number, b: number) => a + (b - a) * p, ax = m(x0, x1), ay = m(y0, y1), bx = m(x1, x2), by = m(y1, y2), cx = m(x2, x3), cy = m(y2, y3), dx = m(ax, bx), dy = m(ay, by), ex = m(bx, cx), ey = m(by, cy);
  return [x0, y0, ax, ay, dx, dy, m(dx, ex), m(dy, ey)];
}
