// What lies over the drawing: the hand that moves it, and a real button for every station, so the keys and a screen reader
// have the same picture in the order it goes.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Path, Placed, Station } from "../../../src/path/index.ts";
import type { Scene } from "./scene.ts";

const KIND: Record<Station["kind"], string> = { start: "Start", "look up": "Look up", read: "Read", write: "Change", send: "Send", money: "Money", think: "The model thinks", choose: "A choice", "work out": "Worked out by code", ask: "A person is asked", wait: "Wait", each: "For each", together: "At the same time", flow: "Flow", agent: "Another agent", "hand over": "Handed over to a person", answer: "Answer", end: "End" };
export const kindOf = (s: Station) => KIND[s.kind];
/** All that the picture shows of a station, in words. */
export function spoken(p: Path, q: Placed): string {
  const s = q.station, to = (id: string) => p.stations.find((x) => x.id === id)?.title ?? id, on = p.lines.filter((l) => l.from === s.id && l.to !== s.in);
  return [s.title, KIND[s.kind], s.says && s.says !== s.title ? s.says : "", s.by === "free" ? "The model decides whether" : "", s.after?.length ? `First: ${s.after.map((a) => a.says).join(", ")}` : "", s.holds.length ? `Rules: ${s.holds.map((h) => h.short).join(", ")}` : "", ...on.map((l) => `${l.when ? `${l.when}: ` : "Then "}${to(l.to)}`), q.folded ? "Folded, press to unfold" : ""].filter(Boolean).join(". ");
}

export interface OverProps { scene: Scene; path: Path; label: string; pressed: (at: { station?: string; named?: true; line?: string }) => void; /** The steps beside a station whose order can be changed, and what is done when it is let go in another place. */ order?: ((id: string) => { at: string[]; i: number; put: (gap: number) => void } | null) | undefined; /** Asked to go further out than it goes. */ out?: () => void; first?: boolean }
export function Over({ scene, path, label, pressed, order: orders, out, first }: OverProps) {
  const box = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), [, again] = useReducer((n: number) => n + 1, 0), fn = useRef({ pressed, out, orders }); fn.current = { pressed, out, orders };
  useLayoutEffect(() => {
    const put = () => { const el = world.current; if (el) { const { x, y, z } = scene.pose; el.style.transform = `translate(${x}px,${y - scene.band}px) scale(${z})`; } }; scene.moved = put; scene.laid = again; put(); return () => { scene.moved = () => {}; scene.laid = () => {}; };
  }, [scene]);
  useEffect(() => { if (first) world.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }); }, []);
  const spot = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top + scene.band] as const; };
  useEffect(() => {
    const el = box.current!; let past = 0, rest: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => { e.preventDefault(); const [x, y] = spot(e), step = e.deltaMode === 1 ? 16 : 1; if (!e.ctrlKey && !e.metaKey) return scene.pan(-e.deltaX * step, -e.deltaY * step); const by = Math.exp(-Math.max(-60, Math.min(60, e.deltaY * step)) * .011); if (scene.near(by, x, y, Math.abs(e.deltaY) < 40)) { past += e.deltaY; clearTimeout(rest); rest = setTimeout(() => { past = 0; }, 260); if (past > 90) { past = 0; fn.current.out?.(); } } else past = 0; };
    el.addEventListener("wheel", wheel, { passive: false }); return () => { el.removeEventListener("wheel", wheel); clearTimeout(rest); };
  }, [scene]);

  // By hand: one finger moves it, two bring it nearer.
  const held = useRef(new Map<number, { x: number; y: number }>()), run = useRef({ far: 0, vx: 0, vy: 0, at: 0, d: 0 });
  const light = (at: ReturnType<Scene["pick"]>) => { const s = at?.station ?? null, l = at?.line ?? null; if (scene.hot !== s || scene.line !== l) { scene.hot = s; scene.line = l; box.current!.style.cursor = s || l ? "pointer" : ""; scene.touch(); } };
  // A step in a fixed order can be taken out of the line and put in elsewhere on it: pulled with a mouse, held first with a finger.
  const lift = useRef<{ id: string; at: string[]; i: number; put: (gap: number) => void; x: number; y: number; on: boolean; gap: number; wait?: ReturnType<typeof setTimeout> } | null>(null);
  const letGo = (keep: boolean) => { const l = lift.current; if (!l) return false; clearTimeout(l.wait); lift.current = null; if (!l.on) return false; const go = keep && l.gap >= 0 && l.gap !== l.i && l.gap !== l.i + 1; if (go) l.put(l.gap); scene.lower(); return true; };
  useEffect(() => { const key = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape" && lift.current?.on) { e.preventDefault(); e.stopPropagation(); letGo(false); } }; addEventListener("keydown", key, true); return () => { removeEventListener("keydown", key, true); clearTimeout(lift.current?.wait); lift.current = null; }; }, [scene]);
  const down = (e: PointerEvent) => { if (e.button) return; box.current!.setPointerCapture(e.pointerId); const [x, y] = spot(e); held.current.set(e.pointerId, { x, y }); const r = run.current; if (held.current.size === 1) Object.assign(r, { far: 0, vx: 0, vy: 0, at: e.timeStamp }); else { const [a, b] = [...held.current.values()]; r.d = Math.hypot(a!.x - b!.x, a!.y - b!.y); r.far = 99; letGo(false); return; }
    const on = scene.pick(x, y), o = on?.station ? fn.current.orders?.(on.station) : null; if (o && on?.station) { const l = lift.current = { ...o, id: on.station, x, y, on: false, gap: -1 } as NonNullable<typeof lift.current>; if (e.pointerType !== "mouse") l.wait = setTimeout(() => { if (lift.current === l && run.current.far < 5) { l.on = true; run.current.far = 99; scene.raise(l.id, 0, -6); } }, 340); } };
  const move = (e: PointerEvent) => {
    const [x, y] = spot(e), was = held.current.get(e.pointerId), r = run.current; if (!was) { if (e.pointerType === "mouse") light(scene.pick(x, y)); return; } const dx = x - was.x, dy = y - was.y; was.x = x; was.y = y; r.far += Math.hypot(dx, dy); if (r.far < 5) return; const l = lift.current; if (l && !l.on) { if (e.pointerType === "mouse") l.on = true; else { clearTimeout(l.wait); lift.current = null; } }
    if (l?.on) { scene.raise(l.id, x - l.x, y - l.y); l.gap = scene.gap(l.at, l.id); box.current!.style.cursor = "grabbing"; const w = box.current!.clientWidth; if (x < 40 || x > w - 40) { const by = x < 40 ? 8 : -8; scene.pan(by, 0); l.x += by; } return; }
    if (held.current.size === 1) { scene.pan(dx, dy); const dt = Math.max(4, e.timeStamp - r.at) / 1000, k = Math.min(1, dt * 18); r.vx += (dx / dt - r.vx) * k; r.vy += (dy / dt - r.vy) * k; r.at = e.timeStamp; box.current!.style.cursor = "grabbing"; }
    else { const [a, b] = [...held.current.values()], d = Math.hypot(a!.x - b!.x, a!.y - b!.y); if (r.d) { scene.pan(dx / 2, dy / 2); if (scene.near(d / r.d, (a!.x + b!.x) / 2, (a!.y + b!.y) / 2, true) && d < r.d * .7) fn.current.out?.(); } r.d = d; }
  };
  const up = (e: PointerEvent) => { if (!held.current.delete(e.pointerId)) return; const r = run.current; if (held.current.size) { r.d = 0; return; } box.current!.style.cursor = ""; if (letGo(e.type !== "pointercancel")) return; if (e.type === "pointercancel") return; if (r.far >= 5) { if (r.far < 90 && e.timeStamp - r.at > 60 || r.d) return; if (e.timeStamp - r.at < 60) scene.fling(r.vx, r.vy); return; } const at = scene.pick(...spot(e)); if (at) fn.current.pressed(at); };

  const plan = scene.plan, order = useMemo(() => { const n = new Map(path.stations.map((s, i) => [s.id, i])); return plan ? [...plan.placed].sort((a, b) => n.get(a.id)! - n.get(b.id)!) : []; }, [plan, path]);
  const go = (id: string | undefined) => { if (id) world.current?.querySelector<HTMLElement>(`[data-station="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); };
  /** On along the line, back along it, or to what stands above or below. */
  const keys = (e: KeyboardEvent, q: Placed) => {
    if (!plan || e.metaKey || e.ctrlKey || e.altKey) return; const k = e.key, seen = (id: string) => plan.by.has(id); let to: string | undefined;
    if (k === "ArrowRight") to = (path.lines.filter((l) => l.from === q.id && l.to !== q.station.in && seen(l.to)).sort((a, b) => (a.kind === "usual" ? 0 : 1) - (b.kind === "usual" ? 0 : 1))[0]?.to) ?? order[order.indexOf(q) + 1]?.id;
    else if (k === "ArrowLeft") to = path.lines.find((l) => l.to === q.id && seen(l.from))?.from ?? order[order.indexOf(q) - 1]?.id;
    else if (k === "ArrowDown" || k === "ArrowUp") { const way = k === "ArrowDown" ? 1 : -1; to = plan.placed.filter((x) => (x.y - q.y) * way > 8).sort((a, b) => Math.abs(a.x - q.x) * 1.6 + Math.abs(a.y - q.y) - Math.abs(b.x - q.x) * 1.6 - Math.abs(b.y - q.y))[0]?.id; }
    else if (k === "Home") to = order[0]?.id; else if (k === "End") to = order.at(-1)?.id; else return; e.preventDefault(); go(to);
  };
  const near = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey) return; if (e.key === "+" || e.key === "=") scene.near(1.35); else if (e.key === "-") scene.near(1 / 1.35); else if (e.key === "0") scene.fit(); else return; e.preventDefault(); };
  return <div ref={box} className="path-over" role="group" aria-label={label} aria-description="Arrow keys go along the line. Plus and minus bring it nearer or further, 0 shows all of it." onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => light(null)} onKeyDown={near}>
    <div ref={world} className="path-world">{order.map((q, i) => <button key={q.id} type="button" data-station={q.id} tabIndex={i ? -1 : 0} aria-label={spoken(path, q)} {...(q.folded || q.ground ? { "aria-expanded": !!q.ground } : {})} style={{ transform: `translate(${q.x - 20}px,${q.y - 20}px)` }}
      onFocus={(e) => { const el = e.currentTarget; for (const b of world.current!.querySelectorAll<HTMLElement>('[tabindex="0"]')) b.tabIndex = -1; el.tabIndex = 0; if (el.matches(":focus-visible")) { scene.ring = q.id; scene.show(q.id); } }} onBlur={() => { if (scene.ring === q.id) { scene.ring = null; scene.touch(); } }} onKeyDown={(e) => keys(e, q)} onClick={() => pressed({ station: q.id })} />)}</div>
  </div>;
}
