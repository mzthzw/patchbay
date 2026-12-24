// Plays an agent on practice platforms with a model whose every answer is written in the test.
import type { Blueprint, Test, Turn } from "../../src/blueprint/types.ts";
import { read } from "../../src/blueprint/file.ts";
import { ModelError, scripted, type Answered, type Ask, type ModelPort } from "../../src/runtime/model.ts";
import { practiceWorld, type Made } from "../../src/runtime/trial.ts";
import type { Out } from "../../src/runtime/world.ts";
import { CHASER, shelf } from "./ledger.ts";

export type Answer = Turn | ((ask: Ask) => Partial<Answered> | Error);
/** Says and does what is listed, in order, and keeps what it was asked. */
export function model(...answers: Answer[]): ModelPort & { asks: Ask[] } {
  const asks: Ask[] = [];
  let n = 0;
  return {
    name: "played", asks,
    async turn(ask, say, signal) {
      asks.push(structuredClone({ ...ask, results: {} }));
      const a = answers.shift();
      if (!a) throw new ModelError("the test ran out of answers");
      if (typeof a === "function") { const got = a(ask); if (got instanceof Error) throw got; return { content: [], stop: "end_turn", used: { in: 10, out: 5, cached: 0 }, model: "played", ...got }; }
      const got = await scripted([a]).turn(ask, say, signal);
      for (const c of got.content) if (c.type === "tool_use") (c as { id: string }).id = `t${++n}`;
      return got;
    },
  };
}
export const uses = (...list: [name: string, input: unknown][]) => (): Partial<Answered> => ({ stop: "tool_use", content: list.map(([name, input], i) => ({ type: "tool_use" as const, id: `u${i}${name}`, name, input })) });

/** The fixture's agent, changed by `change`. */
export function made(change: (b: Blueprint) => void = () => {}, more: Partial<Made> = {}): Made {
  const blueprint = structuredClone(read(CHASER).blueprint) as Blueprint;
  change(blueprint);
  return { blueprint, version: "v1", calls: shelf(), ...more };
}
export const LATE = { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-0042", status: "APPROVED", total: 120, amountDue: 120, customerId: "c-1" }, { invoiceId: "i-2", number: "INV-0043", status: "APPROVED", total: 80, amountDue: 80, customerId: "c-2" }], "ledger.Customer": [{ customerId: "c-1", name: "Alder & Finch Ltd", email: "accounts@alderfinch.example" }] };

export async function on(m: Made, port: ModelPort, given: Pick<Test, "given" | "today" | "person" | "people" | "weather"> = {}) {
  const out: Out[] = [], w = await practiceWorld(m, { given: LATE, ...given }, port, { tell: (o) => out.push(o) });
  return {
    ...w, out,
    say: (text: string, person = w.me, talk = "t") => w.agent.say({ talk, text, person }),
    /** Calls the platforms answered, without the reads. */
    sent: (call: string) => w.practice.log().filter((l) => l.call === call),
    parts: (kind: string) => out.filter((o) => o.type === "part" && o.part.kind === kind).map((o) => (o as { part: any }).part),
    results: (ask: Ask) => ask.messages.at(-1)!.content.filter((c) => c.type === "tool_result") as { content: string; is_error?: boolean }[],
  };
}
