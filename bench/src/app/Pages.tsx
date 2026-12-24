// The page on show and the one on its way out. A later screen comes in from the right, an earlier one from the left, and
// what is on both travels between them (travel.ts).
import { AnimatePresence, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { Component, startTransition, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { data, refresh } from "../data/state.ts";
import { BAR, drawerHeight, ui, useSmall } from "../data/ui.ts";
import { from, leaving, page, place, scrolls, type Route } from "../lib/route.ts";
import { Leaving } from "../lib/store.ts";
import { cx } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { load, view } from "./load.ts";
import type { View } from "./screens.ts";
import { unpack } from "./travel.ts";

/** A page on its way out keeps what it showed. */
function Stay({ children }: { children: ReactNode }) { const here = useIsPresent(), held = useRef({ now: false }); held.current.now = !here; return <Leaving value={held.current}>{children}</Leaving>; }
/** The board and the movement go first: what is on the page is made two frames after, in pieces that can be put off. */
function useSoon() { const [on, set] = useState(false); useEffect(() => { let f = requestAnimationFrame(() => { f = requestAnimationFrame(() => startTransition(() => set(true))); }); return () => cancelAnimationFrame(f); }, []); return on; }
/** Said only when something takes long enough to be noticed. */
export function Slow({ says = "Loading" }: { says?: string }) { const [on, set] = useState(false); useEffect(() => { const t = setTimeout(() => set(true), 350); return () => clearTimeout(t); }, []); return <p className="slow" role="status">{on ? says : ""}</p>; }

class Caught extends Component<{ children: ReactNode }, { bad: string }> {
  override state = { bad: "" };
  static getDerivedStateFromError(e: unknown) { return { bad: e instanceof Error ? e.message : String(e) }; }
  override render() { return this.state.bad ? <><h1>This page stopped</h1><p className="lead">Nothing you saved is lost. What it said: {this.state.bad}</p><button type="button" className="button" onClick={() => this.setState({ bad: "" })}>Open it again</button></> : this.props.children; }
}

let shown: HTMLDivElement | null = null;
leaving.add(() => { if (shown) scrolls.set(from(), shown.scrollTop); });

function Body({ route }: { route: Route }) {
  const box = useRef<HTMLDivElement>(null), drawer = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall), missing = data.use((s) => route.agent && s.name === route.agent ? s.agentBad : null), soon = useSoon(), { screen } = route;
  const [got, setGot] = useState<{ View?: View | undefined; bad?: string }>(() => screen ? { View: view(screen) } : {}), [tries, again] = useState(0), { View } = got;
  useEffect(() => { if (!screen || view(screen)) return; let on = true; load(screen).then((View) => on && startTransition(() => setGot({ View })), (e: Error) => on && setGot({ bad: e.message })); return () => { on = false; }; }, [screen, tries]);
  const up = soon && (!!View || !screen), low = route.agent || screen?.room === "board" ? BAR + (drawer ? drawerHeight(tall) : 0) : 0;
  useLayoutEffect(() => { const el = box.current; shown = el; return () => { if (shown === el) shown = null; }; }, []);
  useLayoutEffect(() => { if (!up) return; const y = scrolls.get(page()); if (y && box.current) box.current.scrollTop = y; if (box.current) unpack(box.current); }, [up]);
  const inside = !soon ? null : !screen ? <><h1>Nothing at this address</h1><p className="lead">{route.path}</p><Link to="/" className="button">Go home</Link></>
    : missing?.status === 404 ? <><h1>No agent called “{route.agent}”</h1><p className="lead">It may have been renamed or removed.</p><Link to="/" className="button">Go home</Link></>
    : missing ? <><h1>Not loaded</h1><Failed says={missing.says} again={refresh} /></>
    : got.bad ? <><h1>Not loaded</h1><Failed says="This page's own files did not arrive." again={() => { setGot({}); again(tries + 1); }} /></> : View ? <Caught><View scroller={box} /></Caught> : <Slow />;
  const style = { "--low": `${low}px` } as CSSProperties; if (screen?.room === "own" && View && !missing) return <div className="own" ref={box} style={style}>{inside}</div>;
  return <div className="scroll" ref={box} data-scroll><div className={cx("inner", screen?.room !== "board" && "inner-whole")} style={style}>{inside}</div></div>;
}

const WAY = { from: (d: number) => ({ x: d * 28, opacity: 0 }), here: { x: 0, opacity: 1 }, gone: (d: number) => ({ x: d * -28, opacity: 0 }) }, GO = { type: "spring", stiffness: 480, damping: 42, opacity: { duration: .14 } } as const;
export function Pages({ route }: { route: Route }) {
  const small = useSmall(), tab = ui.use((s) => s.tab), { screen } = route, board = screen?.room === "board", key = !screen ? "lost" : screen.step || screen.id === "guide" ? screen.id : [screen.id, ...Object.values(route.part)].join("/");
  const was = useRef({ key, at: place(route), way: 1 }); if (was.current.key !== key) { const at = place(route); was.current = { key, at, way: at < was.current.at ? -1 : 1 }; } const { way } = was.current;
  // Whoever was on something that has gone starts at the top of the new page.
  const first = useRef(true); useEffect(() => { if (first.current) { first.current = false; return; } const on = document.activeElement; if (!on || on === document.body || on.closest("[data-page]") && !on.closest(`[data-page="${CSS.escape(key)}"]`)) document.querySelector<HTMLElement>(`[data-page="${CSS.escape(key)}"]`)?.focus({ preventScroll: true }); }, [key]);
  return <AnimatePresence initial={false} custom={way}>
    <m.main key={key} id={board ? "guide" : "page-body"} data-page={key} tabIndex={-1} className={cx("page", board ? "page-board" : "page-whole", route.agent && "page-agent", board && small && "page-tabs")} hidden={small && board && tab !== "guide"} custom={way} variants={WAY} initial="from" animate="here" exit="gone" transition={GO}><Stay><Body route={route} /></Stay></m.main>
  </AnimatePresence>;
}
