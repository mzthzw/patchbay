// What is open on the Flow page is in its address, so the picture, the list and a link all open the same thing.
import { go, where } from "../../lib/route.ts";
import type { ListId } from "./shape.ts";

const put = (q: Record<string, string | undefined>) => { const { route, search } = where.get(), p = new URLSearchParams(search); for (const k of ["flow", "step", "add", "after", "about"]) p.delete(k); for (const [k, v] of Object.entries(q)) if (v !== undefined) p.set(k, v); const s = p.toString(); go(`${route.agent ? `/a/${encodeURIComponent(route.agent)}/flow` : "/"}${s ? `?${s}` : ""}`); };
/** Opens one step of a flow. */
export const openStep = (flow: string, step: string) => put({ flow, step });
/** Asks what to put in: after a step, or first in a list where none is named. `list` as in shape.ts; absent, the flow's own. */
export const addStep = (flow: string, at: { after?: string; list?: ListId } = {}) => put({ flow, add: at.list ?? "", ...(at.after ? { after: at.after } : {}) });
/** Opens what is true of the whole flow: what starts it, its limits, who hears when it is stuck. */
export const openFlow = (flow: string) => put({ flow, about: "1" });
export const shutAll = (flow: string) => put({ flow });
