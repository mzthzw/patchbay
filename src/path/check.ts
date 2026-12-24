// What the blueprint leaves open, for the checker, and what must be true of any path however the blueprint is made.
import type { Problem } from "../server/api.ts";
import { graph } from "./graph.ts";
import type { Path } from "./types.ts";

/** Ways out that nothing deals with, and the rest that does not hold together, as the checker says things. */
export const loose = (p: Path): Problem[] => p.loose.map((l) => ({ at: l.at, step: l.at.startsWith("flows") ? "flow" : l.at.startsWith("rules") ? "rules" : l.at.startsWith("platforms") ? "platforms" : l.at.startsWith("tools") ? "actions" : "flow", level: l.level, says: l.says, ...(l.fixes?.length ? { fixes: l.fixes } : {}) }));

/** Faults in the path itself: each is a mistake in this folder, not in the blueprint. */
export function sound(p: Path): string[] {
  const out: string[] = [], g = graph(p), ids = new Set<string>();
  for (const s of p.stations) { if (ids.has(s.id)) out.push(`${s.id} is there twice`); ids.add(s.id); if (s.in && !g.by.has(s.in)) out.push(`${s.id} is inside ${s.in}, which is not there`); if (!s.title.trim()) out.push(`${s.id} has no title`); }
  const lines = new Set<string>(); for (const l of p.lines) { if (lines.has(l.id)) out.push(`line ${l.id} is there twice`); lines.add(l.id); if (!ids.has(l.from) || !ids.has(l.to)) out.push(`line ${l.id} leads nowhere`); if (l.from === l.to && l.kind === "usual") out.push(`line ${l.id} goes round to itself`); }
  const reach = (from: string[], next: (id: string) => string[]) => { const seen = new Set(from), todo = [...from]; while (todo.length) for (const x of next(todo.pop()!)) if (!seen.has(x)) { seen.add(x); todo.push(x); } return seen; };
  const there = reach(p.stations.filter((s) => s.kind === "start").map((s) => s.id), (id) => (g.out.get(id) ?? []).map((l) => l.to)), back = reach(p.stations.filter((s) => s.kind === "end").map((s) => s.id), (id) => (g.into.get(id) ?? []).map((l) => l.from));
  for (const s of p.stations) { if (!there.has(s.id)) out.push(`${s.id} cannot be reached`); if (!back.has(s.id)) out.push(`${s.id} never comes to an end`); }
  for (const id of [...p.short, ...p.usual.flatMap((u) => u.stations)]) if (!ids.has(id)) out.push(`${id} is named and not there`);
  return out;
}
