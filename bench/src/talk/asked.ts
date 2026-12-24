// What a message can be about, found by its name after an @.
import type { About } from "../../../src/talk/types.ts";
import type { AgentRow, Blueprint, PlatformRow } from "../data/api.ts";
import { sift } from "../lib/find.ts";

/** The @ being typed at the caret, and what follows it. */
export function asking(text: string, caret: number): { from: number; q: string } | null { const m = /(?:^|\s)@([^\s@][^@\n]{0,30}|)$/.exec(text.slice(0, caret)); return m ? { from: caret - m[1]!.length - 1, q: m[1]! } : null; }
export interface Thing { id: string; says: string; note?: string; group: string; about: About; platform?: string }
export function things(q: string, agents: readonly AgentRow[], platforms: readonly PlatformRow[], open?: Blueprint, most = 24): Thing[] {
  const all: Thing[] = [], used = new Set(open?.platforms.map((p) => p.id));
  if (open) {
    for (const t of open.tools) all.push({ id: `part:${t.name}`, says: t.name.replaceAll("_", " "), note: t.use, group: "Actions", about: { kind: "part", says: t.name.replaceAll("_", " "), agent: open.name, at: `tools.${t.name}` } });
    for (const t of open.tests) all.push({ id: `test:${t.name}`, says: t.name, group: "Tests", about: { kind: "run", says: t.name, agent: open.name, at: t.name } });
    for (const k of open.knowledge ?? []) all.push({ id: `file:${k.base}`, says: k.base, group: "Knowledge", about: { kind: "file", says: k.base, agent: open.name, at: k.base } });
  }
  for (const a of agents) all.push({ id: `agent:${a.name}`, says: a.title, note: a.job, group: "Agents", about: { kind: "agent", says: a.title, agent: a.name } });
  // Without a word to go by, only those the agent has: all of them would be a list of hundreds.
  for (const p of platforms) if (q.trim() || used.has(p.id)) all.push({ id: `platform:${p.id}`, says: p.name, group: "Platforms", platform: p.id, about: { kind: "platform", says: p.name, at: p.id } });
  return sift(all, q).slice(0, most);
}
export const same = (a: About, b: About) => a.kind === b.kind && a.at === b.at && a.agent === b.agent && a.words === b.words && (a.at !== undefined || a.agent !== undefined || a.words !== undefined || a.says === b.says);
