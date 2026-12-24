// Nobody to ask: the guide answers. It finds, explains, fills in what follows from what is known and asks the next question,
// with no model anywhere, and says in one short line what it could not do.
import type { Carrier, Heard, Message } from "../types.ts";

/** What the guide made of a message, already written where it changed something. */
export interface Answered { says: string; asks?: string; open?: { to: string; part?: string; agent?: string }; looked?: string }
export function none(answer: (m: Message, signal: AbortSignal) => Promise<Answered>): Carrier {
  return {
    kind: "none",
    open: async () => ({ kind: "none", name: "No session", ready: true }),
    async send(m, hear: (h: Heard) => void, signal) {
      try {
        const a = await answer(m, signal);
        if (a.looked) hear({ type: "looked", says: a.looked });
        if (a.open) hear({ type: "went", ...a.open });
        hear({ type: "said", text: [a.says, a.asks].filter(Boolean).join("\n\n"), ...(a.asks ? { asks: true } : {}) });
        return { how: signal.aborted ? "stopped" : "done" };
      } catch (e) { return { how: "failed", says: (e as Error).name === "Mistake" ? (e as Error).message : "That could not be worked out here." }; }
    },
    close: async () => {},
  };
}
