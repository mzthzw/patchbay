// The way through an agent, drawn. Shut it is the face of the panel on the board, open it fills the width, and in between it
// is the same drawing on its way: every mark and every line has a place in both, and is somewhere between the two. One
// canvas, one frame loop; it knows nothing of React and does nothing while nothing moves.
import { alters, type Both, type Mark as News, GLYPH, folds, GAP, NARROW, OUT, REST, SIZE, trace, unfolded, wanted, wrap, type Beat, type Fit, type Layout, type Path, type Placed, type Point, type Route, type Station, type Taken } from "../../../src/path/index.ts";
import type { Ground } from "../lib/colour.ts";
import { width } from "../lib/measure.ts";
import { advance, spring, type Spring } from "../lib/spring.ts";
import { away, had, here, measure, nearly } from "./desk.ts";
import type { Face } from "./face.ts";
import { room, type Box, type Say } from "./labels.ts";
import type { Laid, Room } from "./work.ts";

export interface Rect { x: number; y: number; w: number; h: number }
const INK = { ink: "#fafafa", soft: "#adadad", line: "#ececec", way: "#8d8d8d", dim: "#5a5a5a", person: "#f0b040" }, PLATE: Record<Ground, string> = { light: "#141414", dark: "#222222" };
const FONT = (weight: number, px: number) => `${weight} ${px.toFixed(1)}px "Schibsted Grotesk", system-ui, sans-serif`, lerp = (a: number, b: number, t: number) => a + (b - a) * t, clamp = (lo: number, v: number, hi: number) => Math.max(lo, Math.min(hi, v)), smooth = (a: number, b: number, v: number) => { const t = clamp(0, (v - a) / (b - a), 1); return t * t * (3 - 2 * t); };

interface Mark { s: Station; put: Placed; from: Point; to: Point; a: number; b: number; r: number }
interface Way { r: Route; from: Point[]; to: Point[]; shares: number[]; a: number; b: number; main: boolean }
type Ink = "ink" | "soft" | "person";
interface Label { key: string; of?: string; kind: "title" | "says" | "way" | "gate" | "out" | "need"; text: string; lines: string[]; wide: number; most: number; at: Point; off: Point; weight: number; ink: Ink; rank: number; up: boolean; /** As the layout has them. */ whole: string[]; a: number; to: number; /** Drawn from its first line down, or standing on its last. */ line?: string }

const FS = SIZE.font;
const lengths = (p: Point[]) => { const out = [0]; for (let i = 1; i < p.length; i++) out.push(out[i - 1]! + Math.abs(p[i]![0] - p[i - 1]![0]) + Math.abs(p[i]![1] - p[i - 1]![1])); const all = out.at(-1) || 1; return out.map((v) => v / all); };
function at(p: Point[], shares: number[], s: number): Point { let i = 1; while (i < p.length - 1 && shares[i]! < s) i++; if (p.length < 2) return p[0] ?? [0, 0]; const a = shares[i - 1]!, b = shares[i]!, t = b > a ? clamp(0, (s - a) / (b - a), 1) : 1; return [lerp(p[i - 1]![0], p[i]![0], t), lerp(p[i - 1]![1], p[i]![1], t)]; }
/** Two lines cut at the same shares of their length, so one can turn into the other and each is itself at its end. */
function pair(a: Point[], b: Point[]) { const la = lengths(a), lb = lengths(b), shares = [...new Set([...la, ...lb].map((s) => Math.round(s * 1e5) / 1e5))].sort((x, y) => x - y); return { shares, from: shares.map((s) => at(a, la, s)), to: shares.map((s) => at(b, lb, s)) }; }

/** Time and failures of a place, in a few words. */
export const seconds = (ms: number) => ms < 950 ? `${Math.max(1, Math.round(ms / 10) * 10)} ms` : ms < 59500 ? `${(ms / 1000).toFixed(ms < 9950 ? 1 : 0)} s` : `${Math.round(ms / 60000)} min`;
const took = (t: Taken["stations"][string] | undefined) => t && t.tries ? [t.ms.middle >= 20 ? seconds(t.ms.middle) : "", t.failed ? `${t.failed} of ${t.tries} failed` : ""].filter(Boolean).join(", ") : "";

let scenes = 0;
export class Scene {
  path: Path | null = null; plan: Layout | null = null; open = new Set<string>(); face: Face | null = null;
  /** The panel on the board, shut and open. */
  shut: Rect = { x: 0, y: 0, w: 0, h: 0 }; wide: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** 0 shut, 1 open. */
  readonly t = spring(0); /** Height of the strip of jacks along its top. */ band = 34; private m = spring(1);
  private cx = spring(0); private cy = spring(0); private z = spring(1); private anchor: { sx: number; sy: number; wx: number; wy: number } | null = null; private pin: { id: string; sx: number; sy: number } | null = null; private flung: Point | null = null;
  private marks = new Map<string, Mark>(); private ways = new Map<string, Way>(); private labels: Label[] = []; private byKey = new Map<string, Label>(); private saidAt = { z: 0, n: -1 }; private version = 0; private kids = new Map<string, number>();
  private canvas: HTMLCanvasElement | null = null; private pen: CanvasRenderingContext2D | null = null; private dpr = 1; /** Dots drawn for each point: fewer while it moves on a machine that cannot keep up. */ private res = 1; private late = 0; /** From how far open each place has room to itself. */ private clear: Map<string, number> | null = null; /** It paints its own ground, so nothing under it has to. */ solid = false; private dirty = true; private drawn: Rect | null = null;
  ground: Ground = "light"; calm = false; logo: (platform: string) => CanvasImageSource | null = () => null; jacks: { x: number; key: string }[] = [];
  /** Under the pointer, and where the keyboard stands. */
  hot: string | null = null; ring: string | null = null; line: string | null = null; /** A line that stays lit wherever the pointer is. */ held: string | null = null; /** Asked to draw again. */ wake: () => void = () => {}; /** The picture's own place has changed: for what lies over it. */ moved: () => void = () => {}; /** What is unfolded or drawn has changed. */ laid: () => void = () => {};
  /** A case on its way: what it went over, what became of each place, and where it is now. */
  trail: { done: Set<string>; states: Map<string, Beat["state"]>; lines: string[]; share: number; here: string; state: Beat["state"] } | null = null; private faded = spring(0); lead: ((dt: number) => boolean) | null = null;
  /** Two versions at once: which of them each place and each line is of. */
  over: Both | null = null; private news = new Map<string, News>(); /** The place that is being told of. */ spot: string | null = null;
  /** What has been tried, laid over it. */
  tried: Taken | null = null; private never = new Set<string>(); private foot = 0; private room_: Fit = { rows: 1, air: 0 };
  /** Longest drawing so far, in milliseconds, for measuring. */
  worst = 0; private glyphs = new Map<string, Path2D>();

  attach(canvas: HTMLCanvasElement | null) { this.canvas = canvas; this.pen = canvas?.getContext("2d") ?? null; this.drawn = null; this.size(); }
  /** So much of its lower edge is always taken: it is arranged for the room above that. */ dock = 0; /** A hand has moved the picture. */ byHand: () => void = () => {};
  /** So much of its lower edge is taken by something else. What is drawn stays where it is. */
  private lit(id: string) { return this.line === id || this.held === id; }
  under_(h: number) { const d = h - this.foot; if (!d) return; this.foot = h; const by = d / 2 / this.z.x; this.cy.x -= by; this.cy.to -= by; this.touch(); }
  setTried(t: Taken | null) { if (t === this.tried) return; this.tried = t; this.never = new Set(t?.never); if (this.plan) this.words(); this.touch(); }
  /** Unfolds whatever has to be open for these to be seen. */
  reveal(ids: string[]) { if (!this.path) return; const by = new Map(this.path.stations.map((s) => [s.id, s])), n = this.open.size; const ways = this.folds(), told = (id: string) => { for (const w of ways?.get(id)?.ways ?? []) this.open.add(w); }; for (const id of ids) { told(id); for (let s = by.get(id), k = 0; s?.in && k < 20; k++, s = by.get(s.in)) { this.open.add(s.in); told(s.in); } } if (this.open.size !== n) this.lay(false); }
  /** Into view, whatever it is folded in. */
  bring(id: string) { this.reveal([id]); this.ready(() => this.show(id)); }
  /** Where it runs from top to bottom, the ways each step stands on. */
  private folds() { return this.path && this.wide.w >= 40 && this.wide.w < NARROW ? folds(this.path) : undefined; } get down() { return !!this.room_.down; }
  /** Unfolds another way at the step it leaves from, or folds it. Asked for from a step further on, it is gone to. */
  turn(way: string, by: string) {
    const all = [...this.folds() ?? []], mine = all.filter(([, f]) => f.ways.at(-1) === way), first = mine[0]; if (!first) return;
    if (first[1].from !== by && !(this.open.has(way) && this.plan!.by.get(by)?.outs.some((o) => `way:${o.line.id}` === way))) return this.bring(first[0]);
    if (this.open.has(way)) for (const x of [way, ...all.filter(([, f]) => f.ways.includes(way)).flatMap(([, f]) => f.ways.slice(f.ways.indexOf(way)))]) this.open.delete(x); else this.open.add(way); this.hold(by); this.lay(false);
  }
  /** Where all of its width is on show it moves up and down only. */
  private across(x: number, z: number) { const l = this.plan; return l && this.room_.down && l.w * z <= this.view().w + 1 ? l.w / 2 : x; }
  /** How long a line is in the picture. */
  long(id: string) { const r = this.ways.get(id)?.r; if (!r) return 0; const p = r.lead ? [...r.lead, ...r.points] : r.points; let n = 0; for (let i = 1; i < p.length; i++) n += Math.abs(p[i]![0] - p[i - 1]![0]) + Math.abs(p[i]![1] - p[i - 1]![1]); return n; }
  /** Where the signal is: along its lines while it goes, else at its place. */
  private signal(): { to: Point; run: Point[] } | null {
    const t = this.trail; if (!t) return null; const k = this.m.x, m = this.marks.get(t.here), end = m ? this.world(m, k) : null, pts: Point[] = []; for (const l of t.lines) { const w = this.ways.get(l); if (w?.b) pts.push(...(w.r.lead ?? []), ...this.bent(w, k)); } if (t.share >= 1 || pts.length < 2) return end ? { to: end, run: [] } : null;
    const shares = lengths(pts), run: Point[] = []; for (let i = 0; i < pts.length && shares[i]! < t.share; i++) run.push(pts[i]!); const to = at(pts, shares, t.share); run.push(to); return { to, run };
  }
  /** Keeps the signal in sight, moving only once it nears an edge. */
  follow() { const q = this.signal(); if (!q) return; const v = this.view(), z = this.z.to = Math.max(this.z.to, .62), hw = v.w / 2 / z, hh = v.h / 2 / z, x = this.across(clamp(q.to[0] - hw + v.w * .3 / z, this.cx.to, q.to[0] + hw - v.w * .14 / z), z), y = clamp(q.to[1] - hh + 90 / z, this.cy.to, q.to[1] + hh - 80 / z); if (x !== this.cx.to || y !== this.cy.to) { this.anchor = this.pin = null; this.flung = null; this.cx.to = x; this.cy.to = y; } }
  touch() { this.dirty = true; this.wake(); }
  private size() { if (!this.canvas) return; this.dpr = globalThis.devicePixelRatio || 1; this.dots(this.dpr); this.touch(); }
  private dots(res: number) { const c = this.canvas!, W = Math.ceil(Math.max(this.wide.w, this.shut.w)), H = Math.ceil(Math.max(this.wide.h, this.shut.h)), w = Math.round(W * res), h = Math.round(H * res); this.res = res; if (c.width === w && c.height === h) return; c.width = w; c.height = h; c.style.width = `${W}px`; c.style.height = `${H}px`; this.drawn = null; }
  rooms(shut: Rect, wide: Rect) { const same = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h; if (same(shut, this.shut) && same(wide, this.wide)) return; const was = this.wide, fitted = this.fitted(), other = Math.abs(wide.w - this.wide.w) > 12 || Math.abs(wide.h - this.wide.h) > 12; this.shut = shut; this.wide = wide; this.size(); const bare = !was.w && this.t.x === 1; if (bare) { this.plan = null; this.marks.clear(); this.ways.clear(); this.labels = []; } const after = () => { if (fitted) this.fit(this.t.x < .02 || bare); }; if (other && this.path) this.lay(true, true, after); else after(); }
  setFace(f: Face | null) { this.face = f; this.touch(); }
  setGround(g: Ground) { this.ground = g; this.touch(); }

  // The path itself.
  setPath(p: Path) { if (p === this.path) return; const first = !this.path || this.path.agent !== p.agent; this.path = p; if (first) { this.open = unfolded(p); /* On a phone, a way with something to mend in it is not folded away. */ for (const s of p.stations) if (s.wrong) for (const w of this.folds()?.get(s.id)?.ways ?? []) this.open.add(w); this.marks.clear(); this.ways.clear(); this.labels = []; this.byKey.clear(); this.plan = null; this.asked = null; } this.lay(first, true, first ? () => this.fit(true) : undefined); }
  /** Measured again, once the page's own letters are there. */
  again() { if (!this.path) return; const fitted = this.fitted(); this.lay(true, true, () => { if (fitted) this.fit(true); }); }
  has(id: string) { return this.kids.get(id) ?? 0; }
  /** Unfolds a thing where it stands, or folds it: what is inside comes out of it, and it stays under the hand. */
  fold(id: string, on = !this.open.has(id)) { if (on === this.open.has(id)) return; if (on) this.open.add(id); else for (const x of [...this.open]) if (x === id || this.inside(x, id)) this.open.delete(x); this.hold(id); this.lay(false); }
  all(on: boolean) { this.open = on ? new Set([...this.path!.stations.filter((s) => this.has(s.id)).map((s) => s.id), ...[...this.folds()?.values() ?? []].flatMap((f) => f.ways)]) : unfolded(this.path!); this.lay(false, true, () => this.fit()); }
  private inside(id: string, box: string) { for (let s = this.path?.stations.find((x) => x.id === id), n = 0; s && n < 20; n++) { if (s.in === box) return true; s = this.path!.stations.find((x) => x.id === s!.in); } return false; }
  private hold(id: string) { const q = this.where(id); this.pin = q ? { id, sx: q[0], sy: q[1] } : null; }

  /** What it needs for an arrangement, for whoever works one out ahead. */
  need(open: Iterable<string>, anew = true): Room { return { open: [...open], w: this.wide.w, h: this.wide.h - this.band - this.dock, flat: false, ...(anew ? {} : { room: this.room_ }) }; }
  private lane = `scene ${++scenes}`; private asked: { n: number; instant: boolean; anew: boolean; then: (() => void)[] } | null = null; private n = 0;
  /** Once what was asked for is laid out: at once where nothing is on its way. */
  ready(then: () => void) { if (this.asked) this.asked.then.push(then); else then(); }
  /** Laid out again. Where a worker does that the picture stays as it is until the answer comes, and only the newest answer counts. */
  private lay(instant: boolean, anew = false, then?: () => void) {
    const p = this.path!, was = this.asked, all = { n: ++this.n, instant: instant && (was?.instant ?? true), anew: anew || !!was?.anew, then: [...was?.then ?? [], ...(then ? [then] : [])] }, r = this.need(this.open, all.anew), done = (l: Laid) => { this.asked = null; this.put(l, all.instant); for (const f of all.then) f(); };
    const l = had(p, r); if (l) return done(l); this.asked = all; const got = (x: Laid) => { if (this.asked === all && this.path === p) done(x); };
    if (this.drew !== p && this.drew?.agent === p.agent || !away(this.lane, p, r, got)) return done(here(p, r));
    // Something to go on with: a panel that is shut shows the same whatever room there is.
    if (!this.plan && this.t.x === 0) { const near = nearly(p, r); if (near) this.put(near, true); }
  }
  private drew: Path | null = null;
  private put(laid: Laid, instant: boolean) {
    this.room_ = laid.fit; this.drew = this.path; const p = this.path!, l = laid.plan, k = this.m.x, still = instant || this.calm, old = new Map([...this.marks].map(([id, m]) => [id, this.world(m, k)])), was = this.ways, usual = new Set<string>(), by = new Map(p.stations.map((s) => [s.id, s])); this.plan = l; this.version++;
    this.kids.clear(); for (const s of p.stations) if (s.in) this.kids.set(s.in, (this.kids.get(s.in) ?? 0) + 1);
    for (const u of p.usual) for (let i = 1; i < u.stations.length; i++) usual.add(`${u.stations[i - 1]}>${u.stations[i]}`);
    /** Where something new comes out of: what it is inside, or what leads to it. */
    const source = (id: string): Point | undefined => { for (let s = by.get(id), n = 0; s && n < 20; n++, s = s.in ? by.get(s.in) : undefined) { const f = l.ways.get(s.id)?.from, q = old.get(s.id) ?? (f ? old.get(f) : undefined); if (q) return q; } for (const x of p.lines) if (x.to === id && old.has(x.from)) return old.get(x.from); return undefined; };
    // What is folded over something different says so in its place.
    this.news = new Map(Object.entries(this.over?.stations ?? {})); if (this.over) for (const id of this.over.order) for (let s = by.get(id)?.in, n = 0; s && n < 20; n++, s = by.get(s)?.in) if (!this.open.has(s) && !this.news.has(s)) this.news.set(s, "changed");
    const ways_ = this.over && this.folds(); if (ways_) for (const id of this.over!.order) for (let s: string | undefined = id, n = 0; s && n < 20; n++, s = by.get(s)?.in) { const shut = ways_.get(s)?.ways.find((w) => !this.open.has(w)), from = shut && [...ways_.values()].find((f) => f.ways.at(-1) === shut)?.from; if (from && !this.news.has(from)) this.news.set(from, "changed"); }
    const next = new Map<string, Mark>(); for (const q of l.placed) { const to: Point = [q.x, q.y], had = this.marks.get(q.id); next.set(q.id, { s: q.station, put: q, from: still ? to : old.get(q.id) ?? source(q.id) ?? to, to, a: still ? 1 : had ? lerp(had.a, had.b, k) : 0, b: 1, r: q.station.kind === "end" ? 9 : SIZE.mark }); }
    // What has gone goes back into what it was part of.
    if (!still) for (const [id, m] of this.marks) if (!next.has(id)) { const a = lerp(m.a, m.b, k); if (a < .02) continue; let home: Point | undefined; for (let s: Station | undefined = m.s, n = 0; s && n < 20; n++, s = s.in ? by.get(s.in) : undefined) { const q = l.by.get(s.id) ?? l.by.get(l.ways.get(s.id)?.from ?? ""); if (q) { home = [q.x, q.y]; break; } } next.set(id, { ...m, from: old.get(id)!, to: home ?? old.get(id)!, a, b: 0 }); }
    this.marks = next; const ways = new Map<string, Way>();
    for (const r of l.routes) { const had = was.get(r.id), from = still ? undefined : had ? this.bent(had, k) : r.points.map(() => source(r.line.from) ?? r.points[0]!); ways.set(r.id, { r, ...(from ? pair(from, r.points) : { shares: lengths(r.points), from: r.points, to: r.points }), a: still ? 1 : had ? lerp(had.a, had.b, k) : 0, b: 1, main: usual.has(`${r.line.from}>${r.line.to}`) }); }
    if (!still) for (const [id, w] of was) if (!ways.has(id)) { const a = lerp(w.a, w.b, k); if (a < .02) continue; const now = this.bent(w, k), end = next.get(w.r.line.from)?.to ?? now[0]!; ways.set(id, { ...w, ...pair(now, now.map(() => end)), a, b: 0 }); }
    this.ways = ways; this.m = still ? spring(1) : { x: 0, v: 0, to: 1 }; this.words(); this.touch(); this.moved(); this.laid();
  }
  private world(m: Mark, k: number): Point { return [lerp(m.from[0], m.to[0], k), lerp(m.from[1], m.to[1], k)]; }
  private bent(w: Way, k: number): Point[] { return w.from.map((p, i) => [lerp(p[0], w.to[i]![0], k), lerp(p[1], w.to[i]![1], k)]); }

  private words() {
    const p = this.path!, l = this.plan!, short = new Set(p.short), usual = new Set(p.usual.flatMap((u) => u.stations)), was = new Map(this.labels.map((x) => [x.key, x.a])), out: Label[] = [];
    // From top to bottom it stands behind the name where there is room, else in the place of what is said of it.
    const after = (q: Placed, tried: string): Point => { const n = q.title.lines.length - 1, x = q.title.x + measure(q.title.lines[n]!, true) + 10, y = q.title.y + n * SIZE.line; return x + measure(tried, false) < l.w - 14 ? [x - q.x, y - q.y] : [q.title.x - q.x, q.title.y - q.y - SIZE.line]; };
    const add = (x: Omit<Label, "a" | "to" | "lines" | "whole"> & { lines: string[] }) => out.push({ ...x, whole: x.lines, a: was.get(x.key) ?? 0, to: 1 });
    for (const q of l.placed) {
      const s = q.station, most = this.room_.wide ?? SIZE.wide, wide = most - (q.dir === "v" ? 10 : 0), news = this.news.has(s.id), rank = short.has(s.id) ? 100 : s.kind === "start" || s.kind === "answer" ? 90 : wanted(s) ? 80 : news ? 70 : usual.has(s.id) ? 60 : 45;
      add({ key: `t:${s.id}`, of: s.id, kind: "title", text: s.title, lines: q.title.lines, wide, most: 2, at: [q.x, q.y], off: [q.title.x - q.x, q.title.y - q.y], weight: 600, ink: "ink", rank, up: false });
      const tried = this.tried ? took(this.tried.stations[s.id]) : "", /* Over the name where that stands beside the mark, else over the line that leaves it: the ways out are under it. */ beside = q.title.x > q.x + SIZE.mark / 4; if (tried) add({ key: `s:${s.id}`, of: s.id, kind: "says", text: tried, lines: [tried], wide, most: 1, at: [q.x, q.y], off: beside ? this.room_.down ? after(q, tried) : [q.title.x - q.x, q.title.y - q.y - SIZE.line] : [SIZE.mark * 1.9, -7], weight: 400, ink: "soft", rank: 50, up: false });
      else if (q.says) add({ key: `s:${s.id}`, of: s.id, kind: "says", text: q.faults ? q.says.lines[0]! : s.says ?? "", lines: q.says.lines, wide, most: 2, at: [q.x, q.y], off: [q.says.x - q.x, q.says.y - q.y], weight: 400, ink: news || q.faults ? "ink" : "soft", rank: q.faults ? 75 : news ? 40 : 8, up: false });
      for (const [i, x] of q.gates.entries()) add({ key: `g:${s.id}:${i}`, of: s.id, kind: "gate", text: x.hold.short, lines: x.words.lines, wide, most: 2, at: [x.x, x.y], off: [x.words.x - x.x, x.words.y - x.y], weight: 400, ink: x.hold.does === "asks" ? "person" : "soft", rank: 30, up: true });
      const top = q.gates.reduce<Placed["gates"][number] | undefined>((a, x) => !a || x.words.y < a.words.y ? x : a, undefined); if (q.more && top) add({ key: `g:${s.id}:more`, of: s.id, kind: "gate", text: `and ${q.more} more`, lines: [`and ${q.more} more`], wide, most: 1, at: [top.x, top.y], off: [top.words.x - top.x, top.words.y - SIZE.line - top.y], weight: 400, ink: "soft", rank: 28, up: true });
      for (const x of q.outs) add({ key: `o:${x.line.id}`, of: s.id, kind: "out", text: x.says ?? x.line.when ?? x.words.lines.join(" "), lines: x.words.lines, wide: wide - 18, most: 3, at: [q.x, q.y], off: [x.words.x - q.x, x.words.y - q.y], weight: 400, ink: x.ends === "bad" ? "ink" : "soft", rank: 24, up: false, line: x.line.id });
    }
    for (const r of l.routes) if (r.label) add({ key: `w:${r.id}`, kind: "way", text: r.line.when ?? "", lines: r.label.lines, wide: SIZE.label, most: 3, at: [r.label.x, r.label.y], off: [0, 0], weight: 400, ink: "soft", rank: 36, up: false, line: r.id });
    for (const [i, x] of l.needs.entries()) if (x.label.lines.length) add({ key: `n:${x.from}:${x.to}:${i}`, kind: "need", text: x.says, lines: x.label.lines, wide: 240, most: 1, at: [x.label.x, x.label.y], off: [0, 0], weight: 400, ink: "soft", rank: 20, up: false });
    this.labels = out; this.byKey = new Map(out.map((x) => [x.key, x])); this.saidAt.n = -1;
  }
  /** Which words there is room for this near. */
  private say(z: number) {
    if (this.saidAt.n === this.version && Math.abs(Math.log(z / this.saidAt.z)) < .035) return; this.saidAt = { z, n: this.version };
    // At rest the layout has a place for every word. From further away there are fewer, on narrower lines, and none but a name crosses a line.
    if (z >= REST - .001) { for (const x of this.labels) { x.lines = x.whole; x.to = 1; if (this.calm) x.a = 1; } return; }
    const fs = this.scale(z), level = z >= .72 ? .78 : .6, boxes: Say[] = this.labels.map((x) => {
      const bold = x.kind === "title"; x.lines = wrap(x.text, Math.max(bold ? 84 : 72, x.wide * level), bold ? 3 : 4, (t) => measure(t, bold));
      const [ox, oy] = this.off(x, z, fs), w = Math.max(...x.lines.map((s) => width(s, x.weight) * FS), 6) * fs; return { rank: x.rank, ...(x.of ? { of: x.of } : {}), ...(bold ? { over: true as const } : {}), box: { x: x.at[0] * z + ox - 3, y: x.at[1] * z + oy - 12 * fs, w: w + 6, h: x.lines.length * SIZE.line * fs } }; });
    const marks = [...this.marks.values()].filter((m) => m.b).map((m) => { const r = this.radius(m, z) + 2; return { id: m.s.id, box: { x: m.to[0] * z - r, y: m.to[1] * z - r, w: 2 * r, h: 2 * r } }; }), lines: Box[] = [], run = (p: Point[]) => { for (let i = 1; i < p.length; i++) { const [ax, ay] = p[i - 1]!, [bx, by] = p[i]!; lines.push({ x: Math.min(ax, bx) * z - 1, y: Math.min(ay, by) * z - 1, w: Math.abs(ax - bx) * z + 2, h: Math.abs(ay - by) * z + 2 }); } };
    for (const w of this.ways.values()) if (w.b) run(w.r.points); for (const r of this.plan!.rails) run([r.from, r.to]); for (const n of this.plan!.needs) run(n.points); for (const q of this.plan!.placed) if (q.ground) { const g = q.ground; run([[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h], [g.x, g.y]]); }
    // A reason stands whole or not at all, and inside the frame its station is in.
    const holds = (x: Label, b: { x: number; y: number; w: number; h: number }) => { if (x.kind === "title") return true; if (x.lines.at(-1)!.endsWith("…") && !x.text.endsWith("…")) return false; const q = x.of ? this.plan!.by.get(x.of)?.station.in : undefined, g = q ? this.plan!.by.get(q)?.ground : undefined; return !g || b.x > g.x * z && b.y > g.y * z && b.x + b.w < (g.x + g.w) * z && b.y + b.h < (g.y + g.h) * z; }, fits = this.labels.map((x, i) => holds(x, boxes[i]!.box)), some = room(boxes.filter((_, i) => fits[i]), marks, lines); let nth = 0; const on = fits.map((f) => f && some[nth++]!), named = new Set(this.labels.filter((x, i) => x.kind === "title" && on[i]).map((x) => x.of));
    // More about a thing stands only where its name does.
    this.labels.forEach((x, i) => { const v = on[i] && (x.kind === "title" || !x.of || named.has(x.of)) ? 1 : 0; x.to = v; if (this.calm) x.a = v; });
  }
  private scale(z: number) { return clamp(1, z, 1.6); }
  private radius(m: Mark, z: number) { return m.r * clamp(.42, z, 1.6); }
  /** Where words stand from their mark: nearer it when the mark is smaller. */
  private off(x: Label, z: number, fs: number): Point { if (!x.of) return [0, 0]; const s = clamp(.42, z, 1.6), dx = x.off[0], dy = x.off[1], pull = SIZE.mark * (fs - s); return x.kind === "gate" ? [dx * fs, dy * fs] : [dx > 0 ? dx * fs - pull : dx * s, dy * fs - (dy > 14 ? pull : 0)]; }

  // Looking at it.
  private view() { return { w: this.wide.w, h: Math.max(80, this.wide.h - this.band - this.foot) }; }
  private to(p: Point): Point { const v = this.view(); return [(p[0] - this.cx.x) * this.z.x + v.w / 2, this.band + (p[1] - this.cy.x) * this.z.x + v.h / 2]; }
  /** What is under a point of the open panel. */
  under(sx: number, sy: number): Point { const v = this.view(); return [(sx - v.w / 2) / this.z.x + this.cx.x, (sy - this.band - v.h / 2) / this.z.x + this.cy.x]; }
  /** A station's place on the open panel, as it is on its way to. */
  where(id: string): Point | null { const m = this.marks.get(id); return m ? this.to(this.world(m, this.m.x)) : null; }
  get zoom() { return this.z.x; } get isOpen() { return this.t.to === 1; }
  /** For what lies over the picture and moves with it: x and y of the world's corner, and how near. */
  get pose() { const [x, y] = this.to([0, 0]); return { x, y, z: this.z.x }; }
  private whole() { const l = this.plan, v = this.view(); if (!l?.w) return 1; const z = Math.min(v.w / l.w, v.h / l.h, 1.25); return z >= REST ? z : Math.min((v.w - 40) / l.w, (v.h - 56) / l.h); } // from afar the words are larger than their places, so the edge needs room
  private least() { return Math.min(this.whole() * .9, .5); }
  fitted() { return !!this.plan && Math.abs(this.z.to - this.first()) < 1e-3; }
  /** All of it while every word can be read, else its beginning at full size. */
  private first() { const z = this.whole(); return z >= REST ? z : 1; }
  /** All of it, however far that is. */
  see() { const l = this.plan; if (l) this.look(l.w / 2, l.h / 2, this.whole()); }
  fit(now = false) { const l = this.plan; if (!l) return; const z = this.first(), v = this.view(); this.look(l.w * z <= v.w ? l.w / 2 : v.w / 2 / z, l.h * z <= v.h ? l.h / 2 : v.h / 2 / z, z, now); }
  look(x: number, y: number, z: number, now = false) { x = this.across(x, z); this.anchor = null; this.pin = null; this.flung = null; this.cx.to = x; this.cy.to = y; this.z.to = z; if (now || this.calm) { this.cx.x = x; this.cy.x = y; this.z.x = z; this.cx.v = this.cy.v = this.z.v = 0; } this.touch(); }
  /** Brings a station into view, moving no more than it must. */
  show(id: string, z = Math.max(this.z.to, .8)) { const m = this.marks.get(id); if (!m) return; const v = this.view();
    // Where there is little room it comes to the left third, with its name and all that is said under it.
    if (v.w < 700) {
      const b = m.put.box, hw = v.w / 2 / z, hh = v.h / 2 / z, by = 12 / z, h = Math.min(b.h, 2 * hh - 2 * by), inX = b.x > this.cx.to - hw + 8 / z && b.x + b.w < this.cx.to + hw - 8 / z, inY = b.y > this.cy.to - hh + 8 / z && b.y + h < this.cy.to + hh - 8 / z;
      return this.look(inX ? this.cx.to : Math.min(Math.max(m.to[0] + hw * .4, b.x + b.w + by - hw), b.x - by + hw), inY ? this.cy.to : b.y + h / 2, z);
    }
    const mx = Math.min(180, v.w / 4) / z, my = Math.min(110, v.h / 4) / z, hw = v.w / 2 / z, hh = v.h / 2 / z; this.look(clamp(m.to[0] - hw + mx + 40 / z, this.cx.to, m.to[0] + hw - mx), clamp(m.to[1] - hh + my + 40 / z, this.cy.to, m.to[1] + hh - my), z); }
  pan(dx: number, dy: number) { this.byHand(); this.anchor = null; this.pin = null; this.flung = null; this.cx.x -= dx / this.z.x; this.cy.x -= dy / this.z.x; this.keep(); this.z.to = this.z.x; this.z.v = 0; this.touch(); }
  /** Let go while moving: it runs on and slows. */
  fling(vx: number, vy: number) { if (!this.calm && Math.hypot(vx, vy) > 60) { this.flung = [vx, vy]; this.touch(); } }
  private keep() { const l = this.plan; if (!l) return; const v = this.view(), z = this.z.x, mx = v.w / 2 / z - 90 / z, my = v.h / 2 / z - 60 / z; this.cx.x = this.cx.to = clamp(Math.min(-mx, l.w / 2), this.cx.x, Math.max(l.w + mx, l.w / 2)); this.cy.x = this.cy.to = clamp(Math.min(-my, l.h / 2), this.cy.x, Math.max(l.h + my, l.h / 2)); this.cx.x = this.cx.to = this.across(this.cx.x, z); this.cx.v = this.cy.v = 0; }
  /** Nearer or further, with what is under the point staying there. True when it was already as far as it goes. */
  near(by: number, sx = this.wide.w / 2, sy = this.wide.h / 2, now = false): boolean { this.byHand(); const z = clamp(this.least(), this.z.to * by, 2.4), end = by < 1 && this.z.to <= this.least() * 1.001; const [wx, wy] = this.under(sx, sy); this.anchor = { sx, sy, wx, wy }; this.pin = null; this.flung = null; this.z.to = z; if (now || this.calm) { this.z.x = z; this.z.v = 0; } this.touch(); return end; }
  private hung() { const v = this.view(); if (this.anchor) { const a = this.anchor; this.cx.x = this.cx.to = a.wx - (a.sx - v.w / 2) / this.z.x; this.cy.x = this.cy.to = a.wy - (a.sy - this.band - v.h / 2) / this.z.x; } else if (this.pin) { const m = this.marks.get(this.pin.id); if (m) { const p = this.world(m, this.m.x); this.cx.x = this.cx.to = p[0] - (this.pin.sx - v.w / 2) / this.z.x; this.cy.x = this.cy.to = p[1] - (this.pin.sy - this.band - v.h / 2) / this.z.x; } } if (this.anchor || this.pin) this.cx.x = this.cx.to = this.across(this.cx.x, this.z.x); }
  /** The mark or the line at a point of the open panel. */
  pick(sx: number, sy: number): { station?: string; /** Its name was meant, not its mark. */ named?: true; line?: string; /** Another way that is folded, or unfolds, at the step `by`. */ way?: string; by?: string } | null {
    let best: string | undefined, d = 1e9; for (const [id, m] of this.marks) { if (!m.b) continue; const [x, y] = this.to(m.to), r = this.radius(m, this.z.x) + 7, q = Math.hypot(sx - x, sy - y); if (q < r && q < d) { d = q; best = id; } } if (best) return { station: best };
    const z = this.z.x, fs = this.scale(z); for (const x of this.labels) if (x.of && x.to) { const out = x.kind === "out", up = out ? 3 : 0, [ox, oy] = this.off(x, z, fs), [ax, ay] = this.to(x.at), w = Math.max(...x.lines.map((s) => width(s, x.weight) * FS)) * fs; if (sx > ax + ox - (out ? 21 * fs : 3) && sx < ax + ox + w + 3 && sy > ay + oy - 13 * fs - up && sy < ay + oy + (x.lines.length - 1) * SIZE.line * fs + 5 + up) { if (!out) return { station: x.of, named: true }; const way = this.plan!.by.get(x.of)?.outs.find((o) => o.line.id === x.line)?.way; return { line: x.line!, ...(way ? { way, by: x.of } : {}) }; } }
    let line: string | undefined; d = 9; for (const [id, w] of this.ways) { if (!w.b) continue; for (let i = 1; i < w.to.length; i++) { const [ax, ay] = this.to(w.to[i - 1]!), [bx, by] = this.to(w.to[i]!), l2 = (bx - ax) ** 2 + (by - ay) ** 2, t = l2 ? clamp(0, ((sx - ax) * (bx - ax) + (sy - ay) * (by - ay)) / l2, 1) : 0, q = Math.hypot(sx - ax - (bx - ax) * t, sy - ay - (by - ay) * t); if (q < d) { d = q; line = id; } } } return line ? { line } : null;
  }

  // ---- taken out of the line by hand
  private up: { id: string; x: Spring; y: Spring; held: boolean } | null = null; /** Where it would go in. */ slot: Point | null = null;
  /** A place is in somebody's hand, so far from where it stands. */
  raise(id: string, dx: number, dy: number) { if (this.up?.id !== id) this.up = { id, x: spring(0), y: spring(0), held: true }; const u = this.up; u.held = true; u.x.x = u.x.to = dx; u.y.x = u.y.to = dy; this.touch(); }
  /** Let go: it goes to its place from where the hand left it. */
  lower() { this.slot = null; if (this.up) { this.up.held = false; this.up.x.to = this.up.y.to = 0; if (this.calm) this.up = null; } this.touch(); }
  private drift(id: string | undefined): Point { const u = this.up; return u && u.id === id ? [u.x.x, u.y.x] : [0, 0]; }
  /** What stands around a place stays behind when it is taken out: only its name goes along. */
  private left(id: string | undefined) { const [x, y] = this.drift(id); return x || y ? Math.max(0, 1 - Math.hypot(x, y) / 26) : 1; }
  /** Between which of these it stands now, counted from in front of the first, and where that is. */
  gap(at: string[], id: string): number {
    const m = this.marks.get(id), k = this.m.x, pts = at.flatMap((x) => { const q = this.marks.get(x); return q ? [this.world(q, k)] : []; }); if (!m || pts.length !== at.length || !pts.length) return -1; const [wx, wy] = this.world(m, k), [dx, dy] = this.drift(id), z = this.z.x, here: Point = [wx + dx / z, wy + dy / z], down = m.put.dir === "v", ends = (p: Point, by: number): Point => down ? [p[0], p[1] + by] : [p[0] + by, p[1]];
    const gaps = [ends(pts[0]!, -52), ...pts.slice(1).map((p, i): Point => [(p[0] + pts[i]![0]) / 2, (p[1] + pts[i]![1]) / 2]), ends(pts.at(-1)!, 52)], far = (p: Point) => Math.hypot(p[0] - here[0], p[1] - here[1]), own = at.indexOf(id); let best = own, d = far([wx, wy]); gaps.forEach((p, i) => { if (i !== own && i !== own + 1 && far(p) < d) { d = far(p); best = i; } }); this.slot = best === own ? null : gaps[best]!; return best;
  }

  /** One frame on. True while anything moves. */
  frame(dt: number): boolean {
    let on = this.lead?.(dt) ?? false; this.faded.to = this.trail ? 1 : 0; if (this.calm) this.faded.x = this.faded.to; on = advance(this.faded, dt, 16, 1, .004) || on; if (this.calm) { for (const s of [this.t, this.m, this.cx, this.cy, this.z]) if (s.x !== s.to) { s.x = s.to; s.v = 0; on = true; } }
    on = advance(this.t, dt, 11.5, .94, .0006) || on; on = advance(this.m, dt, 13, .96, .001) || on; if (this.up && !this.up.held) { const a = advance(this.up.x, dt, 13, .96, .05), b = advance(this.up.y, dt, 13, .96, .05); on = a || b || on; if (!a && !b) this.up = null; }
    if (this.flung) { const f = this.flung, z = this.z.x; this.cx.x -= f[0] * dt / z; this.cy.x -= f[1] * dt / z; const e = Math.exp(-dt * 4.2); f[0] *= e; f[1] *= e; this.keep(); on = true; if (Math.hypot(f[0], f[1]) < 12) this.flung = null; }
    const zoom = advance(this.z, dt, 22, 1, .0004); on = zoom || on; if (this.anchor || this.pin) { this.hung(); if (this.anchor && !zoom) this.anchor = null; if (this.pin && this.m.x === this.m.to) this.pin = null; } else { on = advance(this.cx, dt, 15, 1, .05) || on; on = advance(this.cy, dt, 15, 1, .05) || on; }
    if (this.t.x > .02 && this.plan) this.say(this.z.x); for (const x of this.labels) if (x.a !== x.to) { x.a = Math.abs(x.to - x.a) < .03 ? x.to : x.a + (x.to - x.a) * (1 - Math.exp(-dt * 16)); on = true; }
    // Where frames come late it draws fewer dots while it moves, and all of them once it stands.
    this.late = on ? this.late + (dt - this.late) * .3 : 1 / 60; const res = on && (this.res < this.dpr || this.late > .0225) ? this.dpr > 1 ? 1 : .7 : this.dpr; if (this.canvas && res !== this.res) { this.dots(res); this.dirty = true; }
    const go = on || this.dirty; this.dirty = false; if (go) { const t0 = performance.now(); this.draw(); this.worst = Math.max(this.worst, performance.now() - t0); this.moved(); } return on;
  }
  /** Where the panel is now. */
  rect(): Rect { const t = this.t.x, a = this.shut, b = this.wide; return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: Math.max(a.w * .9, lerp(a.w, b.w, t)), h: Math.max(a.h * .9, lerp(a.h, b.h, t)) }; }

  /** A place on the panel: on its face, on the open picture, or on the way. */
  private at(p: Point, home: { x: number; y: number }): Point { const t = this.t.x, q = t > .001 ? this.to(p) : [0, 0] as Point; return [lerp(home.x, q[0], t), lerp(home.y, q[1], t)]; }
  private home(id: string) { return this.face?.home.get(id) ?? this.face?.rows[0] ?? { x: 0, y: 0 }; }
  private glyph(d: string) { let g = this.glyphs.get(d); if (!g) this.glyphs.set(d, g = new Path2D(d)); return g; }

  private draw() {
    const pen = this.pen, f = this.face; if (!pen || !this.path) return; const { res } = this, R = this.rect(), t = this.t.x, e = clamp(0, t, 1), z = this.z.x, k = this.m.x, ground = PLATE[this.ground], g1 = smooth(.12, .7, e);
    if (t <= 0 || t >= 1) this.clear = null; else this.clear ??= this.apart();
    pen.setTransform(res, 0, 0, res, 0, 0); if (this.drawn) pen.clearRect(0, 0, this.drawn.w + 2, this.drawn.h + 2); this.drawn = R; if (this.solid) { pen.fillStyle = ground; pen.beginPath(); pen.roundRect(0, 0, R.w, R.h, 6); pen.fill(); if (this.ground === "dark") { pen.strokeStyle = "#505050"; pen.lineWidth = 1; pen.beginPath(); pen.roundRect(.5, .5, R.w - 1, R.h - 1, 5.5); pen.stroke(); } } pen.save(); pen.beginPath(); pen.roundRect(1, 1, R.w - 2, R.h - 2, 5); pen.clip(); pen.lineCap = "round"; pen.lineJoin = "round";
    const seen = (x: number, y: number, by = 220) => x > -by && y > -by && x < R.w + by && y < R.h + by, stroke = (pts: Point[]) => { pen.beginPath(); pts.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y)); pen.stroke(); };
    // The face's own line, from its first step to its last.
    if (f && e < .4 && f.rows.length > 1) { pen.globalAlpha = 1 - smooth(.02, .4, e); pen.strokeStyle = INK.line; pen.lineWidth = 2 * Math.sqrt(f.k); stroke([[f.rows[0]!.x, f.rows[0]!.y], [f.rows.at(-1)!.x, f.rows.at(-1)!.y]]); }
    if (g1 > 0 && this.plan) {
      pen.lineWidth = 1; pen.strokeStyle = INK.dim; for (const m of this.marks.values()) if (m.put.ground && m.b) { const q = m.put.ground, dx = this.world(m, k)[0] - m.to[0], dy = this.world(m, k)[1] - m.to[1], [x, y] = this.at([q.x + dx, q.y + dy], this.home(m.s.id)), a = lerp(m.a, m.b, k); pen.globalAlpha = a * g1 * smooth(.6, 1, e); pen.strokeRect(Math.round(x) + .5, Math.round(y) + .5, Math.round(q.w * z), Math.round(q.h * z)); }
      const l = this.plan!, s1 = g1 * smooth(.55, 1, k); if (s1 > 0) {
        // What the model chooses from hangs on one line, which is the way itself going through.
        pen.strokeStyle = pen.fillStyle = INK.line; pen.lineWidth = 2.4 * clamp(.75, z, 1.3); pen.globalAlpha = s1 * (this.over ? .5 : lerp(1, .42, this.faded.x)); for (const r of l.rails) { const h = this.home(r.station); stroke([this.at(r.from, h), this.at(r.to, h)]); }
        for (const r of l.routes) if (r.contact) { const [x, y] = this.at(r.points[0]!, this.home(r.line.from)); pen.beginPath(); pen.arc(x, y, 3 * clamp(.75, z, 1.3), 0, 7); pen.fill(); } pen.strokeStyle = INK.way; pen.lineWidth = 1.3;
        for (const x of l.needs) { const h = this.home(x.from); pen.globalAlpha = s1 * .8; if (x.kind === "value") pen.setLineDash([5, 4]); stroke(trace(x.points.map((p) => this.at(p, h)), 6)); pen.setLineDash([]); }
      }
    }
    for (const main of [false, true]) for (const [id, w] of this.ways) if (w.main === main) this.way(pen, id, w, k, z, g1, stroke, seen);
    if (g1 > 0) this.gone(pen, k, z, g1, stroke);
    // Rules on the line, and the ways out that leave where they stand.
    if (g1 > 0) for (const m of this.marks.values()) { if (!m.put.gates.length && !m.put.outs.length) continue; const w = this.world(m, k), dx = w[0] - m.to[0], dy = w[1] - m.to[1], h = this.home(m.s.id), a = lerp(m.a, m.b, k) * g1 * this.left(m.s.id) * (this.over && !this.news.has(m.s.id) ? .5 : 1), mid = this.at(w, h); if (!seen(mid[0], mid[1], 260 * z + 60)) continue; this.gates(pen, m, dx, dy, h, a, z, smooth(.74, 1, e)); }
    if (this.slot && g1 > 0) { const [x, y] = this.to(this.slot), r = SIZE.mark * clamp(.6, z, 1.4); pen.globalAlpha = g1; pen.fillStyle = ground; pen.strokeStyle = INK.ink; pen.lineWidth = 2; pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.fill(); pen.stroke(); pen.fillStyle = INK.ink; pen.beginPath(); pen.arc(x, y, r * .28, 0, 7); pen.fill(); }
    for (const m of this.marks.values()) if (m.s.id !== this.up?.id) this.mark(pen, m, k, z, e, seen, ground); const u = this.up && this.marks.get(this.up.id); if (u) this.mark(pen, u, k, z, e, seen, ground);
    this.text(pen, e, z, k, ground, seen); if (f) this.shutWords(pen, f, e);
    this.edges(pen, R, e, ground); if (e > 0 && this.band) this.strip(pen, R, e, ground); pen.restore(); pen.globalAlpha = 1;
  }
  /** From when on each place that unfolds out of a step is clear of all others on its way there. Until then it is not shown. */
  private apart(): Map<string, number> {
    const out = new Map<string, number>(), all = [...this.marks.values()].map((m) => { const h = this.home(m.s.id), q = this.to(m.to); return { id: m.s.id, x: h.x, y: h.y, dx: q[0] - h.x, dy: q[1] - h.y, r: this.radius(m, this.z.x) + 3, row: !!this.face?.rows.some((r) => r.station === m.s.id), seen: q[0] > -40 && q[1] > -40 && q[0] < this.wide.w + 40 && q[1] < this.wide.h + 40 }; }), show = all.filter((m) => m.seen);
    for (const m of all) { if (m.row) continue; let from = m.seen ? .34 : .8; if (m.seen) for (const o of show) { if (o === m) continue; const x = m.x - o.x, y = m.y - o.y, u = m.dx - o.dx, v = m.dy - o.dy, a = u * u + v * v, b = 2 * (x * u + y * v), c = x * x + y * y - (m.r + o.r) ** 2, d = b * b - 4 * a * c; if (a < 1e-6 || d <= 0) continue; const last = (-b + Math.sqrt(d)) / (2 * a); if (last > from) from = last; } out.set(m.id, Math.min(from, .8)); } return out;
  }
  private shown(id: string, e: number) { const c = this.clear?.get(id) ?? .34; return smooth(c, c + .18, e); }
  private onPanel(w: Way, k: number): Point[] { const ha = this.home(w.r.line.from), hb = this.home(w.r.line.to); return this.bent(w, k).map((p, i): Point => { const s = w.shares[i]!; return this.at(p, { x: lerp(ha.x, hb.x, s), y: lerp(ha.y, hb.y, s) }); }); }
  /** What the case went over so far, in full ink over the rest, and the signal itself. */
  private gone(pen: CanvasRenderingContext2D, k: number, z: number, g1: number, stroke: (p: Point[]) => void) {
    const t = this.trail; if (!t) return; pen.globalAlpha = g1 * this.faded.x; pen.strokeStyle = INK.ink; pen.lineWidth = 2.8 * clamp(.75, z, 1.3); const round = 7 * Math.min(1.3, z);
    for (const id of t.done) { const w = this.ways.get(id); if (w?.b && !w.r.contact) stroke(trace(this.onPanel(w, k), round)); else if (w?.b) { const h = this.home(w.r.line.from); stroke(trace([...(w.r.lead ?? []).map((p) => this.at(p, h)), ...this.onPanel(w, k)], round)); } }
    const q = this.signal(); if (!q || t.share >= 1) return; const run = q.run.map((p) => this.to(p)), [x, y] = this.to(q.to); if (run.length > 1) stroke(trace(run, round)); pen.fillStyle = INK.ink; pen.beginPath(); pen.arc(x, y, 5 * clamp(.8, z, 1.3), 0, 7); pen.fill();
  }
  private way(pen: CanvasRenderingContext2D, id: string, w: Way, k: number, z: number, g1: number, stroke: (p: Point[]) => void, seen: (x: number, y: number) => boolean) {
    const a = lerp(w.a, w.b, k) * g1; if (a <= .01) return; const pts = this.onPanel(w, k), f = this.faded.x, t = this.tried, never = !!t && this.never.has(id);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } const v = this.rect(); if (x1 < 0 || y1 < 0 || x0 > v.w || y0 > v.h || !seen(x0, y0) && !seen(x1, y1) && x1 - x0 < 1 && y1 - y0 < 1) return;
    const mine = this.over?.lines[id], old = !!this.over && !mine, lit = this.lit(id) || this.hot === w.r.line.from || this.hot === w.r.line.to, free = !!w.r.contact; pen.globalAlpha = a * (lit ? 1 : old ? .5 : lerp(1, .42, f)); pen.strokeStyle = lit || mine === "new" ? INK.ink : w.main && !free && !never ? INK.line : INK.way; const often = t?.tries ? Math.min(1, (t.lines[id] ?? 0) / t.tries) : 0; pen.lineWidth = (t ? never ? 1.2 : 1.4 + 3.6 * often : mine === "gone" ? 1.5 : w.main && !free || mine === "new" ? 2.4 : 1.35) * clamp(.75, z, 1.3) + (this.line === id ? .9 : 0);
    if (never) pen.setLineDash([2, 6]); else if (mine === "gone") pen.setLineDash([7, 6]);
    if (!free) { stroke(trace(pts, 7 * Math.min(1.3, z))); pen.setLineDash([]); return; }
    // An open contact: the model closes it, or does not.
    const [x, y] = pts[0]!, flat = Math.abs(w.to[0]![1] - (w.to.find((p) => p[0] !== w.to[0]![0] || p[1] !== w.to[0]![1]) ?? w.to[0]!)[1]) < .5, s = clamp(.5, z, 1.6), on = (along: number, off = 0): Point => flat ? [x + along * s, y - off * s] : [x + off * s, y + along * s], end = on(GAP.to); stroke([[x, y], on(GAP.from)]); const rest = pts.filter(([p, q], i) => i && (flat ? p > end[0] || q > y + 1 : q > end[1])); if (rest.length) stroke(trace([end, ...rest], 7 * Math.min(1.3, z))); pen.setLineDash([]);
    pen.strokeStyle = pen.fillStyle = INK.line; pen.lineWidth = 1.9 * Math.sqrt(s); const shut = this.shutAt(id); stroke([end, on(GAP.from + 2 * (1 - shut), 8 * (1 - shut))]); pen.beginPath(); pen.arc(...end, 2.4 * s, 0, 7); pen.fill();
  }
  /** How far a contact is closed: the model closes it by going that way. */
  private shutAt(line: string) { const t = this.trail; return !t ? 0 : t.done.has(line) ? 1 : t.lines.includes(line) ? Math.min(1, t.share * 6) : 0; }
  private gates(pen: CanvasRenderingContext2D, m: Mark, dx: number, dy: number, h: { x: number; y: number }, a: number, z: number, told: number) {
    const s = clamp(.5, z, 1.4), fs = this.scale(z); pen.globalAlpha = a; for (const [i, x] of m.put.gates.entries()) { const [gx, gy] = this.at([x.x + dx, x.y + dy], h), upright = m.put.dir === "h"; pen.strokeStyle = x.hold.does === "asks" ? INK.person : INK.line; pen.lineWidth = 2.2 * Math.sqrt(s); pen.beginPath(); if (upright) { pen.moveTo(gx, gy - 8 * s); pen.lineTo(gx, gy + 8 * s); } else { pen.moveTo(gx - 7 * s, gy); pen.lineTo(gx + 7 * s, gy); } pen.stroke(); const l = upright ? this.byKey.get(`g:${m.s.id}:${i}`) : undefined; if (l && l.a > .02) { pen.globalAlpha = a * l.a * told; pen.strokeStyle = INK.dim; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(gx, gy - 9 * s); pen.lineTo(gx, gy + (x.words.y - x.y - 11) * fs); pen.stroke(); pen.globalAlpha = a; } }
    for (const o of m.put.outs) { const l = this.byKey.get(`o:${o.line.id}`); if (!l || l.a < .02) continue; const [ox, oy] = this.off(l, z, fs), [mx, my] = this.at([m.to[0] + dx, m.to[1] + dy], h); pen.save(); pen.globalAlpha = a * l.a * told; pen.translate(mx + ox - 18 * fs, my + oy - 4.5 * fs); pen.scale(fs, fs); pen.strokeStyle = this.lit(o.line.id) ? INK.ink : o.ends === "person" ? INK.person : INK.way; pen.lineWidth = 1.5; pen.stroke(this.glyph(OUT[o.opened ? "open" : o.ends](0, 0))); pen.restore(); }
  }
  private mark(pen: CanvasRenderingContext2D, m: Mark, k: number, z: number, e: number, seen: (x: number, y: number) => boolean, ground: string) {
    const s = m.s, f = this.face, row = f?.rows.find((r) => r.station === s.id), a = lerp(m.a, m.b, k) * (row || e >= 1 ? 1 : this.shown(s.id, e)); if (a <= .01) return; const d_ = this.drift(s.id), [x_, y_] = this.at(this.world(m, k), this.home(s.id)), x = x_ + d_[0], y = y_ + d_[1]; if (!seen(x, y)) return; if (d_[0] || d_[1]) { /* The place it came out of stays open. */ pen.globalAlpha = a * .8; pen.fillStyle = ground; pen.strokeStyle = INK.dim; pen.lineWidth = 1.3; pen.beginPath(); pen.arc(x_, y_, this.radius(m, z) * .8, 0, 7); pen.fill(); pen.stroke(); } const way = this.trail, here = way?.here === s.id && way.share >= 1, became = here ? way.state : way?.states.get(s.id), news = this.news.get(s.id), dim = this.over ? news ? 1 : .5 : way && !here && !became ? lerp(1, .45, this.faded.x) : 1;
    const small = 9 * (f?.k ?? 1), r = lerp(row ? small : small * .5, this.radius(m, z), clamp(0, e, 1.1)), u = r / SIZE.mark, colour = wanted(s) ? INK.person : INK.line, hot = this.hot === s.id, g = GLYPH[s.kind]; pen.globalAlpha = a;
    // More jacks where one step uses several platforms: they draw together as the panel opens.
    if (row && row.jacks > 1 && e < .5) { const q = 1 - smooth(0, .5, e); pen.globalAlpha = a * q; pen.strokeStyle = INK.line; pen.lineWidth = 1.5; for (let i = 1; i < row.jacks; i++) { const jy = y + i * row.pitch * q; pen.fillStyle = ground; pen.beginPath(); pen.arc(x, jy, r * .94, 0, 7); pen.fill(); pen.stroke(); pen.fillStyle = INK.dim; pen.beginPath(); pen.arc(x, jy, r * .28, 0, 7); pen.fill(); } pen.globalAlpha = a; }
    pen.save(); pen.translate(x, y); if (e > .5) this.told(pen, s.id, r, smooth(.5, 1, e), here, became); if (s.kind !== "end") { pen.fillStyle = ground; pen.beginPath(); pen.arc(0, 0, r, 0, 7); pen.fill(); pen.strokeStyle = colour; pen.globalAlpha = a * dim; pen.lineWidth = Math.max(1.3, (alters(s) ? 2.8 : 1.6) * Math.sqrt(u)) + (hot || here ? .9 : 0); if (news === "gone") pen.setLineDash([4.4 * u, 3.6 * u]); /* Not whole: what is missing or wrong here leaves it open at the upper right. */ if (m.put.faults) { pen.beginPath(); pen.arc(0, 0, r, -.31, Math.PI * 1.6); } pen.stroke(); pen.setLineDash([]); if (m.put.folded && e > .5) { pen.globalAlpha = a * smooth(.5, 1, e); pen.lineWidth = 1; pen.setLineDash([2.5, 3]); pen.beginPath(); pen.arc(0, 0, r + 3.4, 0, 7); pen.stroke(); pen.setLineDash([]); pen.globalAlpha = a; } }
    if (news && e > .5 && r > 7) this.badge(pen, news, r, a * smooth(.5, 1, e)); if (this.spot === s.id) { pen.globalAlpha = a; pen.strokeStyle = INK.ink; pen.lineWidth = 2; pen.beginPath(); pen.arc(0, 0, r + 4.5, 0, 7); pen.stroke(); } if (this.over) pen.globalAlpha = a * dim * (news === "gone" ? .7 : 1);
    if (this.ring === s.id) { pen.strokeStyle = "#fff"; pen.lineWidth = 2; pen.beginPath(); pen.arc(0, 0, r + 6.5, 0, 7); pen.stroke(); }
    const logo = s.platform ? this.logo(s.platform) : null, tiny = r < 7.5; if (logo && !tiny) { const q = r * 1.16; pen.globalAlpha = a * (this.over ? dim * (news === "gone" ? .7 : 1) : 1) * (row ? smooth(.25, .7, e) : 1); pen.drawImage(logo, -q / 2, -q / 2, q, q); }
    else if (!tiny || s.kind === "end") { pen.scale(u, u); if (s.kind === "end" && m.put.dir === "v") pen.rotate(Math.PI / 2); pen.strokeStyle = pen.fillStyle = colour; pen.lineWidth = 1.7; if (g.line) pen.stroke(this.glyph(g.line)); if (g.fill) pen.fill(this.glyph(g.fill)); } else { pen.fillStyle = colour; pen.beginPath(); pen.arc(0, 0, r * .3, 0, 7); pen.fill(); }
    pen.restore();
  }
  /** Around a place: how long it took, that it did not go well, or that the case stands here now. */
  private told(pen: CanvasRenderingContext2D, id: string, r: number, a: number, here: boolean, became: Beat["state"] | undefined) {
    pen.globalAlpha = a; pen.lineCap = "butt"; if (here) { pen.strokeStyle = became === "asking" ? INK.person : INK.ink; pen.lineWidth = 2; pen.beginPath(); pen.arc(0, 0, r + 4.5, 0, 7); pen.stroke(); }
    const t = this.tried?.stations[id]; if (t && !this.trail) { const part = Math.min(1, t.ms.middle / this.slowest()); if (part > .04) { pen.strokeStyle = INK.soft; pen.lineWidth = 3; pen.beginPath(); pen.arc(0, 0, r + 4.5, -Math.PI / 2, -Math.PI / 2 + part * Math.PI * 2); pen.stroke(); } }
    if (this.trail ? became === "failed" || became === "refused" : t?.failed) { const q = r + 4, w = 3.6; pen.strokeStyle = INK.ink; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(q - w, -q - w); pen.lineTo(q + w, -q + w); pen.moveTo(q + w, -q - w); pen.lineTo(q - w, -q + w); pen.stroke(); } pen.lineCap = "round";
  }
  /** Beside a place in two versions at once: a plus where it came in, a bar where it went, a wedge where it is different or stood elsewhere. */
  private badge(pen: CanvasRenderingContext2D, is: News, r: number, a: number) {
    const x = r * .72 + 7, y = -r * .72 - 7, w = 4.4; pen.globalAlpha = a; pen.strokeStyle = INK.ink; pen.lineWidth = 2; pen.beginPath(); if (is === "new" || is === "gone") { pen.moveTo(x - w, y); pen.lineTo(x + w, y); if (is === "new") { pen.moveTo(x, y - w); pen.lineTo(x, y + w); } } else { pen.moveTo(x - w, y + w * .8); pen.lineTo(x, y - w * .8); pen.lineTo(x + w, y + w * .8); pen.closePath(); } pen.stroke();
  }
  private slowest() { let n = 1; for (const x of Object.values(this.tried?.stations ?? {})) n = Math.max(n, x.ms.middle); return n; }
  private text(pen: CanvasRenderingContext2D, e: number, z: number, k: number, ground: string, seen: (x: number, y: number) => boolean) {
    const g = smooth(.74, 1, e); if (g <= 0) return; const fs = this.scale(z), px = FS * fs, lh = SIZE.line * fs; pen.textBaseline = "alphabetic";
    // The name of what is in the hand lies over the others: they fade as it comes near.
    const held = this.up && this.byKey.get(`t:${this.up.id}`), box = (x: Label, sx: number, sy: number): Box => ({ x: sx, y: sy - 13 * fs, w: Math.max(...x.lines.map((s) => width(s, x.weight))) * px, h: x.lines.length * lh }), hand = held && this.up ? (() => { const [x, y] = this.to(held.at), [ox, oy] = this.off(held, z, fs), [dx, dy] = this.drift(this.up.id); return box(held, x + ox + dx, y + oy + dy); })() : null, clear = (b: Box) => hand ? clamp(.14, Math.max(hand.x - b.x - b.w, b.x - hand.x - hand.w, hand.y - b.y - b.h, b.y - hand.y - hand.h) / 16, 1) : 1;
    for (const weight of [400, 600]) { pen.font = FONT(weight, px); for (const x of this.labels) { if (x.weight !== weight || x.a <= .02) continue; const m = x.of ? this.marks.get(x.of) : undefined, w = m ? this.world(m, k) : undefined, at: Point = m && w ? [x.at[0] + w[0] - m.to[0], x.at[1] + w[1] - m.to[1]] : x.at, h = this.home(x.of ?? this.ways.get(x.line ?? "")?.r.line.from ?? ""), [ox, oy] = this.off(x, z, fs), [px_, py] = this.at(at, h), d_ = this.drift(x.of), sx = px_ + ox + d_[0], sy = py + oy + d_[1]; if (!seen(sx, sy)) continue; const stays = hand && x.of !== this.up?.id ? clear(box(x, sx, sy)) : x.kind === "title" ? 1 : this.left(x.of); if (stays <= 0) continue; const news = x.of ? this.news.get(x.of) : undefined; pen.globalAlpha = x.a * g * stays * (this.over && !news && !(x.line && this.over.lines[x.line]) ? .6 : 1) * (m ? lerp(m.a, m.b, k) : smooth(.6, 1, k)); const on = x.line && this.lit(x.line); pen.fillStyle = on ? INK.ink : INK[x.ink]; const back = x.kind === "title" && (z < REST || !!(d_[0] || d_[1])); x.lines.forEach((s, i) => { if (back) { const ink = pen.fillStyle; pen.fillStyle = ground; pen.fillRect(sx - 3, sy + i * lh - 12.5 * fs, width(s, 600) * px + 6, lh); pen.fillStyle = ink; } pen.fillText(s, sx, sy + i * lh); if (news === "gone" && x.kind === "title") pen.fillRect(sx, sy + i * lh - 5 * fs, width(s, 600) * px, 1.4); }); } }
  }
  private shutWords(pen: CanvasRenderingContext2D, f: Face, e: number) {
    const a = 1 - smooth(0, .45, e); if (a <= .01) return; const { k } = f; pen.globalAlpha = a; pen.fillStyle = INK.ink; pen.font = FONT(650, 18 * k); f.title.forEach((s, i) => pen.fillText(s, 16 * k, (32 + i * 22) * k)); pen.font = FONT(500, 13.5 * k);
    for (const r of f.rows) { const h = this.where(r.station), t = this.t.x, x = lerp(f.words.x, h ? h[0] : f.words.x, t * .6), y = lerp(r.y, h ? h[1] : r.y, t); pen.fillStyle = INK.ink; r.lines.forEach((s, i) => pen.fillText(s, x, y + (4.7 + i * 17) * k)); }
  }
  /** Where there is more to see the picture fades out towards that side. */
  private edges(pen: CanvasRenderingContext2D, R: Rect, e: number, ground: string) {
    const a = smooth(.7, 1, e), l = this.plan; if (!l || a <= 0) return; const [x0, y0] = this.to([20, 20]), [x1, y1] = this.to([l.w - 20, l.h - 20]), top = this.band, D = R.w < 600 ? 24 : 72;
    const side = (more: number, ax: number, ay: number, bx: number, by: number, x: number, y: number, w: number, h: number) => { if (more <= 1) return; const g = pen.createLinearGradient(ax, ay, bx, by); g.addColorStop(0, ground); g.addColorStop(1, `${ground}00`); pen.globalAlpha = a * Math.min(1, more / 60); pen.fillStyle = g; pen.fillRect(x, y, w, h); };
    side(-x0, 0, 0, D, 0, 0, top, D, R.h - top); side(x1 - R.w, R.w, 0, R.w - D, 0, R.w - D, top, D, R.h - top); side(top - y0, 0, top, 0, top + D * .6, 0, top, R.w, D * .6); side(y1 - R.h, 0, R.h, 0, R.h - D * .6, 0, R.h - D * .6, R.w, D * .6);
  }
  /** The strip along the top that the cables come in at. */
  private strip(pen: CanvasRenderingContext2D, R: Rect, e: number, ground: string) {
    const a = smooth(.3, .9, e); pen.globalAlpha = a; pen.fillStyle = ground; pen.fillRect(0, 0, R.w, this.band); pen.strokeStyle = INK.dim; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(0, this.band + .5); pen.lineTo(R.w, this.band + .5); pen.stroke();
    pen.globalAlpha = smooth(.94, 1, e); pen.strokeStyle = INK.way; pen.lineWidth = 1.5; const s = this.face?.k ?? 1; for (const j of this.jacks) { pen.beginPath(); pen.arc(j.x, this.band / 2, 9 * s - .75, 0, 7); pen.stroke(); pen.fillStyle = "#000"; pen.beginPath(); pen.arc(j.x, this.band / 2, 2.2 * s, 0, 7); pen.fill(); }
  }
}
