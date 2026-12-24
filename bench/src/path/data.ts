// The path of the agent that is open, made again here at every change, so the picture never waits for the server. What the
// server adds is what the blueprint cannot say of itself: names of calls and rules, and the tests that went.
import { useEffect, useMemo } from "react";
import { path, type Known, type Path, type Taken } from "../../../src/path/index.ts";
import type { PathFull } from "../../../src/server/api.ts";
import type { Blueprint, Logo } from "../data/api.ts";
import { api } from "../data/api.ts";
import { data, platform } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { store } from "../lib/store.ts";
import type { Scene } from "./scene.ts";

export const paths = store<{ of: Record<string, { revision: string; known: Known; taken: Taken | null }>; bad: string }>({ of: {}, bad: "" });
const asked = new Set<string>();
/** Asked for once for each revision. Without an answer the picture is still there, in plainer words. */
export async function learn(agent: string, revision: string) {
  const key = `${agent}@${revision}`; if (!agent || asked.has(key)) return; asked.add(key);
  try { const res = await fetch(`/api/agents/${encodeURIComponent(agent)}/path`); if (!res.ok) throw new Error(String(res.status)); const got = await res.json() as PathFull; paths.set((s) => ({ of: { ...s.of, [agent]: { revision, known: got.known, taken: got.taken } }, bad: "" })); }
  catch (e) { asked.delete(key); paths.set({ bad: e instanceof Error ? e.message : String(e) }); }
}
const NAMED: Known = {};
/** The last few, by what they say: an agent that is come back to is there at once. */
const kept: { text: string; known: Known; path: Path }[] = [], same = new WeakMap<Blueprint, { known: Known; path: Path }>();
export function make(b: Blueprint, known: Known = NAMED): Path | null {
  const had = same.get(b); if (had?.known === known) return had.path; const text = JSON.stringify(b), i = kept.findIndex((x) => x.known === known && x.text === text); let p = kept[i]?.path;
  if (i >= 0) kept.unshift(...kept.splice(i, 1)); else { try { p = path(b, known); } catch { return null; } kept.unshift({ text, known, path: p }); kept.length = Math.min(kept.length, 12); } same.set(b, { known, path: p! }); return p!;
}
/** When the page has nothing else to do. */
export const idle = (then: () => void) => { const ask = globalThis.requestIdleCallback as typeof requestIdleCallback | undefined; if (ask) ask(() => then(), { timeout: 2000 }); else setTimeout(then, 120); };
const still = () => new Promise<void>((go) => idle(go)), met = new Set<string>(); let going = false;
/** The agents at the top of the list are made ready one after another while nothing else is going on, so that the first visit waits for nothing either. */
async function ahead() {
  if (going) return; going = true; try {
    for (const { name } of (data.get().agents ?? []).slice(0, 6)) { if (met.has(name) || name === data.get().name) continue; met.add(name); await still(); const full = await api.agent(name); await learn(name, full.revision); const known = paths.get().of[name]?.known; await still(); if (known) make(full.blueprint, known); }
  } catch { /* It is made when it is opened. */ } finally { going = false; }
}
if (typeof window !== "undefined") { let had: unknown = null; const look = () => { const { agents } = data.get(); if (agents && agents !== had) { had = agents; void ahead(); } }; data.on(look); look(); }
/** The path of the agent that is open, or of what is being planned for it. */
export function usePath(): { path: Path | null; blueprint: Blueprint | null } {
  const agent = data.use((s) => s.agent), sketch = data.use((s) => s.sketch), name = data.use((s) => s.name), revision = agent?.revision ?? "", b = sketch?.blueprint ?? agent?.blueprint ?? null, told = paths.use((s) => s.of[name]?.known), rows = data.use((s) => s.platforms);
  useEffect(() => { if (name && revision) void learn(name, revision); }, [name, revision]);
  const known = useMemo<Known>(() => told ?? { platforms: Object.fromEntries((b?.platforms ?? []).map((p) => [p.alias ?? p.id, platform(p.id)?.name ?? p.id])) }, [told, rows, b?.platforms]);
  return { path: useMemo(() => b ? make(b, known) : null, [b, known]), blueprint: b };
}

// Logos, drawn once at the size they are used and kept.
const pictures = new Map<string, HTMLCanvasElement | "coming" | "none">(), waiting = new Set<Scene>(), tries = new Map<string, number>();
/** All that asked draw again, whoever asked first. */
const told = () => { for (const s of waiting) s.touch(); waiting.clear(); };
/** The platform behind a name the open blueprint gives it. */
export const named = (id: string) => { const s = data.get(), b = s.sketch?.blueprint ?? s.agent?.blueprint; return b?.platforms.find((p) => (p.alias ?? p.id) === id)?.id ?? id; };
/** A platform's own mark for the panel, which is dark on either ground. Null until it is there. */
export function logoFor(scene: Scene, alias: (id: string) => string = named) {
  return (id: string): CanvasImageSource | null => {
    const row = platform(alias(id)), logo = row?.logo as Logo | undefined, file = logo?.dark ?? logo?.file; if (!file) return null; const had = pictures.get(file); if (had && typeof had !== "string") return had; if (had === "none") return null; waiting.add(scene); if (had) return null; pictures.set(file, "coming");
    const img = new Image(); img.onload = () => { const c = document.createElement("canvas"), n = 96; c.width = c.height = n; const pen = c.getContext("2d")!, w = img.naturalWidth || n, h = img.naturalHeight || n, tile = !!logo?.tile && !logo.dark, room = tile ? n * .78 : n, s = Math.min(room / w, room / h); if (tile) { pen.fillStyle = "#fff"; pen.beginPath(); pen.roundRect(0, 0, n, n, 14); pen.fill(); } pen.drawImage(img, (n - w * s) / 2, (n - h * s) / 2, w * s, h * s); pictures.set(file, c); told(); };
    // Asked for again a little later, a few times, before it does without.
    img.onerror = () => { const n = (tries.get(file) ?? 0) + 1; tries.set(file, n); if (n > 3) pictures.set(file, "none"); else setTimeout(() => { pictures.delete(file); told(); }, 700 * n); }; img.src = `/logos/${encodeURIComponent(file)}`; return null;
  };
}
/** Keeps a scene on the ground and at the pace the page has. */
export function useLook(scene: Scene) {
  const ground = ui.use((s) => s.ground), rows = data.use((s) => s.platforms); useEffect(() => { scene.touch(); }, [scene, rows]); useEffect(() => { scene.setGround(ground); }, [scene, ground]);
  useEffect(() => { const m = matchMedia("(prefers-reduced-motion: reduce)"), look = () => { scene.calm = m.matches; scene.touch(); }; look(); m.addEventListener("change", look); return () => m.removeEventListener("change", look); }, [scene]);
}
