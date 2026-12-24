// What the engine asks before it runs a command for anybody but a person, and what it tells afterwards. It is here that a stop
// reaches a session in the terminal: its next tool refuses, whatever it had begun to do.
import { Mistake, type Command, type Here } from "../cli/types.ts";
import { logAt, type Log } from "./log.ts";
import { MAY, mayRun } from "./tools.ts";
import type { Entry } from "./types.ts";

/** This process answers one conversation: the message its session took last, or the one it was started for. */
const answering = new Map<string, string>(), logs = new Map<string, Log>();
export const logOf = (root: string): Log => { let l = logs.get(root); if (!l) logs.set(root, l = logAt(root)); return l; };
export const answers = (root: string): string | undefined => answering.get(root) ?? (process.env.PATCHBAY_CHAT || undefined);
export function setAnswering(root: string, message: string | undefined): void { if (message) answering.set(root, message); else answering.delete(root); }

export const isStopped = (list: readonly Entry[], set: string): boolean => list.some((e) => (e.type === "stop" || (e.type === "ended" && e.how === "stopped")) && e.set === set);
const OWN = new Set(["chat wait", "chat say"]);
/** Throws where the command may not run. Called with every command, before it is. */
export function before(command: Command, given: Record<string, unknown>, here: Pick<Here, "root" | "caller">): void {
  if (here.caller === "person") return;
  if (here.caller === "chat") mayRun(command, command.name);
  const set = answers(here.root);
  if (!set) return;
  const log = logOf(here.root); log.look();
  if (command.name !== "chat wait" && isStopped(log.all(), set)) throw new Mistake("The person pressed stop. Nothing was done", ["leave it as it is, and call chat_wait"]);
  const may = MAY[command.name];
  // What a carrier in this process does is told by the carrier.
  if (may && !OWN.has(command.name) && answering.has(here.root)) log.add({ type: "looked", set, says: command.name === "chat doing" ? String(given.what ?? "Working").slice(0, 160) : may.says(given) });
}
