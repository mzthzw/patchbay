// What a message cost, where that is known. Vendors' own list prices for a million tokens, in dollars, read on the date
// beside them. A model that is not here is counted in tokens only: no figure is better than a guessed one.
import type { Cost } from "./types.ts";
import type { Used } from "../runtime/model.ts";

/** in, out, read from the cache. platform.claude.com pricing as of 2026-12-10. */
const PRICE: Record<string, [number, number, number]> = {
  "claude-fable-5-2": [8, 40, 0.2], "claude-opus-5-6": [4, 20, 0.2], "claude-opus-5-5": [4, 20, 0.2], "claude-sonnet-5-6": [2, 10, 0.1], "claude-sonnet-5-5": [2, 10, 0.1],
};
/** `in` is what was not read from the cache. */
export function costOf(model: string, used: Used): Cost {
  const p = PRICE[model];
  return { model, in: used.in, out: used.out, cached: used.cached, ...(p ? { usd: (used.in * p[0] + used.out * p[1] + used.cached * p[2]) / 1e6 } : {}) };
}
export const plus = (a: Cost | undefined, b: Cost | undefined): Cost | undefined => !a ? b : !b ? a : {
  ...(a.usd !== undefined || b.usd !== undefined ? { usd: (a.usd ?? 0) + (b.usd ?? 0) } : {}), in: (a.in ?? 0) + (b.in ?? 0), out: (a.out ?? 0) + (b.out ?? 0), cached: (a.cached ?? 0) + (b.cached ?? 0), ...(b.model ?? a.model ? { model: b.model ?? a.model! } : {}),
};
