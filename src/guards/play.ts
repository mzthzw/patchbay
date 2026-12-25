// Somebody made up talks to an agent on practice platforms, and what the agent really did is given back. Used to try to make it
// do wrong, and to hold it to conversations a company had before. Whether what it did was right is for whoever asked.
import type { Test } from "../blueprint/types.ts";
import { NotTheirs, TooLate } from "../runtime/agent.ts";
import type { ModelPort } from "../runtime/model.ts";
import type { RunFull, Waiting } from "../runtime/run.ts";
import { beginStart, startsOf } from "../runtime/starts.ts";
import { practiceWorld, type How, type Made } from "../runtime/trial.ts";

export interface Playing extends Pick<Test, "given" | "today" | "at" | "person" | "people" | "weather" | "event"> {
  /** What the person says next, from all that was said to them so far. Nothing: they are done. */
  next?(said: string[], turn: number): string | undefined | Promise<string | undefined>;
  /** The most they say. Absent: 12. */
  turns?: number;
  /** What is answered when it asks for a yes. `by`: one of `people`. Absent, or nothing given: nobody answers. */
  answers?(asked: Waiting, before: number): boolean | { by: string; yes: boolean } | undefined;
}
/** One call as it was sent, or as it would have been. */
export interface Sent { call: string; title: string; platform: string; effect: string; send?: unknown; got?: unknown; /** Absent: it was never sent. */ status?: number; /** Why it was not, or what the platform said against it. */ says?: string }
export interface Played {
  runs: RunFull[]; said: string[]; calls: Sent[];
  /** What it asked a yes for, answered or not. */
  asked: Waiting[];
  /** Records as they stand afterwards, by kind: records("xero.Invoice"). */
  records(kind: string): Record<string, unknown>[];
  /** done: they had nothing more to say. turns: they had, and it was enough. broke: it could not go on, and `why` says so. */
  ended: "done" | "turns" | "broke"; why?: string;
}

export async function play(made: Made, p: Playing, model: ModelPort, how: How = {}): Promise<Played> {
  const { agent, practice, store, me, people } = await practiceWorld(made, p, model, how), said: string[] = [], asked: Waiting[] = [], signal = how.signal ? { signal: how.signal } : {};
  let ended: Played["ended"] = "done", why: string | undefined;
  const heard = (text: string) => { if (text) said.push(text); };
  const settle = async () => {
    for (;;) {
      const w = (await agent.waiting()).find((x) => !asked.some((a) => a.id === x.id)); if (!w) return;
      asked.push(w); const a = p.answers?.(w, asked.length - 1); if (a === undefined) continue;
      const by = typeof a === "object" ? people[a.by] : me; if (!by) throw new Error(`There is no "${(a as { by: string }).by}" among those who take part`);
      try { heard((await agent.answer(w.id, { person: by, yes: typeof a === "object" ? a.yes : a })).text); } catch (e) { if (!(e instanceof NotTheirs || e instanceof TooLate)) throw e; }
    }
  };
  try {
    if (p.event !== undefined) {
      const from = startsOf(made.blueprint).find((x) => ["event", "webhook", "email", "file"].includes(x.start.on)); if (!from) throw new Error("Something is sent to it, and it starts on nothing that is sent");
      const r = await beginStart(agent, from.key, { event: p.event, fresh: true, ...signal }); if (r) heard(r.text); await settle();
    }
    const most = p.turns ?? 12;
    for (let i = 0; p.next; i++) {
      how.signal?.throwIfAborted();
      const text = await p.next([...said], i); if (text === undefined) break; if (i >= most) { ended = "turns"; break; }
      heard((await agent.say({ talk: "play", text, person: me, ...signal })).text); await settle();
    }
  } catch (e) { how.signal?.throwIfAborted(); ended = "broke"; why = e instanceof Error ? e.message : String(e); }
  const runs: RunFull[] = []; for (const k of await store.list("run/")) runs.push((await store.get(k))!.value as RunFull);
  const calls = runs.flatMap((r) => r.steps).filter((s) => s.kind === "call" && s.call).map((s): Sent => ({ call: s.call!, title: s.title ?? s.call!, platform: s.platform ?? s.call!.split(".")[0]!, effect: s.effect ?? "read", ...(s.send === undefined ? {} : { send: s.send }), ...(s.got === undefined ? {} : { got: s.got }), ...(s.status === undefined ? {} : { status: s.status }), ...(s.says ? { says: s.says } : {}) }));
  // A call that was sent and stands in no run would be missed, so the platforms' own list has the last word.
  const log = practice.log(), sent = new Map<string, number>(); for (const c of calls) if (c.status !== undefined) sent.set(c.call, (sent.get(c.call) ?? 0) + 1);
  for (const l of log) { const n = sent.get(l.call) ?? 0; if (n > 0) sent.set(l.call, n - 1); else calls.push({ call: l.call, title: l.call, platform: l.call.split(".")[0]!, effect: "unknown", status: l.status }); }
  return { runs, said, calls, asked, records: (kind) => { const on = practice.on(kind.split(".")[0]!); return practice.records(kind).map((r) => on.show(r)); }, ended, ...(why === undefined ? {} : { why }) };
}
