// What an agent keeps between conversations: about a person, the whole team, one matter, and what people have put right. A
// line is kept for as many days as the blueprint says, is shown to whoever it is about, and goes when they ask.
import type { Blueprint, Memory } from "../blueprint/types.ts";
import type { Person, Store } from "./ports.ts";
import { keyOf } from "./steps.ts";
import { update } from "./stores.ts";

export interface Line { id: string; text: string; at: string; until: string; by?: string }
const MOST = 60, LONG = 600;
const spot = (agent: string, about: Memory["about"], whose: string) => `memory/${agent}/${about}/${whose}`;

export function memoryOf(b: Pick<Blueprint, "name" | "memory">, store: Store, now: () => number) {
  const kinds = b.memory ?? [], kind = (about: string) => kinds.find((k) => k.about === about);
  /** Whose lines a kind of memory is about. Nobody's own can be reached for another. */
  const whose = (about: string, person?: Person, of?: string): string | undefined => (about === "person" ? person?.id : about === "case" ? of : "all");
  const lines = async (about: Memory["about"], who: string): Promise<Line[]> => (((await store.get(spot(b.name, about, who)))?.value as Line[] | undefined) ?? []).filter((l) => Date.parse(l.until) > now());
  return {
    kinds,
    lines,
    async about(person?: Person): Promise<Record<string, Line[]>> {
      const out: Record<string, Line[]> = {};
      for (const k of kinds) { const who = k.about === "case" ? undefined : whose(k.about, person); if (who !== undefined) { const l = await lines(k.about, who); if (l.length) out[k.about] = l; } }
      return out;
    },
    async remember(about: string, text: string, person?: Person, of?: string): Promise<string> {
      const k = kind(about), who = whose(about, person, of);
      if (!k) return `Not kept: this agent keeps nothing about "${about}". It keeps ${kinds.map((x) => x.about).join(", ") || "nothing"}.`;
      if (who === undefined) return about === "case" ? "Not kept: say which case, by its id." : "Not kept: there is nobody here it could be about.";
      const line: Line = { id: keyOf(`${about}/${who}/${text}`).slice(0, 8), text: text.slice(0, LONG), at: new Date(now()).toISOString(), until: new Date(now() + k.days * 864e5).toISOString(), ...(person ? { by: person.id } : {}) };
      await update<Line[]>(store, spot(b.name, k.about, who), (was = []) => [...was.filter((l) => l.id !== line.id && Date.parse(l.until) > now()), line].slice(-MOST), k.days * 86400);
      return `Kept for ${k.days} days as ${line.id}.`;
    },
    async forget(id: string, person?: Person, of?: string): Promise<string> {
      let gone = 0;
      for (const k of kinds) { const who = whose(k.about, person, of); if (who !== undefined) await update<Line[]>(store, spot(b.name, k.about, who), (was) => { if (!was) return undefined; const left = was.filter((l) => (id === "all" && k.about === "person" ? false : l.id !== id)); gone += was.length - left.length; return left.length === was.length ? undefined : left; }, k.days * 86400); }
      return gone ? "Forgotten." : "There was nothing kept under that.";
    },
  };
}
export type MemoryKeeper = ReturnType<typeof memoryOf>;
