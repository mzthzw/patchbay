// The path of the agent that is open, made again here at every change, so the picture never waits for the server. What the
// server adds is what the blueprint cannot say of itself: names of calls and rules, and the tests that went.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef } from "react";
import { path, type Known, type Path, type Taken } from "../../../src/path/index.ts";
import type { PathFull } from "../../../src/server/api.ts";
import type { Blueprint, Logo } from "../data/api.ts";
import { api } from "../data/api.ts";
import { lists, want as wantEvents, type EventRow } from "../app/flow/happen.ts";
import { data, platform } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { store } from "../lib/store.ts";
import { desk, failed, keep, nextNumber, numbered } from "./desk.ts";
import type { Scene } from "./scene.ts";

export const paths = store<{ of: Record<string, { revision: string; known: Known; taken: Taken | null }>; bad: string }>({ of: {}, bad: "" });
const asked = new Set<string>();
/** Asked for once for each revision. Without an answer the picture is still there, in plainer words. */
export async function learn(agent: string, revision: string, anew = false) {
  const key = `${agent}@${revision}`; if (!agent || asked.has(key) && !anew) return; asked.add(key);
  try { const res = await fetch(`/api/agents/${encodeURIComponent(agent)}/path`); if (!res.ok) throw new Error(String(res.status)); const got = await res.json() as PathFull; const was = paths.get().of[agent]?.known, known = was && JSON.stringify(was) === JSON.stringify(got.known) ? was : got.known; paths.set((s) => ({ of: { ...s.of, [agent]: { revision, known, taken: got.taken } }, bad: "" })); }
  catch (e) { asked.delete(key); paths.set({ bad: e instanceof Error ? e.message : String(e) }); }
}
const NAMED: Known = {}, speaks = new WeakMap<Blueprint, string[]>(), fuller = new WeakMap<Known, { from: unknown[]; known: Known }>();
/** Platforms whose events it begins with or waits for, by the name it gives them. */
function hears(b: Blueprint): string[] {
  let l = speaks.get(b); if (l) return l; const all = new Set<string>(), look = (x: unknown): void => { if (Array.isArray(x)) x.forEach(look); else if (x && typeof x === "object") { const o = x as Record<string, unknown>; if (typeof o.event === "string") { if (typeof o.platform === "string") all.add(o.platform); else if (o.event.includes(".")) all.add(o.event.split(".")[0]!); } Object.values(o).forEach(look); } }; look({ ...b, tests: [] }); speaks.set(b, l = [...all]); return l;
}
const idIn = (b: Blueprint, name: string) => b.platforms.find((p) => (p.alias ?? p.id) === name)?.id ?? name;
/** With each platform's own words for its events, where its list is here. The same object as long as nothing of it changed. */
function worded(b: Blueprint, k: Known, of: Record<string, EventRow[]>): Known {
  const names = hears(b), from = names.map((n) => of[idIn(b, n)]); if (!from.some((l) => l?.length)) return k; const had = fuller.get(k); if (had && had.from.length === from.length && had.from.every((x, i) => x === from[i])) return had.known;
  const known: Known = { ...k, events: { ...k.events, ...Object.fromEntries(names.flatMap((n, i) => from[i]?.length ? [[n, Object.fromEntries(from[i].map((r) => [r.id, r.says]))]] : [])) } }; fuller.set(k, { from, known }); return known;
}
/** The last few, by what they say: an agent that is come back to is there at once. */
const kept: { text: string; known: Known; path: Path }[] = [], same = new WeakMap<Blueprint, { known: Known; path: Path }>(), texts = new WeakMap<Blueprint, string>();
const textOf = (b: Blueprint) => { let t = texts.get(b); if (t === undefined) texts.set(b, t = JSON.stringify(b)); return t; };
function found(b: Blueprint, known: Known): Path | undefined { const had = same.get(b); if (had?.known === known) return had.path; const text = textOf(b), i = kept.findIndex((x) => x.known === known && x.text === text); if (i < 0) return undefined; const p = kept[i]!.path; kept.unshift(...kept.splice(i, 1)); same.set(b, { known, path: p }); return p; }
function put(b: Blueprint, known: Known, p: Path) { kept.unshift({ text: textOf(b), known, path: p }); kept.length = Math.min(kept.length, 12); same.set(b, { known, path: p }); }
/** Made here and now. */
export function make(b: Blueprint, known: Known = NAMED): Path | null { const had = found(b, known); if (had) return had; try { const p = path(b, known); put(b, known, p); return p; } catch { return null; } }
/** Scenes that will show the next path: it comes arranged for the room each has. */
export const showing = new Set<Scene>([]);
const wanted = new Map<string, { b: Blueprint; known: Known; then: Set<(p: Path | null) => void>; self: () => void }>(), cannot = new WeakSet<Blueprint>();
/** Made beside the page, and arranged for whoever shows it. A newer wish for the same agent takes the place of an older one. */
export function want(b: Blueprint, known: Known, then: (p: Path | null) => void): () => void {
  const now = wanted.get(b.name); if (now?.b === b && now.known === known) { now.then.add(then); return () => void now.then.delete(then); }
  const over = () => { if (now) { failed.delete(now.self); for (const f of [...now.then]) f(null); } }, d = desk(), end = (p: Path | null) => { failed.delete(self); if (!p) cannot.add(b); if (wanted.get(b.name) === w) wanted.delete(b.name); for (const f of [...w.then]) f(p); }, self = () => { if (wanted.get(b.name) === w) end(make(b, known)); }, w = { b, known, then: new Set([then]), self }, off = () => void w.then.delete(then);
  wanted.set(b.name, w); over(); if (!d?.up) {
    // The worker is still starting: it is made here, and told to the worker for later.
    queueMicrotask(() => { if (wanted.get(b.name) !== w) return; self(); const p = found(b, known); if (d && p) { const as = nextNumber(); d.ask(`later ${b.name}`, { do: "make", as, blueprint: b, known, rooms: [] }, (a) => { if (a.path) numbered(p, as); }); } }); return off;
  }
  failed.add(self); const as = nextNumber(), rooms = [...showing].map((s) => s.need(s.path?.agent === b.name ? s.open : [])); if (!rooms.length) rooms.push({ open: [], w: 0, h: 0, flat: false });
  d.ask(`make ${b.name}`, { do: "make", as, blueprint: b, known, rooms }, (a) => { if (a.path) { numbered(a.path, as); for (const l of a.laid ?? []) keep(a.path, l, a.n); put(b, known, a.path); } end(a.path ?? null); }); return off;
}
/** An earlier version, made beside the page. It takes the place of nothing. */
export function older(b: Blueprint, known: Known): Promise<Path | null> {
  const had = found(b, known), d = desk(); if (had || !d?.up) return Promise.resolve(had ?? make(b, known)); return new Promise((go) => { const self = () => { failed.delete(self); go(make(b, known)); }, as = nextNumber(); failed.add(self); d.ask(`older ${as}`, { do: "make", as, blueprint: b, known, rooms: [] }, (a) => { failed.delete(self); if (a.path) { numbered(a.path, as); put(b, known, a.path); } go(a.path ?? null); }); });
}
/** Made here out of others: arranged beside the page like any. */
export function made(p: Path): Path { const d = desk(); if (d?.up) { const as = nextNumber(); d.take(as, p); numbered(p, as); } return p; }
/** The path of a blueprint once it is made. Until then the one before it, of the same agent. */
export function useMade(b: Blueprint | null, known: Known): Path | null {
  const [, again] = useReducer((n: number) => n + 1, 0), last = useRef<{ name: string; path: Path } | null>(null), p = b ? found(b, known) : undefined; useLayoutEffect(() => b && !p ? want(b, known, again) : undefined, [b, known, p]);
  if (b && p) last.current = { name: b.name, path: p }; return p ?? (b && last.current?.name === b.name ? last.current.path : null);
}
/** When the page has nothing else to do. */
const still = () => new Promise<void>((go) => { const ask = globalThis.requestIdleCallback as typeof requestIdleCallback | undefined; if (ask) ask(() => go(), { timeout: 2000 }); else setTimeout(go, 120); }), met = new Set<string>(); let going = false;
/** The agents at the top of the list are made ready one after another while nothing else is going on, so that a first visit waits for nothing. */
async function ahead() {
  const d = desk(); if (going || !d) return; going = true; try { await d.begun;
    for (const { name } of (data.get().agents ?? []).slice(0, 6)) { if (met.has(name) || name === data.get().name) continue; met.add(name); await still(); const full = await api.agent(name); await learn(name, full.revision); const told = paths.get().of[name]?.known, known = told && worded(full.blueprint, told, lists.get().of); await still(); if (known && !found(full.blueprint, known)) await new Promise<void>((go) => want(full.blueprint, known, () => go())); }
  } catch { /* It is made when it is opened. */ } finally { going = false; }
}
if (typeof window !== "undefined") { let had: unknown = null; const look = () => { const { agents } = data.get(); if (agents && agents !== had) { had = agents; void ahead(); } }; data.on(look); look(); }
/** The path of the agent that is open, or of what is being planned for it. */
export function usePath(): { path: Path | null; blueprint: Blueprint | null } {
  const agent = data.use((s) => s.agent), sketch = data.use((s) => s.sketch), name = data.use((s) => s.name), revision = agent?.revision ?? "", b = sketch?.blueprint ?? agent?.blueprint ?? null, told = paths.use((s) => s.of[name]?.known), rows = data.use((s) => s.platforms);
  useEffect(() => { if (name && revision) void learn(name, revision); }, [name, revision]);
  const own = useMemo<Known>(() => told ?? { platforms: Object.fromEntries((b?.platforms ?? []).map((p) => [p.alias ?? p.id, platform(p.id)?.name ?? p.id])) }, [told, rows, b?.platforms]), events = lists.use((s) => s.of), known = b ? worded(b, own, events) : own;
  useEffect(() => { if (b) for (const n of hears(b)) wantEvents(idIn(b, n)); }, [b]);
  // The panel is there at once; what is on it comes when it is made.
  const p = useMade(b, known), coming = !!b && !p && !cannot.has(b); useLayoutEffect(() => { document.documentElement.toggleAttribute("data-path-coming", coming); }, [coming]); return { path: p, blueprint: b };
}

/** The open agent holds something no picture can be made of. */
export const useCannot = () => data.use((s) => { const b = s.sketch?.blueprint ?? s.agent?.blueprint; return !!b && cannot.has(b); });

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
  useLayoutEffect(() => { showing.add(scene); return () => void showing.delete(scene); }, [scene]);
  const ground = ui.use((s) => s.ground), rows = data.use((s) => s.platforms); useEffect(() => { scene.touch(); }, [scene, rows]); useEffect(() => { scene.setGround(ground); }, [scene, ground]);
  useEffect(() => { const m = matchMedia("(prefers-reduced-motion: reduce)"), look = () => { scene.calm = m.matches; scene.touch(); }; look(); m.addEventListener("change", look); return () => m.removeEventListener("change", look); }, [scene]);
}
