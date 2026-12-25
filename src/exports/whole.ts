// An agent of this repo with everything it points at read in, as an exporter is given it. A call that is switched off is left
// out here, so that no output can hold it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { callsOf } from "../knowledge/index.ts";
import { builtIn, INDEX } from "../knowledge/kept.ts";
import { parse } from "yaml";
import { openAgent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { madeOf } from "../blueprint/used.ts";
import type { Operation } from "../catalogue/types.ts";
import type { Base } from "../knowledge/types.ts";
import { may } from "../runtime/access.ts";
import { beside, READS } from "./tool.ts";
import type { Whole } from "./types.ts";

/** Files of code, and the files of the agent's own that they read. */
function withRead(files: string[], read: (file: string) => string | undefined): Record<string, string> {
  const out: Record<string, string> = {}, next = [...files];
  for (let f = next.shift(); f; f = next.shift()) { if (Object.hasOwn(out, f)) continue; const text = read(f); if (text === undefined) continue; out[f] = text; for (const m of text.matchAll(READS)) next.push(beside(f, m[1]!)); }
  return out;
}

/** `anyway`: also one that is not finished, to see what would become of it. */
export function wholeOf(root: string, name: string, shelf: Shelf, o: { anyway?: boolean } = {}, over: string[] = []): Whole & { revision: string } {
  const made = madeOf(root, name, shelf, o), b = made.blueprint, folder = openAgent(root, name).folder, calls: Record<string, Operation> = {};
  const fixed = made.house ? { fixed: made.house } : {};
  for (const id of new Set(b.platforms.map((p) => p.id))) for (const light of made.calls.calls(id)) {
    const op = made.calls.get(light.id);
    // A platform connected twice may be shut on one side only.
    if (op && b.platforms.some((p) => p.id === id && may(b, op, { platform: p.alias ?? p.id, ...fixed }).go !== "no")) calls[op.id] = op;
  }
  const code = new Set([...JSON.stringify([b.tools, b.flows ?? []]).matchAll(/"code":"([^"]+)"/g)].map((m) => m[1]!));
  const of = <T>(give: (id: string) => T | undefined) => Object.fromEntries(b.platforms.flatMap((p) => { const x = give(p.id); return x ? [[p.id, x]] : []; })) as Record<string, T>;
  const bases = (b.knowledge ?? []).map((k) => parse(readFileSync(join(root, "knowledge", k.base, "base.yaml"), "utf8")) as Base), anew: Record<string, Operation> = {};
  for (const id of new Set(bases.flatMap((x) => (x.refresh ? callsOf(x).refresh : [])))) { const op = shelf.get(id); if (op?.effect === "read" && b.platforms.some((p) => (p.alias ?? p.id) === id.split(".")[0] && may(b, op, { platform: p.alias ?? p.id, ...fixed }).go !== "no")) anew[id] = op; }
  return {
    revision: made.version, blueprint: b, books: made.books ?? [], calls, platforms: of((id) => shelf.platform(id)), facts: of((id) => shelf.facts(id)),
    bases, ...(Object.keys(anew).length ? { anew } : {}), ...(bases.length ? { built: (base: string) => { const at = builtIn(join(root, "knowledge", base)); return at && bases.some((x) => x.name === base) ? new Uint8Array(readFileSync(join(at, INDEX))) : undefined; } } : {}),
    // Two agents may each have the other in their team: each is written once.
    team: (b.team?.members ?? []).filter((m) => m.agent !== name && !over.includes(m.agent)).map((m) => wholeOf(root, m.agent, shelf, o, [...over, name])),
    code: withRead([...code], (f) => folder.read(f)),
    ...(b.host ? { host: b.host.id } : {}), ...fixed, ...(made.told ? { told: made.told } : {}),
  };
}
