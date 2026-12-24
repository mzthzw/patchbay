// The code of each screen comes when it is needed, and before that when its link is pointed at.
import { parse } from "../lib/route.ts";
import type { Screen, View } from "./screens.ts";

const have = new Map<string, View>(), coming = new Map<string, Promise<View>>();
export const view = (s: Screen): View | undefined => have.get(s.id);
export function load(s: Screen): Promise<View> {
  const had = have.get(s.id); if (had) return Promise.resolve(had); let p = coming.get(s.id);
  if (!p) { p = s.load().then((m) => { have.set(s.id, m.default); return m.default; }); coming.set(s.id, p); p.catch(() => {}).finally(() => coming.delete(s.id)); } return p;
}
/** What a screen shows can be asked for ahead too: its data file says how, by the screen's id. */
export const fetching = new Map<string, (part: Record<string, string>) => void>(); const told = new Map<string, number>();
export function ahead(path: string) {
  const { screen, part } = parse(path); if (!screen) return; load(screen).catch(() => {});
  const fetch = fetching.get(screen.id); if (fetch && Date.now() - (told.get(path) ?? 0) > 4000) { told.set(path, Date.now()); fetch(part); }
}
function near(e: Event) { const a = (e.target as Element).closest?.("a[href]"); if (a instanceof HTMLAnchorElement && a.origin === location.origin && !a.target && !a.hasAttribute("download")) ahead(a.pathname); }
export function watch() { for (const on of ["pointerover", "focusin", "touchstart"]) addEventListener(on, near, { passive: true }); }
