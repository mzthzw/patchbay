import { AnimatePresence, domAnimation, LazyMotion, MotionConfig } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Bar, Strand, useKeys } from "./app/Bar.tsx";
import { ClashDialog } from "./app/Clash.tsx";
import { Finder } from "./app/Finder.tsx";
import { Pages } from "./app/Pages.tsx";
import { Side } from "./app/Side.tsx";
import { Board } from "./board/Board.tsx";
import { data, quiet } from "./data/state.ts";
import { BAR, drawerHeight, engine, ui, useSmall } from "./data/ui.ts";
import { where } from "./lib/route.ts";
import { cx } from "./lib/words.ts";
import { Here } from "./ui/Here.tsx";
import { Icon } from "./ui/Icon.tsx";
import { Terminal } from "./terminal/Terminal.tsx";

const SPRING = { type: "spring", stiffness: 480, damping: 42 } as const;

function Notices({ low }: { low: number }) {
  const note = data.use((s) => s.notice), link = data.use((s) => s.link), had = data.use((s) => !!s.agents);
  // A page that never had its key says so where its contents would be. One that has lost it still shows them, so it is said here.
  const off = link === "down" ? "The server on this machine stopped answering. Trying again." : link === "shut" && had ? "This page no longer has its key. Run patchbay again and it opens a new one." : "";
  return <div className="notices" role="status" style={{ transform: `translateY(${-low}px)` }}><AnimatePresence mode="popLayout">{(note || off) && <m.div key={note ? note.id : link} className="notice" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }} transition={SPRING}>{note ? <><span>{note.says}</span>{note.undo && <button type="button" onClick={note.undo}>Undo</button>}<button type="button" aria-label="Close" onClick={quiet}><Icon name="close" size={14} /></button></> : <span>{off}</span>}</m.div>}</AnimatePresence></div>;
}

export function App() {
  const route = where.use((s) => s.route), title = data.use((s) => route.agent && s.name === route.agent ? s.agent?.blueprint.title : undefined), small = useSmall(), tab = ui.use((s) => s.tab), drawer = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall);
  const canvas = useRef<HTMLCanvasElement>(null), board = route.screen?.room === "board", met = useRef(board), name = route.screen?.name ?? "Nothing at this address", work = !!route.agent || board; met.current ||= board; useKeys();
  useLayoutEffect(() => { engine.attach(canvas.current); return () => engine.attach(null); }, []);
  useEffect(() => { document.title = [name, title, "Patchbay"].filter(Boolean).join(" | "); }, [name, title]);
  return <LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user">
    <a className="skip" href="#content" onClick={(e) => { e.preventDefault(); document.querySelector<HTMLElement>("[data-page]")?.focus(); }}>Skip to the page</a>
    <Bar route={route} /><Strand route={route} />
    {small && board && <div className={cx("tabs", route.agent && "tabs-agent")} role="tablist" aria-label="View">{(["guide", "board"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} aria-controls={t} onClick={() => ui.set({ tab: t })}>{t === "guide" ? name : "Board"}</button>)}<Here at={tab} /></div>}
    <Pages route={route} />
    <Side />
    {met.current && <div className={cx("bay", !route.agent && "bay-free", !board && "bay-off")} inert={!board}><Board /></div>}
    <canvas ref={canvas} className={cx("cables", (!board || small && tab !== "board") && "cables-off")} aria-hidden />
    <AnimatePresence initial={false}>{work && <m.div key="terminal" className="under" initial={{ y: BAR + 2 }} animate={{ y: 0 }} exit={{ y: BAR + 2 + (drawer ? drawerHeight(tall) : 0) }} transition={SPRING}><Terminal /></m.div>}</AnimatePresence>
    <Notices low={work && drawer ? drawerHeight(tall) : 0} />
    <Finder /><ClashDialog />
    <p className="sr" role="status">{name}{title ? `, ${title}` : ""}</p>
  </MotionConfig></LazyMotion>;
}
