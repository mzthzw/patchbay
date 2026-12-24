// Basic or Advanced: two ways to look at the same agent. What somebody chose last is kept, and an agent opens in it.
import { across } from "../basic/across.ts";
import { data } from "../data/state.ts";
import { go, guideAt, STEPS, where, type Route } from "../lib/route.ts";
import { store } from "../lib/store.ts";

export type Way = "basic" | "advanced";
const kept = (): Way => { try { return localStorage.getItem("patchbay.way") === "basic" ? "basic" : "advanced"; } catch { return "advanced"; } };
export const way = store<{ way: Way }>({ way: kept() });
/** Which of the two an address belongs to. */
export const wayOf = (r: Route): Way => r.view === "basic" || r.view === "basic-page" ? "basic" : "advanced";
export function setWay(to: Way) { try { localStorage.setItem("patchbay.way", to); } catch { /* A browser that keeps nothing starts in Advanced. */ } way.set({ way: to }); }
const base = (agent: string) => `/a/${encodeURIComponent(agent)}`;
/** Where an agent opens: the page about all of it, or its first basic page. */
export const homeOf = (agent: string, to = way.get().way) => to === "basic" ? `${base(agent)}/basic/job` : base(agent);
/** Where one that is not finished is taken up again. */
export const onWith = (agent: string, to = way.get().way) => to === "basic" ? `${base(agent)}/basic/job` : guideAt(agent);
/** The other way, at the same thing. */
export function cross(to: Way) {
  const { route } = where.get(), { agent, name } = data.get(); setWay(to); if (!route.agent || wayOf(route) === to) return;
  go(across(route.agent, name === route.agent ? agent?.blueprint : undefined, location.pathname + location.hash, STEPS.map((s) => s.id)));
}
