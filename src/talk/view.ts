// The list as turns: what was said, what was done for it and what came back. The page and the terminal both draw from this.
import type { Cost, Entry, EntryOf } from "./types.ts";

export interface Turn {
  /** The message's id, or that of a change a session made by itself. */
  id: string; n: number; at: number;
  ask?: EntryOf<"said">;
  /** What was done and said for it, in order. */
  done: (EntryOf<"said"> | EntryOf<"changed"> | EntryOf<"went">)[];
  /** The last thing looked at, and how many before it. */
  looked: string[];
  undone: boolean; stopped: boolean;
  ended?: EntryOf<"ended">; secret?: EntryOf<"secret">; passed?: EntryOf<"passed">; cost?: Cost;
}
/** Adds entries to turns made before, so that a thousand of them are not gone through for each new one. Gives those that changed. */
export function turner() {
  const turns: Turn[] = [], by = new Map<string, number>(), ids = new Set<string>();
  const of = (id: string, e: Entry): number => { let i = by.get(id); if (i === undefined) { i = turns.length; by.set(id, i); turns.push({ id, n: e.n, at: e.at, done: [], looked: [], undone: false, stopped: false }); } return i; };
  return {
    turns,
    add(e: Entry): number | undefined {
      if (e.type === "seen") return undefined;
      if (e.type === "said") { if (ids.has(e.id)) return undefined; ids.add(e.id); const i = of(e.by === "person" ? e.id : e.set ?? e.id, e), t = turns[i]!; turns[i] = e.by === "person" ? { ...t, ask: e } : { ...t, done: [...t.done, e] }; return i; }
      if (e.type === "changed") { if (ids.has(e.id)) return undefined; ids.add(e.id); }
      const i = of(e.set ?? `s_${e.n}`, e), t = turns[i]!;
      turns[i] = e.type === "changed" || e.type === "went" ? { ...t, done: [...t.done, e] }
        : e.type === "looked" ? { ...t, looked: [...t.looked, e.says] }
        : e.type === "undone" ? { ...t, undone: true }
        : e.type === "stop" ? { ...t, stopped: true }
        : e.type === "ended" ? { ...t, ended: e, stopped: t.stopped || e.how === "stopped", ...(e.cost ? { cost: e.cost } : {}) }
        : e.type === "passed" ? { ...t, passed: e } : { ...t, secret: e };
      return i;
    },
  };
}
export function turnsOf(list: readonly Entry[]): Turn[] { const t = turner(); for (const e of list) t.add(e); return t.turns; }

export function inTerminal(turns: readonly Turn[]): string {
  return turns.map((t) => [
    t.ask ? `You: ${t.ask.text}` : t.secret ? "You: (a secret, not kept)" : "",
    ...t.done.map((d) => (d.type === "said" ? d.text : d.type === "went" ? `  opened ${d.to}` : d.rows.map((r) => `  ${r.says}: ${r.was !== undefined ? `${r.was} -> ` : ""}${r.now ?? ""}`).join("\n"))),
    t.undone ? "  (taken back)" : t.stopped ? "  (stopped)" : t.ended?.how === "failed" ? `  (${t.ended.says ?? "it failed"})` : !t.ended && t.ask ? "  (waiting)" : "",
  ].filter(Boolean).join("\n")).join("\n\n");
}
