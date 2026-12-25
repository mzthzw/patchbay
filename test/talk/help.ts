// What the chat's tests share: a repo of its own with one invented agent, and somebody made up who answers.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeAgent, openAgent, patchAgent } from "../../src/blueprint/agents.ts";
import { read } from "../../src/blueprint/file.ts";
import type { By } from "../../src/blueprint/versions.ts";
import type { Command, Here } from "../../src/cli/types.ts";
import { CHASER } from "../help/ledger.ts";
import type { Carrier, Ended, Heard, Kind, Message } from "../../src/talk/types.ts";

export const roots: string[] = [];
export function repo(): string { const root = mkdtempSync(join(tmpdir(), "patchbay-talk-")); roots.push(root); return root; }
export const clear = () => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); };
export function withAgent(root = repo()): string {
  makeAgent(root, "invoice-chaser", read(CHASER).blueprint);
  return root;
}
export const blueprint = (root: string) => openAgent(root, "invoice-chaser").sheet.blueprint as any;
export const revision = (root: string) => openAgent(root, "invoice-chaser").sheet.revision;
export const change = (root: string, patch: unknown, by: By = "chat", why?: string) => patchAgent(root, "invoice-chaser", patch, undefined, { by, ...(why ? { why } : {}) });
export const here = (root: string, more: Partial<Here> = {}): Here => ({ root, catalogue: {} as never, call: async () => ({}), note() {}, tell() {}, signal: new AbortController().signal, caller: "coding agent", ...more });
export const command = (name: string, more: Partial<Command> = {}): Command => ({ name, about: name, args: [], does: "read", run: async () => ({ text: name, data: null }), ...more });

/** Plays what it is given, one thing after another, in its own time. */
export type Played = Heard | (() => void | Promise<void>);
export function played(kind: Kind, say: (m: Message) => Played[], end: Partial<Ended> = {}, pace = 0): Carrier & { got: Message[] } {
  const got: Message[] = [];
  return {
    kind, got, open: async () => ({ kind, name: `made up (${kind})`, ready: true }), close: async () => {},
    async send(m, hear, signal) {
      got.push(m);
      for (const p of say(m)) { if (signal.aborted) return { how: "stopped" }; if (typeof p === "function") await p(); else hear(p); if (pace) await new Promise((r) => setTimeout(r, pace)); else await Promise.resolve(); }
      return { how: signal.aborted ? "stopped" : "done", ...end };
    },
  };
}
/** Waits for something to be so, looking each time the event loop comes round. The end is only for what never comes: a slow machine is not a fault. */
export async function until(so: () => unknown, ms = 120_000): Promise<void> { const end = Date.now() + ms; while (!so()) { if (Date.now() > end) throw new Error(`not so after ${ms} ms: ${so}`); await new Promise((r) => setTimeout(r, 4)); } }
