// What the stand-in lists: the catalogue's own platforms where a catalogue stands beside it, and nothing else. Without one, the made-up
// list, so the page can be worked on before anything was fetched.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Category } from "../../src/catalogue/types.ts";
import { LIST } from "./platforms.ts";

export type Known = { id: string; name: string; vendor: string; category: Category; does: string; colour?: string; auth?: { kind: string }[] };
const read = <T>(file: string): T | undefined => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; } };

/** `more`: other lists, laid over the made-up one. Beside a catalogue they are left out. */
export function listed(repo: string, more: Known[] = []): Known[] {
  const kept = read<Known[] | { platforms: Known[] }>(join(repo, "catalogue/platforms.json")), about = new Map((Array.isArray(kept) ? kept : kept?.platforms ?? []).map((p) => [p.id, p]));
  // A platform that is named and has no calls yet is not in the index, and the real server does not list it either.
  const index = read<{ platforms: { id: string }[] }>(join(repo, "catalogue/index.json"))?.platforms;
  if (index?.length && about.size) return index.flatMap(({ id }) => about.get(id) ?? []);
  const all = new Map<string, Known>(LIST.map((p) => [p.id, p as Known])); for (const p of [...about.values(), ...more]) if (p.name && p.category) all.set(p.id, { ...all.get(p.id), ...p }); return [...all.values()];
}
