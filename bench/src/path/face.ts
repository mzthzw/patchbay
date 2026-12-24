// The panel while it is shut: the handful of steps a person would name, one under another, and each cable's plug at the step
// that uses it. No page needed.
import { around, graph, platformsOf, wrap, type Path } from "../../../src/path/index.ts";
import { SOCKET } from "../board/plan.ts";
import type { Side } from "../board/engine.ts";

export interface Row { station: string; x: number; y: number; /** Jacks it has: one for each platform it uses, one under another. */ jacks: number; pitch: number; lines: string[] }
export interface Face { w: number; h: number; k: number; title: string[]; rows: Row[]; /** Every station's place while the panel is shut: its own row, or the row it comes out of. */ home: Map<string, { x: number; y: number }>; plugs: Map<string, { x: number; y: number; side: Side; station?: string }>; words: { x: number; wide: number } }
export interface On { platforms: string[]; fronts: string[]; host?: string }

const least = 19;
export function faceOf(p: Path, o: { w: number; h: number; k: number } & On): Face {
  const { w, h, k } = o, g = graph(p), rows = p.short.filter((id) => g.by.has(id)), mine = new Map<string, string[]>(rows.map((id) => [id, []])), loose: string[] = [], x = SOCKET * k, words = { x: 40 * k, wide: w - 40 * k - (o.fronts.length ? 32 : 14) * k };
  // The narrowest step that uses it.
  const uses = new Map(rows.map((id) => [id, platformsOf(g, id)])); for (const id of o.platforms) { const at = rows.filter((r) => uses.get(r)!.includes(id)).sort((a, b) => uses.get(a)!.length - uses.get(b)!.length)[0]; if (at) mine.get(at)!.push(id); else loose.push(id); }
  const title = wrap(p.title, (w - 32 * k) / k, 2, 9.4), top = (30 + title.length * 22 + 22) * k, end = h - 62 * k, unit = (id: string) => 1 + Math.max(0, mine.get(id)!.length - 1) * .52, units = rows.reduce((n, id) => n + unit(id), 0) - (rows.length ? 1 : 0) + loose.length * .7, pitch = Math.min(56 * k, (end - top) / Math.max(1, units)), step = Math.max(Math.min(least * k, pitch * .8), pitch * .52);
  const plugs: Face["plugs"] = new Map(), out: Row[] = []; let y = top + Math.max(0, (end - top - units * pitch) * .28);
  for (const id of rows) { const all = mine.get(id)!, s = g.by.get(id)!; all.forEach((q, j) => plugs.set(q, { x, y: y + j * step, side: "left", station: id })); out.push({ station: id, x, y, jacks: Math.max(1, all.length), pitch: step, lines: wrap(s.says && rows.some((r) => r !== id && g.by.get(r)!.title === s.title) ? s.says : s.title, words.wide / k, pitch >= 40 * k ? 2 : 1, 7.3) }); y += unit(id) * pitch; }
  loose.forEach((q, i) => plugs.set(q, { x, y: Math.min(h - 16 * k, y + i * pitch * .7), side: "left" }));
  // People are met where it starts with a message, or where it answers.
  const met = rows.find((id) => g.by.get(id)!.on === "message") ?? rows.find((id) => g.by.get(id)!.kind === "answer") ?? rows[0], from = out.find((r) => r.station === met)?.y ?? top, tight = Math.min(26 * k, (end - from) / Math.max(1, o.fronts.length - 1)); o.fronts.forEach((id, i) => plugs.set(`front:${id}`, { x: w - x, y: from + i * tight, side: "right", ...(met ? { station: met } : {}) }));
  if (o.host) plugs.set(`host:${o.host}`, { x: w / 2, y: h - 15 * k, side: "under" });
  const at = new Map(out.map((r) => [r.station, { x: r.x, y: r.y }])), home: Face["home"] = new Map(at), first = out[0] ? at.get(out[0].station)! : { x, y: top };
  // Everything else comes out of the step it is part of, or else the last one before it.
  for (const u of p.usual) { let was = first; for (const id of u.stations) { const own = at.get(id); if (own) was = own; else if (!home.has(id)) home.set(id, around(g, id).map((b) => at.get(b)).findLast(Boolean) ?? was); } }
  let was = first; for (const s of p.stations) { const had = home.get(s.id); if (had) was = had; else home.set(s.id, around(g, s.id).map((b) => home.get(b)).findLast(Boolean) ?? (g.into.get(s.id) ?? []).map((l) => home.get(l.from)).find(Boolean) ?? was); }
  return { w, h, k, title, rows: out, home, plugs, words };
}
