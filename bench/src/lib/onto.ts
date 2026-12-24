// One change made again on top of something that has moved on since, or taken back out of it.
import { diff, keyOf } from "./patch.ts";

const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const same = (a: unknown, b: unknown) => Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);
/** The names in a list, where every item has one of its own. */
const names = (v: unknown): string[] | undefined => { if (!Array.isArray(v)) return undefined; const all = v.map(keyOf); return all.every((k) => k !== undefined) && new Set(all).size === all.length ? all as string[] : undefined; };
const get = (list: unknown[], k: string) => list.find((x) => keyOf(x) === k);
/** Puts an item behind the nearest one that stood before it in `order`. */
function seat(list: unknown[], item: unknown, order: string[]): void { const k = keyOf(item)!; for (let i = order.indexOf(k) - 1; i >= 0; i--) { const at = list.findIndex((x) => keyOf(x) === order[i]); if (at >= 0) { list.splice(at + 1, 0, item); return; } } list.unshift(item); }

/** A place changed on both sides, to two different things. Undefined: it is not there. */
export interface Meet { place: string; mine: unknown; now: unknown }
/** `now`, with what differs between `from` and `to` done to it as well. `mine` says for each place where the two meet whether `to` goes in; without it, what stands stays. */
export function onto(now: unknown, from: unknown, to: unknown, mine: (place: string) => boolean = () => false): { value: unknown; meets: Meet[] } {
  const meets: Meet[] = [], own = (place: string, a: unknown, b: unknown) => { meets.push({ place, mine: b, now: a }); return mine(place) ? b : a; };
  return { value: lay(now, from, to, "", own), meets };
}
function lay(now: unknown, from: unknown, to: unknown, place: string, own: (place: string, now: unknown, to: unknown) => unknown): unknown {
  if (same(from, to) || same(now, to)) return now; if (same(now, from)) return to; const at = (k: string) => place ? `${place}.${k}` : k;
  if (plain(now) && plain(from) && plain(to)) { const out = { ...now }; for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) { const v = lay(now[k], from[k], to[k], at(k), own); if (v === undefined) delete out[k]; else out[k] = v; } return out; }
  const n = names(now), f = names(from), t = names(to); if (!n || !f || !t) return own(place, now, to);
  const a = from as unknown[], b = to as unknown[]; let out: unknown[] = [];
  for (const x of now as unknown[]) { const k = keyOf(x)!, v = f.includes(k) || t.includes(k) ? lay(x, get(a, k), get(b, k), at(k), own) : x; if (v !== undefined) out.push(v); }
  // The order goes with it, and what came in since stays beside its neighbour.
  const both = (all: string[]) => all.filter((k) => f.includes(k) && t.includes(k)); if (!same(both(f), both(t))) { const mine = t.filter((k) => get(out, k)), rest = out.filter((x) => !mine.includes(keyOf(x)!)), was = out.map((x) => keyOf(x)!); out = mine.map((k) => get(out, k)); for (const x of rest) seat(out, x, was); }
  for (const k of t) if (!n.includes(k)) { const v = f.includes(k) ? lay(undefined, get(a, k), get(b, k), at(k), own) : get(b, k); if (v !== undefined) seat(out, v, t); }
  return out;
}
/** The smallest patch from one to the other, with a list told by the names in it where nothing came, went or moved. */
export function between(a: unknown, b: unknown): unknown {
  if (plain(a) && plain(b)) { const out: Record<string, unknown> = {}; for (const k of Object.keys(a)) if (b[k] === undefined) out[k] = null; for (const [k, v] of Object.entries(b)) if (v !== undefined && !same(a[k], v)) out[k] = between(a[k], v); return out; }
  const n = names(a), m = names(b); return n?.length && m && same(n, m) ? Object.fromEntries(n.flatMap((k, i) => same((a as unknown[])[i], (b as unknown[])[i]) ? [] : [[k, between((a as unknown[])[i], (b as unknown[])[i])]])) : diff(a, b);
}
