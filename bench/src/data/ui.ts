import type { Ground } from "../lib/colour.ts";
import { store } from "../lib/store.ts";
import { Engine } from "../board/engine.ts";

const saved = (key: string) => { try { return localStorage.getItem(`patchbay.${key}`); } catch { return null; } };
export const keep = (key: string, v: string) => { try { localStorage.setItem(`patchbay.${key}`, v); } catch { /* a private window */ } };
export type Want = "system" | Ground;
const page = typeof document === "undefined" ? undefined : document.documentElement;
export const ui = store({ ground: (page?.dataset.ground ?? "light") as Ground, want: (saved("ground") ?? "system") as Want, drawer: saved("drawer") === "open", tab: "guide" as "guide" | "board", wide: typeof innerWidth === "undefined" ? 1440 : innerWidth, tall: typeof innerHeight === "undefined" ? 900 : innerHeight });
export const engine = new Engine();

export function setGround(want: Want) {
  const ground = want === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : want; keep("ground", want);
  page!.dataset.ground = ground; engine.setGround(ground); ui.set({ ground, want });
}
export const setDrawer = (drawer: boolean) => { keep("drawer", drawer ? "open" : "shut"); ui.set({ drawer }); };
export const BAR = 36;
export const drawerHeight = (tall: number) => Math.round(Math.max(200, Math.min(380, tall * .4)));
if (typeof window !== "undefined") {
  engine.setGround(ui.get().ground); const still = matchMedia("(prefers-reduced-motion: reduce)"); engine.setCalm(still.matches); still.addEventListener("change", () => engine.setCalm(still.matches));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (ui.get().want === "system") setGround("system"); });
  addEventListener("resize", () => { ui.set({ wide: innerWidth, tall: innerHeight }); engine.fit(); });
}
export const useSmall = () => ui.use((s) => s.wide < 860);
