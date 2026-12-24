// Saving over somebody else's change. Every save says which copy it was made from. Where the agent has moved on since and
// neither change touches the other, the same change goes again and both are kept. Where both touched one place, a person picks.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Clash } from "../../../src/blueprint/versions.ts";
import type { AgentFull } from "../../../src/server/api.ts";
import { between, onto } from "../lib/onto.ts";
import { keyOf, merge } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import type { Refused } from "./api.ts";

const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
/** What stands at a place such as "tools.chase.about". */
export const at = (v: unknown, place: string): unknown => !place ? v : place.split(".").reduce<unknown>((x, k) => Array.isArray(x) ? x.find((i) => keyOf(i) === k) : plain(x) ? x[k] : undefined, v);
const said = (v: unknown): string => v === undefined || v === null || v === "" ? "nothing" : v === true ? "yes" : v === false ? "no" : Array.isArray(v) ? v.every((x) => typeof x !== "object") ? v.join(", ") || "nothing" : `${v.length} in the list` : String(v);
const known = (x: unknown) => plain(x) && keyOf(x) !== undefined, called = (x: unknown) => plain(x) && typeof x.title === "string" && x.title ? x.title : keyOf(x)!, named = (v: unknown): v is unknown[] => Array.isArray(v) && v.every((x) => keyOf(x) !== undefined);
function leaves(v: unknown, way: string[] = [], out = new Map<string, string>()): Map<string, string> {
  // A thing with a name is known by it. Its id says nothing to a reader.
  const items = Array.isArray(v) && v.length > 0 && v.every((x) => keyOf(x) !== undefined) ? v.map((x) => [called(x), x] as const) : plain(v) ? Object.entries(v) : null;
  if (items) for (const [k, x] of items) leaves(x, [...way, k], out); else out.set(way.join(", ").replace(/[_-]+/g, " "), said(v)); return out;
}
/** Where two values part, each side in lines of its own. */
export function apart(mine: unknown, theirs: unknown): [string[], string[]] {
  if (named(mine) && named(theirs) && mine.length + theirs.length) {
    // What is on one side only is told once, not by everything in it.
    const has = (list: unknown[], k: string) => list.find((x) => keyOf(x) === k), keys = [...new Set([...theirs, ...mine].map((x) => keyOf(x)!))], out: [string[], string[]] = [[], []];
    for (const k of keys) { const m = has(mine, k), t = has(theirs, k), name = called(m ?? t); if (!m || !t) { out[0].push(`${name}: ${m ? "there" : "not there"}`); out[1].push(`${name}: ${t ? "there" : "not there"}`); } else { const [x, y] = apart(m, t); out[0].push(...x.map((l) => `${name}, ${l}`)); out[1].push(...y.map((l) => `${name}, ${l}`)); } }
    if (!out[0].length && mine.some((x, i) => keyOf(x) !== keyOf(theirs[i]))) { out[0].push(`In this order: ${mine.map(called).join(", ")}`); out[1].push(`In this order: ${theirs.map(called).join(", ")}`); } return out;
  }
  if (mine === undefined && known(theirs)) return [["Taken out"], [called(theirs)]]; if (theirs === undefined && known(mine)) return [[called(mine)], ["Taken out"]];
  const a = leaves(mine), b = leaves(theirs), keys = [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)), side = (v: unknown, own: Map<string, string>) => v === undefined || v === null ? ["Taken out"] : keys.filter((k) => k || own.has(k)).map((k) => k ? `${k}: ${own.get(k) ?? "nothing"}` : own.get(k)!);
  return [side(mine, a), side(theirs, b)];
}

/** One place both changed. */
export interface Place { place: string; mine: string[]; theirs: string[] }
export interface Clashing { now: AgentFull; by: string; places: Place[]; /** It is taken or left as one: going back, an answer in the guide. */ whole: boolean; /** The places where what stands is kept, or null to leave everything as it stands. */ done: (theirs: string[] | null) => void }
export const clashing = store<{ at: Clashing | null }>({ at: null });
/** Nothing was sent: what somebody else had put there was kept. */
export class Left extends Error { constructor() { super("Left as it stands"); } }

const stands = new Map<string, AgentFull>(), over = new WeakMap<object, Blueprint>();
/** The copy of an agent that is on show here. What is changed next is made from it. */
export const shown = <T extends AgentFull>(full: T): T => { stands.set(full.blueprint.name, full); return full; };
/** How the agent stood when this was saved over it, with whatever others had done by then. */
export const savedOver = (full: AgentFull): Blueprint | undefined => over.get(full);
let turn: Promise<unknown> = Promise.resolve();
const pick = (what: Omit<Clashing, "done">) => { const it = turn.then(() => new Promise<string[] | null>((done) => clashing.set({ at: { ...what, done: (r) => { clashing.set({ at: null }); done(r); } } }))); turn = it; return it; };

interface Save<T> { name: string; read: () => Promise<AgentFull>; send: (from: string, patch: unknown) => Promise<T>; /** Left out: it is taken or left as one. */ patch?: unknown }
const bare = (v: unknown) => plain(v) && !Object.keys(v).length;
export async function saving<T extends AgentFull | { agent: AgentFull }>({ name, read, send, patch }: Save<T>): Promise<T> {
  const first = stands.get(name) ?? shown(await read()); let from = first.revision, sent = patch, was: Blueprint | undefined = first.blueprint;
  for (let n = 0; ; n++) {
    try { const got = await send(from, sent), full = shown("agent" in got ? got.agent : got); if (was) over.set(full, was); return got; }
    catch (e) {
      const clash: Clash | undefined = (e as Refused).status === 409 ? (e as Refused).clash : undefined; if (!clash || n > 9) throw e; const now = await read(), by = clash.theirs?.by ?? "", stood = now.blueprint;
      const ask = (all: { place: string; mine: unknown; now: unknown }[]) => { const places = all.map((p) => { const [mine, theirs] = apart(p.mine, p.now); return { place: p.place, mine, theirs }; }).filter((p) => p.mine.join("\n") !== p.theirs.join("\n")); return places.length ? pick({ now, by, places, whole: patch === undefined }) : Promise.resolve([]); };
      if (patch === undefined) {
        const mine = merge(stood, clash.yours.patch), kept = clash.both.length ? await ask(clash.both.map((place) => ({ place, mine: at(mine, place), now: at(stood, place) }))) : []; if (!kept || kept.length) { shown(now); throw new Left(); }
      } else {
        // Both changes are laid together part by part, from the copy this one was made on. Only where they meet is anybody asked.
        const mine = merge(first.blueprint, patch), { meets } = onto(stood, first.blueprint, mine), kept = await ask(meets); if (!kept) { shown(now); throw new Left(); }
        sent = between(stood, onto(stood, first.blueprint, mine, (place) => !kept.includes(place)).value); // Nothing is left to send: it was given up, or somebody else has done the very same.
        if (bare(sent)) { shown(now); if (kept.length) throw new Left(); over.set(now, stood); return now as T; }
      }
      from = now.revision; was = stood;
    }
  }
}
