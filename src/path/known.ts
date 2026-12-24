// What a path needs to know beside the blueprint, taken from the catalogue: only the calls the agent names.
import type { Blueprint } from "../blueprint/types.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { RuleBook } from "../rules/types.ts";
import type { Known, KnownCall } from "./types.ts";

export function knownFrom(b: Blueprint, shelf: Pick<Shelf, "platform" | "get" | "related">, more: Omit<Known, "calls" | "platforms"> = {}): Known {
  const calls: Record<string, KnownCall> = {}, platforms: Record<string, string> = {}, all = [b, ...Object.values(more.agents ?? {})];
  const named = (v: unknown, out: Set<string>): Set<string> => { if (Array.isArray(v)) for (const x of v) named(x, out); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k === "call" && typeof x === "string") out.add(x); else named(x, out); return out; };
  for (const a of all) {
    for (const p of a.platforms ?? []) { const at = shelf.platform(p.id); if (at) platforms[p.alias ?? p.id] = at.name; }
    for (const id of named([a.tools, a.flows, a.starts, a.settings, a.rules, (more.books ?? []).filter((x: RuleBook) => a.rules?.books?.includes(x.name))], new Set())) {
      const head = id.split(".")[0]!, own = (a.platforms?.find((p) => p.alias === head)?.id ?? head) + id.slice(head.length), op = shelf.get(own); if (!op || calls[id]) continue;
      const finds = Object.fromEntries(op.effect === "read" && !op.params.some((p) => p.in === "path") ? [] : shelf.related(own).map((r) => [r.needs, r.id])); calls[id] = { title: op.title, effect: op.effect, record: op.record, ...(Object.keys(finds).length ? { finds } : {}) };
    }
  }
  return { ...more, calls, platforms };
}
