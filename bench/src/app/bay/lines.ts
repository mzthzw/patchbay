// The cables of the company's bay. A great many of them lie still nearly always, so each is one curve and not a rope: all are
// drawn once, those of whatever is pointed at once more on a sheet of their own, and what steps back does so by the opacity
// of a sheet, which costs no drawing at all. Work running along a cable has its own sheet too.
import { contrast, css, GROUND, mix, paint, rgb, type Ground, type Paint, type RGB } from "../../lib/colour.ts";
import { advance, spring, type Spring } from "../../lib/spring.ts";

export interface Thing { key: string; el: HTMLElement; x: number; y: number }
/** From a platform or a front end to the agent it is plugged into. `kind`: signed in, on the practice platform, or signed out. `at` and `to` are offsets from the things' own corners. */
export interface Line { key: string; from: string; to: string; at: { x: number; y: number }; end: { x: number; y: number }; colour: string; kind: "on" | "practice" | "loose" }
interface Body { el: HTMLElement; x: Spring; y: Spring }
interface Held extends Line { paint: Paint; out: Spring }
interface Bump { line: string; t: number; ms: number; back: boolean; stay: boolean; gone: number }
type Curve = [x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number];

/** A dark brand colour on the dark ground, made lighter and not greyer until it can be seen against it. */
export function lift(c: RGB, least = 3.2): RGB {
  const [r, g, b] = c.map((v) => v / 255) as RGB, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo; let l = (hi + lo) / 2; const s = d && d / (1 - Math.abs(2 * l - 1)), h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  let out = c; while (contrast(out, GROUND.dark) < least && l < .97) { l += .01; const q = (1 - Math.abs(2 * l - 1)) * Math.min(s, .82), x = q * (1 - Math.abs(h % 2 - 1)), m = l - q / 2, all: RGB[] = [[q, x, 0], [x, q, 0], [0, q, x], [0, x, q], [x, 0, q], [q, 0, x]]; out = all[Math.floor(h) % 6]!.map((v) => (v + m) * 255) as RGB; } return out;
}
const tint = (hex: string, g: Ground): Paint => { const p = paint(hex, g); if (g === "light") return p; const body = lift(rgb(hex)); return { ...p, body, edge: body, boot: mix(body, [0, 0, 0], .12) }; };
const hash = (s: string) => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h >>> 0) / 4294967296; };
const on = ([a, b, c, d, e, f, g, h]: Curve, t: number): [number, number] => { const u = 1 - t, p = u * u * u, q = 3 * u * u * t, r = 3 * u * t * t, s = t * t * t; return [p * a + q * c + r * e + s * g, p * b + q * d + r * f + s * h]; };

export class Lines {
  private sheets: HTMLCanvasElement[] = []; private pens: CanvasRenderingContext2D[] = []; private bodies = new Map<string, Body>(); private lines = new Map<string, Held>(); private bumps = new Map<string, Bump>();
  private w = 0; private h = 0; private dpr = 1; private thick = 2; private ground: Ground = "light"; private frame = 0; private last = 0; private lit: Set<string> | null = null; private face = 1; private calm = false; private wiped = true;

  /** Four sheets, from the back: all, the two that take turns to hold what is pointed at, and work on its way. */
  attach(sheets: HTMLCanvasElement[]) { this.sheets = sheets; this.pens = sheets.map((s) => s.getContext("2d")!); this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches; this.fit(); }
  let() { cancelAnimationFrame(this.frame); this.frame = 0; this.sheets = []; this.pens = []; this.bodies.clear(); }
  size(w: number, h: number, thick: number) { if (w === this.w && h === this.h && thick === this.thick) return; this.w = w; this.h = h; this.thick = thick; this.fit(); }
  tone(g: Ground) { if (g === this.ground) return; this.ground = g; for (const l of this.lines.values()) l.paint = tint(l.colour, g); this.all(); this.light(this.lit, true); }
  private fit() { this.dpr = Math.min(2, devicePixelRatio || 1); for (const s of this.sheets) { const w = Math.round(this.w * this.dpr), h = Math.round(this.h * this.dpr); if (s.width !== w || s.height !== h) { s.width = w; s.height = h; } } this.wiped = true; this.all(); this.light(this.lit, true); }

  /** Things and cables as they should be. What is new comes in, what moved travels there. */
  sync(things: Thing[], lines: Line[], jump: boolean) {
    const now = new Set(things.map((t) => t.key)); for (const k of this.bodies.keys()) if (!now.has(k)) this.bodies.delete(k); jump ||= this.calm;
    for (const t of things) { const b = this.bodies.get(t.key); if (!b) { this.bodies.set(t.key, { el: t.el, x: spring(t.x), y: spring(t.y) }); put(t.el, t.x, t.y); } else { b.el = t.el; b.x.to = t.x; b.y.to = t.y; if (jump) { b.x.x = t.x; b.y.x = t.y; b.x.v = b.y.v = 0; } put(t.el, b.x.x, b.y.x); } }
    const was = this.lines; this.lines = new Map(lines.map((l) => { const old = was.get(l.key); const out = old?.out ?? spring(was.size && !this.calm ? 0 : 1); out.to = 1; return [l.key, { ...l, out, paint: old?.colour === l.colour ? old.paint : tint(l.colour, this.ground) }]; }));
    for (const [k, b] of this.bumps) if (!this.lines.has(b.line)) this.bumps.delete(k); this.all(); if (this.lit) this.light(this.lit, true); this.wake(); this.warm();
  }
  private curve(l: Held): Curve | null {
    const a = this.bodies.get(l.from), b = this.bodies.get(l.to); if (!a || !b) return null; const loose = l.kind === "loose"; let x0 = a.x.x + l.at.x, y0 = a.y.x + l.at.y; const x3 = b.x.x + l.end.x, y3 = b.y.x + l.end.y, way = Math.sign(x3 - x0) || 1; if (loose) { x0 += way * 20; y0 += Math.min(14, this.thick * 4); }
    const dx = x3 - x0, slack = (7 + hash(l.key) * 15) * Math.min(1, Math.abs(dx) / 260); return [x0, y0, x0 + dx * (.38 + hash(l.to) * .1), y0 + slack + (loose ? 14 : 0), x3 - dx * .4, y3 + slack * .8, x3, y3];
  }
  private stroke(pen: CanvasRenderingContext2D, l: Held) {
    const c = this.curve(l); if (!c) return; const w = this.thick, p = l.paint, path = new Path2D();
    if (l.out.x < 1) { const n = 22, upTo = Math.max(1, Math.round(n * Math.max(0, l.out.x))); path.moveTo(c[6], c[7]); for (let i = 1; i <= upTo; i++) path.lineTo(...on(c, 1 - i / n)); } else { path.moveTo(c[0], c[1]); path.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); }
    pen.lineCap = "round"; if (l.kind === "practice") pen.setLineDash([.1, w * 2.3]);
    if (w < 2.6 || l.kind === "practice") { pen.strokeStyle = css(l.kind === "practice" ? p.edge : mix(p.body, p.edge, .45)); pen.lineWidth = w; pen.stroke(path); }
    else { pen.strokeStyle = css(p.edge); pen.lineWidth = w + .7; pen.stroke(path); pen.strokeStyle = css(p.body); pen.lineWidth = w - .8; pen.stroke(path); }
    pen.setLineDash([]); const tip = Math.max(3.6, w + 1.8), way = Math.sign(c[6] - c[0]) || 1; pen.fillStyle = css(p.boot);
    pen.beginPath(); pen.roundRect(way > 0 ? c[6] - 9 : c[6], c[7] - tip / 2, 9, tip, 1.5); pen.fill();
    if (l.kind === "loose") { pen.save(); pen.translate(c[0], c[1]); pen.rotate(way > 0 ? .5 : -.5); pen.beginPath(); pen.roundRect(way > 0 ? -10 : 0, -tip * .7, 10, tip * 1.4, 1.5); pen.fill(); pen.restore(); }
  }
  /** The sheets for what is pointed at are drawn on once beforehand, so the first look costs no more than the next. */
  private ready = false;
  private warm() { if (this.ready || !this.lines.size || !this.w) return; this.ready = true; const go = () => { if (this.lit || !this.sheets.length) return; for (const i of [1, 2]) { const pen = this.clear(i); if (!pen) continue; let n = 0; for (const l of this.lines.values()) if (n++ < 12) this.stroke(pen, l); this.clear(i); } }; if (typeof requestIdleCallback === "function") requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 300); }
  private clear(i: number) { const pen = this.pens[i]; if (!pen) return null; pen.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); pen.clearRect(0, 0, this.w, this.h); return pen; }
  private all() { const pen = this.clear(0); if (!pen || !this.w) return; for (const l of this.lines.values()) this.stroke(pen, l); }

  /** Those cables stand out and the rest step back. */
  light(keys: Set<string> | null, again = false) {
    if (!this.sheets.length) return; if (again && !keys) return; const [all, a, b] = this.sheets as [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement]; this.lit = keys;
    all.style.opacity = keys ? ".1" : "1"; if (!keys) { a.style.opacity = b.style.opacity = "0"; return; } if (!again) this.face = this.face === 1 ? 2 : 1;
    const pen = this.clear(this.face)!; for (const k of keys) { const l = this.lines.get(k); if (l) this.stroke(pen, l); } this.sheets[this.face]!.style.opacity = "1"; this.sheets[this.face === 1 ? 2 : 1]!.style.opacity = "0";
  }

  /** Work on a cable. out: from the agent. back: to it. ask: it goes to the end and waits there until something else comes. */
  run(id: string, line: string, how: "out" | "back" | "ask") {
    if (!this.lines.has(line) || !this.sheets.length || document.hidden) return; if (this.calm) return; const was = this.bumps.get(id); if (was?.stay && how === "ask") return;
    this.bumps.set(id, { line, t: 0, ms: 620, back: how === "back", stay: how === "ask", gone: 0 }); this.wake();
  }
  private bump(pen: CanvasRenderingContext2D, b: Bump) {
    const l = this.lines.get(b.line), c = l && this.curve(l); if (!c) return; const t = Math.min(1, b.t), eased = t < .5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2, at = b.back ? eased : 1 - eased, w = this.thick, r = w / 2 + 2.6, halo = this.ground === "dark" ? "#0f0f0f" : "#fff", ink = this.ground === "dark" ? "#f3f3f3" : "#0d0d0d", length = Math.max(60, Math.abs(c[6] - c[0])), k = Math.max(0, 1 - b.gone);
    for (const [grow, fill] of [[1.6, halo], [0, ink]] as const) { pen.fillStyle = fill; pen.beginPath(); for (let u = -11; u <= 11; u += 1.6) { const s = at + u / length; if (s < 0 || s > 1) continue; const [x, y] = on(c, s), q = Math.cos(u / 11 * Math.PI / 2) ** 2, z = (r * q + (grow ? grow * Math.sqrt(q) : 0)) * k; if (z < .3) continue; pen.moveTo(x + z, y); pen.arc(x, y, z, 0, 7); } pen.fill(); }
  }
  private wake() { if (!this.frame && this.sheets.length) { this.last = 0; this.frame = requestAnimationFrame(this.tick); } }
  private tick = (now: number) => {
    const dt = this.last ? Math.min(.034, (now - this.last) / 1000) : 1 / 60; this.last = now; let moving = false, busy = false;
    for (const b of this.bodies.values()) { const x = advance(b.x, dt, 20, .92), y = advance(b.y, dt, 20, .92); if (x || y) { put(b.el, b.x.x, b.y.x); moving = true; } }
    for (const l of this.lines.values()) if (advance(l.out, dt, 9, 1, .002)) moving = true; if (moving) { this.all(); if (this.lit) this.light(this.lit, true); }
    for (const [k, b] of this.bumps) { if (b.t < 1) { b.t += dt * 1000 / b.ms; busy = true; } else if (!b.stay) { b.gone += dt * 7; busy = true; if (b.gone >= 1) this.bumps.delete(k); } }
    if (this.bumps.size || !this.wiped) { const pen = this.clear(3); if (pen) for (const b of this.bumps.values()) this.bump(pen, b); this.wiped = !this.bumps.size; }
    this.frame = moving || busy ? requestAnimationFrame(this.tick) : 0;
  };
}
const put = (el: HTMLElement, x: number, y: number) => { el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };
