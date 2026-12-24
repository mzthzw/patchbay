// A hanging cable as a row of points. Plain numbers only, so it can be run and tested without a page.
export const N = 18;
/** Length of a plug: the first and last pieces are stiff and point the way the jack faces. */
export const STUB = 15;
const G = 2500, H = 1 / 120, SWEEPS = 10;
export interface Pin { x: number; y: number; dx: number; dy: number; /** Held by hand: the plug may point any way. */ loose?: boolean }
export interface Rope { x: Float32Array; y: Float32Array; px: Float32Array; py: Float32Array; len: number; goal: number; h: number; still: number; /** How long its plugs are. */ stub: number }

const apart = (a: Pin, b: Pin, stub: number) => Math.hypot(b.x + b.dx * stub - a.x - a.dx * stub, b.y + b.dy * stub - a.y - a.dy * stub);
export const goal = (a: Pin, b: Pin, slack: number, stub = STUB) => apart(a, b, stub) * 1.06 + slack;

/** Hung as a cable at rest would hang, near enough. `sag` under 1 starts it tighter, so it drops and swings. */
export function hang(a: Pin, b: Pin, slack: number, sag = 1, stub = STUB): Rope {
  const r: Rope = { x: new Float32Array(N), y: new Float32Array(N), px: new Float32Array(N), py: new Float32Array(N), len: goal(a, b, slack, stub), goal: goal(a, b, slack, stub), h: H, still: 0, stub };
  const ax = a.x + a.dx * stub, ay = a.y + a.dy * stub, bx = b.x + b.dx * stub, by = b.y + b.dy * stub, d = Math.hypot(bx - ax, by - ay), dip = Math.sqrt(Math.max(0, .375 * Math.max(d, 24) * (r.len - d))) * sag;
  for (let i = 0; i < N; i++) { const t = Math.min(1, Math.max(0, (i - 1) / (N - 3))); r.x[i] = ax + (bx - ax) * t; r.y[i] = ay + (by - ay) * t + 4 * dip * t * (1 - t); }
  r.x[0] = a.x; r.y[0] = a.y; r.x[N - 1] = b.x; r.y[N - 1] = b.y; r.px.set(r.x); r.py.set(r.y); return r;
}

/** Moves the cable on. A missing pin is an end nobody holds. Gives back how far the quickest point went. */
export function step(r: Rope, dt: number, a: Pin | null, b: Pin | null): number {
  const steps = Math.max(1, Math.round(dt / H)), h = dt / steps; const { x, y, px, py, stub } = r; let far = 0;
  for (let s = 0; s < steps; s++) {
    r.len += (r.goal - r.len) * Math.min(1, h * 16);
    const keep = Math.exp(-2.6 * h) * (h / r.h), fall = G * h * h; r.h = h;
    for (let i = 0; i < N; i++) { const vx = (x[i]! - px[i]!) * keep, vy = (y[i]! - py[i]!) * keep; px[i] = x[i]!; py[i] = y[i]!; x[i] = x[i]! + vx; y[i] = y[i]! + vy + fall; }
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
