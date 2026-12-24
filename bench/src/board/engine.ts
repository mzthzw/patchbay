// Everything that moves on the board: the pieces (moved by transform) and their cables (drawn on one canvas), in one
// frame loop, so a cable never lags the logo it hangs from. Asleep when nothing moves.
import { css, GROUND, mix, paint, type Ground, type Paint } from "../lib/colour.ts";
import { advance, spring, type Spring } from "../lib/spring.ts";
import { dashes, goal, hang, N, step, type Pin, type Rope } from "./rope.ts";

export type Side = "left" | "right" | "under";
export interface Piece { id: string; x: number; y: number; /** Its jack, from its top left corner. */ jack: { x: number; y: number }; side: Side; colour: string; /** The middle of its logo, which it grows and shrinks about. */ pivot: { x: number; y: number }; /** The agent's jack it goes to. */ slot: { x: number; y: number }; /** Which jack that is, counted from the top. */ seat: number; dashed?: boolean; /** Its plug hangs just short of the jack: offered, not in use. */ loose?: boolean }
interface Body { id: string; el: HTMLElement | null; x: Spring; y: Spring; s: Spring; o: Spring; /** Drawn in: its jack beside its logo, its words away. */ shut: Spring; going: boolean; landed: boolean; drawn?: boolean; pivot: { x: number; y: number } }
/** Where another drawing puts a plug on the plate this frame, the way it leaves, and how much of it shows. */
interface Led extends Pin { shown: number; /** How much the cable hangs, in place of its own. */ slack?: number; vx: number; vy: number; turn: number }
/** A piece placed by another drawing. `jack`: where its jack stands, from its corner, and the way the cable leaves it. */
interface Spot { turn: number; jack?: Jack | undefined }
export interface Jack { x: number; y: number; dx: number; dy: number }
interface Pulse { id: string; at: Spring; back: boolean; stay: boolean; dull: boolean }
interface Cable { id: string; side: Side; paint: Paint; colour: string; rope: Rope; slack: number; jack: { x: number; y: number }; slot: { x: number; y: number }; seat: number; loose: boolean; ex: Spring; ey: Spring; state: "waiting" | "in" | "held" | "falling"; held: "a" | "b" | null; o: Spring; dim: Spring; pulses: Pulse[]; dashed: boolean; from?: Pin }
export interface Held { id: string; end: "a" | "b"; fresh: boolean }

const FACE: Record<Side, { a: [number, number]; b: [number, number] }> = { left: { a: [1, 0], b: [-1, 0] }, right: { a: [-1, 0], b: [1, 0] }, under: { a: [0, -1], b: [0, 1] } };
const hash = (s: string) => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h >>> 0) / 4294967296; };
const PLUG = 15, LOGO = 28;
/** Half as wide as a jack. */
const JACK = 9;
/** From the middle of a logo to its jack, drawn in: 10 between their edges. */
const BESIDE = 33;
/** How far short of its jack a loose plug hangs. */
const SHORT = 48, DROP = 15;

export class Engine {
  private canvas: HTMLCanvasElement | null = null; private pen: CanvasRenderingContext2D | null = null;
  private bodies = new Map<string, Body>(); private cables = new Map<string, Cable>(); private els = new Map<string, HTMLElement>();
  private agent = { x: spring(0), y: spring(0) }; private agentEl: HTMLElement | null = null; private placed = false;
  private ox = 0; private oy = 0; private dpr = 1; private frame = 0; private last = 0; private dirty = false; private drawn: [number, number, number, number] | null = null;
  private k = 1; private stub = PLUG; private ground: Ground = "light"; private calm = false; private lit: string | null = null; private births = new Map<string, { x: number; y: number; s: number }>();
  /** A piece has left the board and its element can go. */
  gone: (id: string) => void = () => {};
  /** Longest frame of script so far, in milliseconds, for measuring. */
  worst = 0;

  attach(canvas: HTMLCanvasElement | null) { this.canvas = canvas; this.pen = canvas?.getContext("2d") ?? null; this.fit(); }
  setGround(g: Ground) { this.ground = g; for (const c of this.cables.values()) c.paint = paint(c.colour, g); this.touch(); }
  setCalm(on: boolean) { this.calm = on; }
  fit() { if (!this.canvas) return; this.dpr = devicePixelRatio || 1; const w = Math.round(innerWidth * this.dpr), h = Math.round(innerHeight * this.dpr); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.drawn = null; } this.touch(); }
  /** How much larger than its plain size the board is drawn. */
  size(k: number) { if (k === this.k) return; this.k = k; this.stub = PLUG * Math.sqrt(k); for (const c of this.cables.values()) { c.rope.stub = this.stub; c.rope.still = 0; } this.touch(); }
  /** Where the board's corner is in the window. */
  origin(x: number, y: number) { if (x !== this.ox || y !== this.oy) { this.ox = x; this.oy = y; this.touch(); } }
  el(id: string, el: HTMLElement | null) { if (el) this.els.set(id, el); else this.els.delete(id); const b = this.bodies.get(id); if (b) { b.el = el; if (el) this.place(b); } }
  agentAt(el: HTMLElement | null) { this.agentEl = el; if (el) el.style.transform = `translate3d(${this.agent.x.x}px,${this.agent.y.x}px,0)`; }
  /** Where a new piece starts from, in the window: the middle of the logo in the wall that was picked. */
  bornAt(id: string, mark: DOMRect) { this.births.set(id, { x: mark.left + mark.width / 2, y: mark.top + mark.height / 2, s: mark.width / (LOGO * this.k) }); }

  /** Takes the board as it should be. Whatever differs travels there. */
  sync(agent: { x: number; y: number }, pieces: Piece[]) {
    const first = !this.placed; this.placed = true; this.agent.x.to = agent.x; this.agent.y.to = agent.y;
    if (first || this.calm) { this.agent.x.x = agent.x; this.agent.y.x = agent.y; this.agent.x.v = this.agent.y.v = 0; this.agentAt(this.agentEl); }
    const want = new Set(pieces.map((p) => p.id));
    for (const p of pieces) {
      let b = this.bodies.get(p.id); const born = this.births.get(p.id); this.births.delete(p.id);
      if (!b) {
        const from = born && !this.calm ? { x: born.x - this.ox - p.pivot.x, y: born.y - this.oy - p.pivot.y, s: born.s } : { x: p.x, y: p.y, s: 1 };
        b = { id: p.id, el: this.els.get(p.id) ?? null, x: spring(from.x), y: spring(from.y), s: spring(from.s), o: spring(first || this.calm || born ? 1 : 0), shut: spring(0), going: false, landed: !born || this.calm, pivot: p.pivot }; b.s.to = 1; b.o.to = 1; this.bodies.set(p.id, b);
        if (b.el && !b.landed) b.el.dataset.flying = "";
      }
      b.going = false; b.pivot = p.pivot; b.x.to = p.x; b.y.to = p.y; b.o.to = 1; b.s.to = 1; if (this.calm) { b.x.x = p.x; b.y.x = p.y; b.o.x = b.s.x = 1; if (!this.spots.has(b.id)) b.shut.x = 0; } this.place(b);
      let c = this.cables.get(p.id); if (c?.state === "falling") { this.cables.delete(p.id); c = undefined; }
      if (!c) {
        const slack = 26 + hash(p.id) * 34; c = { id: p.id, side: p.side, colour: p.colour, paint: paint(p.colour, this.ground), rope: null as unknown as Rope, slack: p.side === "under" ? -3 : slack, jack: p.jack, slot: p.slot, seat: p.seat, loose: false, ex: spring(0), ey: spring(0), state: first || this.calm ? "in" : "waiting", held: null, o: spring(1), dim: spring(1), pulses: [], dashed: !!p.dashed };
        this.aim(c, !!p.loose); if (this.calm || first) { c.ex.x = c.ex.to; c.ey.x = c.ey.to; }
        this.cables.set(p.id, c); c.rope = hang(this.a(c), this.b(c), c.slack, this.calm ? 1 : .72, this.stub);
      } else {
        if (c.colour !== p.colour) { c.colour = p.colour; c.paint = paint(p.colour, this.ground); }
        if (c.state === "in" && c.seat !== p.seat && !this.calm) { c.ex.x += c.slot.x - p.slot.x; c.ey.x += c.slot.y - p.slot.y; }
        if (c.state === "held" && c.from) { delete c.from; c.state = "in"; c.held = null; }
        c.jack = p.jack; c.slot = p.slot; c.seat = p.seat; c.dashed = !!p.dashed; this.aim(c, !!p.loose); c.rope.still = 0; if (this.calm) { c.ex.x = c.ex.to; c.ey.x = c.ey.to; } if (this.calm) c.rope = hang(this.a(c), this.b(c), this.slackOf(c), 1, this.stub);
      }
    }
    for (const b of this.bodies.values()) if (!want.has(b.id) && !b.going) { b.going = true; b.o.to = 0; const home = this.births.get(b.id); this.births.delete(b.id); if (home && !this.calm) { b.x.to = home.x - this.ox - b.pivot.x; b.y.to = home.y - this.oy - b.pivot.y; b.s.to = home.s; if (b.el) b.el.dataset.flying = ""; } else b.x.to = b.x.x + (this.cables.get(b.id)?.side === "right" ? 24 : this.cables.get(b.id)?.side === "left" ? -24 : 0); const c = this.cables.get(b.id); if (c) this.drop(c); if (this.calm) { b.o.x = 0; } }
    this.touch();
  }
  private aim(c: Cable, loose: boolean) { c.loose = loose; c.ex.to = loose ? FACE[c.side].b[0] * SHORT * this.k : 0; c.ey.to = loose ? (c.side === "under" ? 22 : DROP) * this.k : 0; }
  private drop(c: Cable) { if (c.state === "falling") return; c.state = "falling"; c.held = null; c.o.to = 0; c.rope.still = 0; delete c.from; }
  /** The piece the pointer is over: the other cables step back. */
  light(id: string | null) { if (this.lit === id) return; this.lit = id; for (const c of this.cables.values()) c.dim.to = !id || c.id === id ? 1 : .22; this.touch(); }

  // Led by another drawing: the way through an agent, laid out on the plate. What it says holds for one frame, and it is asked
  // first in every one, so the plate, its plugs and the pieces are never a frame apart. Whatever it stops saying goes back
  // to its own spring from where it stands, at the speed it had.
  private first: ((dt: number) => boolean) | null = null; private turn = 0; private now = 1 / 60;
  private plate = { x: 0, y: 0, w: 0, h: 0, turn: -1 }; private plugs = new Map<string, Led>(); private spots = new Map<string, Spot>(); private base: HTMLElement | null = null;
  /** Called first in every frame, with the seconds since the last. True while it is still moving. */
  lead(fn: ((dt: number) => boolean) | null) { this.first = fn; this.touch(); }
  /** The plate this frame, on the board. */
  plateAt(x: number, y: number, w: number, h: number) { const p = this.plate, on = p.turn >= this.turn - 1; this.set(this.agent.x, x, on); this.set(this.agent.y, y, on); if (this.base && (p.w !== w || p.h !== h || !on)) { this.base.style.width = `${w}px`; this.base.style.height = `${h}px`; } p.x = x; p.y = y; p.w = w; p.h = h; p.turn = this.turn; }
  /** This frame's end of a piece's cable, on the plate. */
  plugAt(key: string, x: number, y: number, dx: number, dy: number, shown = 1, slack?: number) { const p = this.plugs.get(key); if (p) { const on = p.turn === this.turn - 1; p.vx = on ? (x - p.x) / this.now : 0; p.vy = on ? (y - p.y) / this.now : 0; p.x = x; p.y = y; p.dx = dx; p.dy = dy; p.shown = shown; if (slack === undefined) delete p.slack; else p.slack = slack; p.turn = this.turn; } else this.plugs.set(key, { x, y, dx, dy, shown, ...(slack === undefined ? {} : { slack }), vx: 0, vy: 0, turn: this.turn }); }
  private slackOf(c: Cable) { return this.plugs.get(c.id)?.slack ?? c.slack; }
  /** This frame's place of a piece, on the board. `shut`, 0 to 1, draws it in to its logo and its jack. `jack`: where its jack is this frame, from its corner, and the way its cable leaves. */
  pieceAt(key: string, x: number, y: number, shut = 0, jack?: Jack) { const b = this.bodies.get(key); if (!b || b.going) return; const s = this.spots.get(key), on = s?.turn === this.turn - 1; this.set(b.x, x, on); this.set(b.y, y, on); this.set(b.shut, shut, on); if (s) { s.turn = this.turn; s.jack = jack; } else this.spots.set(key, { turn: this.turn, jack }); this.place(b); }
  private set(s: Spring, x: number, on: boolean) { s.v = on ? (x - s.x) / this.now : 0; s.x = x; }
  /** The plate's own ground, which grows with it. */
  plateGround(el: HTMLElement | null) { this.base = el; }
  private led(dt: number) {
    this.turn++; this.now = dt; const more = this.first?.(dt) ?? false; if (this.plate.turn === this.turn) this.agentAt(this.agentEl); else if (this.plate.turn > 0) { this.plate.turn = -1; if (this.base) this.base.style.width = this.base.style.height = ""; }
    for (const [key, p] of this.plugs) if (p.turn !== this.turn) { this.plugs.delete(key); const c = this.cables.get(key); if (c && c.state === "in") { c.ex.x += p.x - c.slot.x; c.ey.x += p.y - c.slot.y; c.ex.v += p.vx; c.ey.v += p.vy; } }
    for (const [key, s] of this.spots) if (s.turn !== this.turn) { this.spots.delete(key); const b = s.jack && this.bodies.get(key); if (b) this.place(b); }
    return more;
  }

  // By hand.
  /** Take hold of a plug that is in. */
  grab(id: string, end: "a" | "b", x: number, y: number) { const c = this.cables.get(id); if (!c || c.state === "falling") return false; c.state = "held"; c.held = end; this.hx = x - this.ox; this.hy = y - this.oy; c.rope.still = 0; this.touch(); return true; }
  /** A new cable from a logo in the wall to the hand. */
  start(id: string, colour: string, from: { x: number; y: number }, x: number, y: number) { const a: Pin = { x: from.x - this.ox, y: from.y - this.oy, dx: 1, dy: 0, loose: true }; this.hx = x - this.ox; this.hy = y - this.oy; const b: Pin = { x: this.hx, y: this.hy, dx: 0, dy: 0, loose: true }; this.cables.set(id, { id, side: "left", colour, paint: paint(colour, this.ground), rope: hang(a, b, 40, .4, this.stub), slack: 40, jack: { x: 0, y: 0 }, slot: { x: 0, y: 0 }, seat: 0, loose: false, ex: spring(0), ey: spring(0), state: "held", held: "b", o: spring(1), dim: spring(1), pulses: [], dashed: false, from: a }); this.touch(); }
  private hx = 0; private hy = 0;
  move(x: number, y: number) { this.hx = x - this.ox; this.hy = y - this.oy; this.touch(); }
  /** Over the agent, so letting go would plug it in. */
  overAgent(w: number, h: number, room = 26) { if (this.plate.turn > 0) { w = this.plate.w; h = this.plate.h; } const x = this.hx - this.agent.x.x, y = this.hy - this.agent.y.x; return x > -room && y > -room && x < w + room && y < h + room; }
  /** Put a pulled plug back in its jack. */
  back(id: string) { const c = this.cables.get(id); if (!c || c.state !== "held") return; if (c.from) { this.drop(c); this.touch(); return; } if (c.held === "b") { const t = this.b(c, true); c.ex.x = this.hx - t.x; c.ey.x = this.hy - t.y; c.ex.v = c.ey.v = 0; } c.state = "in"; c.held = null; c.rope.still = 0; this.touch(); }
  /** Where the two ends of a cable are on the board, for checking. */
  ends(id: string) { const c = this.cables.get(id); return c && { a: [c.rope.x[0]!, c.rope.y[0]!], b: [c.rope.x[N - 1]!, c.rope.y[N - 1]!], y: Array.from(c.rope.y), x: Array.from(c.rope.x), asleep: !this.frame }; }
  /** Lets a new cable go to the jack its piece is about to have. */
  keep(id: string, slot: { x: number; y: number }) { const c = this.cables.get(id); if (!c || c.state !== "held") return; c.ex.x = this.hx - this.agent.x.x - slot.x; c.ey.x = this.hy - this.agent.y.x - slot.y; c.slot = slot; }

  // Calls.
  /** `out`: from the agent to the piece. `back`: the answer comes home. `ask`: waits at the agent's jack. `no`: goes back in. `in` and `away`: once along, to the agent or from it. */
  pulse(id: string, key: string, what: "out" | "back" | "ask" | "no" | "fail" | "in" | "away") {
    const c = this.cables.get(id); if (!c || c.state === "falling") return; let p = c.pulses.find((x) => x.id === key);
    if (this.calm) { if (what === "ask") { if (!p) c.pulses.push({ id: key, at: spring(.86), back: false, stay: true, dull: false }); } else c.pulses = c.pulses.filter((x) => x.id !== key); this.touch(); return; }
    if (!p) { if (what === "back" || what === "no" || what === "fail") return; p = { id: key, at: spring(what === "in" ? 0 : 1), back: false, stay: false, dull: false }; c.pulses.push(p); }
    if (what === "out") { p.at.to = 0; p.stay = true; } else if (what === "away") { p.at.to = 0; p.stay = false; } else if (what === "ask") { p.at.to = Math.max(.6, 1 - 40 / Math.max(80, c.rope.len + 30)); p.stay = true; } else if (what === "in" || what === "no") { p.at.to = 1; p.stay = false; } else { p.back = true; p.stay = false; p.dull = what === "fail"; }
    this.touch();
  }

  /** Where a piece's jack is, from its corner: beside its logo when it is drawn in. */
  private jackOf(b: Body, c: Cable) { const told = this.spots.get(b.id)?.jack; if (told) return told; const s = b.shut.x, { x, y } = c.jack; if (!s) return c.jack; const to = c.side === "under" ? b.pivot.x : b.pivot.x + (c.side === "left" ? BESIDE : -BESIDE) * this.k; return { x: x + (to - x) * s, y }; }
  private a(c: Cable): Pin { if (c.from) return c.from; const b = this.bodies.get(c.id), told = this.spots.get(c.id)?.jack, [dx, dy] = told ? [told.dx, told.dy] : FACE[c.side].a; if (!b) return { x: 0, y: 0, dx, dy }; const s = b.s.x, j = this.jackOf(b, c); return { x: b.x.x + b.pivot.x + (j.x - b.pivot.x) * s, y: b.y.x + b.pivot.y + (j.y - b.pivot.y) * s, dx, dy }; }
  private b(c: Cable, flat = false): Pin { const led = this.plugs.get(c.id); if (led) return { x: this.agent.x.x + led.x + (flat ? 0 : c.ex.x), y: this.agent.y.x + led.y + (flat ? 0 : c.ey.x), dx: led.dx, dy: led.dy, ...(c.loose && !flat ? { loose: true } : {}) }; const [dx, dy] = FACE[c.side].b; return { x: this.agent.x.x + c.slot.x + (flat ? 0 : c.ex.x), y: this.agent.y.x + c.slot.y + (flat ? 0 : c.ey.x), dx, dy, ...(c.loose && !flat ? { loose: true } : {}) }; }
  private place(b: Body) { if (!b.el) return; b.el.style.transform = `translate3d(${b.x.x.toFixed(2)}px,${b.y.x.toFixed(2)}px,0)${b.s.x === 1 ? "" : ` scale(${b.s.x.toFixed(4)})`}`; b.el.style.opacity = b.o.x >= 1 ? "" : String(Math.max(0, b.o.x)); if (b.shut.x || b.drawn || this.spots.get(b.id)?.jack) this.shutIn(b); }
  private shutIn(b: Body) { const c = this.cables.get(b.id), jack = b.el!.querySelector<HTMLElement>(".jack"), words = b.el!.querySelector<HTMLElement>(".piece-words"), s = b.shut.x, told = !!this.spots.get(b.id)?.jack, at = c && this.jackOf(b, c); b.drawn = s !== 0 || told; if (jack) jack.style.transform = b.drawn && c && at ? `translate3d(${(at.x - c.jack.x).toFixed(2)}px,${(at.y - c.jack.y).toFixed(2)}px,0)` : ""; if (words) { words.style.transition = s ? "none" : ""; words.style.opacity = s ? String(Math.min(1, Math.max(0, 1 - s))) : ""; } }
  touch() { this.dirty = true; if (!this.frame && this.pen) { this.last = 0; this.frame = requestAnimationFrame(this.tick); } }

  private tick = (now: number) => {
    const t0 = performance.now(), dt = this.last ? Math.min(.034, Math.max(.004, (now - this.last) / 1000)) : 1 / 60; this.last = now; let busy = this.led(dt);
    if (this.plate.turn !== this.turn) { const x = advance(this.agent.x, dt), y = advance(this.agent.y, dt); if (x || y) { busy = true; this.agentAt(this.agentEl); } }
    for (const b of this.bodies.values()) {
      const w = b.landed && !b.going ? 17 : 13.5; let m = false; if (!this.spots.has(b.id)) { m = advance(b.x, dt, w, .86); m = advance(b.y, dt, w, .86) || m; m = advance(b.shut, dt, w, .95, .002) || m; } m = advance(b.s, dt, w, .95, .002) || m; m = advance(b.o, dt, 20, 1, .01) || m;
      if (m) { busy = true; this.place(b); }
      if (!b.landed && Math.hypot(b.x.x - b.x.to, b.y.x - b.y.to) < 40) { b.landed = true; if (b.el) delete b.el.dataset.flying; }
      if (b.going && b.o.x < .02) { this.bodies.delete(b.id); this.gone(b.id); busy = true; }
    }
    for (const c of this.cables.values()) {
      if (c.state === "waiting") { const b = this.bodies.get(c.id); if (!b || b.landed) { const a = this.a(c), t = this.b(c, true); c.state = "in"; c.ex.x = a.x + a.dx * 20 - t.x; c.ey.x = a.y + 10 - t.y; c.rope = hang(a, this.b(c), 16, .5, this.stub); } busy = true; continue; }
      let m = false; if (c.state === "in") { m = advance(c.ex, dt, 15, .8); m = advance(c.ey, dt, 15, .8) || m; } m = advance(c.o, dt, 9, 1, .02) || m; m = advance(c.dim, dt, 24, 1, .01) || m;
      if (c.state === "falling" && c.o.x < .03) { this.cables.delete(c.id); busy = true; continue; }
      const hand: Pin = { x: this.hx, y: this.hy, dx: 0, dy: 0, loose: true }, body = this.bodies.get(c.id);
      const a = c.held === "a" ? hand : c.state === "falling" && !body ? null : this.a(c), b = c.held === "b" ? hand : c.state === "falling" ? null : this.b(c);
      if (a && b) { c.rope.slack = this.slackOf(c); c.rope.goal = goal(a, b, c.rope.slack, this.stub); } const r = c.rope, moved = (a && (Math.abs(r.x[0]! - a.x) > .01 || Math.abs(r.y[0]! - a.y) > .01)) || (b && (Math.abs(r.x[N - 1]! - b.x) > .01 || Math.abs(r.y[N - 1]! - b.y) > .01));
      if (this.calm && a && b) { if (moved) c.rope = hang(a, b, this.slackOf(c), 1, this.stub); }
      else if (moved || m || r.still < 16) { step(r, dt, a, b); if (r.still < 16 || moved) m = true; }
      for (const p of c.pulses) if (advance(p.at, dt, p.back ? 13 : 14, 1, .004)) m = true; else if (p.back && p.at.x <= .004) { p.at.to = 1; p.back = false; m = true; }
      const over = (p: Pulse) => !p.stay && !p.back && Math.abs(p.at.x - p.at.to) < .015; if (c.pulses.some(over)) { c.pulses = c.pulses.filter((p) => !over(p)); m = true; }
      if (m) busy = true;
    }
    if (busy || this.dirty) { this.dirty = false; this.draw(); }
    this.frame = busy ? requestAnimationFrame(this.tick) : 0; const cost = performance.now() - t0; if (cost > this.worst) this.worst = cost;
  };

  private draw() {
    const pen = this.pen; if (!pen) return; const d = this.dpr; pen.setTransform(d, 0, 0, d, 0, 0);
    if (this.drawn) { const [x0, y0, x1, y1] = this.drawn; pen.clearRect(x0, y0, x1 - x0, y1 - y0); }
    pen.setTransform(d, 0, 0, d, this.ox * d, this.oy * d); pen.lineJoin = pen.lineCap = "round"; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const one = (c: Cable) => { if (c.state === "waiting") return; this.cable(pen, c); for (let i = 0; i < N; i++) { const x = c.rope.x[i]!, y = c.rope.y[i]!; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } };
    let top: Cable | null = null; for (const c of this.cables.values()) if (c.id === this.lit || c.held) top = c; else one(c); if (top) one(top);
    this.drawn = x1 < x0 ? null : [Math.floor(x0 + this.ox - 18), Math.floor(y0 + this.oy - 18), Math.ceil(x1 + this.ox + 18), Math.ceil(y1 + this.oy + 18)];
  }

  private cable(pen: CanvasRenderingContext2D, c: Cable) {
    const WIDTH = 5 * Math.sqrt(this.k), { x, y } = c.rope, g = GROUND[this.ground], f = Math.max(0, Math.min(1, c.o.x * c.dim.x * (this.plugs.get(c.id)?.shown ?? 1))); if (f <= .004) return; const tone = (v: Paint["body"]) => css(f >= 1 ? v : mix(g, v, f)); const p = c.paint;
    const line = new Path2D(); line.moveTo(x[0]!, y[0]!); line.lineTo((x[0]! + x[1]!) / 2, (y[0]! + y[1]!) / 2); for (let i = 1; i < N - 1; i++) line.quadraticCurveTo(x[i]!, y[i]!, (x[i]! + x[i + 1]!) / 2, (y[i]! + y[i + 1]!) / 2); line.lineTo(x[N - 1]!, y[N - 1]!);
    if (c.dashed) { const plug = (PLUG + 3.5) * Math.sqrt(this.k), d = dashes(c.rope, c.from ? 0 : plug, plug, 9, 8.5); pen.setLineDash(d.line); pen.lineDashOffset = d.from; pen.lineCap = "butt"; }
    pen.strokeStyle = tone(p.edge); pen.lineWidth = WIDTH + 1.2; pen.stroke(line); pen.strokeStyle = tone(p.body); pen.lineWidth = WIDTH - .6; pen.stroke(line);
    if (c.dashed) { pen.setLineDash([]); pen.lineDashOffset = 0; pen.lineCap = "round"; }
    else { pen.save(); pen.translate(-.5, -1.1); pen.strokeStyle = css(mix(g, p.shine, f), .7); pen.lineWidth = 1.1; pen.stroke(line); pen.restore(); }
    if (!c.from) this.plug(pen, x[0]!, y[0]!, x[1]! - x[0]!, y[1]! - y[0]!, tone(p.boot), tone(p.bootEdge)); this.plug(pen, x[N - 1]!, y[N - 1]!, x[N - 2]! - x[N - 1]!, y[N - 2]! - y[N - 1]!, tone(p.boot), tone(p.bootEdge));
    if (c.pulses.length) this.beads(pen, c, tone(p.body), tone(p.edge));
  }
  private plug(pen: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, fill: string, edge: string) {
    const k = Math.sqrt(this.k); pen.save(); pen.translate(x, y); pen.fillStyle = fill; pen.strokeStyle = edge; pen.lineWidth = 1;
    // Its head is as wide as a jack and stands on the middle of it, so a plug that is in covers its jack.
    pen.rotate(Math.atan2(dy, dx)); pen.save(); pen.scale(k, k); pen.beginPath(); pen.roundRect(0, -5.5, PLUG + 3.5, 11, 2.5); pen.fill(); pen.stroke(); pen.restore(); pen.beginPath(); pen.arc(0, 0, JACK * this.k, 0, 7); pen.fill(); pen.stroke(); pen.scale(k, k);
    pen.beginPath(); for (const at of [11, 13.5, 16]) { pen.moveTo(at, -3.2); pen.lineTo(at, 3.2); } pen.stroke(); pen.restore();
  }
  /** A call: a swelling that runs along the cable. */
  private beads(pen: CanvasRenderingContext2D, c: Cable, body: string, edge: string) {
    const WIDTH = 5 * Math.sqrt(this.k);
    const { x, y } = c.rope; const run = new Float32Array(N); for (let i = 1; i < N; i++) run[i] = run[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, y[i]! - y[i - 1]!); const all = run[N - 1]!;
    const at = (s: number): [number, number] => { let i = 1; while (i < N - 1 && run[i]! < s) i++; const t = (s - run[i - 1]!) / Math.max(.01, run[i]! - run[i - 1]!); return [x[i - 1]! + (x[i]! - x[i - 1]!) * t, y[i - 1]! + (y[i]! - y[i - 1]!) * t]; };
    for (const p of c.pulses) {
      const mid = p.at.x * all; for (const [colour, extra] of [[edge, .8], [body, 0], [p.dull ? edge : css(GROUND.light), -1]] as const) {
        pen.fillStyle = colour; pen.beginPath(); for (let u = -18; u <= 18; u += 1.5) { const s = mid + u; if (s < 0 || s > all) continue; const k = Math.cos(u / 18 * Math.PI / 2) ** 2, r = extra < 0 ? 2.5 * k - .3 : WIDTH / 2 + 3 * k + extra; if (r <= .2) continue; const [px, py] = at(s); pen.moveTo(px + r, py); pen.arc(px, py, r, 0, 7); } pen.fill();
      }
    }
  }
}
