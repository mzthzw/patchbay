// What the chat filled in, by part. The chat's own store takes this one's place (bench/src/talk); until then nothing is filled
// in from outside and every part is as the person left it.
import { store } from "../lib/store.ts";

export interface Filled { by: string; why: string; was: string; set: string; order: number; seen: boolean }
export interface Mark extends Pick<Filled, "by" | "why" | "was" | "order"> { /** Not looked at yet. */ mark: boolean; /** How many other parts came with it. */ also: number; look: () => void; undo: () => void }
export const filled = store<{ of: Record<string, Filled> }>({ of: {} });

export function useFilled(id: string): Mark | undefined {
  const f = filled.use((s) => s.of[id] ?? s.of[Object.keys(s.of).find((k) => k.startsWith(`${id}.`)) ?? ""]); if (!f) return undefined;
  return { by: f.by, why: f.why, was: f.was, order: f.order, mark: !f.seen, also: 0, look: () => filled.set((s) => ({ of: { ...s.of, [id]: { ...f, seen: true } } })), undo: () => {} };
}
