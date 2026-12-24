// What a part of the page shows of the chat having filled it in: a mark that stays until somebody looks, and the way back.
import { notice } from "../data/state.ts";
import { look, nameNow, talk, undo } from "./store.ts";

/** `was` is what stood there. `also`: how many other parts came with the same message, and go back with it. */
export interface Mark { mark: true; by: string; why: string; was: string; order: number; also: number; look: () => void; undo: () => void }
/** For a part, or anything inside it: "rules" is marked where "rules.ask.send" is. */
export function useFilled(id: string): Mark | undefined {
  const f = talk.use((s) => s.filled[id] ?? s.filled[Object.keys(s.filled).find((k) => k.startsWith(`${id}.`)) ?? ""]), also = talk.use((s) => f ? Object.values(s.filled).filter((x) => x.set === f.set).length - 1 : 0); if (!f) return undefined;
  return { mark: true, by: f.by === "guide" ? "the guide" : nameNow(), why: f.why ?? "", was: f.was ?? "", order: f.order, also, look: () => look(f.id), undo: () => void takeBack(f.set) };
}
/** Everything done for a message, back as it was; where it cannot be, it is said. */
export async function takeBack(set: string) { const bad = await undo(set); if (bad) notice(bad, { bad: true }); }
