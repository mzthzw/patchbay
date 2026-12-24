// The way most work goes, and the few stations that stand for the whole.
import type { Blueprint } from "../blueprint/types.ts";
import { graph, longest, platformsOf, around } from "./graph.ts";
import { planned } from "./play.ts";
import type { Path, Station, Usual } from "./types.ts";

/** For each start: as its tests go, else as the blueprint has it. */
export function usually(p: Path, b: Blueprint): Usual[] {
  const g = graph(p), tried = new Map<string, string[][]>(), add = (m: typeof tried, beats: { station: string }[]) => { const at = beats[0]?.station; if (at) (m.get(at) ?? m.set(at, []).get(at)!).push([...new Set(beats.map((x) => x.station))]); };
  for (const t of b.tests ?? []) if (t && (!t.approve || t.approve === "yes") && !t.weather?.length) { try { add(tried, planned(p, t).beats); } catch { /* a test that cannot be read is for the checker */ } }
  return p.stations.filter((s) => s.kind === "start").map((s): Usual => {
    const most = (all: string[][]) => { const n = new Map<string, { n: number; way: string[] }>(); for (const w of all) { const k = w.join("\n"), had = n.get(k); if (had) had.n++; else n.set(k, { n: 1, way: w }); } return [...n.values()].sort((a, b) => b.n - a.n || b.way.length - a.way.length)[0]!; };
    const test = tried.get(s.id); if (test?.length && test.some((w) => w.length > 4)) return { start: s.id, stations: most(test).way, from: "tests" };
    return { start: s.id, stations: longest(g, s.id), from: "blueprint" };
  });
}

/** What a person would name first. */
const WEIGHT: Record<Station["kind"], number> = { start: 10, answer: 8, ask: 9, money: 9, send: 7, write: 7, wait: 6, "look up": 5, read: 5, agent: 6, flow: 6, think: 4, together: 2, each: 2, choose: 3, "work out": 2, "hand over": 3, end: 0 };
/** A few stations for the faceplate, in order. Every platform is at one of them, as far as `most` goes. */
export function shorten(p: Path, most = 7): string[] {
  const g = graph(p), usual = new Set(p.usual.flatMap((u) => u.stations)), at = (id: string) => g.at.get(id) ?? 0;
  // What is inside a tool is shown by the tool, and what is inside another agent by that agent.
  const shows = (s: Station) => !around(g, s.id).some((x) => { const box = g.by.get(x)!; return box.kind === "agent" || /^tools\.[^.]+$/.test(box.at) || (box.effect !== undefined && box.id.startsWith("flows.")) || (box.kind === "think" && box.id !== "think"); });
  const can = p.stations.filter((s) => shows(s) && s.kind !== "end" && !s.id.endsWith(".join") && !s.id.endsWith(".when") && !s.id.endsWith(".late") && !s.id.startsWith("settings.") && !s.id.endsWith(".stuck")), heads = can.filter((s) => s.kind === "flow" && (g.kids.get(s.id) ?? []).length > 0);
  const score = (s: Station) => WEIGHT[s.kind] + (usual.has(s.id) ? 2 : 0) - (heads.length > 1 && s.in && heads.some((h) => h.id === s.in) ? 3 : 0) - (heads.length === 1 && s === heads[0] ? 6 : 0), out = new Set<string>();
  const first = can.find((s) => s.kind === "start"); if (first) out.add(first.id);
  const last = can.find((s) => s.kind === "answer"); if (last) out.add(last.id);
  // One station for each platform, those that serve several first.
  const left = new Set(can.flatMap((s) => platformsOf(g, s.id))), holds = new Map(can.map((s) => [s.id, s.kind === "flow" && heads.includes(s) && heads.length === 1 ? [] : platformsOf(g, s.id)]));
  for (const id of out) for (const x of holds.get(id) ?? []) left.delete(x);
  while (left.size && out.size < most) { let best: Station | undefined, top = 0; for (const s of can) { if (out.has(s.id)) continue; const n = holds.get(s.id)!.filter((x) => left.has(x)).length; if (n && n * 20 + score(s) > top) { top = n * 20 + score(s); best = s; } } if (!best) break; out.add(best.id); for (const x of holds.get(best.id)!) left.delete(x); }
  const seat = Math.max(Math.min(6, most), out.size); for (const s of can.filter((s) => !out.has(s.id)).sort((a, b) => score(b) - score(a) || at(a.id) - at(b.id))) { if (out.size >= seat || score(s) < 4) break; out.add(s.id); }
  const deep = (s: Station, n = 0): number => n > 9 || !s.after?.length ? 0 : 1 + Math.max(...s.after.map((a) => { const x = g.by.get(a.station); return x ? deep(x, n + 1) : 0; }));
  const rank = (id: string) => { const s = g.by.get(id)!; return s.kind === "answer" ? 1e6 : at(id) + (s.in === "think" ? deep(s) * 1000 : 0) + (s.kind === "ask" && s.in === "think" ? -.5 + 1000 * Math.max(0, ...(g.out.get(id) ?? []).filter((l) => l.kind === "usual").map((l) => deep(g.by.get(l.to)!))) : 0); };
  return [...out].sort((a, b) => rank(a) - rank(b));
}
