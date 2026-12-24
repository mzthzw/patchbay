// One flow with something of everything, and a program that runs it and is killed at a chosen point.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileStore, openFlows, type Flow, type FlowsKeeper } from "../../src/flows/index.ts";
import type { Store } from "../../src/runtime/ports.ts";
import { ada, call, flow } from "./bed.ts";

export const all: Flow[] = [
  flow({ id: "kid", steps: [{ id: "k", title: "K", do: [call("go", "p.kid.make")] }] }),
  flow({
    id: "f", input: { bill: { type: "text", about: "Bill" } }, one: "input.bill", clocks: { law: { about: "Time to reply", lasts: "20 working days", out: { stop: "too late" } } },
    steps: [
      { id: "begin", title: "Clock", clock: "law", set: "start" },
      { id: "make", title: "Make", do: [call("a", "p.a.make"), call("b", "p.b.make")] },
      { id: "both", title: "Both", need: "all", together: [[{ id: "left", title: "L", do: [call("go", "p.left.make")] }], [{ id: "right", title: "R", do: [call("go", "p.right.make")] }]] },
      { id: "every", title: "Every", each: "input.bill", most: 5, steps: [{ id: "line", title: "Line", do: [call("go", "p.line.make")] }] },
      { id: "nap", title: "Nap", wait: { for: "1 day" } },
      { id: "kids", title: "Kid", run: "kid", ends: true },
      { id: "ok", title: "OK?", ask: "OK?", who: "person" },
      { id: "box", title: "Box", hand: "input.bill", to: "person", say: "Got it?" },
      { id: "last", title: "Last", do: [call("go", "p.last.make")] },
    ],
  }),
  // The same up to a refusal, and then undone.
  flow({ id: "g", steps: [...["a", "b"].map((id) => ({ id, title: id, do: [call("go", `p.${id}.make`)], undo: [call("back", `p.${id}.drop`)] })), { id: "no", title: "No", do: [call("go", "p.no.make")] }] }),
];
export const wanted: Record<string, string[]> = {
  f: ["p.a.make", "p.b.make", "p.kid.make", "p.last.make", "p.left.make", "p.line.make", "p.right.make"],
  g: ["p.a.drop", "p.a.make", "p.b.drop", "p.b.make"],
};
export const T0 = Date.parse("2026-03-02T09:00:00Z");

/** A platform that writes down each thing it does. `point` is called before and after everything outside. */
export function keeperOn(store: Store, sent: (key?: string) => { call: string; key: string }[], make: (one: { call: string; key: string }) => void, now: () => number, point: () => void): FlowsKeeper {
  const s: Store = { async get(k) { point(); return store.get(k); }, async set(k, v, o) { point(); const r = await store.set(k, v, o); point(); return r; }, async delete(k) { point(); await store.delete(k); }, async list(p) { point(); return store.list(p); } };
  return openFlows(all, {
    store: s, now: () => new Date(now()), effect: () => "change",
    do: async ([one], _scope, key) => { const c = (one as { call: string }).call; point(); if (c === "p.no.make") throw Object.assign(new Error("no"), { name: "Refused" }); make({ call: c, key }); point(); return { [one!.id]: { ok: true } }; },
    look: async (_s, _c, key) => { point(); const had = sent().find((x) => x.key === key); return had ? { done: { ok: true } } : { not: true }; },
    think: async () => ({}), ask: async () => ({ who: "Ada" }), tell: () => {},
  });
}
/** Does whatever comes next, from whatever state it finds, until nothing is left to do. */
export async function drive(k: FlowsKeeper, id: string, clock: { at: number }): Promise<string> {
  await k.start(id, id === "f" ? { bill: "B-1" } : {}, { person: ada, start: "message", once: "one" });
  for (let i = 0; i < 40; i++) {
    const [r] = await k.runs({ flow: id });
    if (r && (r.state === "done" || r.state === "stuck" || r.state === "stopped")) return `${r.state}${r.says ? `: ${r.says}` : ""}`;
    if (r?.waits?.on === "person") { await k.answer(r.id, r.at[0]!, { person: ada, yes: true }).catch((e: Error) => { if (!/nobody is asked/.test(e.message)) throw e; }); }
    clock.at += 7 * 36e5; await k.tick(new Date(clock.at));
  }
  return "never ended";
}
if (process.argv[2] === "run") {
  const [, , , folder, id, kill] = process.argv as [string, string, string, string, string, string], log = join(folder, "platform.log"), clock = { at: T0 + (existsSync(join(folder, "tries")) ? readFileSync(join(folder, "tries"), "utf8").length : 0) * 120_000 };
  appendFileSync(join(folder, "tries"), ".");
  const sent = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l) as { call: string; key: string }) : []);
  let n = 0;
  const k = keeperOn(fileStore(join(folder, "kept"), () => clock.at), sent, (o) => appendFileSync(log, `${JSON.stringify(o)}\n`), () => clock.at, () => { if (++n === Number(kill)) process.kill(process.pid, "SIGKILL"); });
  const end = await drive(k, id, clock);
  process.stdout.write(JSON.stringify({ end, points: n }));
}
