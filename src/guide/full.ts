// The whole workshop: the files of this repo, and with them practice conversations, tests and what has to be fetched first.
import type { Models } from "../server/models.ts";
import type { Tries } from "../server/tries.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { reads } from "./files.ts";
import { attacks, fetched, local } from "./local.ts";
import type { Heard1, Waits, Workshop } from "./workshop.ts";

export function whole(shop: { root: string; shelf: Shelf; tries: Tries; models?: Pick<Models, "keyFor"> }, signal?: AbortSignal, more: Partial<Pick<Workshop, "connections" | "signIn">> = {}): Workshop {
  const { root, shelf, tries } = shop;
  const wait = async (agent: string, id: string): Promise<Waits[]> => (await tries.waiting(agent, id)).map((w) => ({ id: w.id, says: w.says, who: w.who, writes: w.writes.map((x) => ({ title: x.title, platform: x.platform, send: x.send })), because: [...new Set(w.because.map((b) => b.says))] }));
  return local(root, {
    ...more, shelf, files: reads(root, shelf, shop.models, signal), run: fetched({ root, ...(signal ? { signal } : {}) }), attack: attacks(root, shelf, signal),
    async say(agent, said, hear) {
      const on = (o: Parameters<NonNullable<Parameters<Tries["say"]>[2]>>[0]) => {
        const s = o.type === "run" ? o.step : undefined, h: Heard1 | undefined = o.type === "text" ? { is: "text", text: o.text } : o.type === "break" ? { is: "break" } : s?.kind === "call" && s.state !== "running" ? { is: "call", id: s.id, says: s.title ?? s.call ?? "", platform: s.platform ?? s.call?.split(".")[0] ?? "", state: s.state ?? "done" } : s?.kind === "error" && s.says ? { is: "wrong", says: s.says } : undefined;
        if (h) hear?.(h);
      };
      if (!("approve" in said)) { const r = await tries.say(agent, said, on); return { conversation: r.conversation, waiting: await wait(agent, r.conversation), ...(r.full ? { by: r.full.by } : {}) }; }
      await tries.say(agent, { conversation: said.conversation, approve: said.approve, yes: said.yes }, on);
      return { conversation: said.conversation, waiting: await wait(agent, said.conversation) };
    },
    async test(agent) { return (await tries.test(agent, signal ? { signal } : {})).tested.map((t) => { const bad = t.met.find((m) => !m.ok); return { name: t.test, passed: t.ok, ...(bad ? { says: bad.says } : {}) }; }); },
  });
}
