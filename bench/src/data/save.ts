// Saving over somebody else's change. Every save says which copy it was made from. Where the agent has moved on since and
// neither change touches the other, the same change goes again and both are kept. Where both touched one place, a person picks.
import type { Clash } from "../../../src/blueprint/versions.ts";
import type { AgentFull } from "../../../src/server/api.ts";
import { keyOf, merge } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import type { Refused } from "./api.ts";

const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
/** What stands at a place such as "tools.chase.about". */
export const at = (v: unknown, place: string): unknown => !place ? v : place.split(".").reduce<unknown>((x, k) => Array.isArray(x) ? x.find((i) => keyOf(i) === k) : plain(x) ? x[k] : undefined, v);
/** A patch less what it says of one place. A part with nothing left in it goes too. */
export function less(patch: unknown, place: string): unknown {
  if (!place || !plain(patch)) return place ? patch : {}; const [k = "", ...rest] = place.split("."), out = { ...patch }; if (!(k in out)) return out;
  if (!rest.length) delete out[k]; else { out[k] = less(out[k], rest.join(".")); if (plain(out[k]) && !Object.keys(out[k] as object).length) delete out[k]; } return out;
}
const said = (v: unknown): string => v === undefined || v === null || v === "" ? "nothing" : v === true ? "yes" : v === false ? "no" : Array.isArray(v) ? v.every((x) => typeof x !== "object") ? v.join(", ") || "nothing" : `${v.length} in the list` : String(v);
function leaves(v: unknown, way: string[] = [], out = new Map<string, string>()): Map<string, string> {
  const items = Array.isArray(v) && v.length > 0 && v.every((x) => keyOf(x) !== undefined) ? v.map((x) => [keyOf(x)!, x] as const) : plain(v) ? Object.entries(v) : null;
  if (items) for (const [k, x] of items) leaves(x, [...way, k], out); else out.set(way.join(", ").replace(/[_-]+/g, " "), said(v)); return out;
}
/** Where two values part, each side in lines of its own. */
export function apart(mine: unknown, theirs: unknown): [string[], string[]] {
  const a = leaves(mine), b = leaves(theirs), keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)), side = (v: unknown, own: Map<string, string>) => v === undefined || v === null ? ["Taken out"] : keys.filter((k) => k || own.has(k)).map((k) => k ? `${k}: ${own.get(k) ?? "nothing"}` : own.get(k)!);
  return [side(mine, a), side(theirs, b)];
}

/** One place both changed. */
export interface Place { place: string; mine: string[]; theirs: string[] }
export interface Clashing { now: AgentFull; by: string; places: Place[]; /** It is taken or left as one: going back, an answer in the guide. */ whole: boolean; /** The places where what stands is kept, or null to leave everything as it stands. */ done: (theirs: string[] | null) => void }
export const clashing = store<{ at: Clashing | null }>({ at: null });
/** Nothing was sent: what somebody else had put there was kept. */
export class Left extends Error { constructor() { super("Left as it stands"); } }

const stands = new Map<string, string>();
/** The copy of an agent that is on show here. What is changed next is made from it. */
export const shown = <T extends AgentFull>(full: T): T => { stands.set(full.blueprint.name, full.revision); return full; };
let turn: Promise<unknown> = Promise.resolve();
const pick = (what: Omit<Clashing, "done">) => { const it = turn.then(() => new Promise<string[] | null>((done) => clashing.set({ at: { ...what, done: (r) => { clashing.set({ at: null }); done(r); } } }))); turn = it; return it; };

interface Save<T> { name: string; read: () => Promise<AgentFull>; send: (from: string, patch: unknown) => Promise<T>; /** Left out: it is taken or left as one. */ patch?: unknown }
export async function saving<T extends AgentFull | { agent: AgentFull }>({ name, read, send, patch }: Save<T>): Promise<T> {
  let from = stands.get(name) ?? shown(await read()).revision, sent = patch;
  for (let n = 0; ; n++) {
    try { const got = await send(from, sent); shown("agent" in got ? got.agent : got); return got; }
    catch (e) {
      const clash: Clash | undefined = (e as Refused).status === 409 ? (e as Refused).clash : undefined; if (!clash || n > 9) throw e; if (!clash.both.length) { from = clash.now; continue; }
      const now = await read(), mine = merge(now.blueprint, patch === undefined ? clash.yours.patch : sent), places = clash.both.map((place) => { const [a, b] = apart(at(mine, place), at(now.blueprint, place)); return { place, mine: a, theirs: b }; }).filter((p) => p.mine.join("\n") !== p.theirs.join("\n"));
      const kept = places.length ? await pick({ now, by: clash.theirs?.by ?? "", places, whole: patch === undefined }) : [];
      if (patch !== undefined && kept) sent = kept.reduce(less, sent);
      if (kept === null || (patch === undefined ? kept.length : plain(sent) && !Object.keys(sent).length)) { shown(now); throw new Left(); }
      from = now.revision;
    }
  }
}
