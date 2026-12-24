// A case told on the handful of steps a person would name. No page needed.
import { around, graph, type Beat, type Path, type Play, type Station } from "../../../src/path/index.ts";

export interface Stop { station: Station; name: string; /** Whether the case went through here so far, or stands here now. */ went: boolean; here: boolean; /** The way on from it to the next stop was gone. */ on: boolean; state?: Beat["state"]; says: string }
const WEIGHT: Record<Beat["state"], number> = { "passed over": 0, done: 1, running: 2, asking: 3, refused: 4, failed: 5 };
/** That somebody was asked says more than that it went well. */
const weight = (state: Beat["state"], s: Station) => WEIGHT[state] + (s.kind === "ask" ? .5 : 0);
/** What became of it, in the words of somebody watching. Where all went well there is nothing to say. */
function became(s: Station, state: Beat["state"]): string {
  if (s.kind === "ask") return { done: "Asked, said yes", refused: "Asked, said no", failed: "Asked, answered too late", asking: "Asked, no answer", "passed over": "Not asked", running: "Being asked" }[state];
  return { done: "", refused: "Stopped by a rule", failed: "Did not work", asking: "Waits for a person", "passed over": "Passed over", running: "Under way" }[state];
}
/** `at`: how far it has got, as the place of a beat. Without it, all of it. What happens inside a step counts for the step. */
export function shortOf(p: Path, play?: Play | null, at?: number): Stop[] {
  const g = graph(p), ids = p.short.filter((id) => g.by.has(id)), on = new Set(ids), 
    // Who is asked before a step stands ahead of it in the picture, and is part of it here.
    of = (id: string) => on.has(id) ? id : ids.filter((x) => id.startsWith(`${x}.`)).sort((a, b) => b.length - a.length)[0] ?? around(g, id).findLast((b) => on.has(b)), beats = play ? play.beats.slice(0, at === undefined ? undefined : Math.max(0, at + 1)) : [];
  const states = new Map<string, { state: Beat["state"]; by: Station }>(); let here: string | undefined; for (const b of beats) { const id = of(b.station); if (!id) continue; here = id; const was = states.get(id), by = g.by.get(b.station)!; if (!was || weight(b.state, by) > weight(was.state, was.by)) states.set(id, { state: b.state, by }); }
  const all = ids.map((id) => g.by.get(id)!), first = ids.findIndex((id) => states.has(id)), last = ids.findLastIndex((id) => states.has(id)), over = !play || beats.length === play.beats.length;
  return all.map((s, i) => { const got = states.get(s.id), state = got?.state, same = all.some((x) => x !== s && x.title === s.title); return { station: s, name: same && s.says ? s.says : s.title, went: state !== undefined, here: !over && s.id === here, on: first >= 0 && i >= first && i < last, ...(state ? { state } : {}), says: got ? became(got.by, got.state) : "" }; });
}
