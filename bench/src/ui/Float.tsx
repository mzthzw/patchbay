import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { put, type Box as Edges } from "../lib/place.ts";
import { calm, useShown, useSmall } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { Icon } from "./Icon.tsx";

/** Where lists and panels are put: the page, or the dialog they were opened in. */
const Host = createContext<HTMLElement | null>(null);
/** What is open, the last on top. A press in a list opened from a panel does not shut the panel. */
const layers: HTMLElement[] = [];
const CAN = 'a[href],button:not(:disabled),input:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
export const reachable = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>(CAN)].filter((x) => x.tabIndex >= 0 && x.offsetWidth > 0);
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export type Anchor = RefObject<HTMLElement | null> | { x: number; y: number };
export interface FloatProps { open: boolean; close: () => void; anchor: Anchor; children: ReactNode; /** Its name on a phone, where it opens as a sheet. */ title: string; align?: "start" | "end"; /** Least width. "anchor": as wide as what opened it. */ wide?: number | "anchor"; most?: number; className?: string | undefined; onKeyDown?: (e: KeyboardEvent) => void; /** Put under the content of the sheet on a phone. */ foot?: ReactNode; /** Stays beside what opened it on a phone too. */ here?: boolean; /** Made, and out of sight, before it opens. */ warm?: boolean | undefined }

/** A list or panel beside what opened it. It goes where there is room, keeps to its place as the page scrolls, and gives the focus back. */
export function Float(p: FloatProps) { return useSmall() && !p.here ? <Sheet open={p.open} close={p.close} title={p.title} foot={p.foot} warm={p.warm} bare>{<div className={cx("float-in", p.className)} tabIndex={-1} onKeyDown={p.onKeyDown}>{p.children}</div>}</Sheet> : <Hanging {...p} />; }

function Hanging({ open, close, anchor, children, align = "start", wide = "anchor", most = 356, className, onKeyDown, warm }: FloatProps) {
  const host = useContext(Host) ?? document.body, over = useRef(false), was = useRef<HTMLElement | null>(null), shut = useRef(close); shut.current = close;
  const shown = useShown<HTMLDivElement>(open, (el, n) => { el.style.opacity = String(clamp(n * 1.3)); el.style.transform = n === 1 ? "none" : `translateY(${((1 - n) * (over.current ? 7 : -7)).toFixed(2)}px) scale(${(.97 + .03 * n).toFixed(4)})`; });
  const target = () => "x" in anchor ? null : anchor.current, box = (): Edges | null => { if ("x" in anchor) return { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }; return anchor.current?.getBoundingClientRect() ?? null; };
  useLayoutEffect(() => {
    const el = shown.ref.current; if (!shown.on || !el) return;
    // Given back here and not on the way out: React puts the focus back where it was before a change.
    if (!open) { const on = document.activeElement; if (!on || on === document.body || el.contains(on)) was.current?.focus({ preventScroll: true }); return; } was.current = document.activeElement as HTMLElement | null; layers.push(el);
    const place = () => { const a = box(); if (!a) return; if (a.bottom < 0 || a.top > innerHeight) return shut.current(); el.style.minWidth = `${wide === "anchor" ? Math.max(180, a.right - a.left) : wide}px`; el.style.maxHeight = `${most}px`; const at = put(a, el.offsetWidth, el.offsetHeight, { w: innerWidth, h: innerHeight }, align); over.current = at.over; el.style.maxHeight = `${Math.min(most, at.most)}px`; el.style.left = `${at.left}px`; el.style.top = at.top === undefined ? "auto" : `${at.top}px`; el.style.bottom = at.bottom === undefined ? "auto" : `${at.bottom}px`; el.style.transformOrigin = `${align === "end" ? "100%" : "0"} ${at.over ? "100%" : "0"}`; };
    place(); const seen = new ResizeObserver(place); seen.observe(el); const by = target(); if (by) seen.observe(by);
    const scrolled = (e: Event) => { if (!(e.target instanceof Node) || !el.contains(e.target)) place(); }, inside = (t: EventTarget | null) => t instanceof Node && (el.contains(t) || !!target()?.contains(t) || layers.slice(layers.indexOf(el) + 1).some((l) => l.contains(t)));
    const pressed = (e: PointerEvent) => { if (!inside(e.target)) shut.current(); }, left = (e: FocusEvent) => { if (e.relatedTarget && el.contains(e.target as Node) && !inside(e.relatedTarget)) shut.current(); };
    addEventListener("scroll", scrolled, true); addEventListener("resize", place); document.addEventListener("pointerdown", pressed, true); document.addEventListener("focusout", left);
    return () => { layers.splice(layers.indexOf(el), 1); seen.disconnect(); removeEventListener("scroll", scrolled, true); removeEventListener("resize", place); document.removeEventListener("pointerdown", pressed, true); document.removeEventListener("focusout", left); };
  }, [shown.on, open]);
  if (!shown.on && !warm) return null;
  const key = (e: KeyboardEvent) => {
    onKeyDown?.(e); if (e.defaultPrevented) return; if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    // The list stands at the end of the page, so Tab is taken from what opened it.
    if (e.key === "Tab" && shown.ref.current) { const all = reachable(shown.ref.current), end = e.shiftKey ? all[0] : all.at(-1); if (!all.length || document.activeElement === end || !all.includes(document.activeElement as HTMLElement)) { was.current?.focus({ preventScroll: true }); if (e.shiftKey) e.preventDefault(); close(); } }
  };
  return createPortal(<div ref={shown.ref} className={cx("float", className)} data-shut={open ? undefined : ""} data-wait={shown.on ? undefined : ""} inert={!shown.on} onKeyDown={key}>{children}</div>, host);
}

interface PanelProps { open: boolean; close: () => void; title: string; children: ReactNode; note?: ReactNode; /** Buttons along the bottom, the main one last. */ foot?: ReactNode; /** Something here would be lost: a press outside does not shut it. */ keep?: boolean; className?: string | undefined; warm?: boolean | undefined }
type Draw = (panel: HTMLElement, p: number) => void;

/** One layer over everything. The rest of the page is out of reach while it is open, and back in reach as soon as it starts to shut. */
function Layer({ open, close, title, note, children, foot, keep, className, kind, draw, bare, grip, warm }: PanelProps & { kind: string; draw: Draw; bare?: boolean | undefined; grip?: boolean }) {
  const id = useId(), panel = useRef<HTMLDivElement>(null), veil = useRef<HTMLDivElement>(null), head = useRef<HTMLHeadingElement>(null), [host, setHost] = useState<HTMLDialogElement | null>(null), was = useRef<HTMLElement | null>(null), down = useRef(false), page = useContext(Host) ?? document.body;
  const shown = useShown<HTMLDialogElement>(open, (_, p) => { if (veil.current) veil.current.style.opacity = String(clamp(p)); if (panel.current) draw(panel.current, p); }, 28, .92);
  // The browser gives the focus out as this opens and scrolls to it, so it is told: the title. A dialog then hands it to its first control, and a list to itself, where its keys are heard.
  useLayoutEffect(() => {
    const el = shown.ref.current; if (!shown.on || !el) { el?.removeAttribute("open"); return; } setHost(el);
    if (open) { was.current = document.activeElement as HTMLElement | null; el.removeAttribute("open"); el.inert = false; const name = head.current!; name.setAttribute("autofocus", ""); el.showModal(); name.removeAttribute("autofocus"); (bare ? el.querySelector<HTMLElement>('.float-in [role="gridcell"][tabindex="0"]') ?? el.querySelector<HTMLElement>(".float-in") ?? name : kind === "dialog" ? el.querySelector<HTMLElement>("[data-first]") ?? reachable(panel.current!)[0] ?? name : name).focus({ preventScroll: true }); layers.push(el); return () => { layers.splice(layers.indexOf(el), 1); }; }
    el.close(); el.setAttribute("open", ""); el.inert = true; was.current?.isConnected && was.current.focus({ preventScroll: true }); return;
  }, [open, shown.on]);
  // The keyboard of a phone takes the lower part of the window, and the sheet stands on it.
  useEffect(() => { const v = window.visualViewport; if (!shown.on || !v || kind !== "sheet") return; const fit = () => { const el = shown.ref.current; if (el) { el.style.setProperty("--under", `${Math.max(0, innerHeight - v.height - v.offsetTop)}px`); el.style.setProperty("--room", `${v.height}px`); } }; fit(); v.addEventListener("resize", fit); v.addEventListener("scroll", fit); return () => { v.removeEventListener("resize", fit); v.removeEventListener("scroll", fit); }; }, [shown.on, kind]);
  const pull = useRef<{ y: number; at: number; t: number; v: number } | null>(null), tall = () => panel.current?.offsetHeight || 400;
  if (!shown.on && !warm) return null;
  return createPortal(<dialog ref={shown.ref} className={cx("layer", `layer-${kind}`)} aria-labelledby={`${id}-t`} {...(note ? { "aria-describedby": `${id}-n` } : {})} onCancel={(e) => { e.preventDefault(); if (e.target === e.currentTarget) close(); }} onKeyDown={(e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); close(); } }}>
    <div ref={veil} className="veil" onPointerDown={() => { down.current = true; }} onClick={() => { if (down.current && !keep) close(); down.current = false; }} />
    <div ref={panel} className={cx("panel", className)} tabIndex={-1}>
      <Host.Provider value={host}>
        {grip && <div className="grip" aria-hidden onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pull.current = { y: e.clientY, at: e.clientY, t: e.timeStamp, v: 0 }; }} onPointerMove={(e) => { const p = pull.current; if (!p) return; const dt = e.timeStamp - p.t; if (dt > 0) p.v = p.v * .6 + (e.clientY - p.at) / dt * .4; p.at = e.clientY; p.t = e.timeStamp; const d = e.clientY - p.y; shown.hold(1 - (d > 0 ? d : d / 6) / tall()); }} onPointerUp={(e) => { const p = pull.current; pull.current = null; if (!p) return; const away = (e.clientY - p.y) / tall(); if (p.v > .45 || (away > .4 && p.v > -.1)) { shown.go(-p.v * 1000 / tall()); close(); } else shown.go(-p.v * 1000 / tall()); }} onPointerCancel={() => { pull.current = null; shown.go(); }}><span /></div>}
        <header className="panel-head"><h2 ref={head} id={`${id}-t`} tabIndex={-1}>{title}</h2>{note && <p id={`${id}-n`}>{note}</p>}</header>
        <div className={cx("panel-in", bare && "panel-bare")}>{children}</div>
        {foot && <footer className="panel-foot">{foot}</footer>}
        <button type="button" className="quiet panel-shut" aria-label="Close" onClick={close}><Icon name="close" /></button>
      </Host.Provider>
    </div>
  </dialog>, page);
}
/** A question or a small form in the middle of the window. */
export const Dialog = ({ wide, ...p }: PanelProps & { wide?: boolean }) => <Layer {...p} kind="dialog" className={cx(wide && "panel-wide", p.className)} draw={(el, n) => { el.style.opacity = String(clamp(n * 1.2)); el.style.transform = n === 1 ? "none" : `translateY(${((1 - n) * 14).toFixed(2)}px) scale(${(.975 + .025 * n).toFixed(4)})`; }} />;
/** A panel from the edge of the window: from below on a phone, where a finger can pull it down again, and from the right elsewhere. */
export function Sheet({ bare, ...p }: PanelProps & { bare?: boolean }) { const small = useSmall(); return <Layer key={small ? "under" : "side"} {...p} bare={bare} kind={small ? "sheet" : "side"} grip={small} draw={(el, n) => { if (calm()) { el.style.opacity = String(n); el.style.transform = "none"; return; } el.style.transform = small ? `translateY(${((1 - n) * 100).toFixed(3)}%)` : `translateX(${((1 - n) * 100).toFixed(3)}%)`; }} />; }

/** A box drawn as in a list or a form, ticked, empty or half. */
export const Box = ({ on, round }: { on: boolean | "mixed"; round?: boolean }) => <span className={cx("box", round && "box-round", on === true && "box-on", on === "mixed" && "box-mixed")} aria-hidden>{round ? <span /> : <svg viewBox="0 0 16 16"><path d={on === "mixed" ? "M4.500 8h7" : "m4 8.300 2.700 2.700 5.300-6"} /></svg>}</span>;
export type Styled = CSSProperties & Record<`--${string}`, string | number>;
