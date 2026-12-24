// A hanging cable as a row of points. Plain numbers only, so it can be run and tested without a page.
export const N = 18;
/** Length of a plug: the first and last pieces are stiff and point the way the jack faces. */
export const STUB = 15;
const G = 2500, HOME = 120, FAR = 26, CALM = 2.6, H = 1 / 120, SWEEPS = 10;
export interface Pin { x: number; y: number; dx: number; dy: number; /** Held by hand: the plug may point any way. */ loose?: boolean }
export interface Rope { x: Float32Array; y: Float32Array; px: Float32Array; py: Float32Array; len: number; goal: number; h: number; still: number; /** How long its plugs are. */ stub: number; /** How much it hangs, before the distance is counted. */ slack: number }

const SPAN = N - 3, LOW = 87 * Math.PI / 180;
/** Where a cable rests: from plug to plug in one curve, its sag set by the distance and by how steep the run is, so that it never folds back. Written into x and y, from the first plug's tip to the last's. Gives back its length. */
function rest(a: Pin, b: Pin, slack: number, stub: number, x: Float32Array, y: Float32Array): number {
  const ax = a.x + a.dx * stub, ay = a.y + a.dy * stub, bx = b.x + b.dx * stub, by = b.y + b.dy * stub, w = bx - ax, d = Math.max(1, Math.hypot(w, by - ay)), free = !a.dx && !a.dy && !b.dx && !b.dy;
  // How far each end reaches the way its plug points: less where the plugs stand close, and none past each other.
  const reach = (p: Pin, s: number) => { const l = p.dx * p.dx + p.dy * p.dy; if (!l) return 0; const facing = (p.dx * (bx - ax) + p.dy * (by - ay)) * s; return Math.max(3, Math.min(d * .32, facing > 0 ? facing * .38 : 3)); };
  const ra = reach(a, 1), rb = reach(b, -1), x1 = ax + a.dx * ra, y1 = ay + a.dy * ra, x2 = bx + b.dx * rb, y2 = by + b.dy * rb;
  // Down out of one plug, along, and up into the other: what is steep already has no turning left for sag.
  const steep = Math.atan2(Math.abs(y2 - y1), Math.max(.01, Math.abs(x2 - x1))), side = Math.max(Math.abs(a.dx), Math.abs(b.dx)), most = Math.max(ra, rb) * Math.tan(Math.max(0, Math.min(42 * Math.PI / 180, LOW - steep))), sag = slack <= 0 ? 0 : free ? Math.min(slack * 1.2, d) : Math.min(slack * 1.15, most) * side;
  const M = 24; let long = 0; for (let i = 0; i <= M; i++) { const t = i / M, u = 1 - t, p = u * u * u, q = 3 * u * u * t, r = 3 * u * t * t, s = t * t * t; BX[i] = p * ax + q * x1 + r * x2 + s * bx; BY[i] = p * ay + q * (y1 + sag) + r * (y2 + sag) + s * by; if (i) long += Math.hypot(BX[i]! - BX[i - 1]!, BY[i]! - BY[i - 1]!); RUN[i] = long; }
  // The rope's points stand at even steps along it, as its pieces are all as long.
  for (let i = 0, k = 1; i <= SPAN; i++) { const at = long * i / SPAN; while (k < M && RUN[k]! < at) k++; const t = Math.min(1, Math.max(0, (at - RUN[k - 1]!) / Math.max(.001, RUN[k]! - RUN[k - 1]!))); x[i + 1] = BX[k - 1]! + (BX[k]! - BX[k - 1]!) * t; y[i + 1] = BY[k - 1]! + (BY[k]! - BY[k - 1]!) * t; }
  return long;
}
const BX = new Float32Array(25), BY = new Float32Array(25), RUN = new Float32Array(25), TX = new Float32Array(N), TY = new Float32Array(N);
export const goal = (a: Pin, b: Pin, slack: number, stub = STUB) => rest(a, b, slack, stub, TX, TY);

/** Hung as it will rest. `sag` under 1 starts it tighter, so it drops and swings. */
export function hang(a: Pin, b: Pin, slack: number, sag = 1, stub = STUB): Rope {
  const len = goal(a, b, slack, stub), r: Rope = { x: new Float32Array(N), y: new Float32Array(N), px: new Float32Array(N), py: new Float32Array(N), len, goal: len, h: H, still: 0, stub, slack }; if (sag !== 1) rest(a, b, slack * sag, stub, TX, TY);
  r.x.set(TX); r.y.set(TY); r.x[0] = a.x; r.y[0] = a.y; r.x[N - 1] = b.x; r.y[N - 1] = b.y; r.px.set(r.x); r.py.set(r.y); return r;
}

/** Moves the cable on. A missing pin is an end nobody holds. Gives back how far the quickest point went. */
export function step(r: Rope, dt: number, a: Pin | null, b: Pin | null): number {
  const steps = Math.max(1, Math.round(dt / H)), h = dt / steps; const { x, y, px, py, stub } = r, tied = !!a && !!b; let far = 0; if (tied) rest(a, b, r.slack, stub, TX, TY);
  for (let s = 0; s < steps; s++) {
    r.len += (r.goal - r.len) * Math.min(1, h * 16);
    const keep = Math.exp(-(tied ? CALM : 2.6) * h) * (h / r.h), fall = tied ? 0 : G * h * h, home = HOME * h * h; r.h = h;
    for (let i = 0; i < N; i++) { const vx = (x[i]! - px[i]!) * keep, vy = (y[i]! - py[i]!) * keep; px[i] = x[i]!; py[i] = y[i]!; x[i] = x[i]! + vx; y[i] = y[i]! + vy + fall; }
    // Held at both ends, each point is drawn to its place in the curve, no harder than its weight would: it swings, and it cannot come to rest in a knot.
    if (tied) for (let i = 2; i < N - 2; i++) { const dx = TX[i]! - x[i]!, dy = TY[i]! - y[i]!, d = Math.sqrt(dx * dx + dy * dy), f = d > FAR ? FAR / d * home : home; x[i] = x[i]! + dx * f; y[i] = y[i]! + dy * f; }
    const seg = Math.max(1, (r.len) / (N - 3));
    for (let k = 0; k < SWEEPS; k++) {
      hold(r, a, b);
      if (k % 3 === 0) for (let i = 1; i < N - 3; i++) pull(x, y, i, i + 2, seg * 1.72, true);
      if (k & 1) for (let i = N - 2; i >= 0; i--) pull(x, y, i, i + 1, i === 0 || i === N - 2 ? stub : seg, false); else for (let i = 0; i < N - 1; i++) pull(x, y, i, i + 1, i === 0 || i === N - 2 ? stub : seg, false);
    }
    hold(r, a, b);
    if (s === steps - 1) for (let i = 0; i < N; i++) far = Math.max(far, Math.abs(x[i]! - px[i]!), Math.abs(y[i]! - py[i]!));
  }
  r.still = far < .025 && Math.abs(r.goal - r.len) < .2 ? r.still + 1 : 0; return far;
}
function hold({ x, y, stub }: Rope, a: Pin | null, b: Pin | null) {
  if (a) { x[0] = a.x; y[0] = a.y; if (!a.loose) { x[1] = a.x + a.dx * stub; y[1] = a.y + a.dy * stub; } }
  if (b) { x[N - 1] = b.x; y[N - 1] = b.y; if (!b.loose) { x[N - 2] = b.x + b.dx * stub; y[N - 2] = b.y + b.dy * stub; } }
}
function pull(x: Float32Array, y: Float32Array, i: number, j: number, want: number, onlyNear: boolean) {
  const dx = x[j]! - x[i]!, dy = y[j]! - y[i]!, d = Math.sqrt(dx * dx + dy * dy) || .001; if (onlyNear && d >= want) return;
  const f = (d - want) / d * (onlyNear ? .22 : .5); x[i] = x[i]! + dx * f; y[i] = y[i]! + dy * f; x[j] = x[j]! - dx * f; y[j] = y[j]! - dy * f;
}

/** Dashes fitted to what shows of a cable between its plugs: three or more, all as long, and a whole one at both ends. How many goes by the length it rests at, so a swing does not change it, unless it is pulled far from that. */
export function dashes(r: Pick<Rope, "x" | "y" | "goal" | "stub">, first: number, last: number, dash: number, gap: number): { line: [number, number]; from: number } {
  let long = -first - last; for (let i = 1; i < N; i++) long += Math.hypot(r.x[i]! - r.x[i - 1]!, r.y[i]! - r.y[i - 1]!); long = Math.max(1, long); const rests = r.goal + 2 * r.stub - first - last, many = (l: number) => Math.max(3, Math.round((l + gap) / (dash + gap))), n = many(long > rests * 1.5 || long < rests * .6 ? long : rests), k = long / (n * dash + (n - 1) * gap);
  return { line: [dash * k, gap * k], from: 0 - first };
}
