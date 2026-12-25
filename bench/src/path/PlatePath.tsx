// The way through the agent on the board's panel. Shut: its few steps and the plugs at them. Pressed, or brought nearer: the
// panel grows over the whole width and the steps unfold where they are.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "../css/path.css";
import { drawerHeight, BAR, engine, ui, useSmall } from "../data/ui.ts";
import { face as type, fold, width } from "../lib/measure.ts";
import { useParam, where } from "../lib/route.ts";
import type { Blueprint } from "../data/api.ts";
import type { Plan } from "../board/plan.ts";
import { Icon, Tip } from "../ui/index.ts";
import { Against, Compare, useAgainst } from "./Against.tsx";
import { logoFor, useLook, usePath } from "./data.ts";
import { faceOf, type Face } from "./face.ts";
import { Dock, DOCK } from "./Dock.tsx";
import { orderOf } from "./edit.ts";
import { Over, type OverProps } from "./Over.tsx";
import { StationSheet } from "./Station.tsx";
import { baseAt, HEAD, lead, LOW, place, plate, ROW, type Item } from "./stage.ts";
import { data } from "../data/state.ts";
import type { Beat, Path, Station } from "../../../src/path/index.ts";

export interface Stood { path: Path; face: Face; items: Item[] }
/** The panel's face for what is on the board, or nothing while the agent does nothing yet. */
export function useFace(p: Plan, on: { key: string; id: string; name: string; side: Item["side"] }[], blueprint: Blueprint | undefined, inside: (side: Item["side"], w: number, h: number, k: number, small: boolean) => { jack: { x: number; y: number }; pivot: { x: number; y: number } }): Stood | null {
  const { path } = usePath(), n = type.use((s) => s.n);
  return useMemo(() => {
    if (!path || path.short.length < 2) return null; const as = new Map((blueprint?.platforms ?? []).map((x) => [x.id, x.alias ?? x.id])), side = (s: Item["side"]) => on.filter((i) => i.side === s), left = side("left"), right = side("right"), under = side("under")[0];
    const f = faceOf(path, { w: p.agent.w, h: p.agent.h, k: p.k, platforms: left.map((i) => as.get(i.id) ?? i.id), fronts: right.map((i) => i.id), ...(under ? { host: under.id } : {}) }); for (const i of left) { const a = as.get(i.id); if (a && a !== i.id && f.plugs.has(a)) f.plugs.set(i.id, f.plugs.get(a)!); }
    const said = (name: string) => Math.max(...(p.small ? fold(name, 60, 11).map((l) => width(l) * 11) : fold(name, 132, 14).map((l) => width(l) * 14 * p.k))), spot = (side: Item["side"], w: number, h: number) => { const q = inside(side, w, h, p.k, p.small); return { w, h, logo: q.pivot, jack: q.jack }; };
    const items: Item[] = [...left.map((i, n): Item => ({ key: i.key, side: "left", ...p.left[n]!, ...spot("left", p.strip.w, p.strip.h), name: said(i.name), as: as.get(i.id) ?? i.id })), ...right.map((i, n): Item => ({ key: i.key, side: "right", ...p.right[n]!, ...spot("right", p.front.w, p.strip.h), name: said(i.name) })), ...(under ? [{ key: under.key, side: "under" as const, x: p.host.x, y: p.host.y, ...spot("under", p.host.w, 62 * p.k), name: said(under.name) }] : [])];
    return { path, face: f, items };
  }, [path, p, on, blueprint?.platforms, n]);
}

// Where the board and the page beside it are two tabs, the picture is on the board's.
if (typeof window !== "undefined") {
  const asked = () => new URLSearchParams(where.get().search).get("path") === "open"; let was = asked(); if (was) ui.set({ tab: "board" });
  where.on(() => { const now = asked(); if (now && !was) ui.set({ tab: "board" }); was = now; });
}
export const useOpen = () => { const [v, set] = useParam("path"); return [v === "open", (on: boolean) => set(on ? "open" : undefined, on ? "push" : "replace")] as const; };

export function PlatePath({ stood, plan: p, agent }: { stood: Stood; plan: Plan; agent: string }) {
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), opener = useRef<HTMLButtonElement>(null), [open, setOpen] = useOpen(), drawer = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall), wide = ui.use((s) => s.wide), [near, setNear] = useState<string | null>(null), { path, face, items } = stood, two = useAgainst(path, open), shows = two.both?.path ?? path, letters = type.use((s) => s.n); useLook(plate); useEffect(() => { plate.again(); }, [letters]);
  useLayoutEffect(() => { plate.attach(canvas.current); plate.logo = logoFor(plate); baseAt(box.current?.closest(".plate")?.querySelector<HTMLElement>(".plate-ground") ?? null); const off = lead(); return () => { off(); plate.attach(null); plate.solid = false; baseAt(null); }; }, []);
  // Where it opens to: from edge to edge under the bars, with the pieces in a row above it and the controls below.
  const layer = () => box.current?.closest<HTMLElement>(".board-layer"), [to, setTo] = useState({ x: 0, y: 0, w: 800, h: 500, left: 0, all: 800, row: ROW });
  useLayoutEffect(() => { const el = layer(), bay = el?.closest<HTMLElement>(".bay"); if (!el || !bay) return; const look = () => { const a = el.getBoundingClientRect(), b = bay.getBoundingClientRect(); if (!b.width) return; /* On a phone the line that changes between guide and board lies over the top of it. */ const over = document.querySelector(".tabs-agent")?.getBoundingClientRect().bottom ?? 0, row = ROW + Math.max(0, over - Math.max(a.top, 0)), edge = b.width < 700 ? 8 : 18, y = row + HEAD(p.k), foot = BAR + (drawer ? drawerHeight(tall) : 0) + Math.max(62 * p.k, 56) + LOW + 8 + (b.width < 700 ? 44 : 0) /* there the controls have a row under the pieces */; setTo((was) => { const now = { x: b.left - a.left + edge, y, w: b.width - 2 * edge, h: Math.max(220, b.height - y - foot), left: b.left - a.left, all: b.width, row }; return Object.entries(now).every(([k, v]) => was[k as keyof typeof was] === v) ? was : now; }); }; look(); const seen = new ResizeObserver(look); seen.observe(bay); return () => seen.disconnect(); }, [p, drawer, tall, wide]);
  useLayoutEffect(() => { plate.dock = DOCK.rest; plate.over = two.both; plate.setPath(shows); plate.setFace(face); plate.rooms({ x: p.agent.x, y: p.agent.y, w: p.agent.w, h: p.agent.h }, to); place(items, p.k, p.small, to.row); }, [shows, face, items, p, to]);
  const was = useRef(open), ever = useRef(false), shown = useRef(false); ever.current ||= open;
  useLayoutEffect(() => {
    if (open && plate.t.x < .02) plate.fit(true); plate.t.to = open ? 1 : 0; if (!was.current && open || was.current && !open) { /* on its way */ } else plate.t.x = plate.t.to; plate.touch(); const page = document.querySelector<HTMLElement>("[data-page]"), l = layer(); l?.toggleAttribute("data-path", open); page?.toggleAttribute("inert", open); if (was.current && !open) { opener.current?.focus({ preventScroll: true }); two.stop(); } was.current = open; if (!open) { setNear(null); plate.hot = plate.line = plate.ring = null; }
    return () => { page?.removeAttribute("inert"); l?.removeAttribute("data-path"); };
  }, [open]);
  const tab = ui.use((s) => s.tab), small = useSmall(); useEffect(() => { if (open && small && tab !== "board") setOpen(false); }, [tab]);
  useEffect(() => { if (!open) return; const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[role=dialog]")) { e.preventDefault(); setOpen(false); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, [open]);
  useEffect(() => { const el = box.current!.closest<HTMLElement>(".plate"); if (!el || open) return; const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); if (e.deltaY < 0) setOpen(true); }; el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel); }, [open]);
  const sheet = data.use((s) => s.sketch?.blueprint ?? s.agent?.blueprint ?? null), [way, setWay] = useState<string | null>(null); if (open) shown.current = true;
  // What is played goes over the cables as well: out to a platform and back, in from the front, and the answer away.
  const calls = useMemo(() => { const of = new Map(items.map((i) => [i.as ?? i.key, i.key])), front = items.find((i) => i.side === "right")?.key; return (b: Beat, how: "in" | "out", s: Station | undefined) => { const key = s?.platform && of.get(s.platform); if (key && s.kind !== "ask") engine.pulse(key, "play", how === "in" ? "out" : b.state === "failed" ? "fail" : b.state === "refused" ? "no" : "back"); else if (front && how === "out" && s?.kind === "start" && s.on === "message") engine.pulse(front, "play", "in"); else if (front && how === "in" && s?.kind === "answer") engine.pulse(front, "play", "away"); }; }, [items]);
  const host = items.find((i) => i.side === "under");
  const pressed: OverProps["pressed"] = (at) => { if (at.way) return plate.turn(at.way, at.by!); const id = at.station ?? at.line; if (!id || two.press(id)) return; if (at.line && plate.tried?.never.includes(at.line)) return setWay(at.line); if (at.station && !at.named && plate.has(id)) plate.fold(id); else setNear(id); };
  return <div ref={box} className="path" data-open={open || undefined}>
    <canvas ref={canvas} aria-hidden />
    {open ? <div className="path-hand" style={{ top: plate.band, width: to.w, height: to.h - plate.band }}><Over scene={plate} path={shows} label={`The whole way through ${path.title}`} pressed={pressed} order={two.rev ? undefined : (id) => orderOf(sheet, path, id)} out={() => setOpen(false)} first={!was.current} />{small && <Nearer scene={plate} />}</div>
      : <button ref={opener} type="button" className="path-opener" aria-label={`Open the whole way through ${path.title}. ${path.short.map((id) => path.stations.find((s) => s.id === id)?.title).join(", then ")}`} onClick={() => setOpen(true)}><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M9.500 3H13v3.500M13 3 9.200 6.800M6.500 13H3V9.500M3 13l3.800-3.800" /></svg></button>}
    {shown.current && <div className="path-low" style={{ width: to.w, height: to.h }}><Dock scene={plate} path={path} blueprint={sheet} on={open && !two.rev} small={small || to.w < 760} reached={calls} line={way} jack={host ? host.w / 2 + 30 * p.k : 0} /><Against two={two} scene={plate} on={open} small={small || to.w < 760} jack={host ? host.w / 2 + 30 * p.k : 0} /></div>}
    <StationSheet path={shows} blueprint={sheet} id={near} agent={agent} close={() => setNear(null)} go={(id) => { plate.bring(id); setNear(id); }} />
  </div>;
}

/** Where the row below has no room for it: in the picture, at its edge. */
export const Nearer = ({ scene }: { scene: typeof plate }) => <span className="path-nearer"><button type="button" className="dock-press" aria-label="Nearer" onClick={() => scene.near(1.5)}><Icon name="plus" /></button><button type="button" className="dock-press" aria-label="Further" onClick={() => scene.near(1 / 1.5)}><Icon name="minus" /></button></span>;
/** Under the open panel: the ground it lies on, and what one does with it. Both are there while the panel is on its way. */
export function PathGround({ agent }: { agent: string }) { const [open] = useOpen(); return <div className="path-ground" data-on={open && !!agent || undefined} aria-hidden />; }
export function PathFoot({ low }: { low: number }) {
  const [open, setOpen] = useOpen(), [all, setAll] = useState(false), small = useSmall(), agent = data.use((s) => s.name), [against] = useParam("against"); useEffect(() => { if (!open) setAll(false); }, [open]);
  return <div className="path-foot" data-on={open || undefined} inert={!open} style={{ bottom: low + (small ? 6 : 12) }}>
    <button type="button" className="button" onClick={() => setOpen(false)}><Icon name="left" />{small ? "Back" : "Back to the panel"}</button>
    <span className="path-zoom">{!small && <Tip says="Further"><button type="button" className="quiet" aria-label="Further" onClick={() => plate.near(1 / 1.5)}><Icon name="minus" /></button></Tip>}<button type="button" className="path-all" onClick={() => plate.see()}>All of it</button>{!small && <Tip says="Nearer"><button type="button" className="quiet" aria-label="Nearer" onClick={() => plate.near(1.5)}><Icon name="plus" /></button></Tip>}</span>
    <button type="button" className="path-all" aria-pressed={all} onClick={() => { plate.all(!all); setAll(!all); }}>{all ? small ? "Fold" : "Fold it again" : small ? "Unfold" : "Unfold everything"}</button>
    {open && agent && !against && <Compare agent={agent} />}
  </div>;
}
