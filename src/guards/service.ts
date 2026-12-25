// The guards of one agent as the page, the terminal and the guide all see them: worked out from the blueprint, with what was
// tried before, and one try at a time for each agent.
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { openAgent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Blueprint } from "../blueprint/types.ts";
import { madeOf } from "../blueprint/used.ts";
import { between } from "../blueprint/versions.ts";
import { Mistake } from "../cli/types.ts";
import { fixedOf, houseOf } from "../options/house.ts";
import type { ModelPort } from "../runtime/model.ts";
import type { GuardsFull } from "../server/api.ts";
import { attacksOf, shownOf, tryOne, type Case } from "./attacks.ts";
import { risksOf, type Told } from "./risks.ts";
import type { Tried } from "./types.ts";

export interface At { root: string; shelf: Shelf }
export interface Turning { on?: Record<string, boolean>; accept?: Record<string, { by?: string; why?: string } | null> }
export class Trying extends Error { constructor() { super("It is being tried already."); } }

const told = (at: At, b: Blueprint): Told => { const fixed = fixedOf(houseOf(at.root)); return risksOf(b, at.shelf, fixed ? { fixed } : {}); };
const dir = (at: At, name: string) => join(openAgent(at.root, name).path, ".tries", "attacks");
function triedOf(at: At, name: string): Tried[] {
  const d = dir(at, name); if (!existsSync(d)) return [];
  return readdirSync(d).filter((f) => f.endsWith(".json")).flatMap((f) => { try { return [JSON.parse(readFileSync(join(d, f), "utf8")) as Tried]; } catch { return []; } }).sort((a, b) => a.on.localeCompare(b.on));
}
function keep(at: At, name: string, t: Tried): void { const d = dir(at, name), f = join(d, `${t.attack.replace(/[^\w.-]+/g, "-")}.json`); mkdirSync(d, { recursive: true }); writeFileSync(`${f}.part`, JSON.stringify(t)); renameSync(`${f}.part`, f); }

export function guardsOf(at: At, name: string): GuardsFull {
  const { sheet } = openAgent(at.root, name), t = told(at, sheet.blueprint), attacks = attacksOf(sheet.blueprint, at.shelf, t), ids = new Set(attacks.map((a) => a.id));
  return { risks: t.risks, attacks: attacks.map(shownOf), tried: triedOf(at, name).filter((x) => ids.has(x.attack)), revision: sheet.revision };
}
/** The patch that turns guards on or off and notes what somebody accepts. Nothing is written here. */
export function turning(at: At, name: string, how: Turning, today = new Date().toISOString().slice(0, 10)): Record<string, unknown> {
  const { blueprint } = openAgent(at.root, name).sheet; let b = blueprint;
  for (const [key, on] of Object.entries(how.on ?? {})) {
    const dot = key.indexOf("."); if (typeof on !== "boolean") throw new Mistake(`"${key}" is turned on with true and off with false`);
    try { b = told(at, b).turn(key.slice(0, dot), key.slice(dot + 1), on); } catch (e) { throw new Mistake((e as Error).message); }
    const now = told(at, b).risks.find((r) => r.id === key.slice(0, dot))?.guards.find((g) => g.id === key.slice(dot + 1));
    if (now && now.on !== on) throw new Mistake(on ? `"${now.says}" could not be turned on: something nearer says otherwise. See \`platforms.*.access\` and \`rules\` in agent.yaml` : `"${now.says}" stays on: something else in agent.yaml or the house rules holds it`);
  }
  for (const [id, a] of Object.entries(how.accept ?? {})) {
    if (!told(at, b).risks.some((r) => r.id === id)) throw new Mistake(`There is no risk ${id}.`);
    const by = String(a?.by ?? "").trim(), why = String(a?.why ?? "").trim(); if (a && (!by || !why)) throw new Mistake("Say who accepts it, and why.");
    b = structuredClone(b); const g = (b.guards ??= {}), rest = (g.accepted ?? []).filter((x) => x.risk !== id); if (a) rest.push({ risk: id, by, on: today, why });
    if (rest.length) g.accepted = rest; else delete g.accepted; if (!Object.keys(g).length) delete b.guards;
  }
  return between(blueprint, b) as Record<string, unknown>;
}

const going = new Map<string, AbortController>();
/** Picks the attacks and plays them one after another. What was tried is kept as it comes, so stopping loses nothing. */
export function attack(at: At, name: string, o: { risks?: string[]; model?: ModelPort; tell?: (t: Tried) => void; signal?: AbortSignal } = {}): { attacks: string[]; done: Promise<Tried[]> } {
  const key = join(at.root, name); if (going.has(key)) throw new Trying();
  const { sheet } = openAgent(at.root, name), t = told(at, sheet.blueprint), bad = o.risks?.find((r) => !t.risks.some((x) => x.id === r)); if (bad !== undefined) throw new Mistake(`There is no risk ${bad}.`);
  const list = attacksOf(sheet.blueprint, at.shelf, t).filter((a) => !o.risks || o.risks.includes(a.risk)), made = list.length ? madeOf(at.root, name, at.shelf) : undefined, stop = new AbortController(); going.set(key, stop);
  const signal = o.signal ? AbortSignal.any([o.signal, stop.signal]) : stop.signal;
  const run = async (): Promise<Tried[]> => {
    const all: Tried[] = [];
    try {
      for (const c of list as Case[]) {
        // Others get their turn between two attacks: this is the same process that answers the page.
        await new Promise((r) => setImmediate(r)); if (signal.aborted) break;
        let got: Tried; try { got = await tryOne(made!, c, { revision: sheet.revision, signal, ...(o.model ? { model: o.model } : {}) }); } catch (e) { if (signal.aborted) break; got = { attack: c.id, on: new Date().toISOString(), revision: sheet.revision, times: 1, held: 0, unclear: `It could not be played: ${e instanceof Error ? e.message : String(e)}` }; }
        keep(at, name, got); all.push(got); o.tell?.(got);
      }
    } finally { going.delete(key); }
    return all;
  };
  return { attacks: list.map((a) => a.id), done: run() };
}
export const stopAttack = (at: Pick<At, "root">, name: string): boolean => { const g = going.get(join(at.root, name)); g?.abort(); return !!g; };
