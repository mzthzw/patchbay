import { AnimatePresence, domAnimation, LazyMotion, MotionConfig, useIsPresent } from "motion/react";
import * as m from "motion/react-m";
import { startTransition, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Board } from "./board/Board.tsx";
import { data, quiet, refresh } from "./data/state.ts";
import { BAR, drawerHeight, engine, setGround, ui, useSmall } from "./data/ui.ts";
import { guide } from "./data/guide.ts";
import { at, go, guideAt, place, STEPS, where, type Route } from "./lib/route.ts";
import { Leaving } from "./lib/store.ts";
import { cx } from "./lib/words.ts";
import { Here } from "./ui/Here.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Link } from "./ui/Link.tsx";
import { Failed } from "./ui/Parts.tsx";
import Guide from "./steps/Guide.tsx";
import Job, { Start } from "./steps/Job.tsx";
import Platforms from "./steps/Platforms.tsx";
import { Terminal } from "./terminal/Terminal.tsx";

const VIEWS: Record<string, (p: { scroller: RefObject<HTMLDivElement | null> }) => ReactNode> = { job: Job, platforms: Platforms };

function Top({ route }: { route: Route }) {
  const agent = data.use((s) => s.agent), agents = data.use((s) => s.agents), name = data.use((s) => s.name), ground = ui.use((s) => s.ground), step = route.view === "step" ? route.step : route.view === "guide" ? "guide" : ""; const w = guide.use((s) => s.name === name ? s.where : null), asks = step === "guide" ? w?.next?.step : undefined;
  return <header className="top">
    <Link to="/" className="brand"><svg width="22" height="22" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden><circle cx="7.5" cy="9" r="4.6" /><circle cx="24.5" cy="9" r="4.6" /><path d="M7.5 13.6c0 17 17 17 17 0" /></svg>Patchbay</Link>
    {agents && agents.length > 0 && <label className="which"><span className="sr">Agent</span><select value={name} onChange={(e) => go(!e.target.value ? "/" : step === "guide" ? guideAt(e.target.value) : at(e.target.value, step || "job"))}>{name && !agents.some((a) => a.name === name) && <option value={name}>{agent?.blueprint.title ?? name}</option>}{agents.map((a) => <option key={a.name} value={a.name}>{a.title}</option>)}<option value="">New agent</option></select><Icon name="down" /></label>}
    <nav className="steps" aria-label="Steps"><ul>{name && <li><Link to={guideAt(name, route.view === "step" ? route.step : undefined)} aria-current={step === "guide" ? "step" : undefined}>Guide{!!w?.left && <span className="left"><span className="sr">, </span>{w.left}<span className="sr"> questions left</span></span>}</Link></li>}{name && STEPS.map((s) => { const left = agent?.problems.filter((p) => p.step === s.id) ?? []; return <li key={s.id}><Link to={at(name, s.id)} aria-current={s.id === step ? "step" : undefined} className={asks === s.id ? "asks" : undefined}>{s.name}{left.length > 0 && <span className="left" title={left.map((p) => p.says).join("\n")}><span className="sr">, </span>{left.length}<span className="sr"> to finish</span></span>}</Link></li>; })}<Here at={step + STEPS.length} /></ul></nav>
    <button type="button" className="quiet" aria-label={ground === "dark" ? "Light ground" : "Dark ground"} title={ground === "dark" ? "Light ground" : "Dark ground"} onClick={() => setGround(ground === "dark" ? "light" : "dark")}><Icon name={ground === "dark" ? "sun" : "moon"} /></button>
  </header>;
}

/** A view that is on its way out keeps what it showed. */
function Stay({ children }: { children: ReactNode }) { const here = useIsPresent(), held = useRef({ now: false }); held.current.now = !here; return <Leaving value={held.current}>{children}</Leaving>; }
/** The board goes first: a step's own page is made on the frame after, in pieces that can be put off. */
function useSoon() { const [on, set] = useState(false); useEffect(() => { let f = requestAnimationFrame(() => { f = requestAnimationFrame(() => startTransition(() => set(true))); }); return () => cancelAnimationFrame(f); }, []); return on; }

function Step({ route }: { route: Route }) {
  const scroller = useRef<HTMLDivElement>(null), bad = data.use((s) => s.agentBad), drawer = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall); const View = route.view === "step" ? VIEWS[route.step] : undefined, soon = useSoon();
  return <div className="scroll" ref={scroller} data-scroll><div className="inner" style={{ paddingBottom: 72 + (drawer ? drawerHeight(tall) : 0), "--low": `${BAR + (drawer ? drawerHeight(tall) : 0)}px` } as CSSProperties}>
    {!soon ? null : bad?.status === 404 ? <><h1>No agent called “{"agent" in route ? route.agent : ""}”</h1><Link to="/" className="button">See the agents</Link></> : bad ? <><h1>Not loaded</h1><Failed says={bad.says} again={refresh} /></> : route.view === "start" ? <Start scroller={scroller} /> : route.view === "guide" ? <Guide /> : View ? <View scroller={scroller} /> : route.view === "lost" ? <><h1>Nothing at this address</h1><p className="lead">{route.path}</p><Link to="/" className="button">Go to the start</Link></> : null}
  </div></div>;
}

export function App() {
  const route = where.use((s) => s.route), agent = data.use((s) => s.agent), note = data.use((s) => s.notice), link = data.use((s) => s.link), small = useSmall(), tab = ui.use((s) => s.tab), drawer = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall);
  const canvas = useRef<HTMLCanvasElement>(null), was = useRef(0), way = useRef(1), key = route.view === "step" ? route.step : route.view, here = place(route); if (here !== was.current) { way.current = here > was.current ? 1 : -1; was.current = here; }
  useLayoutEffect(() => { engine.attach(canvas.current); return () => engine.attach(null); }, []);
  useEffect(() => { if (route.view === "agent") go(at(route.agent, "job"), "replace"); }, [route]);
  useEffect(() => { const s = STEPS.find((x) => x.id === key); document.title = [s?.name ?? (key === "guide" ? "Guide" : undefined), agent?.blueprint.title, "Patchbay"].filter(Boolean).join(" | "); }, [key, agent?.blueprint.title]);
  return <LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">
    <a className="skip" href="#guide">Skip to the step</a>
    <Top route={route} />
    {small && <div className="tabs" role="tablist" aria-label="View">{(["guide", "board"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} aria-controls={t} onClick={() => ui.set({ tab: t })}>{t === "guide" ? STEPS.find((s) => s.id === key)?.name ?? (key === "start" ? "Job" : key === "guide" ? "Guide" : "Page") : "Board"}</button>)}<Here at={tab} /></div>}
    <main className="main">
      <section className="guide" id="guide" tabIndex={-1} aria-label="Guide" hidden={small && tab !== "guide"}><AnimatePresence initial={false} custom={way.current}>
        <m.div key={key} className="step" custom={way.current} variants={{ from: (d: number) => ({ x: d * 28, opacity: 0 }), here: { x: 0, opacity: 1 }, gone: (d: number) => ({ x: d * -28, opacity: 0 }) }} initial="from" animate="here" exit="gone" transition={{ type: "spring", stiffness: 480, damping: 42, opacity: { duration: .14 } }}><Stay><Step route={route} /></Stay></m.div>
      </AnimatePresence></section>
      <Board />
    </main>
    <canvas ref={canvas} className={cx("cables", small && tab !== "board" && "cables-off")} aria-hidden />
    <Terminal />
    <div className="notices" role="status" style={{ transform: `translateY(${drawer ? -drawerHeight(tall) : 0}px)` }}><AnimatePresence mode="popLayout">{(note || link === "down") && <m.div key={note ? note.id : "down"} className="notice" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }} transition={{ type: "spring", stiffness: 480, damping: 38 }}>{note ? <><span>{note.says}</span>{note.undo && <button type="button" onClick={note.undo}>Undo</button>}<button type="button" aria-label="Close" onClick={quiet}><Icon name="close" size={14} /></button></> : <span>The server on this machine stopped answering. Trying again.</span>}</m.div>}</AnimatePresence></div>
  </MotionConfig></LazyMotion>;
}
