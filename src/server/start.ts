import type { Shop } from "../cli/engine.ts";
import { Mistake } from "../cli/types.ts";
export async function open(_shop: Shop, _signal: AbortSignal): Promise<number> { throw new Mistake("The application is not in yet", ["patchbay help"]); }
