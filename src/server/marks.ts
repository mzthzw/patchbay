// The marks of platforms, front ends and hosts, from catalogue/logos. Read again when the list on disk is a newer one.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Logo } from "./api.ts";

type Kept = Logo & Record<string, unknown>;
export interface Marks { /** The first of the names that has one; otherwise a colour and the name is drawn. */ of(...ids: (string | undefined)[]): Logo; /** By a product's own name: "Outlook". */ named(name: string): Logo | undefined }
export function marksAt(root: string): Marks {
  const at = join(root, "catalogue/logos/logos.json"); let stamp = -1, all: Record<string, Kept> = {};
  const read = () => { const now = existsSync(at) ? statSync(at).mtimeMs : 0; if (now !== stamp) { stamp = now; try { all = now ? (JSON.parse(readFileSync(at, "utf8")) as Record<string, Kept>) : {}; } catch { /* It is being written; the last one will do. */ } } return all; };
  const lean = (m: Kept): Logo => ({ ...(m.file ? { file: m.file } : {}), colour: m.colour ?? "#6b6b6b", ...(m.dark ? { dark: m.dark } : {}), ...(m.tile ? { tile: true } : {}) });
  return {
    of(...ids) { const m = read(); for (const id of ids) if (id && m[id]) return lean(m[id]); return { colour: "#6b6b6b" }; },
    named(name) { const m = read(), id = name.toLowerCase().replace(/[^a-z\d]+/g, "-").replace(/^-|-$/g, ""), hit = m[id] ?? m[id.replace(/^(microsoft|google|amazon)-/, "")]; return hit && lean(hit); },
  };
}
