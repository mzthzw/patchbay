// Every command there is, without loading what any of them does. src/cli/index.json holds their names and words, written from
// each src/<part>/commands.ts by `npm run commands`; a part's own file is loaded when one of its commands runs. A part whose file
// has changed since is loaded at once instead, so a new command works before the index is written again; a test says when it is old.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Command } from "./types.ts";

type Said = Omit<Command, "run">;
export type Index = Record<string, { of: string; commands: Said[] }>;
export const INDEX_AT = join(import.meta.dirname, "index.json");
const SRC = join(import.meta.dirname, ".."), at = (part: string) => join(SRC, part, "commands.ts");
const load = async (part: string) => ((await import(pathToFileURL(at(part)).href)) as { commands: Command[] }).commands;
const sum = (part: string) => createHash("sha1").update(readFileSync(at(part), "utf8").replaceAll("\r\n", "\n")).digest("hex").slice(0, 12);
/** Ours first, so that where two have one name ours is taken. */
const parts = () => ["cli", ...readdirSync(SRC).sort().filter((d) => d !== "cli" && existsSync(at(d)))];

let all: Promise<Command[]> | undefined;
/** Ours, and those every part keeps in src/<part>/commands.ts. */
export function commandsOf(): Promise<Command[]> {
  return (all ??= (async () => {
    let index: Index = {}; try { index = JSON.parse(readFileSync(INDEX_AT, "utf8")) as Index; } catch { /* Then each part is loaded. */ }
    const out = new Map<string, Command>();
    for (const part of parts()) {
      const known = index[part], some = known?.of === sum(part) ? known.commands.map((c): Command => ({ ...c, run: async (given, here) => (await load(part)).find((x) => x.name === c.name)!.run(given, here) })) : await load(part);
      for (const c of some) if (part === "cli" || !out.has(c.name)) out.set(c.name, c);
    }
    return [...out.values()];
  })());
}

/** The index as it would be written now. */
export async function indexNow(): Promise<Index> { return JSON.parse(JSON.stringify(Object.fromEntries(await Promise.all(parts().map(async (p) => [p, { of: sum(p), commands: await load(p) }] as const))))) as Index; }
export const written = (i: Index): string => `{\n${Object.entries(i).map(([p, { of, commands }]) => `${JSON.stringify(p)}: { "of": "${of}", "commands": [\n${commands.map((c) => `  ${JSON.stringify(c)}`).join(",\n")}\n] }`).join(",\n")}\n}\n`;
