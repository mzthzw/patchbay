// The chat, for a page with no engine behind it: the real conversation over a folder of its own that goes when this stops, with a
// made-up session that plays what a real one would do. What it changes is written there and copied to the stand-in's agents.
//
// GET /api/talk/dev?session=on|off   somebody in the terminal, or nobody (then the real guide answers)
// GET /api/talk/dev?fill=1000        puts that many messages on the list
import type { IncomingMessage, ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { agentsIn, makeAgent, openAgent, patchAgent } from "../../../src/blueprint/agents.ts";
import type { Shelf } from "../../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { between } from "../../../src/blueprint/versions.ts";
import { none } from "../../../src/talk/carriers/none.ts";
import { byGuide } from "../../../src/talk/guide.ts";
import { talkRoutes } from "../../../src/talk/routes.ts";
import { sessionsAt } from "../../../src/talk/sessions.ts";
import { Talk } from "../../../src/talk/talk.ts";
import type { Heard, Message } from "../../../src/talk/types.ts";
import { play } from "./plays.ts";

interface Held { blueprint: Blueprint; revision: number; changed: number }
export function talking(o: { agents: Map<string, Held>; shelf: () => Shelf; changed: (agent: string, revision: string) => void }) {
  const root = mkdtempSync(join(tmpdir(), "patchbay-stand-in-talk-")), had = new Map<string, string>(), sessions = sessionsAt(root);
  process.once("exit", () => rmSync(root, { recursive: true, force: true })); for (const s of ["SIGINT", "SIGTERM"] as const) process.once(s, () => process.exit(0));
  /** What was changed on the page, written in the folder before anybody answers. */
  const down = () => { for (const [name, h] of o.agents) { const now = JSON.stringify(h.blueprint); if (had.get(name) === now) continue; if (!agentsIn(root).includes(name)) makeAgent(root, name, h.blueprint); else patchAgent(root, name, between(openAgent(root, name).sheet.blueprint, h.blueprint), undefined, { by: "page" }); had.set(name, now); } };
  /** What was changed there, back in the stand-in. */
  const up = () => { for (const [name, h] of o.agents) { if (!agentsIn(root).includes(name)) continue; const b = openAgent(root, name).sheet.blueprint, now = JSON.stringify(b); if (now === had.get(name)) continue; const real = JSON.stringify({ ...b, guide: null }) !== JSON.stringify({ ...h.blueprint, guide: null }); h.blueprint = structuredClone(b); had.set(name, now); if (real) { h.revision++; h.changed = Date.now(); o.changed(name, String(h.revision)); } } };
  down();
  let on = true; const beat = () => { if (on) sessions.beat({ id: "made-up", name: "Claude Code", how: "wait", free: true, since: 1 }); }; beat(); setInterval(beat, 5000).unref();
  const talk = new Talk({ root, sessions, every: 1000, carriers: {
    joined: {
      kind: "joined", close: async () => {}, open: async () => (sessions.all().length ? { kind: "joined", name: "Claude Code in the terminal", ready: true } : { kind: "joined", name: "A session in the terminal", ready: false, says: "None has joined" }),
      async send(m: Message, hear: (h: Heard) => void, signal: AbortSignal) { down(); return play(m, hear, signal, { root, agent: m.about.find((a) => a.agent)?.agent ?? m.page?.agent }); },
    },
    none: none(async (m, signal) => { down(); return byGuide({ root, shelf: o.shelf, undo: () => talk.undoLast(m.id) })(m, signal); }),
  } });
  talk.on((t) => { if ("entry" in t && (t.entry.type === "changed" || t.entry.type === "undone")) up(); });
  void talk.look(); const routes = talkRoutes(talk);
  return (q: IncomingMessage, r: ServerResponse): boolean => {
    const url = new URL(q.url ?? "/", "http://here");
    if (url.pathname === "/api/talk/dev") {
      const s = url.searchParams.get("session"), n = Math.min(5000, Number(url.searchParams.get("fill")) || 0); if (s) { on = s !== "off"; if (on) beat(); else sessions.gone("made-up"); }
      for (let i = 0; i < n; i++) { const id = `old_${Date.now()}_${i}`; talk.log.add({ type: "said", id, by: "person", side: i % 3 ? "page" : "terminal", text: `Message ${i + 1}: who approves an invoice over the limit?`, to: "joined" }); talk.log.add({ type: "said", id: `a${id}`, by: "agent", side: "page", set: id, text: i % 4 ? "The person who asked for it, then their manager." : "Two people, in this order:\n\n1. The person who asked for it\n2. Their manager, over **£5,000**\n\nBoth are on [Rules](/a/invoice-chaser/rules)." }); talk.log.add({ type: "ended", set: id, how: "done" }); }
      void talk.look(); r.writeHead(200, { "content-type": "application/json" }); r.end(JSON.stringify({ session: on, entries: talk.log.all().length })); return true;
    }
    if (url.pathname === "/api/talk/undo") down();
    return routes(q, r);
  };
}
