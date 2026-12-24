// The chat, with everybody who may answer in it: a session in the terminal, a coding agent started here, a model, or the guide.
import { execFile } from "node:child_process";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { runCommand, Shop } from "../cli/engine.ts";
import type { Caller, Here } from "../cli/types.ts";
import { fetched } from "../guide/local.ts";
import { joined, queueCodex } from "../talk/carriers/joined.ts";
import { model } from "../talk/carriers/model.ts";
import { none } from "../talk/carriers/none.ts";
import { started, type Vendor } from "../talk/carriers/started.ts";
import { byGuide } from "../talk/guide.ts";
import { logAt } from "../talk/log.ts";
import { sessionsAt } from "../talk/sessions.ts";
import { Talk } from "../talk/talk.ts";
import { talkRoutes } from "../talk/routes.ts";
import { toolsFor, use } from "../talk/tools.ts";
import type { Carrier } from "../talk/types.ts";
import { workersHere } from "./parts.ts";

const asks = (file: string, args: string[]) => new Promise<boolean>((done) => { execFile(file, args, { timeout: 10_000 }, (e) => done(!e)); });
export async function talkFor(shop: Shop, here: (caller: Caller, signal: AbortSignal) => Promise<Here>, run: typeof runCommand): Promise<{ routes: (q: IncomingMessage, r: ServerResponse) => boolean; close(): Promise<void> }> {
  const { root } = shop, log = logAt(root), sessions = sessionsAt(root), tools = () => toolsFor(shop.commands), left = () => talk.left();
  const begun = (vendor: Vendor) => started({
    root, vendor, left, tools: () => tools().map((t) => t.name), server: { command: process.execPath, args: [join(root, "patchbay"), "mcp"] },
    key: () => shop.models.keyFor(vendor === "claude" ? "anthropic" : "openai"), signedIn: () => asks("codex", ["login", "status"]),
    installed: async () => (await workersHere()).some((w) => w.id === vendor), isOpen: (thread) => sessions.all().some((s) => (s as { thread?: string }).thread === thread),
  });
  const claude = begun("claude"), codex = begun("codex");
  // One place on the list for either: Claude Code where it can, else Codex, and what is said is of the one that is here.
  let who = claude;
  const either: Carrier = {
    kind: "started",
    async open() { const a = await claude.open(); if (a.ready) { who = claude; return a; } const b = await codex.open(); if (b.ready) { who = codex; return b; } return (await workersHere()).some((w) => w.id === "codex") && !(await workersHere()).some((w) => w.id === "claude") ? b : a; },
    send: (m, hear, signal) => who.send(m, hear, signal),
    async close() { await claude.close?.(); await codex.close?.(); },
  };
  const guide = byGuide({ root, shelf: () => shop.shelf, undo: () => talk.undoLast(), run: async (command, signal) => { if (!(await fetched({ root, signal })(command, () => {}))) throw new Error("It could not be fetched"); } });
  const talk: Talk = new Talk({
    root, log, sessions, resume: () => who.resume(),
    carriers: {
      joined: joined({ log, sessions, root, queue: queueCodex(root) }), started: either,
      model: model({ port: () => shop.models.portFor("claude-opus-5-6"), model: { id: "claude-opus-5-6", effort: "medium" }, tools, left, key: "patchbay-chat", use: async (name, input, signal, message) => { void message; return use(name, input, { commands: shop.commands, run, here: await here("chat", signal) }); } }),
      none: none(guide),
    },
  });
  return { routes: talkRoutes(talk), close: async () => { await talk.close(); } };
}
