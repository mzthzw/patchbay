// A stand-in clock, platform and people, for trying flows in a moment.
import type { Step } from "../../src/blueprint/types.ts";
import { memoryStore, NeedsYes, openFlows, Refused, Unsure, type Flow, type FlowsKeeper, type FlowUses } from "../../src/flows/index.ts";
import type { Person, Store } from "../../src/runtime/ports.ts";
import { fill } from "../../src/runtime/values.ts";

export const ada: Person = { id: "ada", name: "Ada Brook", email: "ada@northwick.example", groups: ["finance"] };
export const ben: Person = { id: "ben", name: "Ben Carrow", email: "ben@northwick.example", groups: ["finance", "directors"] };
export const cat: Person = { id: "cat", name: "Cat Dunmore", email: "cat@northwick.example", groups: ["people"] };

export interface Sent { call: string; with: Record<string, unknown>; key: string; at: string }
export type Reply = (given: Record<string, unknown>, sent: Sent, n: number) => unknown;
export class Bed {
  at: number; store: Store; sent: Sent[] = []; asked: { step: string; say: string; again: number; who: unknown; key: string }[] = []; heard: { say: string; who: unknown; key: string }[] = []; told: string[] = [];
  replies: Record<string, Reply> = {}; thoughts: (say: string) => Record<string, unknown> = () => ({}); flows: Flow[]; keeper: FlowsKeeper; canLook = true; more: Partial<FlowUses> = {};
  constructor(flows: Flow | Flow[], at = "2026-03-02T09:00:00Z", store?: Store) { this.flows = [flows].flat(); this.at = Date.parse(at); this.store = store ?? memoryStore(() => this.at); this.keeper = this.open(); }
  /** Another worker on the same store. */
  open(store = this.store, flows = this.flows): FlowsKeeper {
    return openFlows(flows, {
      store, now: () => new Date(this.at), effect: (s: Step) => ("call" in s && /\.(get|list|find)$/.test(s.call) ? "read" : "change"),
      do: async ([s], scope, key) => {
        const step = s as Extract<Step, { call: string }>, given = fill(step.with ?? {}, scope) as Record<string, unknown>;
        const read = /\.(get|list|find)$/.test(step.call);
        // The platform knows a key it has had before.
        const one: Sent = { call: step.call, with: given, key, at: new Date(this.at).toISOString() };
        const got = await this.replies[step.call]?.(given, one, this.sent.filter((x) => x.call === step.call).length);
        if (got instanceof Error && !(got instanceof Unsure)) throw got;
        if (!read) this.sent.push(one);
        if (got instanceof Unsure) throw got;
        return { [step.id]: got ?? { ok: true } };
      },
      look: async (_s, _scope, key) => { if (!this.canLook) return undefined; const one = this.sent.find((x) => x.key === key); return one ? { done: { ok: true, found: true } } : { not: true }; },
      think: async (a) => this.thoughts(a.say),
      ask: async (a) => { this.asked.push({ step: a.step, say: a.say, again: a.again, who: a.who, key: a.key }); return { who: typeof a.who === "object" && "group" in a.who ? a.who.group : "whoever asked" }; },
      hear: async (n) => { this.heard.push({ say: n.say, who: n.who, key: n.key }); },
      tell: (r) => { this.told.push(r.state); }, ...this.more,
    });
  }
  /** Moves the clock on, waking what falls due on the way. */
  async to(when: string): Promise<void> {
    const end = Date.parse(when);
    for (let i = 0; i < 2000; i++) {
      const due = (await this.store.list("flow/due/")).map((k) => Date.parse(k.split("/")[2]!)).filter((t) => t <= end).sort((a, b) => a - b)[0];
      if (due === undefined) break;
      this.at = Math.max(this.at, due);
      const before = (await this.store.list("flow/due/")).join();
      await this.keeper.tick(new Date(this.at));
      if ((await this.store.list("flow/due/")).join() === before) break;
    }
    this.at = Math.max(this.at, end);
    await this.keeper.tick(new Date(this.at));
  }
  calls(): string[] { return this.sent.map((s) => s.call); }
}
export const flow = (f: Partial<Flow> & Pick<Flow, "steps">): Flow => ({ id: "f", title: "Try", about: "For a test.", starts: [{ on: "message" }], input: {}, stuck: { group: "finance" }, ...f });
export const call = (id: string, to: string, given: Record<string, unknown> = {}): Step => ({ id, call: to, with: given });
export { NeedsYes, Refused, Unsure };
