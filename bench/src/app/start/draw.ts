// Draws one moment of the start. Everything is drawn from the scene, nothing is asked of the page.
import { along, type Leads, type Point } from "./leads.ts";
import { SIGN, type Curve, type Scene, type Set } from "./scene.ts";

export interface Look { ink: string; ground: string; rim: string; jack: string; font: string; /** The two plugs of the mark, and the parts of the page in their order. */ one: string; two: string; ways: string[] }
/** The name as the bar sets it: each letter's place, so the last picture and the page are the same. */
export interface Name { letters: { is: string; x: number }[]; y: number }
export interface Stage { g: CanvasRenderingContext2D; dpr: number; set: Set; look: Look; name: Name; /** Radius of the seat inside a socket on the page. */ r: number; to: Point[] }

const LINE = 3.2, RING = 4.6, UP = 3.4, TAU = Math.PI * 2;
const round = (g: CanvasRenderingContext2D, x: number, y: number, r: number) => { g.beginPath(); g.arc(x, y, r, 0, TAU); };
const path = (g: CanvasRenderingContext2D, c: Curve) => { g.beginPath(); g.moveTo(c[0], c[1]); g.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]); g.stroke(); };
function socket(g: CanvasRenderingContext2D, look: Look, x: number, y: number, a: number) { if (a < .01) return; g.globalAlpha = Math.min(1, a); g.fillStyle = "#000"; round(g, x, y, 2.7); g.fill(); g.strokeStyle = look.rim; g.lineWidth = .8; round(g, x, y, RING); g.stroke(); g.globalAlpha = 1; }
/** A plug seen a little from above: the higher it is held, the more of its tip shows below it. `y` is where the tip points. */
function plug(g: CanvasRenderingContext2D, look: Look, x: number, y: number, lift: number, tone: string) {
  const up = UP * lift, r = RING * (1 + .08 * lift);
  if (lift > .02) { g.fillStyle = "#000"; for (const [n, a] of [[1, .07], [1.18, .05], [1.36, .03]] as const) { g.globalAlpha = a * Math.min(1, lift); round(g, x + .8 * lift, y + 1.4 * lift, r * n); g.fill(); } g.globalAlpha = 1; g.strokeStyle = look.jack; g.lineCap = "round"; g.lineWidth = 3.4; g.beginPath(); g.moveTo(x, y - up); g.lineTo(x, y + 2.4 * lift); g.stroke(); }
  g.fillStyle = look.ground; g.strokeStyle = tone; g.lineWidth = LINE; round(g, x, y - up, r); g.fill(); g.stroke();
}

export function draw({ g, dpr, set, look, name, r, to }: Stage, scene: Scene, leads: Leads | null) {
  const { width, height } = g.canvas, c = scene.camera, k = set.mark.w / SIGN; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, width, height);
  // The cables to the page, under the sign they come from.
  if (leads) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.lineCap = "round"; const foot = scene.foot, line = LINE * k * Math.min(1.5, c.s);
    leads.all.forEach((l, i) => { if (!l.left) return; const at = leads.curve(i, foot), tone = look.ways[i] ?? look.ink; g.fillStyle = g.strokeStyle = tone; if (l.out.x > .004) { g.lineWidth = line; path(g, at); } const { x, y } = l.in ? to[i]! : { x: at[6], y: at[7] }; round(g, x, y + l.dip.x, r * (1 - .6 * l.lift.x) * (l.in ? 1 : Math.min(1, l.out.x * 3))); g.fill(); });
  }
  // The name, cut into the plate a letter at a time: first the lit edge of the cut, then its depth.
  if (scene.name.x > .004) { g.setTransform(dpr * c.s, 0, 0, dpr * c.s, dpr * c.x, dpr * c.y); g.font = look.font; g.textBaseline = "alphabetic"; const n = name.letters.length; name.letters.forEach(({ is, x }, i) => { const p = Math.min(1, Math.max(0, scene.name.x * (1 + .1 * n) - .1 * i)); if (!p) return; if (p < 1) { g.globalAlpha = p * (1 - p) * 2.4; g.fillStyle = look.rim; g.fillText(is, x, name.y + .5); } g.globalAlpha = p * p; g.fillStyle = look.ink; g.fillText(is, x, name.y); }); g.globalAlpha = 1; }
  // The sign on its own 32 by 32.
  const s = dpr * c.s * k; g.setTransform(s, 0, 0, s, dpr * ((set.mark.x - SIGN / 2 * k) * c.s + c.x), dpr * ((set.mark.y - SIGN / 2 * k) * c.s + c.y)); g.lineCap = "butt";
  const { a, b } = scene; if (!a.in || a.lift.x) socket(g, look, 7.5, 9, 1); if (!b.in || b.lift.x) socket(g, look, 24.5, 9, scene.other.x);
  const line = scene.cable(), ua = UP * a.lift.x, ub = scene.sent ? UP * b.lift.x : 0; line[1] -= ua; line[3] -= ua; line[5] -= ub; line[7] -= ub; g.strokeStyle = look.ink; g.lineWidth = LINE; path(g, line);
  if (scene.pull >= 0) { g.fillStyle = look.ink; const unit = .45 / Math.max(12, Math.hypot(line[6] - line[0], line[7] - line[1])); for (let i = -12; i <= 12; i++) { const u = scene.pull + i * unit; if (u < 0 || u > 1) continue; const { x, y } = along(line, u), w = Math.cos(i / 12 * Math.PI / 2); round(g, x, y, LINE / 2 + 1.15 * w * w); g.fill(); } }
  if (scene.sent) plug(g, look, b.x.x, b.y.x, b.lift.x, look.two); plug(g, look, a.x.x, a.y.x, a.lift.x, look.one);
}
