// The same drawing standing by itself, in whatever box it is given: a page of its own, a version, a part of another page.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import "../css/path.css";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { NARROW, unfolded, type Both, type Path } from "../../../src/path/index.ts";
import { data, open } from "../data/state.ts";
import { face } from "../lib/measure.ts";
import { where } from "../lib/route.ts";
import { Failed, Icon, Tip, useSmall } from "../ui/index.ts";
import { Against, Compare, useAgainst } from "./Against.tsx";
import { logoFor, useCannot, useLook, usePath } from "./data.ts";
import { away, had, here as laidHere } from "./desk.ts";
import { Dock, DOCK } from "./Dock.tsx";
import { gapOf, onFlowPage, orderOf, spotOf, toGap, toStep } from "./edit.ts";
import { Over } from "./Over.tsx";
import { Scene } from "./scene.ts";
import { StationSheet } from "./Station.tsx";
import { tallFor, type Room } from "./work.ts";

/** Drawn as its box is, and drawn again only while something moves. */
export function useScene(path: Path | null, fit = false, both: Both | null = null) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), scene = useMemo(() => { const s = new Scene(); s.band = 0; s.dock = fit ? 0 : DOCK.rest; s.t.x = s.t.to = 1; s.logo = logoFor(s); return s; }, []), n = face.use((s) => s.n), size = useRef({ w: 0, h: 0 }); useLook(scene);
  useLayoutEffect(() => { let id = 0, last = 0; const tick = (now: number) => { const dt = last ? Math.min(.034, Math.max(.004, (now - last) / 1000)) : 1 / 60; last = now; id = scene.frame(dt) ? requestAnimationFrame(tick) : 0; if (!id) last = 0; }; scene.wake = () => { if (!id) id = requestAnimationFrame(tick); }; scene.attach(canvas.current); return () => { cancelAnimationFrame(id); scene.wake = () => {}; scene.attach(null); }; }, [scene]);
  useLayoutEffect(() => { const el = box.current!; const look = () => { const r = { x: 0, y: 0, w: el.clientWidth, h: el.clientHeight }; if (!r.w) return; if (size.current.w === r.w && size.current.h === r.h) return; size.current = r; scene.rooms(r, r); }; look(); const seen = new ResizeObserver(look); seen.observe(el); return () => seen.disconnect(); }, [scene]);
  useLayoutEffect(() => { scene.over = both; if (path) scene.setPath(path); }, [path, scene]); useEffect(() => { scene.again(); }, [n, scene]);
  return { scene, box, canvas };
}

/** As part of a page on a wide screen it is as high as the drawing needs while it is folded, up to six tenths of the window, and never lower than the style has it. */
const TALL = .6; let views = 0;
function useTall(path: Path, on: boolean, box: { current: HTMLDivElement | null }): number | undefined {
  const [tall, setTall] = useState<number>(), n = face.use((s) => s.n), lane = useMemo(() => `tall ${++views}`, []);
  useLayoutEffect(() => {
    const el = box.current; if (!on || !el) return setTall(undefined); let live = true, asked = ""; const most = () => Math.round(innerHeight * TALL), least = () => Math.max(240, Math.min(440, innerHeight * .42));
    const look = () => { const w = el.clientWidth, h = most(), key = `${w} ${h}`; if (!w || key === asked) return; asked = key; if (w < NARROW) return setTall(undefined); const room: Room = { open: [...unfolded(path)], w, h, flat: true }, got = (l: ReturnType<typeof laidHere>) => { if (live && key === asked) setTall(tallFor(l, least(), h)); }, l = had(path, room); if (l) got(l); else if (!away(lane, path, room, got)) got(laidHere(path, room)); };
    look(); const seen = new ResizeObserver(look); seen.observe(el); addEventListener("resize", look); return () => { live = false; seen.disconnect(); removeEventListener("resize", look); };
  }, [path, on, box, lane, n]); return tall;
}

/** `fit`: as part of a page, with a height of its own that is there before the picture is, in place of filling its box. */
export function PathView({ path, fit = false, blueprint = null }: ViewProps & { /** Null while it is on its way: the panel is there, with its first line. */ path: Path | null }) {
  const no = useCannot(); return path ? <Whole key={path.agent} path={path} fit={fit} blueprint={blueprint} /> : <div className="path-own" data-fit={fit || undefined} aria-busy={!no || undefined}><div className="path-plate" data-wait={!no || undefined}>{no && <p className="path-cannot">The way through it cannot be drawn: something in its file is not as it should be.</p>}</div><div className="path-under" /><p className="sr" role="status">{no ? "" : "The way through it is on its way"}</p></div>;
}
interface ViewProps { fit?: boolean; /** With it cases can be played in it. */ blueprint?: Blueprint | null }
function Whole({ path, fit = false, blueprint = null }: ViewProps & { path: Path }) {
  const small = useSmall(), [way, setWay] = useState<string | null>(null), two = useAgainst(path, true), shown = two.both?.path ?? path, { scene, box, canvas } = useScene(shown, fit, two.both), [near, setNear] = useState<string | null>(null), [all, setAll] = useState(false), [drawn, setDrawn] = useState(false), here = data.use((s) => s.name === path.agent ? s.sketch?.blueprint ?? s.agent?.blueprint ?? null : null), sheet = blueprint ?? here, tall = useTall(shown, fit && !small, box);
  useLayoutEffect(() => { let on = true; scene.ready(() => { if (on) setDrawn(true); }); return () => { on = false; }; }, [scene]);
  // On the flow page the form is beside the picture, so a step or a gap opens there at once.
  const straight = (id: string) => { if (!onFlowPage()) return false; const spot = spotOf(sheet, path.stations.find((s) => s.id === id)), gap = gapOf(sheet, path, path.lines.find((l) => l.id === id)); if (spot) toStep(spot); else if (gap) toGap(gap); else return false; return true; };
  const orders = (id: string) => orderOf(sheet, path, id);
  return <div className="path-own" data-fit={fit || undefined}>
    <div className="path-plate" ref={box} style={tall ? { height: tall } : undefined} data-wait={!drawn || undefined}><canvas ref={canvas} aria-hidden /><Over scene={scene} path={shown} label={`The whole way through ${path.title}`} pressed={(at) => { if (at.way) return scene.turn(at.way, at.by!); const id = at.station ?? at.line; if (!id || two.press(id)) return; if (at.line && scene.tried?.never.includes(at.line)) return setWay(at.line); if (at.station && !at.named && scene.has(id)) scene.fold(id); else if (!straight(id)) setNear(id); }} order={two.rev ? undefined : orders} />{!fit && blueprint && <Dock scene={scene} path={path} blueprint={blueprint} on={!two.rev} small={small} line={way} />}<Against two={two} scene={scene} small={small} on /></div>
    <div className="path-under">{drawn && <><span className="path-zoom"><Tip says="Further"><button type="button" className="quiet" aria-label="Further" onClick={() => scene.near(1 / 1.5)}><Icon name="minus" /></button></Tip><button type="button" className="path-all" onClick={() => scene.see()}>All of it</button><Tip says="Nearer"><button type="button" className="quiet" aria-label="Nearer" onClick={() => scene.near(1.5)}><Icon name="plus" /></button></Tip></span><button type="button" className="path-all" aria-pressed={all} onClick={() => { scene.all(!all); setAll(!all); }}>{all ? small ? "Fold" : "Fold it again" : small ? "Unfold" : "Unfold everything"}</button>{two.rev ? null : <Compare agent={path.agent} />}</>}</div>
    <StationSheet path={shown} blueprint={sheet} id={near} agent={path.agent} close={() => setNear(null)} go={(id) => { scene.bring(id); setNear(id); }} />
  </div>;
}

/** An address of its own while the bench is being built: /path/:agent. */
export default function Page() {
  const name = where.use((s) => s.route.part.agent ?? ""), bad = data.use((s) => s.agentBad), here = data.use((s) => s.name), { path, blueprint } = usePath(); useEffect(() => { open(name); }, [name]);
  return <><h1 className="sr">The way through {path?.title ?? name}</h1>{bad ? <Failed says={bad.says} again={() => open(name)} /> : path && here === name && path.stations.length ? <PathView path={path} blueprint={blueprint} /> : null}</>;
}
