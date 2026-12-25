import { animate, AnimatePresence, useMotionValue, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { memo, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type PointerEvent as RPointer } from "react";
import { data, say, stop, useTalk, type Line } from "../data/state.ts";
import { drawerHeight, setDrawer, ui } from "../data/ui.ts";
import { clock, cx } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";

const SPRING = { type: "spring", stiffness: 420, damping: 38, mass: .9 } as const, BLOCK = 40;

/** Forty lines at a time, so the browser can skip the ones out of sight. */
const Block = memo(function Block({ lines }: { lines: Line[] }) { return <div className="log-block" style={{ containIntrinsicSize: `auto ${lines.length * 20}px` }}>{lines.map((l) => <p key={l.n} className={`log-${l.kind}`} title={clock(l.at)}>{l.text}</p>)}</div>; }, (a, b) => a.lines.length === b.lines.length && a.lines[0] === b.lines[0] && a.lines.at(-1) === b.lines.at(-1));

export function Terminal() {
  const open = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall), high = drawerHeight(tall), talk = useTalk(), link = data.use((s) => s.link), name = data.use((s) => s.name), calm = useReducedMotion();
  const y = useMotionValue(open ? 0 : high), log = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null), pinned = useRef(true), [text, setText] = useState(""); const going = talk.run?.state === "started";
  useEffect(() => { const a = animate(y, open ? 0 : high, calm ? { duration: 0 } : SPRING); return () => a.stop(); }, [open, high, calm, y]);
  useLayoutEffect(() => { if (open && pinned.current && log.current) log.current.scrollTop = log.current.scrollHeight; }, [talk.lines, open]);
  const pull = (e: RPointer) => {
    if (e.button || (e.target as HTMLElement).closest("button.text,button.stop")) return; const y0 = e.clientY, from = y.get(); let moved = false, last = y0, speed = 0, t = e.timeStamp;
    const move = (e: PointerEvent) => { if (!moved && Math.abs(e.clientY - y0) < 5) return; moved = true; speed = (e.clientY - last) / Math.max(1, e.timeStamp - t); last = e.clientY; t = e.timeStamp; y.stop(); y.set(Math.max(0, Math.min(high, from + e.clientY - y0))); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); if (!moved) return; const eat = (c: Event) => { c.preventDefault(); c.stopPropagation(); }; addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, { capture: true }), 0); const to = Math.abs(speed) > .35 ? speed < 0 : y.get() < high / 2; setDrawer(to); animate(y, to ? 0 : high, { ...SPRING, velocity: speed * 1000 }); };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  const send = (e: FormEvent) => { e.preventDefault(); if (!text.trim()) return; pinned.current = true; void say(text.trim()); setText(""); };
  const last = talk.lines.at(-1); const off = link === "down" || link === "shut", now = link === "down" ? "The server on this machine stopped answering. Trying again." : link === "shut" ? "Nothing is heard here without the key." : last?.text ?? "Nothing yet.";
  const blocks: Line[][] = []; for (let i = 0; i < talk.lines.length; i += BLOCK) blocks.push(talk.lines.slice(i, i + BLOCK));
  return <m.section className="drawer" aria-label="Terminal" style={{ y, height: high + 36 }}>
    <div className="drawer-bar" onPointerDown={pull}>
      <button type="button" className="drawer-line" aria-expanded={open} aria-controls="log" onClick={() => setDrawer(!open)}><Icon name={open ? "down" : "up"} /><b>Terminal</b>
        <span className="drawer-now"><AnimatePresence initial={false} mode="popLayout"><m.span key={open ? "open" : off ? link : last?.n ?? 0} initial={{ y: calm ? 0 : 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: calm ? 0 : -12, opacity: 0 }} transition={{ type: "spring", stiffness: 500, damping: 40 }} className={cx(last?.kind === "error" && !off && "log-error")}>{open ? "" : now}</m.span></AnimatePresence></span></button>
      {going && !off && <><span className="caret" aria-hidden /><button type="button" className="stop" onClick={stop}><Icon name="stop" />Stop</button></>}
    </div>
    <div className="drawer-body" inert={!open}>
      <div className="log" id="log" ref={log} role="log" aria-label="Terminal output" aria-live="off" tabIndex={0} onScroll={(e) => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30; }}>{blocks.length ? blocks.map((b) => <Block key={b[0]!.n} lines={b} />) : <p className="log-output">Nothing yet.</p>}</div>
      <form className="tell" onSubmit={send}><input ref={field} className="field" value={text} onChange={(e) => setText(e.target.value)} aria-label="Ask for a change" placeholder={name ? "Ask for a change" : "Open an agent first"} disabled={!name} autoComplete="off" /><button type="submit" className="button">Send</button></form>
    </div>
  </m.section>;
}
