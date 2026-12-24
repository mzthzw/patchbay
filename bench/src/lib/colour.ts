export type Ground = "light" | "dark";
export type RGB = [number, number, number];
export const rgb = (hex: string): RGB => { let h = hex.replace("#", ""); if (h.length === 3) h = [...h].map((c) => c + c).join(""); const n = Number.parseInt(h.slice(0, 6), 16); return Number.isFinite(n) ? [n >> 16 & 255, n >> 8 & 255, n & 255] : [120, 120, 120]; };
export const css = ([r, g, b]: RGB, a = 1) => a >= 1 ? `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})` : `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a.toFixed(3)})`;
export const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lin = (v: number) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
export const light = ([r, g, b]: RGB) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
export const contrast = (a: RGB, b: RGB) => { const x = light(a), y = light(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

export const GROUND: Record<Ground, RGB> = { light: [255, 255, 255], dark: [15, 15, 15] };
const INK: Record<Ground, RGB> = { light: [13, 13, 13], dark: [243, 243, 243] };
export interface Paint { body: RGB; edge: RGB; shine: RGB; boot: RGB; bootEdge: RGB }

/** A dark brand colour on the dark ground, made lighter and not greyer until it can be seen against it. */
export function lift(c: RGB, least = 3.2): RGB {
  const [r, g, b] = c.map((v) => v / 255) as RGB, hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo; let l = (hi + lo) / 2; const s = d && d / (1 - Math.abs(2 * l - 1)), h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  let out = c; while (contrast(out, GROUND.dark) < least && l < .97) { l += .01; const q = (1 - Math.abs(2 * l - 1)) * Math.min(s, .82), x = q * (1 - Math.abs(h % 2 - 1)), m = l - q / 2, all: RGB[] = [[q, x, 0], [x, q, 0], [0, q, x], [0, x, q], [x, 0, q], [q, 0, x]]; out = all[Math.floor(h) % 6]!.map((v) => (v + m) * 255) as RGB; } return out;
}

/** A brand colour as a cable: its own colour if that shows on this ground, and made lighter or darker only as far as it must be. */
export function paint(hex: string, ground: Ground): Paint {
  const own = rgb(hex); let body = ground === "dark" ? lift(own) : own;
  for (let t = .06; contrast(body, GROUND[ground]) < 1.45 && t <= 1; t += .06) body = mix(own, INK[ground], t);
  let edge = mix(body, [0, 0, 0], .3);
  if (ground === "light") for (let t = .3; contrast(edge, GROUND.light) < 3 && t <= 1; t += .06) edge = mix(body, [0, 0, 0], t);
  return { body, edge, shine: mix(body, [255, 255, 255], .55), boot: mix(body, [0, 0, 0], .2), bootEdge: mix(body, [0, 0, 0], .5) };
}
