// Where an agent was written out to: one line for each place, the newest first, kept with its tries and out of git.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openAgent } from "../blueprint/agents.ts";
import type { WrittenOut } from "./api.ts";

type Kept = Omit<WrittenOut, "changed">;
export function writtenOf(root: string, agent: string): Kept[] {
  const at = join(root, "agents", agent, ".tries", "written");
  try { return existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as Kept[]) : []; } catch { return []; }
}
/** Said by whatever wrote it. `revision`: the version it was written from. */
export function wroteOut(root: string, agent: string, w: Omit<Kept, "at">): void {
  const dir = join(openAgent(root, agent).path, ".tries"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "written"), JSON.stringify([{ ...w, at: new Date().toISOString() }, ...writtenOf(root, agent).filter((x) => x.to !== w.to || x.path !== w.path)].slice(0, 20)));
}
