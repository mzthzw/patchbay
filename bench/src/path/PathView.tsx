// The same drawing standing by itself, in whatever box it is given: a page of its own, a version, a part of another page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "../css/path.css";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Path } from "../../../src/path/index.ts";
import { data, open } from "../data/state.ts";
import { face } from "../lib/measure.ts";
import { where } from "../lib/route.ts";
import { Failed, Icon, Tip, useSmall } from "../ui/index.ts";
import { logoFor, useLook, usePath } from "./data.ts";
import { Dock, DOCK } from "./Dock.tsx";
import { gapOf, onFlowPage, orderOf, spotOf, toGap, toStep } from "./edit.ts";
import { Over } from "./Over.tsx";
import { Scene } from "./scene.ts";
import { StationSheet } from "./Station.tsx";

/** Drawn as its box is, and drawn again only while something moves. */
export function useScene(path: Path | null, fit = false) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), scene = useMemo(() => { const s = new Scene(); s.band = 0; s.dock = fit ? 0 : DOCK.rest; s.t.x = s.t.to = 1; s.logo = logoFor(s); return s; }, []), n = face.use((s) => s.n), size = useRef({ w: 0, h: 0 }); useLook(scene);
  useLayoutEffect(() => { let id = 0, last = 0; const tick = (now: number) => { const dt = last ? Math.min(.034, Math.max(.004, (now - last) / 1000)) : 1 / 60; last = now; id = scene.frame(dt) ? requestAnimationFrame(tick) : 0; if (!id) last = 0; }; scene.wake = () => { if (!id) id = requestAnimationFrame(tick); }; scene.attach(canvas.current); return () => { cancelAnimationFrame(id); scene.wake = () => {}; scene.attach(null); }; }, [scene]);
  // Made to its size, up to half the window. What is unfolded later does not move the page.
  const high = () => { if (fit && box.current && scene.plan) box.current.style.height = `${scene.tall()}px`; };
  useLayoutEffect(() => { const el = box.current!; const look = () => { const r = { x: 0, y: 0, w: el.clientWidth, h: el.clientHeight }; if (!r.w) return; if (fit) scene.most = Math.max(220, Math.round(innerHeight / 2)); if (size.current.w === r.w && size.current.h === r.h) return; size.current = r; scene.rooms(r, r); high(); }; look(); const seen = new ResizeObserver(look); seen.observe(el); return () => seen.disconnect(); }, [scene]);
  useLayoutEffect(() => { if (path) { scene.setPath(path); high(); } }, [path, scene]); useEffect(() => { scene.again(); }, [n, scene]);
  return { scene, box, canvas };
}

/** `fit`: as high as what it shows, up to half the window, in place of filling its box. */
export function PathView({ path, fit = false, blueprint = null }: { path: Path; fit?: boolean; /** With it cases can be played in it. */ blueprint?: Blueprint | null }) {
  const small = useSmall(), [way, setWay] = useState<string | null>(null), { scene, box, canvas } = useScene(path, fit), [near, setNear] = useState<string | null>(null), [all, setAll] = useState(false), here = data.use((s) => s.name === path.agent ? s.sketch?.blueprint ?? s.agent?.blueprint ?? null : null), sheet = blueprint ?? here;
  // On the flow page the form is beside the picture, so a step or a gap opens there at once.
  const straight = (id: string) => { if (!onFlowPage()) return false; const spot = spotOf(sheet, path.stations.find((s) => s.id === id)), gap = gapOf(sheet, path, path.lines.find((l) => l.id === id)); if (spot) toStep(spot); else if (gap) toGap(gap); else return false; return true; };
  const orders = (id: string) => orderOf(sheet, path, id);
  return <div className="path-own" data-fit={fit || undefined}>
    <div className="path-plate" ref={box}><canvas ref={canvas} aria-hidden /><Over scene={scene} path={path} label={`The whole way through ${path.title}`} pressed={(at) => { const id = at.station ?? at.line; if (!id) return; if (at.line && scene.tried?.never.includes(at.line)) return setWay(at.line); if (at.station && !at.named && scene.has(id)) scene.fold(id); else if (!straight(id)) setNear(id); }} order={orders} />{!fit && blueprint && <Dock scene={scene} path={path} blueprint={blueprint} on small={small} line={way} />}</div>
    <div className="path-under"><span className="path-zoom"><Tip says="Further"><button type="button" className="quiet" aria-label="Further" onClick={() => scene.near(1 / 1.5)}><Icon name="minus" /></button></Tip><button type="button" className="path-all" onClick={() => scene.see()}>All of it</button><Tip says="Nearer"><button type="button" className="quiet" aria-label="Nearer" onClick={() => scene.near(1.5)}><Icon name="plus" /></button></Tip></span><button type="button" className="path-all" aria-pressed={all} onClick={() => { scene.all(!all); setAll(!all); }}>{all ? "Fold it again" : "Unfold everything"}</button></div>
    <StationSheet path={path} blueprint={sheet} id={near} agent={path.agent} close={() => setNear(null)} go={(id) => { scene.show(id); setNear(id); }} />
  </div>;
}

/** An address of its own while the bench is being built: /path/:agent. */
export default function Page() {
  const name = where.use((s) => s.route.part.agent ?? ""), bad = data.use((s) => s.agentBad), here = data.use((s) => s.name), { path, blueprint } = usePath(); useEffect(() => { open(name); }, [name]);
  return <><h1 className="sr">The way through {path?.title ?? name}</h1>{bad ? <Failed says={bad.says} again={() => open(name)} /> : path && here === name && path.stations.length ? <PathView path={path} blueprint={blueprint} /> : null}</>;
}
