// The column: who answers, the record, and where to write. One conversation with the person's own session in the terminal, so
// what is said there comes up here and the other way about.
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as Press, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { ChatProps } from "../app/side.ts";
import { where, go, parse } from "../lib/route.ts";
import { calm, useSmall } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { BAR, drawerHeight, keep, ui } from "../data/ui.ts";
import { Copy, CopyLine } from "../ui/Copy.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, type Item } from "../ui/Menu.tsx";
import { Box, bringDrop, isFiles } from "./Box.tsx";
import { begin, choose, earlier, LEAST, room, tag, talk, width } from "./store.ts";
import { Going, One } from "./Turns.tsx";
import { called } from "./who.ts";
import "./talk.css";

const money = (n: number) => `$${n < 10 && n % 1 ? n.toFixed(2) : Math.round(n)}`;

/** Who takes the next message, drawn as a plug: in its socket, or pulled out. */
function Who({ join, joining }: { join: () => void; joining: boolean }) {
  const who = talk.use((s) => s.who), link = talk.use((s) => s.link), working = talk.use((s) => !!s.live); if (!who) return <div className="tk-who"><span className="tk-plug" aria-hidden><i /></span><p>{link === "down" ? "Not connected" : ""}</p></div>;
  const here = link === "up" && (who.carrier === "joined" ? who.sessions.length > 0 : who.carrier !== "none"), says = link === "down" ? "Not connected" : here ? called(who.carrier, who.name, who.sessions.length) : "No session";
  const items: Item[] = [{ head: "Who answers" }, ...who.offers.map((o): Item => ({ says: o.kind === "none" ? "Nobody, without a model" : called(o.kind, o.name, who.sessions.length), on: o.kind === who.carrier, off: o.ready ? undefined : o.says ?? "Not there", act: () => void choose(o.kind) })), "line", { says: "Join from a terminal", act: join }, ...(who.limit && parse("/settings").view !== "lost" ? [{ says: "Limit for a day", note: `${money(who.spent)} of ${money(who.limit)} spent`, act: () => go("/settings") }] : [])];
  return <div className="tk-who"><span className={cx("tk-plug", here && "tk-in", working && "tk-works")} aria-hidden><i /></span><p>{says}{link !== "down" && !here && who.carrier === "none" && <small>Answers without a model</small>}{link === "down" && <small>Trying again</small>}</p>
    {!here && link !== "down" && !joining && <button type="button" className="text" onClick={join}>Join one</button>}<Menu label="Who answers" items={items} /></div>;
}
function Join({ close }: { close: (() => void) | undefined }) {
  const j = talk.use((s) => s.who?.join), resume = talk.use((s) => s.who?.resume); if (!j) return null;
  return <section className="tk-join" aria-label="Join from a terminal"><p>{j.says}</p><CopyLine text={j.type} what="it" /><p>Or open one. The command is copied, and pasted in a terminal.</p><ul>{[...(resume ? [{ name: "The one started here", command: resume }] : []), ...j.open].map((o) => <li key={o.name}><span>{o.name}</span><Copy text={o.command} what={`the command for ${o.name}`} says="Copy command" /></li>)}</ul>{close && <button type="button" className="quiet tk-shut" aria-label="Close this" onClick={close}><Icon name="close" size={14} /></button>}</section>;
}

/** Keeps to the end as things come, for as long as the person is there. */
function useEnd(box: RefObject<HTMLElement | null>, inner: RefObject<HTMLElement | null>) {
  const at = useRef(true), frame = useRef(0), last = useRef(0), [away, setAway] = useState(false);
  const end = useCallback((now = false) => {
    const el = box.current; if (!el) return; at.current = true; setAway(false); cancelAnimationFrame(frame.current); if (now || calm()) { el.scrollTop = el.scrollHeight; last.current = el.scrollTop; return; }
    let was = performance.now(); const go = (t: number) => { const dt = Math.min(.05, (t - was) / 1000), to = el.scrollHeight - el.clientHeight, left = to - el.scrollTop; was = t; if (!at.current) return; if (left < 1) { el.scrollTop = to; last.current = el.scrollTop; return; } el.scrollTop += Math.max(1, left * (1 - Math.exp(-dt * 14))); last.current = el.scrollTop; frame.current = requestAnimationFrame(go); }; frame.current = requestAnimationFrame(go);
  }, []);
  useLayoutEffect(() => {
    const el = box.current, list = inner.current; if (!el || !list) return; el.scrollTop = el.scrollHeight; last.current = el.scrollTop; let tall = el.clientHeight;
    const scrolled = () => { const y = el.scrollTop, near = el.scrollHeight - el.clientHeight - y < 24; if (y < last.current - 1 && !near) { at.current = false; cancelAnimationFrame(frame.current); } else if (near) at.current = true; last.current = y; setAway(el.scrollHeight - el.clientHeight - y > 160 && !at.current); };
    const grew = new ResizeObserver(() => { if (!at.current) { setAway(el.scrollHeight - el.clientHeight - el.scrollTop > 160); return; } const small = el.clientHeight !== tall; tall = el.clientHeight; end(small); });
    el.addEventListener("scroll", scrolled, { passive: true }); grew.observe(list); grew.observe(el); return () => { cancelAnimationFrame(frame.current); el.removeEventListener("scroll", scrolled); grew.disconnect(); };
  }, []);
  return { end, away };
}

const FEW = 40, day = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dayName = (t: number) => { const n = Math.round((day(Date.now()) - day(t)) / 86400e3); return n === 0 ? "Today" : n === 1 ? "Yesterday" : new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(n > 300 ? { year: "numeric" } : {}) }); };
function Record() {
  const turns = talk.use((s) => s.turns), first = talk.use((s) => s.first), live = talk.use((s) => s.live), who = talk.use((s) => s.who), sent = talk.use((s) => s.sent), cut = talk.use((s) => s.cut), ready = talk.use((s) => s.ready), bad = talk.use((s) => s.bad), busy = talk.use((s) => s.busy);
  const box = useRef<HTMLDivElement>(null), inner = useRef<HTMLOListElement>(null), { end, away } = useEnd(box, inner), [most, setMost] = useState(FEW), from = Math.max(0, turns.length - most), waiting = new Set(who?.waiting);
  // Those further up are made when somebody goes up to them, and what is being read stays where it is.
  const held = useRef<{ id: string; top: number } | null>(null), up = () => { const el = box.current, row = el?.querySelector<HTMLElement>("[data-turn]"); if (!el || !row || el.scrollTop > 700 || held.current) return; if (!from && first <= 1) return; held.current = { id: row.dataset.turn!, top: row.getBoundingClientRect().top }; if (from) setMost((m) => m + FEW); else void earlier().then(() => setMost((m) => m + FEW)); };
  useLayoutEffect(() => { const h = held.current, row = h && box.current?.querySelector<HTMLElement>(`[data-turn="${CSS.escape(h.id)}"]`); if (!h) return; held.current = null; if (row) box.current!.scrollTop += row.getBoundingClientRect().top - h.top; }, [most]);
  // Back at the end, those far above are let go again.
  useEffect(() => { if (away || most <= FEW * 3) return; const t = setTimeout(() => { const el = box.current; if (el && el.scrollHeight - el.clientHeight - el.scrollTop < 24) { setMost(FEW); requestAnimationFrame(() => end(true)); } }, 1500); return () => clearTimeout(t); }, [away, most, turns.length]);
  const count = useRef(sent.length); useEffect(() => { if (sent.length > count.current) end(); count.current = sent.length; }, [sent.length]);
  return <div className="tk-record"><div ref={box} className="tk-scroll" onScroll={up} tabIndex={0} role="region" aria-label="What was said and done">
    {ready && !turns.length && !sent.length && !bad && <p className="tk-none">Nothing said yet. Write here or in the terminal: it is one conversation, and what is changed shows on the page.</p>}
    {bad && !turns.length && <p className="tk-none">{bad} Trying again.</p>}{busy === "earlier" && <p className="tk-none" role="status">Reading what came before</p>}
    <ol ref={inner}>{turns.slice(from).map((t, i) => { const was = turns[from + i - 1], new_ = !was ? day(t.at) !== day(Date.now()) : day(was.at) !== day(t.at); return <Fragment key={t.id}>{new_ && <li className="tk-day"><h3>{dayName(t.at)}</h3></li>}<One t={t} live={live?.set === t.id ? live : null} waits={waiting.has(t.id)} cut={cut[t.id]} /></Fragment>; })}{sent.map((m) => <Going key={m.id} m={m} />)}</ol>
  </div>{away && <button type="button" className="tk-last" onClick={() => end()}><Icon name="down" size={14} />Latest</button>}</div>;
}

/** Words picked out on the page, with one thing to do with them. */
const pickedNow = () => { const s = getSelection(), text = s?.toString().replace(/\s+/g, " ").trim() ?? "", el = s?.anchorNode?.parentElement; if (!s || s.isCollapsed || text.length < 3 || !el?.closest("[data-page]")) return null; return { text: text.slice(0, 2000), rect: s.getRangeAt(0).getBoundingClientRect(), part: el.closest<HTMLElement>("[data-part]")?.dataset.part }; };
const about = (p: { text: string; part?: string | undefined }) => { const { agent } = where.get().route; tag({ kind: "words", says: p.text.slice(0, 80), words: p.text, ...(agent ? { agent } : {}), ...(p.part ? { at: p.part } : {}) }); getSelection()?.removeAllRanges(); };
function Picked() {
  const [p, set] = useState<ReturnType<typeof pickedNow>>(null), down = useRef(false);
  useEffect(() => {
    const look = () => { if (!down.current) set(pickedNow()); }, press = (e: PointerEvent) => { if ((e.target as Element).closest?.(".tk-picked")) return; down.current = true; set(null); }, lift = () => { down.current = false; setTimeout(look); }, away = () => set(null);
    document.addEventListener("selectionchange", look); addEventListener("pointerdown", press, true); addEventListener("pointerup", lift, true); addEventListener("pointercancel", lift, true); addEventListener("scroll", away, true); return () => { document.removeEventListener("selectionchange", look); removeEventListener("pointerdown", press, true); removeEventListener("pointerup", lift, true); removeEventListener("pointercancel", lift, true); removeEventListener("scroll", away, true); };
  }, []);
  if (!p) return null; const over = p.rect.top > 96; return createPortal(<button type="button" className="tk-picked" style={{ left: Math.max(8, Math.min(innerWidth - 150, p.rect.left + p.rect.width / 2 - 70)), top: over ? p.rect.top - 40 : p.rect.bottom + 8 }} onMouseDown={(e) => e.preventDefault()} onClick={() => { about(p); set(null); }}>Ask about this</button>, document.body);
}

/** How much of the foot of the window the Terminal bar has, which is there with an agent or the board. */
function useFoot() { const work = where.use((s) => !!s.route.agent || s.route.screen?.room === "board"), open = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall); return work ? BAR + (open ? drawerHeight(tall) : 0) : 0; }

/** The edge of the column, to pull. */
function Edge() {
  const el = useRef<HTMLDivElement>(null), [n, set] = useState(0), now = () => el.current?.closest<HTMLElement>(".side")?.offsetWidth ?? 0; useEffect(() => { const f = () => set(now()); f(); addEventListener("resize", f); return () => removeEventListener("resize", f); }, []);
  const put = (w: number) => { const got = width(w); keep("column", String(got)); set(got || now()); };
  const keys = (e: KeyboardEvent) => { const w = now(), by = e.shiftKey ? 64 : 16, to = e.key === "ArrowLeft" ? w + by : e.key === "ArrowRight" ? w - by : e.key === "Home" ? LEAST : e.key === "End" ? room() : null; if (to === null) return; e.preventDefault(); put(to); };
  const press = (e: Press<HTMLDivElement>) => { if (e.button) return; e.preventDefault(); const me = e.currentTarget, off = me.closest(".side")!.getBoundingClientRect().left - e.clientX, right = innerWidth; let f = 0, x = e.clientX; me.setPointerCapture(e.pointerId); me.dataset.on = "";
    const move = (v: PointerEvent) => { x = v.clientX; f ||= requestAnimationFrame(() => { f = 0; width(right - x - off); }); }, up = () => { cancelAnimationFrame(f); delete me.dataset.on; me.removeEventListener("pointermove", move); me.removeEventListener("pointerup", up); me.removeEventListener("pointercancel", up); put(now()); }; me.addEventListener("pointermove", move); me.addEventListener("pointerup", up); me.addEventListener("pointercancel", up); };
  return <div ref={el} className="tk-edge" role="separator" aria-orientation="vertical" aria-label="Width of the chat" aria-valuenow={n} aria-valuemin={LEAST} aria-valuemax={Math.round(typeof innerWidth === "undefined" ? 720 : room())} tabIndex={0} onKeyDown={keys} onPointerDown={press} onDoubleClick={() => put(0)} />;
}

export default function Chat({ asked }: ChatProps) {
  const small = useSmall(), aloud = talk.use((s) => s.aloud), who = talk.use((s) => s.who), none = talk.use((s) => s.ready && !s.turns.length && !s.sent.length), [open, setOpen] = useState(false), [over, setOver] = useState(false), deep = useRef(0), foot = useFoot();
  const nobody = !!who && !who.sessions.length, joining = nobody && (open || none || who.carrier === "joined" && who.waiting.length > 0);
  useState(begin); useEffect(() => { if (!nobody) setOpen(false); }, [nobody]);
  // Opened with words picked out on the page: it is about those.
  useLayoutEffect(() => { const p = asked ? pickedNow() : null; if (p) about(p); }, [asked]);
  return <div className="tk" style={{ bottom: foot }} onDragEnter={(e) => { if (isFiles(e.dataTransfer)) { e.preventDefault(); deep.current++; setOver(true); } }} onDragOver={(e) => { if (isFiles(e.dataTransfer)) { e.preventDefault(); e.stopPropagation(); } }} onDragLeave={() => { if (over && --deep.current <= 0) { deep.current = 0; setOver(false); } }} onDrop={(e) => { if (!isFiles(e.dataTransfer)) return; e.preventDefault(); e.stopPropagation(); deep.current = 0; setOver(false); void bringDrop(e.dataTransfer); }}>
    {!small && <Edge />}<Who join={() => setOpen(true)} joining={joining} />{joining && <Join close={open ? () => setOpen(false) : undefined} />}<Record /><Box asked={asked} />{!small && <Picked />}
    <p className="sr" role="status">{aloud}</p>{over && <p className="tk-over">Let go to bring it in</p>}
  </div>;
}
