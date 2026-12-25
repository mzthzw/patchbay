// What an agent was made from, for the guide's plan of it. Apart from the rest, as the server asks it of every agent.
import { keptOf } from "./give.ts";
import { names, Shelf } from "./store.ts";
import type { Found, Reading, Source } from "./types.ts";

/** Only what a person kept. */
export function broughtFor(root: string, agent: string): { found: Found[]; sources: Source[] } | undefined {
  for (const n of names(root)) { const s = new Shelf(root, n); let r: Reading; try { r = s.now(); } catch { continue; } if (r.agent === agent) return { found: keptOf(r).filter((f) => f.kind !== "rule" && f.kind !== "person"), sources: r.sources }; } return undefined;
}
