// Straight to a model, with a key of the person's own: our tools in a loop until it has nothing left to do. Which vendor it is
// stays behind the engine's ModelPort. What it was sent is only ever added to, since a model's thinking holds only for the
// very conversation it was thought in.
import { ModelError, type Block, type Message as Turn, type ModelPort } from "../../runtime/model.ts";
import { plus, costOf } from "../price.ts";
import type { Tool } from "../tools.ts";
import type { Carrier, Cost, Ended, Heard, Message } from "../types.ts";
import { given, HOW } from "../words.ts";

export interface ModelOptions {
  /** The port, or nothing where there is no key. Asked again each time: a key may have come or gone. */
  port(): Promise<ModelPort | undefined>;
  model: { id: string; effort?: "low" | "medium" | "high" | "xhigh" | "max" };
  tools(): Tool[];
  use(name: string, input: unknown, signal: AbortSignal, message: string): Promise<{ text: string; ok: boolean; says: string }>;
  /** Dollars left today. */
  left(): number;
  /** The conversation, for the vendor's cache. */
  key: string;
  /** Turns for one message, before it is asked to finish. */
  most?: number;
}
export function model(o: ModelOptions): Carrier {
  let turns: Turn[] = [];
  return {
    kind: "model",
    async open() { const port = await o.port().catch(() => undefined); return port ? { kind: "model", name: o.model.id, ready: true } : { kind: "model", name: o.model.id, ready: false, says: "There is no key for it on this machine", fix: "/settings/models" }; },
    async send(m: Message, hear: (h: Heard) => void, signal): Promise<Ended> {
      const port = await o.port().catch(() => undefined);
      if (!port) return { how: "failed", says: `There is no key for ${o.model.id} on this machine.`, fix: "/settings/models" };
      let cost: Cost | undefined, said = "";
      const kept = turns.length;
      const end = (how: Ended["how"], says?: string, fix?: string): Ended => ({ how, ...(says ? { says } : {}), ...(fix ? { fix } : {}), ...(cost ? { cost } : {}) });
      turns.push({ role: "user", content: [{ type: "text", text: given(m, { fresh: !kept }) }] });
      try {
        for (let n = 0; n < (o.most ?? 40); n++) {
          if ((cost?.usd ?? 0) >= o.left()) { close(turns); if (said) hear({ type: "said", text: said }); return end("limit"); }
          let words = "";
          const a = await port.turn({ system: HOW, tools: o.tools().map(({ name, description, input_schema }) => ({ name, description, input_schema })), messages: turns, model: { id: o.model.id, effort: o.model.effort ?? "medium" } as never, key: o.key }, (t) => { if (signal.aborted) return; words += t; hear({ type: "text", text: t }); }, signal);
          cost = plus(cost, costOf(a.model, a.used));
          const text = a.content.filter((b): b is Extract<Block, { type: "text" }> => b.type === "text").map((b) => b.text).join("").trim() || words.trim();
          if (a.stop === "refusal") { turns = turns.slice(0, kept); return end("failed", a.why ? `It would not answer: ${a.why}` : "It would not answer that."); }
          turns.push({ role: "assistant", content: a.content });
          if (a.stop === "pause_turn") continue;
          const uses = a.stop === "tool_use" ? a.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use") : [];
          if (!uses.length) {
            if (a.stop === "max_tokens" && !text) return end("failed", "The answer was too long to finish.");
            if (text) hear({ type: "said", text, ...(/\?\s*$/.test(text) ? { asks: true } : {}) });
            return end("done");
          }
          // What it says on the way is a line of its own only when it says something. Changes go one after the other.
          if (text) { said = text; hear({ type: "doing", says: text.split("\n")[0]!.slice(0, 120) }); }
          const results: Block[] = [];
          for (const u of uses) {
            if (signal.aborted) { results.push({ type: "tool_result", tool_use_id: u.id, content: "The person pressed stop. This was not run.", is_error: true }); continue; }
            const r = await o.use(u.name, u.input, signal, m.id);
            if (r.says) hear({ type: "looked", says: r.says });
            results.push({ type: "tool_result", tool_use_id: u.id, content: r.text, ...(r.ok ? {} : { is_error: true }) });
          }
          turns.push({ role: "user", content: results });
          if (signal.aborted) return end("stopped");
        }
        return end("failed", "It went on for a long time without an answer, so it was stopped. What it changed is above.");
      } catch (e) {
        close(turns);
        if (signal.aborted) return end("stopped");
        if (e instanceof ModelError) return end("failed", e.message, e.next);
        return end("failed", "The model could not be reached.");
      }
    },
    close: async () => { turns = []; },
  };
}
/** Leaves the conversation as one that can be gone on with: every tool that was asked for has an answer. */
function close(turns: Turn[]): void {
  const last = turns.at(-1);
  if (last?.role !== "assistant") return;
  const open = last.content.filter((b): b is Extract<Block, { type: "tool_use" }> => b.type === "tool_use");
  if (open.length) turns.push({ role: "user", content: open.map((u) => ({ type: "tool_result" as const, tool_use_id: u.id, content: "Not run.", is_error: true })) });
}
