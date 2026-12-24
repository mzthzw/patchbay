// A platform of one's own, or more of one that is here: a description somebody pasted or fetched is kept in own/, which git ignores.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tool } from "../cli/commands.ts";
import { Mistake } from "../cli/types.ts";
import type { World } from "./route.ts";

const ending = (text: string) => { const t = text.trimStart(); return t.startsWith("{") || t.startsWith("[") ? "json" : t.startsWith("<") ? (/edmx/i.test(t.slice(0, 2000)) ? "edmx" : "wsdl") : /^\s*(type|schema|extend|interface|scalar|enum|input|directive|""")\b/m.test(t.slice(0, 4000)) && !/^\s*(openapi|swagger):/m.test(t.slice(0, 4000)) ? "graphql" : "yaml"; };

export async function ownPlatform(w: World, id: string, name: string, text: string): Promise<{ platform: string; calls: number }> {
  const known = w.shelf.platform(id), at = join(w.root, "own", id), file = join(at, `description.${ending(text)}`), here = { root: w.root, note: () => {}, signal: w.signal };
  if (!known && !existsSync(join(w.root, "tools/own.ts"))) throw new Mistake(`"${name}" is not one of the platforms here, and new ones cannot be added yet`, [`patchbay find --platforms ${id}`]);
  mkdirSync(at, { recursive: true }); writeFileSync(file, text);
  const r = known ? await tool(here, "compile.ts", ["--only", id]) : await tool(here, "own.ts", ["--id", id, "--name", name, "--file", file]);
  if (r.code) { rmSync(file, { force: true }); throw new Mistake(`It could not be read: ${r.out.trim().split("\n").slice(-2).join(" ").slice(0, 300)}`); }
  w.fresh(); w.books.stale(); w.tell({ type: "catalogue", platforms: [id], state: "ready", done: 1, of: 1 });
  return { platform: id, calls: w.shelf.calls(id).length };
}
