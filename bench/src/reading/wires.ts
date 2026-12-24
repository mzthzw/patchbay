// Cables between any two things on a screen: the words a finding was read in and the finding, what comes in and the agent.
// They look and hang as the board's do. This one knows nothing of agents: it is told which cables there are, asks where
// their ends stand now, and sleeps when nothing moves. Ends come from kept positions, so no frame measures the page.
import { dashes, goal, hang, N, step, type Pin, type Rope } from "../board/rope.ts";
import { css, GROUND, paint, type Ground, type Paint } from "../lib/colour.ts";
import { advance, spring, type Spring } from "../lib/spring.ts";

export interface Wire {
  id: string; colour: string; dashed?: boolean; dim?: boolean; slack?: number;
  /** Which way it grows when it is first plugged in: from its first end, or from its last. */ from?: "a" | "b";
  /** Drawn over the others. */ over?: boolean;
}
/** Where a cable begins and ends now, in the canvas's own pixels. Null: not on show, at once. `true` in third place: it fades away, and comes back when that is gone. `a.loose` is a cut end. */
export type Place = (id: string) => [Pin, Pin, true?] | null;
interface Bead { at: Spring; dull: boolean; end: () => void }
interface Cable { w: Wire; rope: Rope; a: Pin; b: Pin; grow: Spring; o: Spring; dim: Spring; paint: Paint; gone: boolean; beads: Bead[]; at: [Spring, Spring] }

const WIDTH = 4.4, PLUG = 13, lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Takes a rope along with its ends, so a scroll does not leave it behind, and keeps a little of the swing. */
export function shift(r: Rope, a: Pin, b: Pin, was: [Pin, Pin], swing = .12) {
  const ax = a.x - was[0].x, ay = a.y - was[0].y, bx = b.x - was[1].x, by = b.y - was[1].y; if (!ax && !ay && !bx && !by) return; const k = 1 - swing;
  for (let i = 0; i < N; i++) { const t = i / (N - 1), x = lerp(ax, bx, t), y = lerp(ay, by, t); r.x[i] = r.x[i]! + x; r.y[i] = r.y[i]! + y; r.px[i] = r.px[i]! + x * k + x * swing; r.py[i] = r.py[i]! + y * k; }
}

export class Wires {
  private place: Place; private pen: CanvasRenderingContext2D | null = null; private all = new Map<string, Cable>(); private frame = 0; private last = 0; private quiet = 0; private seen: ResizeObserver | null = null; private w = 0; private h = 0; private ground: Ground = "light"; private dropped: Cable[] = [];
  /** The last end travels to a new place as `carry` does, in step with the thing it is plugged into. For screens where only that moves. */ private soft: boolean;
  /** After each frame that was drawn: for what sits on the cables. True while that still moves. */ after: (() => boolean) | null = null;
  /** Frames drawn since it was made, for measuring. */ frames = 0;
  constructor(place: Place, soft = false) { this.place = place; this.soft = soft; }
  attach(canvas: HTMLCanvasElement | null) {
    this.seen?.disconnect(); this.seen = null; cancelAnimationFrame(this.frame); this.frame = 0; if (!canvas) { this.pen = null; return; }
    this.pen = canvas.getContext("2d"); const fit = () => { const d = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight; if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); } this.w = w; this.h = h; this.wake(); };
    if (typeof ResizeObserver !== "undefined") { this.seen = new ResizeObserver(fit); this.seen.observe(canvas); } fit();
  }
  setGround(g: Ground) { if (g === this.ground) return; this.ground = g; for (const c of this.all.values()) c.paint = paint(c.w.colour, g); this.wake(); }
  set(wires: Wire[]) {
    const want = new Set(wires.map((w) => w.id)), still = calm();
    for (const [id, c] of this.all) if (!want.has(id)) { this.all.delete(id); for (const b of c.beads) b.end(); c.gone = true; c.o.to = 0; if (!still) this.dropped.push(c); }
    for (const w of wires) {
      const c = this.all.get(w.id); if (c) { if (c.w.colour !== w.colour) c.paint = paint(w.colour, this.ground); c.w = w; c.dim.to = w.dim ? .2 : 1; continue; }
      const at = this.place(w.id), a = at?.[0] ?? { x: 0, y: 0, dx: 1, dy: 0 }, b = at?.[1] ?? a, grow = spring(still || !at || at[2] ? 1 : 0); grow.to = 1; const [p, q] = this.ends(a, b, grow.x, w.from ?? "a");
      this.all.set(w.id, { w, a: p, b: q, rope: hang(p, q, w.slack ?? 12), grow, o: spring(at?.[2] ? 0 : 1), dim: spring(w.dim ? .2 : 1), paint: paint(w.colour, this.ground), gone: false, beads: [], at: [spring(b.x), spring(b.y)] });
    }
    this.wake();
  }
  /** A bead along a cable, to a share of its length. Resolves when it is there. */
  run(id: string, to = 1, from = 0, dull = false): Promise<void> {
    const c = this.all.get(id); if (!c || calm()) return Promise.resolve();
    return new Promise((end) => { const at = spring(from); at.to = to; c.beads.push({ at, dull, end }); this.wake(); });
  }
  /** The last ends were scrolled by so much: they are there at once, and do not travel. */
  nudge(dy: number) { for (const c of this.all.values()) { const y = c.at[1]; y.x += dy; y.to += dy; } this.wake(); }
  wake() { this.quiet = 0; if (!this.frame && this.pen) { this.last = 0; this.frame = requestAnimationFrame(this.tick); } }
  stop() { this.attach(null); this.all.clear(); this.dropped = []; }

  /** A cable being plugged in: one end is home, the other is still on its way there. */
  private ends(a: Pin, b: Pin, t: number, from: "a" | "b"): [Pin, Pin] {
    if (t >= 1) return [a, b]; const go = (home: Pin, end: Pin): Pin => ({ x: lerp(home.x + home.dx * 8, end.x, t), y: lerp(home.y + home.dy * 8, end.y, t), dx: end.dx, dy: end.dy, loose: t < .7 }); return from === "a" ? [a, go(a, b)] : [go(b, a), b];
  }
  private tick = (t: number) => {
    this.frame = 0; if (!this.pen) return; const dt = this.last ? Math.min(.034, (t - this.last) / 1000) : 1 / 60; this.last = t; let busy = false; const still = calm();
    for (const c of this.all.values()) {
      const at = this.place(c.w.id); if (!at) { c.o.x = 0; c.rope.still = -1; continue; } c.o.to = at[2] ? 0 : 1; if (at[2] && c.o.x < .02) { c.o.x = 0; c.grow.x = 1; c.rope.still = -1; continue; } if (c.rope.still < 0) { [c.at[0].x, c.at[1].x] = [at[1].x, at[1].y]; c.at[0].v = c.at[1].v = 0; c.rope = hang(at[0], at[1], c.w.slack ?? 12); c.a = at[0]; c.b = at[1]; } const grown = advance(c.grow, dt, 13, .8, .002), faded = advance(c.o, dt, 24, 1, .01), dimmed = advance(c.dim, dt, 20, 1, .01);
      let to = at[1]; if (this.soft && !still) { const [x, y] = c.at; x.to = to.x; y.to = to.y; const m = advance(x, dt, 22, .84), n = advance(y, dt, 22, .84); if (m || n) busy = true; to = { ...to, x: x.x, y: y.x }; }
      const [a, b] = this.ends(at[0], to, c.grow.x, c.w.from ?? "a"), moved = a.x !== c.a.x || a.y !== c.a.y || b.x !== c.b.x || b.y !== c.b.y; if (moved && !grown) shift(c.rope, a, b, [c.a, c.b]); c.a = a; c.b = b; c.rope.goal = goal(a, b, c.w.slack ?? 12);
      if (still) { if (moved || c.rope.still < 1) { c.rope = hang(a, b, c.w.slack ?? 12); c.rope.still = 9; busy ||= moved; } } else if (moved || grown || c.rope.still < 6) { step(c.rope, dt, a, b); busy = true; }
      for (const bead of c.beads) advance(bead.at, dt, 5.5, 1, .004); const there = c.beads.filter((x) => x.at.x === x.at.to); if (there.length) { c.beads = c.beads.filter((x) => x.at.x !== x.at.to); for (const x of there) x.end(); }
      busy ||= faded || dimmed || c.beads.length > 0;
    }
    for (const c of this.dropped) { c.o.to = 0; advance(c.o, dt, 11, 1, .02); step(c.rope, dt, (c.w.from ?? "a") === "a" ? c.a : null, (c.w.from ?? "a") === "a" ? null : c.b); busy = true; } this.dropped = this.dropped.filter((c) => c.o.x > .02);
    this.draw(); if (this.after?.()) busy = true; this.quiet = busy ? 0 : this.quiet + 1; if (this.quiet < 3) this.frame = requestAnimationFrame(this.tick);
  };
  private draw() {
    const pen = this.pen!, d = devicePixelRatio || 1; this.frames++; pen.setTransform(d, 0, 0, d, 0, 0); pen.clearRect(0, 0, this.w, this.h); pen.lineJoin = pen.lineCap = "round";
    for (const c of this.dropped) this.cable(pen, c); const list = [...this.all.values()].filter((c) => c.o.x > 0); for (const c of list) if (c.w.dim) this.cable(pen, c); for (const c of list) if (!c.w.dim && !c.w.over) this.cable(pen, c); for (const c of list) if (!c.w.dim && c.w.over) this.cable(pen, c);
  }
  private cable(pen: CanvasRenderingContext2D, c: Cable) {
    const { x, y } = c.rope, f = Math.max(0, Math.min(1, c.o.x * c.dim.x)), p = c.paint, tone = (v: Paint["body"]) => css(v); let low = 1e9, high = -1e9; for (let i = 0; i < N; i++) { if (y[i]! < low) low = y[i]!; if (y[i]! > high) high = y[i]!; } if (high < -20 || low > this.h + 20) return;
    pen.globalAlpha = f; const line = new Path2D(); line.moveTo(x[0]!, y[0]!); line.lineTo((x[0]! + x[1]!) / 2, (y[0]! + y[1]!) / 2); for (let i = 1; i < N - 1; i++) line.quadraticCurveTo(x[i]!, y[i]!, (x[i]! + x[i + 1]!) / 2, (y[i]! + y[i + 1]!) / 2); line.lineTo(x[N - 1]!, y[N - 1]!);
    if (c.w.dashed) { const d = dashes(c.rope, PLUG - 1.5, PLUG - 1.5, 8, 7.5); pen.setLineDash(d.line); pen.lineDashOffset = d.from; pen.lineCap = "butt"; }
    pen.strokeStyle = tone(p.edge); pen.lineWidth = WIDTH + 1.2; pen.stroke(line); pen.strokeStyle = tone(p.body); pen.lineWidth = WIDTH - .6; pen.stroke(line);
    if (c.w.dashed) { pen.setLineDash([]); pen.lineDashOffset = 0; pen.lineCap = "round"; } else { pen.save(); pen.translate(-.5, -1); pen.strokeStyle = css(p.shine, .7); pen.lineWidth = 1; pen.stroke(line); pen.restore(); }
    this.plug(pen, x[0]!, y[0]!, x[1]! - x[0]!, y[1]! - y[0]!, tone(p.boot), tone(p.bootEdge)); this.plug(pen, x[N - 1]!, y[N - 1]!, x[N - 2]! - x[N - 1]!, y[N - 2]! - y[N - 1]!, tone(p.boot), tone(p.bootEdge));
    for (const bead of c.beads) this.bead(pen, c.rope, bead.at.x, tone(p.edge), bead.dull ? tone(p.edge) : css(GROUND.light)); pen.globalAlpha = 1;
  }
  private plug(pen: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, fill: string, edge: string) {
    pen.save(); pen.translate(x, y); pen.rotate(Math.atan2(dy, dx)); pen.fillStyle = fill; pen.strokeStyle = edge; pen.lineWidth = 1; pen.beginPath(); pen.roundRect(-3.5, -4.5, PLUG + 2, 9, 2.2); pen.fill(); pen.stroke(); pen.beginPath(); for (const at of [5, 7.5, 10]) { pen.moveTo(at, -2.6); pen.lineTo(at, 2.6); } pen.stroke(); pen.restore();
  }
  private bead(pen: CanvasRenderingContext2D, r: Rope, share: number, edge: string, heart: string) { const [x, y] = along(r, share); pen.beginPath(); pen.arc(x, y, 6, 0, 7); pen.fillStyle = edge; pen.fill(); pen.beginPath(); pen.arc(x, y, 3.2, 0, 7); pen.fillStyle = heart; pen.fill(); }
  /** The point a share of the way along a cable, for a gate that sits on it. */
  at(id: string, share: number): [number, number] | null { const c = this.all.get(id); return c ? along(c.rope, share) : null; }
}
export function along({ x, y }: Rope, share: number): [number, number] {
  let all = 0; for (let i = 1; i < N; i++) all += Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!); let left = all * Math.max(0, Math.min(1, share));
  for (let i = 1; i < N; i++) { const d = Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!); if (left <= d) { const t = d ? left / d : 0; return [lerp(x[i - 1]!, x[i]!, t), lerp(y[i - 1]!, y[i]!, t)]; } left -= d; } return [x[N - 1]!, y[N - 1]!];
}
