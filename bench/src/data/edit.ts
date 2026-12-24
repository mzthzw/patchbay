// Changes to the agent, each one step to undo.
import type { Blueprint, FrontId } from "../../../src/blueprint/types.ts";
import { many } from "../lib/words.ts";
import { change, data, nameOf, platform } from "./state.ts";

const bp = () => data.get().agent?.blueprint;
export const callsIn = (b: Blueprint) => b.tools.flatMap((t) => t.steps.flatMap(function each(s): string[] { return "call" in s ? [s.call] : "do" in s ? s.do.flatMap(each) : []; }));
export const usesOf = (b: Blueprint, id: string) => callsIn(b).filter((c) => c.startsWith(id + ".")).length;
const toolCalls = (t: Blueprint["tools"][number]) => callsIn({ tools: [t] } as unknown as Blueprint);

export function addPlatform(id: string) { const b = bp(); if (!b || b.platforms.some((p) => p.id === id)) return; const auth = platform(id)?.auth[0] ?? "oauth-code"; change({ platforms: [...b.platforms, { id, as: "service", auth }] }); }
export function removePlatform(id: string) {
  const b = bp(); if (!b) return; const tools = b.tools.filter((t) => !toolCalls(t).some((c) => c.startsWith(id + "."))), lost = b.tools.length - tools.length;
  change({ platforms: b.platforms.filter((p) => p.id !== id), ...(lost ? { tools } : {}), ...(b.reach?.some((r) => r.platform === id) ? { reach: b.reach.filter((r) => r.platform !== id) } : {}) }, `${nameOf(id)} taken off${lost ? `, with ${many(lost, "action")} that used it` : ""}.`);
}
export function addFront(id: FrontId) { const b = bp(); if (b && !b.fronts.some((f) => f.id === id)) change({ fronts: [...b.fronts, { id }] }); }
export function removeFront(id: string) { const b = bp(); if (b) change({ fronts: b.fronts.filter((f) => f.id !== id) }, `${data.get().parts?.fronts.find((f) => f.id === id)?.name ?? id} taken off.`); }
