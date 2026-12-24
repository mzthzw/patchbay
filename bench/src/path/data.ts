// The path of the agent that is open, made again here at every change, so the picture never waits for the server. What the
// server adds is what the blueprint cannot say of itself: names of calls and rules, and the tests that went.
import { useEffect, useMemo } from "react";
import { path, type Known, type Path, type Taken } from "../../../src/path/index.ts";
import type { PathFull } from "../../../src/server/api.ts";
import type { Blueprint, Logo } from "../data/api.ts";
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
export function make(b: Blueprint, known: Known = NAMED): Path | null { try { return path(b, known); } catch { return null; } }
/** The path of the agent that is open, or of what is being planned for it. */
export function usePath(): { path: Path | null; blueprint: Blueprint | null } {
  const agent = data.use((s) => s.agent), sketch = data.use((s) => s.sketch), name = data.use((s) => s.name), revision = agent?.revision ?? "", b = sketch?.blueprint ?? agent?.blueprint ?? null, told = paths.use((s) => s.of[name]?.known), rows = data.use((s) => s.platforms);
  useEffect(() => { if (name && revision) void learn(name, revision); }, [name, revision]);
  const known = useMemo<Known>(() => told ?? { platforms: Object.fromEntries((b?.platforms ?? []).map((p) => [p.alias ?? p.id, platform(p.id)?.name ?? p.id])) }, [told, rows, b?.platforms]);
  return { path: useMemo(() => b ? make(b, known) : null, [b, known]), blueprint: b };
}

// Logos, drawn once at the size they are used and kept.
const pictures = new Map<string, HTMLCanvasElement | "coming" | "none">();
/** The platform behind a name the open blueprint gives it. */
export const named = (id: string) => { const s = data.get(), b = s.sketch?.blueprint ?? s.agent?.blueprint; return b?.platforms.find((p) => (p.alias ?? p.id) === id)?.id ?? id; };
/** A platform's own mark for the panel, which is dark on either ground. Null until it is there. */
export function logoFor(scene: Scene, alias: (id: string) => string = named) {
  return (id: string): CanvasImageSource | null => {
    const row = platform(alias(id)), logo = row?.logo as Logo | undefined, file = logo?.dark ?? logo?.file; if (!file) return null; const had = pictures.get(file); if (had && typeof had !== "string") return had; if (had) return null; pictures.set(file, "coming");
    const img = new Image(); img.onload = () => { const c = document.createElement("canvas"), n = 96; c.width = c.height = n; const pen = c.getContext("2d")!, w = img.naturalWidth || n, h = img.naturalHeight || n, tile = !!logo?.tile && !logo.dark, room = tile ? n * .78 : n, s = Math.min(room / w, room / h); if (tile) { pen.fillStyle = "#fff"; pen.beginPath(); pen.roundRect(0, 0, n, n, 14); pen.fill(); } pen.drawImage(img, (n - w * s) / 2, (n - h * s) / 2, w * s, h * s); pictures.set(file, c); scene.touch(); };
    img.onerror = () => pictures.set(file, "none"); img.src = `/logos/${encodeURIComponent(file)}`; return null;
  };
}
/** Keeps a scene on the ground and at the pace the page has. */
export function useLook(scene: Scene) {
  const ground = ui.use((s) => s.ground); useEffect(() => { scene.setGround(ground); }, [scene, ground]);
  useEffect(() => { const m = matchMedia("(prefers-reduced-motion: reduce)"), look = () => { scene.calm = m.matches; scene.touch(); }; look(); m.addEventListener("change", look); return () => m.removeEventListener("change", look); }, [scene]);
}
