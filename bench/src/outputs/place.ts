// Where everything in a drawing stands on the screen. The arrangement is the file's own, drawn in: columns and rows keep
// their order and lose their empty space. Names are one size at every distance, so the steps are set out around them.
import type { Box, Drawing, Line } from "./drawing.ts";

/** One way of setting it out, from roomy to tight, in pixels of the screen. */
interface Level { /** Across a step. */ c: number; /** A name's width, and how many lines it may take. */ name: number; lines: number; /** What the step is called in its tool, under its name. */ kind: boolean; /** An agent wide enough to hold its name. */ agent: number; /** Less air between the rows. */ tight?: boolean; /** A step of Node-RED holds its name, as it does there. */ holds?: boolean }
export const LEVELS: Level[] = [
  { c: 84, name: 144, lines: 2, kind: true, agent: 224, holds: true }, { c: 72, name: 128, lines: 2, kind: true, agent: 200, holds: true }, { c: 62, name: 114, lines: 2, kind: false, agent: 184, holds: true },
  // Low and wide, for a drawing with a tall column. Then narrow, for a telephone.
  { c: 52, name: 136, lines: 2, kind: false, agent: 184, tight: true }, { c: 42, name: 136, lines: 2, kind: false, agent: 0, tight: true },
  { c: 52, name: 100, lines: 3, kind: false, agent: 0 }, { c: 44, name: 84, lines: 3, kind: false, agent: 0, tight: true }, { c: 36, name: 68, lines: 4, kind: false, agent: 0, tight: true },
];
/** As small as a step may be drawn when a drawing opens. */
const LEAST = 28;
/** The level of a drawing that is too large to be seen whole. */
const LARGE = 2, NARROW = 5;
const GAP = 14, UNDER = 9, LINE = 16, KIND = 15, SAYS = 4;

export interface Rect { x: number; y: number; w: number; h: number }
/** `at`: where the name is held on to: the middle of the step's lower or upper edge, or the left edge inside it. */
export interface Name { at: "under" | "over" | "in"; x: number; y: number; w: number; h: number; lines: number; kind: boolean }
export interface Spot extends Rect { name: Name; /** What has to be so for it to be done, above it. */ says?: string }
export interface Way { id: string; d: string; from: string; to: string; hangs: boolean; /** Its corners, for whoever checks that it runs through nothing. */ points: [number, number][] }
export interface Placed extends Rect { level: number; spots: Map<string, Spot>; ways: Way[]; /** The whole of it is in view at its own size. */ all: boolean }

/** How many lines a text takes. Reckoned a little wide, so that what is set aside is never too little. */
export function linesOf(text: string, wide: number, most: number, each = 7.2): number {
  const fit = Math.max(1, Math.floor(wide / each)); let n = 1, left = fit;
  for (const w of text.split(/\s+/)) { let l = w.length; if (l > left && left < fit) { n++; left = fit; } while (l > fit) { n++; l -= fit; } left -= l + 1; } return Math.min(most, n);
}
const wordy = (b: Box, level: number) => b.inside && b.h < 60 && !!LEVELS[level]!.holds;
/** The part of the room a name takes, for a step that stands at x, y. */
export const nameRect = (s: Spot): Rect => s.name.at === "in" ? { x: s.name.x, y: s.name.y - s.name.h / 2, w: s.name.w, h: s.name.h } : { x: s.name.x - s.name.w / 2, y: s.name.at === "over" ? s.name.y - s.name.h : s.name.y, w: s.name.w, h: s.name.h };
const saysRect = (s: Spot, wide: number): Rect | null => { if (!s.says) return null; const h = linesOf(s.says, wide, 2, 6.8) * LINE; return { x: s.x + s.w / 2 - wide / 2, y: s.y - SAYS - h, w: wide, h }; };
/** What no line may run through. */
export const solid = (s: Spot, wide: number): Rect[] => { const says = saysRect(s, wide); return [{ x: s.x, y: s.y, w: s.w, h: s.h }, ...(s.name.at === "in" ? [] : [nameRect(s)]), ...(says ? [says] : [])]; };
const hits = (r: Rect, a: [number, number], b: [number, number], pad = 2) => Math.min(a[0], b[0]) < r.x + r.w + pad && Math.max(a[0], b[0]) > r.x - pad && Math.min(a[1], b[1]) < r.y + r.h + pad && Math.max(a[1], b[1]) > r.y - pad;

/** A line through its corners, each of them rounded. */
export function round(points: [number, number][], r = 12): string {
  const p = points.filter((q, i) => !i || Math.abs(q[0] - points[i - 1]![0]) + Math.abs(q[1] - points[i - 1]![1]) > .5).filter((q, i, all) => !i || i === all.length - 1 || !(all[i - 1]![0] === q[0] && all[i + 1]![0] === q[0] || all[i - 1]![1] === q[1] && all[i + 1]![1] === q[1]));
  let d = `M${p[0]![0]} ${p[0]![1]}`; for (let i = 1; i < p.length - 1; i++) { const [a, b, c] = [p[i - 1]!, p[i]!, p[i + 1]!], u = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.hypot(c[0] - b[0], c[1] - b[1]), k = Math.min(r, u / 2, v / 2); d += `L${b[0] - (b[0] - a[0]) / u * k} ${b[1] - (b[1] - a[1]) / u * k}Q${b[0]} ${b[1]} ${b[0] + (c[0] - b[0]) / v * k} ${b[1] + (c[1] - b[1]) / v * k}`; }
  const z = p.at(-1)!; return `${d}L${z[0]} ${z[1]}`;
}

/** Set out at one level. `across`: how many of an agent's tools stand side by side. Without `routed`, only the room it takes. */
export function place(d: Drawing, level: number, across: number, routed = true): Placed {
  const L = LEVELS[level]!, BETWEEN = L.tight ? 16 : 26, by = new Map(d.boxes.map((b) => [b.id, b])), lines = d.lines.filter((l) => by.has(l.from) && by.has(l.to)), after = new Map<string, Line[]>(); for (const l of lines) after.set(l.from, [...after.get(l.from) ?? [], l]);
  // Whatever hangs under an agent, with what follows it, and whatever is done only when something fails.
  const hung = new Map<string, string[]>(), tie = new Map<string, Line>(), apart = new Set<string>(), follow = (id: string, into: string[]) => { if (apart.has(id)) return; apart.add(id); into.push(id); for (const l of after.get(id) ?? []) if (!l.hangs) follow(l.to, into); };
  for (const l of lines) if (l.hangs) { tie.set(l.from, l); const list = hung.get(l.to) ?? []; hung.set(l.to, list); follow(l.from, list); }
  const failing = lines.filter((l) => l.fails).map((l) => { const list: string[] = []; follow(l.to, list); return { from: l.from, list }; });
  const main = d.boxes.filter((b) => !apart.has(b.id)), red = d.boxes.some((b) => wordy(b, level));
  const says = new Map(lines.filter((l) => l.says && !l.hangs).map((l) => [l.to, l.says!])), cellW = L.name + GAP;
  /** A step's own size and its name, as if it stood at nought. */
  const shape = (b: Box, over: boolean): Spot => {
    const said = says.get(b.id), more = said ? { says: said } : {};
    if (wordy(b, level)) { const w = Math.round(Math.min(L.name + 116, Math.max(96, 48 + b.name.length * 7.2))); return { x: 0, y: 0, w, h: 34, name: { at: "in", x: 36, y: 17, w: w - 44, h: LINE, lines: 1, kind: false }, ...more }; }
    if (b.inside && b.h > 60 && L.agent) return { x: 0, y: 0, w: L.agent, h: L.c, name: { at: "in", x: L.c * .8, y: L.c / 2, w: L.agent - L.c * .8 - 10, h: LINE * 2 + (L.kind ? KIND : 0), lines: 2, kind: L.kind }, ...more };
    const n = linesOf(b.name, L.name, L.lines), kind = L.kind && b.kind !== b.name, h = n * LINE + (kind ? KIND : 0); return { x: 0, y: 0, w: L.c, h: L.c, name: { at: over ? "over" : "under", x: L.c / 2, y: over ? -UNDER : L.c + UNDER, w: L.name, h, lines: n, kind }, ...more };
  };
  const spots = new Map<string, Spot>(d.boxes.map((b) => [b.id, shape(b, !!hung.get(b.id)?.length)]));
  const up = (s: Spot) => Math.max(s.name.at === "over" ? UNDER + s.name.h : 0, s.says ? SAYS + linesOf(s.says, L.name, 2, 6.8) * LINE : 0), low = (s: Spot) => s.h + (s.name.at === "under" ? UNDER + s.name.h : 0), wide = (s: Spot) => s.name.at === "in" ? s.w : Math.max(s.w, s.name.w);
  const put = (id: string, x: number, y: number) => { const s = spots.get(id)!; s.name.x += x - s.x; s.name.y += y - s.y; s.x = x; s.y = y; };

  // Columns: whatever stands about as far along in the file.
  const cols: { x: number; of: Box[]; w: number; mid: number }[] = []; for (const b of [...main].sort((a, c) => a.x + a.w / 2 - c.x - c.w / 2)) { const x = b.x + (b.w > 100 && b.h > 60 ? 48 : b.w / 2), last = cols.at(-1); if (last && x - last.x < (red ? 70 : 60)) last.of.push(b); else cols.push({ x, of: [b], w: 0, mid: 0 }); }
  let right = 0; for (const c of cols) { c.w = Math.max(red ? 0 : cellW, ...c.of.map((b) => wide(spots.get(b.id)!) + (red ? 40 : GAP))); c.mid = right + c.w / 2; right += c.w; }
  const edge = (i: number, side: 0 | 1): number => { const c = cols[i]; return c ? c.mid + (side ? c.w : -c.w) / 2 : right + (i - cols.length + side) * cellW; };
  // Rows: the file's own heights, with no more between two in one column than their names need.
  const mids = (b: Box) => b.y + b.h / 2, count = new Map<number, number>(); for (const b of main) count.set(mids(b), (count.get(mids(b)) ?? 0) + 1); const line = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0, ys = new Map<string, number>();
  for (const c of cols) { const near = c.of.map((b) => mids(b) - line).sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0; for (const b of c.of) ys.set(b.id, mids(b) - line - (Math.abs(near) <= 30 ? near : 0)); }
  let scale = 0; for (const c of cols) { const all = [...c.of].sort((a, b) => ys.get(a.id)! - ys.get(b.id)!); for (let i = 1; i < all.length; i++) { const a = spots.get(all[i - 1]!.id)!, b = spots.get(all[i]!.id)!, far = ys.get(all[i]!.id)! - ys.get(all[i - 1]!.id)!; if (far > 0) scale = Math.max(scale, (low(a) - a.h / 2 + BETWEEN + up(b) + b.h / 2) / far); } }
  if (!scale) { const off = [...new Set([...ys.values()].map((y) => Math.abs(y)).filter((y) => y > 8))].sort((a, b) => a - b)[0]; scale = off ? Math.min(1, (L.c * .5 + BETWEEN) / off) : 1; }
  const col = new Map<string, number>(); cols.forEach((c, i) => { for (const b of c.of) { const s = spots.get(b.id)!; col.set(b.id, i); put(b.id, Math.round(c.mid - s.w / 2), Math.round(ys.get(b.id)! * scale - s.h / 2)); } });

  const stands = new Set(main.map((b) => b.id)), reach = (x: number, u: number, side: "top" | "low") => { let far = side === "top" ? Infinity : -Infinity; for (const id of stands) { const s = spots.get(id)!, m = s.x + s.w / 2, w = wide(s) / 2; if (m + w > x && m - w < u) far = side === "top" ? Math.min(far, s.y - up(s)) : Math.max(far, s.y + low(s)); } return far; };
  // When something fails the work goes up and on, away from the tools.
  for (const f of failing) { const from = col.get(f.from); if (from === undefined) continue; const ids = f.list, high = Math.max(...ids.map((id) => low(spots.get(id)!))), y = Math.min(reach(edge(from + 1, 0), edge(from + ids.length, 1), "top"), spots.get(f.from)!.y - up(spots.get(f.from)!) + L.c * .4) - BETWEEN - high; ids.forEach((id, i) => { const s = spots.get(id)!; col.set(id, from + 1 + i); put(id, Math.round((edge(from + 1 + i, 0) + edge(from + 1 + i, 1)) / 2 - s.w / 2), Math.round(y)); }); for (const id of ids) stands.add(id); }

  const ways: Way[] = [], draw = (l: Line, points: [number, number][]) => ways.push({ id: l.id, d: round(points), from: l.from, to: l.to, hangs: l.hangs, points }), done = new Set<Line>();
  // An agent's tools stand under it, on both sides of one trunk.
  for (const [agent, ids] of hung) {
    const a = spots.get(agent)!; if (!stands.has(agent)) continue; const mid = a.x + a.w / 2, n = ids.length, per = n <= across ? n : across - across % 2 || 2, cell = Math.max(cellW, ...ids.map((id) => wide(spots.get(id)!) + GAP)), drop = L.tight ? 13 : 22;
    let y = reach(mid - per * cell / 2, mid + per * cell / 2, "low") + (n > 1 ? BETWEEN / 2 : 8); const trunk = a.y + a.h;
    for (let i = 0; i < n; i += per) {
      const row = ids.slice(i, i + per), last = i + per >= n, bus = Math.round(y), top = bus + drop + Math.max(...row.map((id) => up(spots.get(id)!)));
      // In a row that is not the last the trunk goes on down between two of them, so a short last row may stand in the middle.
      row.forEach((id, k) => { const s = spots.get(id)!, x = mid + (k - (last ? row.length - 1 : per - 1) / 2) * cell; put(id, Math.round(x - s.w / 2), top); stands.add(id); const l = tie.get(id); if (l?.to === agent) { draw(l, [[x, top], [x, bus], [mid, bus], [mid, trunk]]); done.add(l); } });
      y = Math.max(...row.map((id) => { const s = spots.get(id)!; return s.y + low(s); })) + (L.tight ? 10 : 18);
    }
  }
  // Whatever is left over, in a file nobody foresaw: below everything, in rows.
  const lost = d.boxes.filter((b) => !stands.has(b.id)); if (lost.length) { let y = reach(-1e9, 1e9, "low") + BETWEEN * 2; const per = Math.max(2, across); for (let i = 0; i < lost.length; i += per) { const row = lost.slice(i, i + per), high = Math.max(...row.map((b) => up(spots.get(b.id)!))); row.forEach((b, k) => { const s = spots.get(b.id)!; put(b.id, Math.round((k + .5) * cellW - s.w / 2), y + high); stands.add(b.id); }); y += high + Math.max(...row.map((b) => low(spots.get(b.id)!))) + BETWEEN * 2; } }

  // Everything else goes from the right of one to the left of the next, between the columns and between the rows.
  if (routed) {
  const wall = [...spots].flatMap(([id, s]) => solid(s, L.name).map((r) => ({ id, r }))), levels = [...new Set(wall.flatMap(({ r }) => [Math.round(r.y - 10), Math.round(r.y + r.h + 10)]))];
  const side = (id: string, s: Spot, which: 0 | 1) => { const c = col.get(id); return c === undefined ? s.x + s.w / 2 + (which ? 1 : -1) * (wide(s) + GAP) / 2 : edge(c, which); };
  for (const l of lines) {
    if (done.has(l)) continue; const a = spots.get(l.from)!, b = spots.get(l.to)!, x = a.x + a.w, y = a.y + a.h / 2, u = b.x, v = b.y + b.h / 2, g = side(l.from, a, 1), h = side(l.to, b, 0);
    const bad = (p: [number, number][]) => { let n = 0; for (let i = 1; i < p.length; i++) for (const { id, r } of wall) if (!(i === 1 && id === l.from) && !(i === p.length - 1 && id === l.to) && hits(r, p[i - 1]!, p[i]!)) n++; return n; }, long = (p: [number, number][]) => p.reduce((n, q, i) => i ? n + Math.abs(q[0] - p[i - 1]![0]) + Math.abs(q[1] - p[i - 1]![1]) : 0, 0);
    const tries: [number, number][][] = u > x && Math.abs(y - v) < 2 ? [[[x, y], [u, v]]] : []; if (u > x && g <= u && h >= x) { tries.push([[x, y], [g, y], [g, v], [u, v]]); if (Math.abs(g - h) > 2) tries.push([[x, y], [h, y], [h, v], [u, v]]); }
    let best = tries.find((p) => !bad(p)); if (!best) { let least = Infinity; for (const p of [...tries, ...levels.map((m): [number, number][] => [[x, y], [g, y], [g, m], [h, m], [h, v], [u, v]])]) { const cost = bad(p) * 4000 + long(p); if (cost < least) { least = cost; best = p; } } } draw(l, best!);
  }
  }
  let x = Infinity, y = Infinity, u = -Infinity, v = -Infinity; const take = (r: Rect) => { x = Math.min(x, r.x); y = Math.min(y, r.y); u = Math.max(u, r.x + r.w); v = Math.max(v, r.y + r.h); };
  for (const s of spots.values()) for (const r of solid(s, L.name)) take(r); for (const w of ways) for (const p of w.points) take({ x: p[0], y: p[1], w: 0, h: 0 }); if (x === Infinity) x = y = u = v = 0;
  // A line that goes back runs outside the first and the last column.
  if (lines.some((l) => !l.hangs && (col.get(l.from) ?? -1) >= (col.get(l.to) ?? 0))) { x = Math.min(x, edge(0, 0)); u = Math.max(u, edge(cols.length - 1, 1)); }
  return { level, spots, ways, all: false, x, y, w: u - x, h: v - y };
}
/** The roomiest level at which all of it is in view with every name. With none, one that is easy to read, in the shape nearest to the room there is. */
export function setOut(d: Drawing, w: number, h: number): Placed & { k: number } {
  const most = Math.max(0, ...[...new Set(d.lines.filter((l) => l.hangs).map((l) => l.to))].map((id) => d.lines.filter((l) => l.hangs && l.to === id).length)), ways = most ? [...new Set([most, ...[8, 6, 4, 2].filter((n) => n < most)])] : [1], none = () => false;
  let near = { size: 0, level: 0, n: 1, k: 1 }, wide = { k: 0, level: LARGE, n: 1 }; const last = LEVELS.length - 1, much = w < 600 ? NARROW : LARGE;
  // What does not fit drawn as tight as it goes fits at no level: then only the shape is looked for.
  const never = ways.every((n) => { const p = place(d, last, n, false); return Math.min(w / p.w, h / p.h) < .7; });
  const whole = (level: number, n: number, k: number) => { const p = place(d, level, n); return { ...p, all: true, k: Math.min(k, w / p.w, h / p.h) }; };
  for (let i = never ? much : 0; i <= (never ? much : last); i++) for (const n of ways) {
    const p = place(d, i, n, false), k = Math.min(1, w / p.w, h / p.h), size = LEVELS[i]!.c * k; if (k === 1) return whole(i, n, 1);
    if (i === much && k > wide.k) wide = { k, level: i, n }; if (size >= LEAST && size > near.size && k > .75 && shown(p, k, none).size === p.spots.size) near = { size, level: i, n, k };
  }
  return near.size ? whole(near.level, near.n, near.k) : { ...place(d, wide.level, wide.n), all: false, k: 1 };
}
/** Which names there is room for when it is drawn at `k` of its size: `first` before the rest, and none over another or over a step. */
export function shown(p: Placed, k: number, first: (id: string) => boolean): Set<string> {
  if (k >= 1) return new Set(p.spots.keys()); const out = new Set<string>(), taken: Rect[] = [], over = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y, faces = [...p.spots].map(([id, s]) => ({ id, r: { x: s.x * k, y: s.y * k, w: s.w * k, h: s.h * k } }));
  for (const [id, s] of [...p.spots].sort((a, b) => Number(first(b[0])) - Number(first(a[0])))) { const n = s.name, r: Rect = n.at === "in" ? { x: n.x * k, y: n.y * k - n.h / 2, w: n.w, h: n.h } : { x: n.x * k - n.w / 2 + 2, y: n.at === "over" ? n.y * k - n.h : n.y * k, w: n.w - 4, h: n.h }; if (n.at === "in" ? r.x + Math.min(n.w, 60) <= (s.x + s.w) * k && !taken.some((t) => over(t, r)) : !taken.some((t) => over(t, r)) && !faces.some((f) => f.id !== id && over(f.r, r))) { out.add(id); taken.push(r); } } return out;
}
