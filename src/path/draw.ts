// The path as a picture that goes with the agent: one SVG with nothing fetched from anywhere, the same drawing the page shows.
import { layout, trace, SIZE, type Layout, type Out, type Point, type Words } from "./layout.ts";
import { alters, GLYPH, wanted } from "./marks.ts";
import type { Path } from "./types.ts";

export interface Look { ground: string; ink: string; soft: string; line: string; way: string; person: string }
export const LOOK: Record<"light" | "dark", Look> = {
  light: { ground: "#ffffff", ink: "#0d0d0d", soft: "#525252", line: "#0d0d0d", way: "#767676", person: "#a35200" },
  dark: { ground: "#141414", ink: "#fafafa", soft: "#a8a8a8", line: "#e6e6e6", way: "#8b8b8b", person: "#f0b040" },
};
export interface Drawn { ground?: "light" | "dark"; /** What is unfolded. Absent: as a first look has it. */ open?: ReadonlySet<string>; /** From top to bottom, in this width. */ down?: number; /** A mark for a platform, as an address that needs no net: "data:image/svg+xml;base64,…". */ logos?: Record<string, string> }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`), n = (x: number) => String(Math.round(x * 10) / 10);
const way = (p: Point[]) => p.map(([x, y], i) => `${i ? "L" : "M"}${n(x)} ${n(y)}`).join("");
/** Up to the open contact, and on from it. */
export const GAP = { from: 7, to: 27 };

export function picture(path: Path, o: Drawn = {}): string {
  const l: Layout = layout(path, o.open, { rows: 1, air: 0, ...(o.down ? { down: o.down } : {}) }), c = LOOK[o.ground ?? "light"], out: string[] = [], usual = new Set<string>(), w = Math.max(320, l.w), top = 58, h = l.h + top;
  for (const u of path.usual) for (let i = 1; i < u.stations.length; i++) for (const x of path.lines) if (x.from === u.stations[i - 1] && x.to === u.stations[i]) usual.add(x.id);
  const text = (t: Words, colour: string, weight = 400, size = SIZE.font) => { t.lines.forEach((s, i) => out.push(`<text x="${n(t.x)}" y="${n(t.y + i * SIZE.line)}" fill="${colour}"${weight === 400 ? "" : ` font-weight="${weight}"`}${size === 14 ? "" : ` font-size="${size}"`}>${esc(s)}</text>`)); }, line = (d: string, colour: string, wide: number, more = "") => out.push(`<path d="${d}" stroke="${colour}" stroke-width="${wide}"${more}/>`);
  for (const p of l.placed) if (p.ground) out.push(`<rect x="${n(p.ground.x)}" y="${n(p.ground.y)}" width="${n(p.ground.w)}" height="${n(p.ground.h)}" rx="3" stroke="${c.way}" stroke-opacity=".45"/>`);
  for (const r of l.rails) line(way([r.from, r.to]), c.line, 2.2);
  for (const r of l.routes) if (r.contact) out.push(`<circle cx="${n(r.points[0]![0])}" cy="${n(r.points[0]![1])}" r="3" fill="${c.line}"/>`);
  for (const x of l.needs) { line(way(trace(x.points)), c.way, 1.2, x.kind === "value" ? ` stroke-dasharray="5 4"` : ""); text(x.label, c.soft); }
  for (const r of l.routes) {
    const on = usual.has(r.id) && !r.contact, colour = on ? c.line : c.way, wide = on ? 2.4 : 1.4; let pts = r.points;
    if (r.contact) { const [x, y] = pts[0]!, flat = pts[1]![1] === y, to = (along: number, off = 0): Point => flat ? [x + along, y - off] : [x + off, y + along], end = to(GAP.to); line(way([[x, y], to(GAP.from)]), colour, wide); line(way([to(GAP.from + 2, 8), end]), c.line, 1.8); out.push(`<circle cx="${n(end[0])}" cy="${n(end[1])}" r="2.4" fill="${c.line}"/>`); pts = [end, ...pts.slice(1)]; }
    line(way(trace(pts)), colour, wide); if (r.label) text(r.label, c.soft);
  }
  for (const p of l.placed) {
    const s = p.station, colour = wanted(s) ? c.person : c.line, g = GLYPH[s.kind], logo = s.platform ? o.logos?.[s.platform] : undefined; out.push(`<g transform="translate(${n(p.x)} ${n(p.y)})">`);
    if (s.kind !== "end") out.push(`<circle r="${SIZE.mark - 1}" fill="${c.ground}" stroke="${colour}" stroke-width="${alters(s) ? 2.8 : 1.5}"${p.faults ? ` pathLength="360" stroke-dasharray="306 54" transform="rotate(-18)"` : ""}/>`); if (p.folded) out.push(`<circle r="${SIZE.mark + 2.6}" stroke="${colour}" stroke-width="1" stroke-dasharray="2.5 3"/>`);
    if (logo) out.push(`<image href="${esc(logo)}" x="-8.5" y="-8.5" width="17" height="17"/>`); else { if (g.line) line(g.line, colour, 1.6, s.kind === "end" && p.dir === "v" ? ` transform="rotate(90)"` : ""); if (g.fill) out.push(`<path d="${g.fill}" fill="${colour}"/>`); } out.push("</g>");
    text(p.title, c.ink, 600); if (p.says) text(p.says, p.faults ? c.ink : c.soft);
    for (const x of p.gates) { const upright = p.dir === "h"; line(upright ? `M${n(x.x)} ${n(x.y - 8)}v16` : `M${n(x.x - 7)} ${n(x.y)}h14`, x.hold.does === "asks" ? c.person : c.line, 2.2); if (upright) line(`M${n(x.x)} ${n(x.y - 8)}V${n(x.words.y - 11)}`, c.way, .8); text(x.words, c.soft); }
    if (p.more) text({ x: p.gates[0]!.words.x, y: Math.min(...p.gates.map((x) => x.words.y)) - SIZE.line, lines: [`and ${p.more} more`] }, c.soft);
    for (const x of p.outs) { const y = x.y - 4.5; line(OUT[x.opened ? "open" : x.ends](x.x, y), x.ends === "person" ? c.person : c.way, 1.4); text(x.words, x.ends === "bad" ? c.ink : c.soft); }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="${n(w)}" height="${n(h)}" role="img" aria-label="${esc(`The way through ${path.title}`)}" font-family="'Schibsted Grotesk', 'Helvetica Neue', Arial, sans-serif" font-size="14" fill="none" stroke-linecap="round" stroke-linejoin="round"><rect width="100%" height="100%" fill="${c.ground}"/><text x="28" y="40" fill="${c.ink}" font-size="18" font-weight="650">${esc(path.title)}</text><g transform="translate(0 ${top})">${out.join("")}</g></svg>\n`;
}
/** How a way out leaves: back to the model, to a person, to an end, undone first, or nowhere. */
export const OUT: Record<Out["ends"] | "open", (x: number, y: number) => string> = {
  way: (x, y) => `M${x + 3} ${y - 4.5}l4.5 4.5l-4.5 4.5`,
  open: (x, y) => `M${x + 1} ${y - 2}l4.5 4.5l4.5 -4.5`,
  on: (x, y) => `M${x + 5} ${y - 5}v10M${x + 1.5} ${y + 1.5}l3.5 3.5l3.5 -3.5`,
  up: (x, y) => `M${x + 5} ${y + 5}v-10M${x + 1.5} ${y - 1.5}l3.5 -3.5l3.5 3.5`,
  back: (x, y) => `M${x} ${y - 4}h7a4 4 0 0 1 0 8h-5M${x + 4.5} ${y + 1.5}l-2.6 2.5l2.6 2.5`,
  undo: (x, y) => `M${x} ${y}h11M${x + 4} ${y - 4}l-4 4l4 4`,
  person: (x, y) => `M${x} ${y}h5M${x + 5} ${y}a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0`,
  fine: (x, y) => `M${x} ${y}h11M${x + 11} ${y - 4.5}v9`,
  bad: (x, y) => `M${x} ${y}h5M${x + 7.4} ${y - 3.6}l5 7.2M${x + 12.4} ${y - 3.6}l-5 7.2`,
};
