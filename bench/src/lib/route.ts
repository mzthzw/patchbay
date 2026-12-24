import type { StepId } from "../../../src/server/api.ts";
import { store } from "./store.ts";

export const ALL: { id: StepId; name: string }[] = [
  { id: "job", name: "Job" }, { id: "platforms", name: "Platforms" }, { id: "actions", name: "Actions" }, { id: "connect", name: "Connect" },
  { id: "knowledge", name: "Knowledge" }, { id: "rules", name: "Rules" }, { id: "flow", name: "Flow" }, { id: "front", name: "Front end" }, { id: "host", name: "Host" }, { id: "try", name: "Try" }, { id: "write", name: "Write" },
];
/** The steps that are built. */
const BUILT: StepId[] = ["job", "platforms"];
export const STEPS = ALL.filter((s) => BUILT.includes(s.id));
export type Route = { view: "start" } | { view: "settings" } | { view: "agent"; agent: string } | { view: "guide"; agent: string } | { view: "step"; agent: string; step: StepId } | { view: "lost"; path: string };

export function parse(path: string): Route {
  const parts = path.split("/").filter(Boolean).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  const [first, second] = parts;
  if (!first) return { view: "start" };
  if (first === "settings" && !second) return { view: "settings" };
  if (parts.length === 1) return { view: "agent", agent: first };
  if (second === "guide" && parts.length === 2) return { view: "guide", agent: first };
  const step = STEPS.find((s) => s.id === second);
  return step && parts.length === 2 ? { view: "step", agent: first, step: step.id } : { view: "lost", path };
}
export const at = (agent: string, step: StepId, q?: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(q ?? {}).filter((e): e is [string, string] => !!e[1])).toString();
  return `/${encodeURIComponent(agent)}/${step}${s ? "?" + s : ""}`;
};
/** The guide, taken up from a step when one is given. */
export const guideAt = (agent: string, step?: string) => `/${encodeURIComponent(agent)}/guide${step ? `?step=${step}` : ""}`;
/** Where a step stands on the path, so a change of step can travel the right way. */
export const place = (r: Route) => r.view === "start" ? -1 : r.view === "step" ? STEPS.findIndex((s) => s.id === r.step) : r.view === "settings" ? 20 : r.view === "guide" ? -.5 : 0;

const now = () => ({ path: location.pathname, search: location.search, route: parse(location.pathname) });
export const where = store(typeof location === "undefined" ? { path: "/", search: "", route: { view: "start" } as Route } : now());
if (typeof window !== "undefined") addEventListener("popstate", () => where.set(now()));

export function go(to: string, how: "push" | "replace" = "push") {
  if (to === location.pathname + location.search) return;
  history[how === "push" ? "pushState" : "replaceState"](null, "", to); where.set(now());
}
/** One value kept in the address after the question mark. */
export function useParam(name: string): [string, (v: string | undefined, how?: "push" | "replace") => void] {
  const search = where.use((s) => s.search);
  return [new URLSearchParams(search).get(name) ?? "", (v, how = "replace") => { const q = new URLSearchParams(location.search); if (v) q.set(name, v); else q.delete(name); const s = q.toString(); go(location.pathname + (s ? "?" + s : ""), how); }];
}
