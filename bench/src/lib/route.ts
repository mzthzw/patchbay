import { SCREENS, type Screen, type Step } from "../app/screens.ts";
import { store } from "./store.ts";

/** Where the page is. `view` is the screen's id, or "step" for a step of an agent, or "lost". */
export interface Route { view: string; path: string; screen: Screen | null; /** Named parts of the address. */ part: Record<string, string>; agent: string; step: Step | ""; reading: string }

/** The steps that are built, in order. */
export const STEPS = SCREENS.filter((s): s is Screen & { step: Step } => !!s.step).map((s) => ({ id: s.step, name: s.name, path: s.path }));

const shape = (path: string) => path.split("/").filter(Boolean);
/** The most exact first: a part that is written out beats one that stands for anything. */
const TABLE = SCREENS.map((screen) => ({ screen, want: shape(screen.path) })).sort((a, b) => b.want.filter((w) => w[0] !== ":").length - a.want.filter((w) => w[0] !== ":").length);
const lost = (path: string): Route => ({ view: "lost", path, screen: null, part: {}, agent: "", step: "", reading: "" });

export function parse(path: string): Route {
  const got = shape(path).map((p) => { try { return decodeURIComponent(p); } catch { return p; } });
  const hit = TABLE.find(({ want }) => want.length === got.length && want.every((w, i) => w[0] === ":" || w === got[i])); if (!hit) return lost(path);
  const part = Object.fromEntries(hit.want.flatMap((w, i) => w[0] === ":" ? [[w.slice(1), got[i]!]] : [])), { screen } = hit;
  return { view: screen.step ? "step" : screen.id, path, screen, part, agent: part.agent ?? "", step: screen.step ?? "", reading: part.reading ?? "" };
}
/** Addresses as they were before every agent stood under /a. */
export function moved(path: string): string | undefined {
  const [a, b, c] = shape(path); if (!a || c || SCREENS.some((s) => shape(s.path)[0] === a)) return a === "a" && b && !c && parse(path).view === "lost" ? `/a/${b}/job` : undefined;
  return b === "guide" || STEPS.some((s) => s.id === b) ? `/a/${a}/${b}` : undefined;
}

const e = encodeURIComponent, query = (q?: Record<string, string | undefined>) => { const s = new URLSearchParams(Object.entries(q ?? {}).filter((x): x is [string, string] => !!x[1])).toString(); return s ? "?" + s : ""; };
export const at = (agent: string, step: Step, q?: Record<string, string | undefined>) => `/a/${e(agent)}/${step}${query(q)}`;
/** The guide, taken up from a step when one is given. */
export const guideAt = (agent: string, step?: string) => `/a/${e(agent)}/guide${query({ step })}`;
/** The address of any screen: to("run", { id: "r-12" }). */
export const to = (id: string, part: Record<string, string> = {}, q?: Record<string, string | undefined>) => (SCREENS.find((s) => s.id === id)?.path ?? "/").replace(/:(\w+)/g, (_, k: string) => e(part[k] ?? "")) + query(q);
/** Where a screen stands among the others, so a change can travel the right way. */
export const place = (r: Route) => r.screen ? SCREENS.indexOf(r.screen) : SCREENS.length;

const now = () => ({ path: location.pathname, search: location.search, route: parse(location.pathname) });
export const where = store(typeof location === "undefined" ? { path: "/", search: "", route: parse("/") } : now());

/** Called just before the page moves to another address, while the screen that is left is still there. */
export const leaving = new Set<(next: Route) => void>();
/** Counts the pages in this window's history, so each can be scrolled back to where it was. */
export const page = () => (history.state as { n?: number } | null)?.n ?? 0;
const turn = () => { const next = now(); if (next.path !== where.get().path) for (const fn of leaving) fn(next.route); where.set(next); };
let on = typeof history === "undefined" ? 0 : page();
/** How far down each page in the history was read. */
export const scrolls = new Map<number, number>();
/** The page being left, while `leaving` is called. */
export const from = () => on;
if (typeof window !== "undefined") {
  const old = moved(location.pathname); if (old) { history.replaceState(history.state, "", old + location.search); where.set(now()); }
  addEventListener("popstate", () => { turn(); on = page(); });
}

export function go(next: string, how: "push" | "replace" = "push") {
  const path = moved(next.split("?")[0]!); if (path) next = path + (next.includes("?") ? "?" + next.split("?")[1] : "");
  if (next === location.pathname + location.search) return;
  if (how === "push") { history.pushState({ n: on + 1 }, "", next); scrolls.delete(on + 1); } else history.replaceState({ n: on }, "", next); turn(); on = page();
}
/** One value kept in the address after the question mark. */
export function useParam(name: string): [string, (v: string | undefined, how?: "push" | "replace") => void] {
  const search = where.use((s) => s.search);
  return [new URLSearchParams(search).get(name) ?? "", (v, how = "replace") => { const q = new URLSearchParams(location.search); if (v) q.set(name, v); else q.delete(name); const s = q.toString(); go(location.pathname + (s ? "?" + s : ""), how); }];
}
