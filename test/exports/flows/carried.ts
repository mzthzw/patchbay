// The flow engine as it is carried into other places, behind the same face as the engine itself: one turn at a time, all it
// knows put away as text between two turns. The engine's own tests are run against it by carried.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Flow, FlowsKeeper, FlowUses } from "../../../src/flows/index.ts";
import { openFlows as real } from "../../../src/flows/runner.ts";
import { bundle } from "../../../src/exports/bundle.ts";
export * from "../../../src/flows/index.ts";

const ROOT = join(import.meta.dirname, "../../..");
export const source = `${bundle("flowEngine", ["flows/runner.ts", "flows/kept.ts", "flows/uses.ts", "runtime/values.ts"], { still: true })}\n${readFileSync(join(ROOT, "src/exports/code/flows.js"), "utf8")}\n${readFileSync(join(ROOT, "src/exports/code/steps.js"), "utf8")}`;
export const it = new Function(`${source}\nreturn { flowEngine, flowTurn, flowBegins, flowGoesOn, flowHad, flowHow, flowStep, flowFirst };`)() as any;
export let turns = 0;

type Given = FlowUses; let seeds = 0;
/** Whoever works on the same store waits for the one before, as rows in one table do. */
const lines = new WeakMap<object, { last: Promise<unknown>; busy: number }>();
export function openFlows(flows: Flow[], uses: Given): FlowsKeeper {
  const { store } = uses, inner = real(flows, uses), seed = `s${++seeds}`, line = lines.get(store) ?? { last: Promise.resolve(), busy: 0 }; let round = 0; lines.set(store, line);
  /** One piece of work, from where the store is to where all stands still. Nothing but text goes from one turn to the next. */
  const work = (todo: any[]): Promise<any> => { const p = line.last.then(async () => { line.busy++; try { return await now(todo); } finally { line.busy--; } }); line.last = p.catch(() => {}); return p; };
  async function now(todo: any[]): Promise<any> {
    const kept: any = { n: 0, all: {} }, before = new Map<string, string>();
    for (const k of await store.list("")) { const v = await store.get(k); if (v) { kept.all[k] = { text: JSON.stringify(v.value), version: v.version }; before.set(k, kept.all[k].text); kept.n = Math.max(kept.n, Number(v.version) || 0); } }
    let state: any = { ...it.flowGoesOn(it.flowBegins(seed, uses.now().getTime(), []), uses.now().getTime(), todo), kept, round: round++ };
    const ask = async (outside: any, name: string, what: any) => { const r = await outside(name, what); if (r.error) { const K = it.flowEngine[r.error.name] ?? Error; throw r.error.ask ? new K(r.error.ask) : new K(r.error.says); } return r.got; };
    const how = {
      setting: uses.setting, effect: uses.effect,
      do: (step: any, scope: any, key: string, outside: any) => ask(outside, key, { kind: "do", args: [[step], scope, key] }),
      ...(uses.look ? { look: (step: any, scope: any, key: string, outside: any) => ask(outside, `look ${key}`, { kind: "look", args: [step, scope, key] }) } : {}),
      think: (a: any, outside: any) => ask(outside, a.key, { kind: "think", args: [a] }),
      ask: (a: any, outside: any) => ask(outside, `ask ${a.key}`, { kind: "ask", args: [a] }),
      hear: (n: any, outside: any) => ask(outside, `hear ${n.key}`, { kind: "hear", args: [n] }),
    };
    for (;;) {
      turns++;
      const next = await it.flowTurn(it.flowEngine, flows, how, JSON.parse(JSON.stringify(state)));
      if (next.still) {
        const all = next.state.kept.all;
        for (const k of before.keys()) if (!all[k]) await store.delete(k);
        for (const [k, v] of Object.entries<any>(all)) if (before.get(k) !== v.text) await store.set(k, JSON.parse(v.text));
        for (const r of next.runs) uses.tell(r);
        const no = next.said.find((s: any) => s.refused); if (no) throw new Error(no.refused);
        return next;
      }
      let got: any; const { name, what } = next.ask;
      try { got = { got: await (uses as any)[what.kind]?.(...what.args) }; } catch (e: any) { got = { error: { name: e.name, says: e.message, ...(e.ask ? { ask: e.ask } : {}) } }; }
      state = JSON.parse(JSON.stringify(it.flowHad(next.state, name, got, uses.now().getTime())));
    }
  }
  const run = async (id: string) => (await inner.get(id))!;
  return {
    ...inner,
    start: async (flow, input, by) => { const { said } = await work([{ do: "start", flow, input, by }]); for (let last; last !== line.last;) await (last = line.last); return run(said[0].run); },
    answer: async (id, step, a) => { await work([{ do: "answer", run: id, step, ...a }]); return run(id); },
    event: async (platform, event, body) => { const on = line.busy > 0, p = work([{ do: "event", platform, event, body }]); /* One that comes while it is at work is a note for its next turn. */ if (!on) await p; },
    date: async (id, name, to, person) => { await work([{ do: "date", run: id, name, to, person }]); return run(id); },
    stop: async (id, why) => { await work([{ do: "stop", run: id, why }]); return run(id); },
    tick: async () => { await work([]); },
  };
}
