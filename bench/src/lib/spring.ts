/** Damped spring, moved on by `dt` seconds. Keeps its speed, so a new target bends the path and never restarts it. */
export interface Spring { x: number; v: number; to: number }
export const spring = (x: number): Spring => ({ x, v: 0, to: x });
export function advance(s: Spring, dt: number, w = 17, z = .82, near = .05): boolean {
  if (s.x === s.to && s.v === 0) return false;
  const steps = Math.max(1, Math.ceil(dt / .008)), h = dt / steps;
  for (let i = 0; i < steps; i++) { s.v += (-w * w * (s.x - s.to) - 2 * z * w * s.v) * h; s.x += s.v * h; }
  if (Math.abs(s.x - s.to) < near && Math.abs(s.v) < near * 20) { s.x = s.to; s.v = 0; }
  return true;
}

/** The same spring written out for the browser to play by itself, with how long it takes. */
export function eased(w = 22, z = .84): { easing: string; duration: number } {
  const wd = w * Math.sqrt(1 - z * z); const f = (t: number) => 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
  const duration = 5.2 / (z * w), n = 28; return { easing: `linear(${Array.from({ length: n + 1 }, (_, i) => i === n ? "1" : f(duration * i / n).toFixed(4)).join(",")})`, duration: duration * 1000 };
}
const EASE = eased(); const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Carry an element from where it was (an offset from where it is now) to its place. Runs off the main thread, and picks
 *  up from wherever the element is if it was already on its way. */
export function carry(el: HTMLElement, dx: number, dy: number, from: { scale?: number; opacity?: number } = {}) {
  if (!el.animate) return; const now = el.getAnimations().find((a) => a.id === "carry");
  if (now) { const m = new DOMMatrixReadOnly(getComputedStyle(el).transform); dx += m.m41; dy += m.m42; now.cancel(); }
  const s = from.scale ?? 1, o = from.opacity ?? 1; if (calm() || (Math.abs(dx) < .5 && Math.abs(dy) < .5 && s === 1 && o === 1)) return;
  el.animate([{ transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: o }, { transform: "none", opacity: 1 }], { ...EASE, id: "carry" });
}
