// Writes an agent out and keeps what was written: the files in out/<agent>/<output>, and what stood there before beside the
// agent's tries, so that a person can see what changed. Used by the page and the command alike.
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { openAgent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { Mistake } from "../cli/types.ts";
import { wroteOut } from "../server/written.ts";
import type { Carry, Exporter, Written } from "./types.ts";
import { wholeOf } from "./whole.ts";

export type Before = Pick<Written, "files" | "carries"> & { at: string; revision: string };
/** `options`: what it was written with, where somebody chose. */
export type Kept = Written & { at: string; revision: string; path: string; options?: Record<string, unknown>; before?: Before };

const noteOf = (root: string, agent: string, out: string) => join(openAgent(root, agent).path, ".tries", "outs", `${out}.json`);
export function keptOf(root: string, agent: string, out: string): Kept | undefined {
  const at = noteOf(root, agent, out);
  try { return existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as Kept) : undefined; } catch { return undefined; }
}

/** Only the settings the output has, and only values they take. */
export function chosen(e: Exporter, given: unknown): Record<string, unknown> {
  if (given === undefined || given === null) return {};
  if (typeof given !== "object" || Array.isArray(given)) throw new Mistake("Give the settings by their names.");
  for (const [k, v] of Object.entries(given)) {
    const o = e.options?.find((x) => x.id === k); if (!o) throw new Mistake(`${e.out.name} has no setting "${k}".`);
    if (o.value.is === "choice" && !o.value.of.some((c) => c.id === v)) throw new Mistake(`${o.label} is one of: ${o.value.of.map((c) => c.id).join(", ")}.`);
  }
  return given as Record<string, unknown>;
}

/** Every path an output names stays inside its folder. */
function inside(folder: string, path: string): string {
  const at = resolve(folder, path);
  if (!at.startsWith(`${resolve(folder)}/`)) throw new Error(`"${path}" is outside the folder it is written to`);
  return at;
}
function put(folder: string, files: Written["files"]): void {
  for (const f of files) { const at = inside(folder, f.path); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, f.text); }
}

export async function writeOut(root: string, agent: string, shelf: Shelf, to: Exporter, options: Record<string, unknown> = {}): Promise<Kept> {
  const whole = wholeOf(root, agent, shelf), written = await to.write(whole, options), had = keptOf(root, agent, to.out.id);
  const path = `out/${agent}/${to.out.id}`, folder = join(root, path), now = new Set(written.files.map((f) => f.path));
  // What it wrote last time and does not write now goes. Anything else in the folder was put there by a person and stays.
  for (const f of had?.files ?? []) if (!now.has(f.path)) rmSync(inside(folder, f.path), { force: true });
  put(folder, written.files);
  const kept: Kept = { ...written, at: new Date().toISOString(), revision: whole.revision, path, ...(Object.keys(options).length ? { options } : {}), ...(had ? { before: { at: had.at, revision: had.revision, files: had.files, carries: had.carries as Carry[] } } : {}) };
  const note = noteOf(root, agent, to.out.id); mkdirSync(dirname(note), { recursive: true });
  writeFileSync(`${note}.part`, JSON.stringify(kept)); renameSync(`${note}.part`, note);
  wroteOut(root, agent, { to: to.out.id, path, revision: whole.revision });
  return kept;
}

/** The whole path of a folder a person named, or nothing where it is not one. */
export function folderNamed(to: unknown): string | undefined {
  if (typeof to !== "string" || to.includes("\0")) return undefined;
  const s = to.trim(), at = s === "~" || s.startsWith("~/") ? join(homedir(), s.slice(1)) : s;
  return isAbsolute(at) ? resolve(at) : undefined;
}
/** Copies what was written into a folder of the person's own. Files that would be replaced come back, and then nothing is written. */
export function saveTo(folder: string, files: Written["files"], over = false): { clash: string[] } {
  const there = (at: string) => { try { return lstatSync(at); } catch { return undefined; } };
  const clash = files.filter((f) => { const at = inside(folder, f.path), s = there(at); return s && !(s.isFile() && readFileSync(at, "utf8") === f.text); }).map((f) => f.path);
  if (clash.length && !over) return { clash };
  put(folder, files);
  return { clash: [] };
}
