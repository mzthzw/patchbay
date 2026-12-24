// The way through an agent, drawn. Shut it is the face of the panel on the board, open it fills the width, and in between it
// is the same drawing on its way: every mark and every line has a place in both, and is somewhere between the two. One
// canvas, one frame loop; it knows nothing of React and does nothing while nothing moves.
import { alters, GLYPH, GAP, layout, OUT, SIZE, trace, unfolded, wanted, wrap, type Layout, type Path, type Placed, type Point, type Route, type Station } from "../../../src/path/index.ts";
import type { Ground } from "../lib/colour.ts";
import { width } from "../lib/measure.ts";
import { advance, spring } from "../lib/spring.ts";
import type { Face } from "./face.ts";
import { room, type Say } from "./labels.ts";

export interface Rect { x: number; y: number; w: number; h: number }
const INK = { ink: "#fafafa", soft: "#adadad", line: "#ececec", way: "#8d8d8d", dim: "#5a5a5a", person: "#f0b040" }, PLATE: Record<Ground, string> = { light: "#141414", dark: "#222222" };
const FONT = (weight: number, px: number) => `${weight} ${px.toFixed(1)}px "Schibsted Grotesk", system-ui, sans-serif`, lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v)), smooth = (a: number, b: number, v: number) => { const t = clamp(0, (v - a) / (b - a), 1); return t * t * (3 - 2 * t); };

interface Mark { s: Station; put: Placed; from: Point; to: Point; a: number; b: number; r: number }
interface Way { r: Route; from: Point[]; to: Point[]; shares: number[]; a: number; b: number; main: boolean }
type Ink = "ink" | "soft" | "person";
interface Label { key: string; of?: string; kind: "title" | "says" | "way" | "gate" | "out" | "need"; text: string; lines: string[]; wide: number; most: number; at: Point; off: Point; weight: number; ink: Ink; rank: number; up: boolean; a: number; to: number; /** Drawn from its first line down, or standing on its last. */ line?: string }

const lengths = (p: Point[]) => { const out = [0]; for (let i = 1; i < p.length; i++) out.push(out[i - 1]! + Math.abs(p[i]![0] - p[i - 1]![0]) + Math.abs(p[i]![1] - p[i - 1]![1])); const all = out.at(-1) || 1; return out.map((v) => v / all); };
function at(p: Point[], shares: number[], s: number): Point { let i = 1; while (i < p.length - 1 && shares[i]! < s) i++; if (p.length < 2) return p[0] ?? [0, 0]; const a = shares[i - 1]!, b = shares[i]!, t = b > a ? clamp(0, (s - a) / (b - a), 1) : 1; return [lerp(p[i - 1]![0], p[i]![0], t), lerp(p[i - 1]![1], p[i]![1], t)]; }
/** Two lines cut at the same shares of their length, so one can turn into the other and each is itself at its end. */
function pair(a: Point[], b: Point[]) { const la = lengths(a), lb = lengths(b), shares = [...new Set([...la, ...lb].map((s) => Math.round(s * 1e5) / 1e5))].sort((x, y) => x - y); return { shares, from: shares.map((s) => at(a, la, s)), to: shares.map((s) => at(b, lb, s)) }; }

export class Scene {
  path: Path | null = null; plan: Layout | null = null; open = new Set<string>(); face: Face | null = null;
  /** The panel on the board, shut and open. */
  shut: Rect = { x: 0, y: 0, w: 0, h: 0 }; wide: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** 0 shut, 1 open. */
  readonly t = spring(0); /** Height of the strip of jacks along its top. */ band = 34; private m = spring(1);
  private cx = spring(0); private cy = spring(0); private z = spring(1); private anchor: { sx: number; sy: number; wx: number; wy: number } | null = null; private pin: { id: string; sx: number; sy: number } | null = null; private flung: Point | null = null;
  private marks = new Map<string, Mark>(); private ways = new Map<string, Way>(); private labels: Label[] = []; private byKey = new Map<string, Label>(); private saidAt = { z: 0, n: -1 }; private version = 0; private kids = new Map<string, number>();
  private canvas: HTMLCanvasElement | null = null; private pen: CanvasRenderingContext2D | null = null; private dpr = 1; private dirty = true; private drawn: Rect | null = null;
  ground: Ground = "light"; calm = false; logo: (platform: string) => CanvasImageSource | null = () => null; jacks: { x: number; key: string }[] = [];
  /** Under the pointer, and where the keyboard stands. */
  hot: string | null = null; ring: string | null = null; line: string | null = null; /** Asked to draw again. */ wake: () => void = () => {}; /** The picture's own place has changed: for what lies over it. */ moved: () => void = () => {}; /** What is unfolded or drawn has changed. */ laid: () => void = () => {};
  /** Longest drawing so far, in milliseconds, for measuring. */
  worst = 0; private glyphs = new Map<string, Path2D>();

  attach(canvas: HTMLCanvasElement | null) { this.canvas = canvas; this.pen = canvas?.getContext("2d") ?? null; this.drawn = null; this.size(); }
  touch() { this.dirty = true; this.wake(); }
  private size() { if (!this.canvas) return; this.dpr = globalThis.devicePixelRatio || 1; const w = Math.round(Math.max(this.wide.w, this.shut.w) * this.dpr), h = Math.round(Math.max(this.wide.h, this.shut.h) * this.dpr); if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; this.canvas.style.width = `${w / this.dpr}px`; this.canvas.style.height = `${h / this.dpr}px`; this.drawn = null; } this.touch(); }
  rooms(shut: Rect, wide: Rect) { const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h; if (same(shut, this.shut) && same(wide, this.wide)) return; const fitted = this.fitted(); this.shut = shut; this.wide = wide; this.size(); if (fitted) this.fit(this.t.x < .02); }
  setFace(f: Face | null) { this.face = f; this.touch(); }
  setGround(g: Ground) { this.ground = g; this.touch(); }

  // The path itself.
  setPath(p: Path) { if (p === this.path) return; const first = !this.path || this.path.agent !== p.agent; this.path = p; if (first) { this.open = unfolded(p); this.marks.clear(); this.ways.clear(); } this.lay(first); if (first) this.fit(true); }
  has(id: string) { return this.kids.get(id) ?? 0; }
  /** Unfolds a thing where it stands, or folds it: what is inside comes out of it, and it stays under the hand. */
  fold(id: string, on = !this.open.has(id)) { if (on === this.open.has(id)) return; if (on) this.open.add(id); else for (const x of [...this.open]) if (x === id || this.inside(x, id)) this.open.delete(x); this.hold(id); this.lay(false); }
  all(on: boolean) { this.open = on ? new Set(this.path?.stations.filter((s) => this.has(s.id)).map((s) => s.id)) : unfolded(this.path!); this.lay(false); this.fit(); }
  private inside(id: string, box: string) { for (let s = this.path?.stations.find((x) => x.id === id), n = 0; s && n < 20; n++) { if (s.in === box) return true; s = this.path!.stations.find((x) => x.id === s!.in); } return false; }
  private hold(id: string) { const q = this.where(id); this.pin = q ? { id, sx: q[0], sy: q[1] } : null; }

  private lay(instant: boolean) {
    const p = this.path!, l = layout(p, this.open), k = this.m.x, still = instant || this.calm, old = new Map([...this.marks].map(([id, m]) => [id, this.world(m, k)])), was = this.ways, usual = new Set<string>(), by = new Map(p.stations.map((s) => [s.id, s])); this.plan = l; this.version++;
    this.kids.clear(); for (const s of p.stations) if (s.in) this.kids.set(s.in, (this.kids.get(s.in) ?? 0) + 1);
    for (const u of p.usual) for (let i = 1; i < u.stations.length; i++) usual.add(`${u.stations[i - 1]}>${u.stations[i]}`);
    /** Where something new comes out of: what it is inside, or what leads to it. */
    const source = (id: string): Point | undefined => { for (let s = by.get(id), n = 0; s && n < 20; n++, s = s.in ? by.get(s.in) : undefined) { const q = old.get(s.id); if (q) return q; } for (const x of p.lines) if (x.to === id && old.has(x.from)) return old.get(x.from); return undefined; };
    const next = new Map<string, Mark>(); for (const q of l.placed) { const to: Point = [q.x, q.y], had = this.marks.get(q.id); next.set(q.id, { s: q.station, put: q, from: still ? to : old.get(q.id) ?? source(q.id) ?? to, to, a: still ? 1 : had ? lerp(had.a, had.b, k) : 0, b: 1, r: q.station.kind === "end" ? 9 : SIZE.mark }); }
    // What has gone goes back into what it was part of.
    if (!still) for (const [id, m] of this.marks) if (!next.has(id)) { const a = lerp(m.a, m.b, k); if (a < .02) continue; let home: Point | undefined; for (let s: Station | undefined = m.s, n = 0; s && n < 20; n++, s = s.in ? by.get(s.in) : undefined) { const q = l.by.get(s.id); if (q) { home = [q.x, q.y]; break; } } next.set(id, { ...m, from: old.get(id)!, to: home ?? old.get(id)!, a, b: 0 }); }
    this.marks = next; const ways = new Map<string, Way>();
    for (const r of l.routes) { const had = was.get(r.id), from = still ? undefined : had ? this.bent(had, k) : r.points.map(() => source(r.line.from) ?? r.points[0]!); ways.set(r.id, { r, ...(from ? pair(from, r.points) : { shares: lengths(r.points), from: r.points, to: r.points }), a: still ? 1 : had ? lerp(had.a, had.b, k) : 0, b: 1, main: usual.has(`${r.line.from}>${r.line.to}`) }); }
    if (!still) for (const [id, w] of was) if (!ways.has(id)) { const a = lerp(w.a, w.b, k); if (a < .02) continue; const now = this.bent(w, k), end = next.get(w.r.line.from)?.to ?? now[0]!; ways.set(id, { ...w, ...pair(now, now.map(() => end)), a, b: 0 }); }
    this.ways = ways; this.m = still ? spring(1) : { x: 0, v: 0, to: 1 }; this.words(); this.touch(); this.moved(); this.laid();
  }
  private world(m: Mark, k: number): Point { return [lerp(m.from[0], m.to[0], k), lerp(m.from[1], m.to[1], k)]; }
  private bent(w: Way, k: number): Point[] { return w.from.map((p, i) => [lerp(p[0], w.to[i]![0], k), lerp(p[1], w.to[i]![1], k)]); }

  private words() {
    const p = this.path!, l = this.plan!, short = new Set(p.short), usual = new Set(p.usual.flatMap((u) => u.stations)), was = new Map(this.labels.map((x) => [x.key, x.a])), out: Label[] = [];
    const add = (x: Omit<Label, "a" | "to" | "lines"> & { lines: string[] }) => out.push({ ...x, a: was.get(x.key) ?? 0, to: 1 });
    for (const q of l.placed) {
      const s = q.station, wide = SIZE.wide - (q.dir === "v" ? 14 : 0), rank = short.has(s.id) ? 100 : s.kind === "start" || s.kind === "answer" ? 90 : wanted(s) ? 80 : usual.has(s.id) ? 60 : 45;
      add({ key: `t:${s.id}`, of: s.id, kind: "title", text: s.title, lines: q.title.lines, wide, most: 2, at: [q.x, q.y], off: [q.title.x - q.x, q.title.y - q.y], weight: 600, ink: "ink", rank, up: false });
      if (q.says) add({ key: `s:${s.id}`, of: s.id, kind: "says", text: s.says ?? "", lines: q.says.lines, wide, most: 2, at: [q.x, q.y], off: [q.says.x - q.x, q.says.y - q.y], weight: 400, ink: "soft", rank: 8, up: false });
      for (const [i, x] of q.gates.entries()) add({ key: `g:${s.id}:${i}`, of: s.id, kind: "gate", text: x.hold.short, lines: x.words.lines, wide: SIZE.gate, most: 1, at: [x.x, x.y], off: [x.words.x - x.x, x.words.y - x.y], weight: 400, ink: x.hold.does === "asks" ? "person" : "soft", rank: 30, up: true });
      for (const x of q.outs) add({ key: `o:${x.line.id}`, of: s.id, kind: "out", text: x.line.when ?? "", lines: x.words.lines, wide, most: 2, at: [q.x, q.y], off: [x.words.x - q.x, x.words.y - q.y], weight: 400, ink: x.ends === "bad" ? "ink" : "soft", rank: 24, up: false, line: x.line.id });
    }
    for (const r of l.routes) if (r.label) add({ key: `w:${r.id}`, kind: "way", text: r.line.when ?? "", lines: r.label.lines, wide: SIZE.label, most: 3, at: [r.label.x, r.label.y], off: [0, 0], weight: 400, ink: "soft", rank: 36, up: false, line: r.id });
    for (const [i, x] of l.needs.entries()) add({ key: `n:${x.from}:${x.to}:${i}`, kind: "need", text: x.says, lines: x.label.lines, wide: 240, most: 1, at: [x.label.x, x.label.y], off: [0, 0], weight: 400, ink: "soft", rank: 20, up: false });
    this.labels = out; this.byKey = new Map(out.map((x) => [x.key, x])); this.saidAt.n = -1;
  }
  /** Which words there is room for this near. */
  private say(z: number) {
    if (this.saidAt.n === this.version && Math.abs(Math.log(z / this.saidAt.z)) < .035) return; this.saidAt = { z, n: this.version };
    const fs = this.scale(z), level = z >= .93 ? 1 : z >= .72 ? .78 : .6, boxes: Say[] = this.labels.map((x) => {
      if (x.kind === "title" || x.kind === "way") { const lines = level === 1 ? undefined : wrap(x.text, Math.max(72, x.wide * level), x.kind === "title" ? 3 : 2, x.kind === "title" ? SIZE.title : SIZE.char); if (lines) x.lines = lines; else x.lines = wrap(x.text, x.wide, x.most, x.kind === "title" ? SIZE.title : SIZE.char); }
      const [ox, oy] = this.off(x, z, fs), w = Math.max(...x.lines.map((s) => width(s, x.weight) * 13), 6) * fs; return { rank: x.rank, ...(x.of ? { of: x.of } : {}), box: { x: x.at[0] * z + ox - 3, y: x.at[1] * z + oy - 12 * fs, w: w + 6, h: x.lines.length * SIZE.line * fs } }; });
    const marks = [...this.marks.values()].filter((m) => m.b).map((m) => { const r = this.radius(m, z) + 2; return { id: m.s.id, box: { x: m.to[0] * z - r, y: m.to[1] * z - r, w: 2 * r, h: 2 * r } }; }), on = room(boxes, marks), named = new Set(this.labels.filter((x, i) => x.kind === "title" && on[i]).map((x) => x.of));
    // More about a thing stands only where its name does.
    this.labels.forEach((x, i) => { const v = on[i] && (x.kind === "title" || !x.of || named.has(x.of)) ? 1 : 0; x.to = v; if (this.calm) x.a = v; });
  }
  private scale(z: number) { return clamp(1, z, 1.6); }
  private radius(m: Mark, z: number) { return m.r * clamp(.42, z, 1.6); }
  /** Where words stand from their mark: nearer it when the mark is smaller. */
  private off(x: Label, z: number, fs: number): Point { if (!x.of) return [0, 0]; const s = clamp(.42, z, 1.6), dx = x.off[0], dy = x.off[1], pull = SIZE.mark * (fs - s); return x.kind === "gate" ? [dx * fs, dy * fs] : [dx > 0 ? dx * fs - pull : dx * s, dy * fs - (dy > 14 ? pull : 0)]; }

  // Looking at it.
  private view() { return { w: this.wide.w, h: Math.max(80, this.wide.h - this.band) }; }
  private to(p: Point): Point { const v = this.view(); return [(p[0] - this.cx.x) * this.z.x + v.w / 2, this.band + (p[1] - this.cy.x) * this.z.x + v.h / 2]; }
  /** What is under a point of the open panel. */
  under(sx: number, sy: number): Point { const v = this.view(); return [(sx - v.w / 2) / this.z.x + this.cx.x, (sy - this.band - v.h / 2) / this.z.x + this.cy.x]; }
  /** A station's place on the open panel, as it is on its way to. */
  where(id: string): Point | null { const m = this.marks.get(id); return m ? this.to(this.world(m, this.m.x)) : null; }
  get zoom() { return this.z.x; } get isOpen() { return this.t.to === 1; }
  /** For what lies over the picture and moves with it: x and y of the world's corner, and how near. */
  get pose() { const [x, y] = this.to([0, 0]); return { x, y, z: this.z.x }; }
  private whole() { const l = this.plan, v = this.view(); return l && l.w ? Math.min((v.w - 24) / l.w, (v.h - 20) / l.h, 1.25) : 1; }
  private least() { return Math.min(this.whole() * .8, .5); }
  fitted() { return !!this.plan && Math.abs(this.z.to - this.first()) < 1e-3; }
  /** All of it, unless that is too far to read any of it: then its beginning. */
  private first() { return Math.max(.36, this.whole()); }
  fit(now = false) { const l = this.plan; if (!l) return; const z = this.first(), v = this.view(); this.look(l.w * z <= v.w ? l.w / 2 : v.w / 2 / z - 8, l.h * z <= v.h ? l.h / 2 : v.h / 2 / z - 8, z, now); }
  look(x: number, y: number, z: number, now = false) { this.anchor = null; this.pin = null; this.flung = null; this.cx.to = x; this.cy.to = y; this.z.to = z; if (now || this.calm) { this.cx.x = x; this.cy.x = y; this.z.x = z; this.cx.v = this.cy.v = this.z.v = 0; } this.touch(); }
  /** Brings a station into view, moving no more than it must. */
  show(id: string, z = Math.max(this.z.to, .8)) { const m = this.marks.get(id); if (!m) return; const v = this.view(), mx = Math.min(180, v.w / 4) / z, my = Math.min(110, v.h / 4) / z, hw = v.w / 2 / z, hh = v.h / 2 / z; this.look(clamp(m.to[0] - hw + mx + 40 / z, this.cx.to, m.to[0] + hw - mx), clamp(m.to[1] - hh + my + 40 / z, this.cy.to, m.to[1] + hh - my), z); }
  pan(dx: number, dy: number) { this.anchor = null; this.pin = null; this.flung = null; this.cx.x -= dx / this.z.x; this.cy.x -= dy / this.z.x; this.keep(); this.z.to = this.z.x; this.z.v = 0; this.touch(); }
  /** Let go while moving: it runs on and slows. */
  fling(vx: number, vy: number) { if (!this.calm && Math.hypot(vx, vy) > 60) { this.flung = [vx, vy]; this.touch(); } }
  private keep() { const l = this.plan!, v = this.view(), z = this.z.x, mx = v.w / 2 / z - 90 / z, my = v.h / 2 / z - 60 / z; this.cx.x = this.cx.to = clamp(Math.min(-mx, l.w / 2), this.cx.x, Math.max(l.w + mx, l.w / 2)); this.cy.x = this.cy.to = clamp(Math.min(-my, l.h / 2), this.cy.x, Math.max(l.h + my, l.h / 2)); this.cx.v = this.cy.v = 0; }
  /** Nearer or further, with what is under the point staying there. True when it was already as far as it goes. */
  near(by: number, sx = this.wide.w / 2, sy = this.wide.h / 2, now = false): boolean { const z = clamp(this.least(), this.z.to * by, 2.4), end = by < 1 && this.z.to <= this.least() * 1.001; const [wx, wy] = this.under(sx, sy); this.anchor = { sx, sy, wx, wy }; this.pin = null; this.flung = null; this.z.to = z; if (now || this.calm) { this.z.x = z; this.z.v = 0; } this.touch(); return end; }
  private hung() { const v = this.view(); if (this.anchor) { const a = this.anchor; this.cx.x = this.cx.to = a.wx - (a.sx - v.w / 2) / this.z.x; this.cy.x = this.cy.to = a.wy - (a.sy - this.band - v.h / 2) / this.z.x; } else if (this.pin) { const m = this.marks.get(this.pin.id); if (m) { const p = this.world(m, this.m.x); this.cx.x = this.cx.to = p[0] - (this.pin.sx - v.w / 2) / this.z.x; this.cy.x = this.cy.to = p[1] - (this.pin.sy - this.band - v.h / 2) / this.z.x; } } }
  /** The mark or the line at a point of the open panel. */
  pick(sx: number, sy: number): { station?: string; /** Its name was meant, not its mark. */ named?: true; line?: string } | null {
    let best: string | undefined, d = 1e9; for (const [id, m] of this.marks) { if (!m.b) continue; const [x, y] = this.to(m.to), r = this.radius(m, this.z.x) + 7, q = Math.hypot(sx - x, sy - y); if (q < r && q < d) { d = q; best = id; } } if (best) return { station: best };
    const z = this.z.x, fs = this.scale(z); for (const x of this.labels) if (x.of && x.kind !== "out" && x.to) { const [ox, oy] = this.off(x, z, fs), [ax, ay] = this.to(x.at), w = Math.max(...x.lines.map((s) => width(s, x.weight) * 13)) * fs; if (sx > ax + ox - 3 && sx < ax + ox + w + 3 && sy > ay + oy - 13 * fs && sy < ay + oy + (x.lines.length - 1) * SIZE.line * fs + 5) return { station: x.of, named: true }; }
    let line: string | undefined; d = 9; for (const [id, w] of this.ways) { if (!w.b) continue; for (let i = 1; i < w.to.length; i++) { const [ax, ay] = this.to(w.to[i - 1]!), [bx, by] = this.to(w.to[i]!), l2 = (bx - ax) ** 2 + (by - ay) ** 2, t = l2 ? clamp(0, ((sx - ax) * (bx - ax) + (sy - ay) * (by - ay)) / l2, 1) : 0, q = Math.hypot(sx - ax - (bx - ax) * t, sy - ay - (by - ay) * t); if (q < d) { d = q; line = id; } } } return line ? { line } : null;
  }

  /** One frame on. True while anything moves. */
  frame(dt: number): boolean {
    let on = false; if (this.calm) { for (const s of [this.t, this.m, this.cx, this.cy, this.z]) if (s.x !== s.to) { s.x = s.to; s.v = 0; on = true; } }
    on = advance(this.t, dt, 11.5, .94, .0006) || on; on = advance(this.m, dt, 13, .96, .001) || on;
    if (this.flung) { const f = this.flung, z = this.z.x; this.cx.x -= f[0] * dt / z; this.cy.x -= f[1] * dt / z; const e = Math.exp(-dt * 4.2); f[0] *= e; f[1] *= e; this.keep(); on = true; if (Math.hypot(f[0], f[1]) < 12) this.flung = null; }
    const zoom = advance(this.z, dt, 22, 1, .0004); on = zoom || on; if (this.anchor || this.pin) { this.hung(); if (this.anchor && !zoom) this.anchor = null; if (this.pin && this.m.x === this.m.to) this.pin = null; } else { on = advance(this.cx, dt, 15, 1, .05) || on; on = advance(this.cy, dt, 15, 1, .05) || on; }
    if (this.t.x > .02) this.say(this.z.x); for (const x of this.labels) if (x.a !== x.to) { x.a = Math.abs(x.to - x.a) < .03 ? x.to : x.a + (x.to - x.a) * (1 - Math.exp(-dt * 16)); on = true; }
    const go = on || this.dirty; this.dirty = false; if (go) { const t0 = performance.now(); this.draw(); this.worst = Math.max(this.worst, performance.now() - t0); this.moved(); } return on;
  }
  /** Where the panel is now. */
  rect(): Rect { const t = this.t.x, a = this.shut, b = this.wide; return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: Math.max(a.w * .9, lerp(a.w, b.w, t)), h: Math.max(a.h * .9, lerp(a.h, b.h, t)) }; }

  /** A place on the panel: on its face, on the open picture, or on the way. */
  private at(p: Point, home: { x: number; y: number }): Point { const t = this.t.x, q = t > .001 ? this.to(p) : [0, 0] as Point; return [lerp(home.x, q[0], t), lerp(home.y, q[1], t)]; }
  private home(id: string) { return this.face?.home.get(id) ?? this.face?.rows[0] ?? { x: 0, y: 0 }; }
  private glyph(d: string) { let g = this.glyphs.get(d); if (!g) this.glyphs.set(d, g = new Path2D(d)); return g; }

  private draw() {
    const pen = this.pen, f = this.face; if (!pen || !this.path) return; const { dpr } = this, R = this.rect(), t = this.t.x, e = clamp(0, t, 1), z = this.z.x, k = this.m.x, ground = PLATE[this.ground], g1 = smooth(.12, .7, e);
    pen.setTransform(dpr, 0, 0, dpr, 0, 0); if (this.drawn) pen.clearRect(0, 0, this.drawn.w + 2, this.drawn.h + 2); this.drawn = R; pen.save(); pen.beginPath(); pen.roundRect(1, 1, R.w - 2, R.h - 2, 5); pen.clip(); pen.lineCap = "round"; pen.lineJoin = "round";
    const seen = (x: number, y: number, by = 220) => x > -by && y > -by && x < R.w + by && y < R.h + by, stroke = (pts: Point[]) => { pen.beginPath(); pts.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y)); pen.stroke(); };
    // The face's own line, from its first step to its last.
    if (f && e < .4 && f.rows.length > 1) { pen.globalAlpha = 1 - smooth(.02, .4, e); pen.strokeStyle = INK.line; pen.lineWidth = 2 * Math.sqrt(f.k); stroke([[f.rows[0]!.x, f.rows[0]!.y], [f.rows.at(-1)!.x, f.rows.at(-1)!.y]]); }
    if (g1 > 0) {
      pen.lineWidth = 1; pen.strokeStyle = INK.dim; for (const m of this.marks.values()) if (m.put.ground && m.b) { const q = m.put.ground, dx = this.world(m, k)[0] - m.to[0], dy = this.world(m, k)[1] - m.to[1], [x, y] = this.at([q.x + dx, q.y + dy], this.home(m.s.id)), a = lerp(m.a, m.b, k); pen.globalAlpha = a * g1 * smooth(.6, 1, e); pen.strokeRect(Math.round(x) + .5, Math.round(y) + .5, Math.round(q.w * z), Math.round(q.h * z)); }
      const l = this.plan!, s1 = g1 * smooth(.55, 1, k); if (s1 > 0) {
        pen.strokeStyle = INK.way; pen.lineWidth = 1.3; pen.globalAlpha = s1; for (const r of l.rails) { const h = this.home(r.station); stroke([this.at(r.from, h), this.at(r.to, h)]); }
        for (const x of l.needs) { const h = this.home(x.from); pen.globalAlpha = s1 * .8; if (x.kind === "value") pen.setLineDash([5, 4]); stroke(trace(x.points.map((p) => this.at(p, h)), 6)); pen.setLineDash([]); }
      }
    }
    for (const main of [false, true]) for (const [id, w] of this.ways) if (w.main === main) this.way(pen, id, w, k, z, g1, stroke, seen);
    // Rules on the line, and the ways out that leave where they stand.
    if (g1 > 0) for (const m of this.marks.values()) { if (!m.put.gates.length && !m.put.outs.length) continue; const w = this.world(m, k), dx = w[0] - m.to[0], dy = w[1] - m.to[1], h = this.home(m.s.id), a = lerp(m.a, m.b, k) * g1, mid = this.at(w, h); if (!seen(mid[0], mid[1], 260 * z + 60)) continue; this.gates(pen, m, dx, dy, h, a, z); }
    for (const m of this.marks.values()) this.mark(pen, m, k, z, e, seen, ground);
    this.text(pen, e, z, k, ground, seen); if (f) this.shutWords(pen, f, e);
    if (e > 0 && this.band) this.strip(pen, R, e, ground); pen.restore(); pen.globalAlpha = 1;
  }
  private way(pen: CanvasRenderingContext2D, id: string, w: Way, k: number, z: number, g1: number, stroke: (p: Point[]) => void, seen: (x: number, y: number) => boolean) {
    const a = lerp(w.a, w.b, k) * g1; if (a <= .01) return; const ha = this.home(w.r.line.from), hb = this.home(w.r.line.to), world = this.bent(w, k), pts = world.map((p, i): Point => { const s = w.shares[i]!; return this.at(p, { x: lerp(ha.x, hb.x, s), y: lerp(ha.y, hb.y, s) }); });
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const v = this.rect(); if (x1 < 0 || y1 < 0 || x0 > v.w || y0 > v.h || !seen(x0, y0) && !seen(x1, y1) && x1 - x0 < 1 && y1 - y0 < 1) return;
    const lit = this.line === id || this.hot === w.r.line.from || this.hot === w.r.line.to, free = !!w.r.contact; pen.globalAlpha = a; pen.strokeStyle = lit ? INK.ink : w.main && !free ? INK.line : INK.way; pen.lineWidth = (w.main && !free ? 2.4 : 1.35) * clamp(.75, z, 1.3) + (this.line === id ? .9 : 0);
    if (!free) return stroke(trace(pts, 7 * Math.min(1.3, z)));
    // An open contact: the model closes it, or does not.
    const [x, y] = pts[0]!, s = clamp(.5, z, 1.6), up = y + GAP.from * s, down = y + GAP.to * s; stroke([[x, y], [x, up]]); const rest = pts.filter(([, q], i) => i && q > down); if (rest.length) stroke(trace([[x, down], ...rest], 7 * Math.min(1.3, z)));
    pen.strokeStyle = pen.fillStyle = INK.line; pen.lineWidth = 1.9 * Math.sqrt(s); const shut = this.shutAt(id); stroke([[x, down], [x + 8 * s * (1 - shut), up + 2 * s * (1 - shut)]]); pen.beginPath(); pen.arc(x, down, 2.4 * s, 0, 7); pen.fill();
  }
  /** How far a contact is closed. */
  shutAt: (line: string) => number = () => 0;
  private gates(pen: CanvasRenderingContext2D, m: Mark, dx: number, dy: number, h: { x: number; y: number }, a: number, z: number) {
    const s = clamp(.5, z, 1.4), fs = this.scale(z); pen.globalAlpha = a; for (const [i, x] of m.put.gates.entries()) { const [gx, gy] = this.at([x.x + dx, x.y + dy], h), upright = m.put.dir === "h"; pen.strokeStyle = x.hold.does === "asks" ? INK.person : INK.line; pen.lineWidth = 2.2 * Math.sqrt(s); pen.beginPath(); if (upright) { pen.moveTo(gx, gy - 8 * s); pen.lineTo(gx, gy + 8 * s); } else { pen.moveTo(gx - 7 * s, gy); pen.lineTo(gx + 7 * s, gy); } pen.stroke(); const l = upright ? this.byKey.get(`g:${m.s.id}:${i}`) : undefined; if (l && l.a > .02) { pen.globalAlpha = a * l.a; pen.strokeStyle = INK.dim; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(gx, gy - 9 * s); pen.lineTo(gx, gy + (x.words.y - x.y) * fs + 4); pen.stroke(); pen.globalAlpha = a; } }
    for (const o of m.put.outs) { const l = this.byKey.get(`o:${o.line.id}`); if (!l || l.a < .02) continue; const [ox, oy] = this.off(l, z, fs), [mx, my] = this.at([m.to[0] + dx, m.to[1] + dy], h); pen.save(); pen.globalAlpha = a * l.a; pen.translate(mx + ox - 18 * fs, my + oy - 4.5 * fs); pen.scale(fs, fs); pen.strokeStyle = this.line === o.line.id ? INK.ink : o.ends === "person" ? INK.person : INK.way; pen.lineWidth = 1.5; pen.stroke(this.glyph(OUT[o.ends](0, 0))); pen.restore(); }
  }
  private mark(pen: CanvasRenderingContext2D, m: Mark, k: number, z: number, e: number, seen: (x: number, y: number) => boolean, ground: string) {
    const s = m.s, f = this.face, row = f?.rows.find((r) => r.station === s.id), a = lerp(m.a, m.b, k) * (row ? 1 : smooth(.1, .6, e)); if (a <= .01) return; const [x, y] = this.at(this.world(m, k), this.home(s.id)); if (!seen(x, y)) return;
    const small = 9 * (f?.k ?? 1), r = lerp(row ? small : small * .5, this.radius(m, z), clamp(0, e, 1.1)), u = r / SIZE.mark, colour = wanted(s) ? INK.person : INK.line, hot = this.hot === s.id, g = GLYPH[s.kind]; pen.globalAlpha = a;
    // More jacks where one step uses several platforms: they draw together as the panel opens.
    if (row && row.jacks > 1 && e < .5) { const q = 1 - smooth(0, .5, e); pen.globalAlpha = a * q; pen.strokeStyle = INK.line; pen.lineWidth = 1.5; for (let i = 1; i < row.jacks; i++) { const jy = y + i * row.pitch * q; pen.fillStyle = ground; pen.beginPath(); pen.arc(x, jy, r * .94, 0, 7); pen.fill(); pen.stroke(); pen.fillStyle = INK.dim; pen.beginPath(); pen.arc(x, jy, r * .28, 0, 7); pen.fill(); } pen.globalAlpha = a; }
    pen.save(); pen.translate(x, y); if (s.kind !== "end") { pen.fillStyle = ground; pen.beginPath(); pen.arc(0, 0, r, 0, 7); pen.fill(); pen.strokeStyle = colour; pen.lineWidth = Math.max(1.3, (alters(s) ? 2.8 : 1.6) * Math.sqrt(u)) + (hot ? .9 : 0); pen.stroke(); if (m.put.folded && e > .5) { pen.globalAlpha = a * smooth(.5, 1, e); pen.lineWidth = 1; pen.setLineDash([2.5, 3]); pen.beginPath(); pen.arc(0, 0, r + 3.4, 0, 7); pen.stroke(); pen.setLineDash([]); pen.globalAlpha = a; } }
    if (this.ring === s.id) { pen.strokeStyle = "#fff"; pen.lineWidth = 2; pen.beginPath(); pen.arc(0, 0, r + 6.5, 0, 7); pen.stroke(); }
    const logo = s.platform ? this.logo(s.platform) : null, tiny = r < 7.5; if (logo && !tiny) { const q = r * 1.16; pen.globalAlpha = a * (row ? smooth(.25, .7, e) : 1); pen.drawImage(logo, -q / 2, -q / 2, q, q); }
    else if (!tiny || s.kind === "end") { pen.scale(u, u); pen.strokeStyle = pen.fillStyle = colour; pen.lineWidth = 1.7; if (g.line) pen.stroke(this.glyph(g.line)); if (g.fill) pen.fill(this.glyph(g.fill)); } else { pen.fillStyle = colour; pen.beginPath(); pen.arc(0, 0, r * .3, 0, 7); pen.fill(); }
    pen.restore();
  }
  private text(pen: CanvasRenderingContext2D, e: number, z: number, k: number, ground: string, seen: (x: number, y: number) => boolean) {
    const g = smooth(.45, .95, e); if (g <= 0) return; const fs = this.scale(z), px = 13 * fs, lh = SIZE.line * fs; pen.lineWidth = 4; pen.strokeStyle = ground; pen.textBaseline = "alphabetic";
    for (const weight of [400, 600]) { pen.font = FONT(weight, px); for (const x of this.labels) { if (x.weight !== weight || x.a <= .02) continue; const m = x.of ? this.marks.get(x.of) : undefined, w = m ? this.world(m, k) : undefined, at: Point = m && w ? [x.at[0] + w[0] - m.to[0], x.at[1] + w[1] - m.to[1]] : x.at, h = this.home(x.of ?? this.ways.get(x.line ?? "")?.r.line.from ?? ""), [ox, oy] = this.off(x, z, fs), [px_, py] = this.at(at, h), sx = px_ + ox, sy = py + oy; if (!seen(sx, sy)) continue; pen.globalAlpha = x.a * g * (m ? lerp(m.a, m.b, k) : smooth(.6, 1, k)); const on = x.line && x.line === this.line; pen.fillStyle = on ? INK.ink : INK[x.ink]; x.lines.forEach((s, i) => { pen.strokeText(s, sx, sy + i * lh); pen.fillText(s, sx, sy + i * lh); }); } }
  }
  private shutWords(pen: CanvasRenderingContext2D, f: Face, e: number) {
    const a = 1 - smooth(0, .45, e); if (a <= .01) return; const { k } = f; pen.globalAlpha = a; pen.fillStyle = INK.ink; pen.font = FONT(650, 18 * k); f.title.forEach((s, i) => pen.fillText(s, 16 * k, (32 + i * 22) * k)); pen.font = FONT(500, 13.5 * k);
    for (const r of f.rows) { const h = this.where(r.station), t = this.t.x, x = lerp(f.words.x, h ? h[0] : f.words.x, t * .6), y = lerp(r.y, h ? h[1] : r.y, t); pen.fillStyle = INK.ink; r.lines.forEach((s, i) => pen.fillText(s, x, y + (4.7 + i * 17) * k)); }
  }
  /** The strip along the top that the cables come in at. */
  private strip(pen: CanvasRenderingContext2D, R: Rect, e: number, ground: string) {
    const a = smooth(.3, .9, e); pen.globalAlpha = a; pen.fillStyle = ground; pen.fillRect(0, 0, R.w, this.band); pen.strokeStyle = INK.dim; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(0, this.band + .5); pen.lineTo(R.w, this.band + .5); pen.stroke();
    pen.strokeStyle = INK.way; pen.lineWidth = 1.5; for (const j of this.jacks) { pen.beginPath(); pen.arc(j.x, this.band / 2, 9, 0, 7); pen.stroke(); pen.fillStyle = "#000"; pen.beginPath(); pen.arc(j.x, this.band / 2, 3.4, 0, 7); pen.fill(); }
  }
}
