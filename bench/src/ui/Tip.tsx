import { cloneElement, type FocusEvent, type PointerEvent, type ReactElement } from "react";
import { put } from "../lib/place.ts";
import { advance, spring } from "../lib/spring.ts";
import { calm } from "../lib/shown.ts";

// One tip for the whole page. It lies over dialogs too, and never takes a press.
let box: HTMLDivElement | null = null, frame = 0, due: ReturnType<typeof setTimeout> | undefined, shutAt = 0, by: HTMLElement | null = null; const s = spring(0);
const draw = () => { if (box) { box.style.opacity = String(Math.max(0, Math.min(1, s.x * 1.3))); box.style.transform = `translateY(${((1 - s.x) * (box.dataset.over ? 4 : -4)).toFixed(2)}px)`; } };
function go(to: number) { s.to = to; if (calm()) { s.x = to; s.v = 0; } cancelAnimationFrame(frame); let last = 0; const next = (t: number) => { const dt = last ? Math.min(.034, (t - last) / 1000) : 1 / 60; last = t; const more = advance(s, dt, 40, .95, .01); draw(); if (more) frame = requestAnimationFrame(next); else if (!s.to) box?.hidePopover?.(); }; draw(); frame = requestAnimationFrame(next); }
export function show(el: HTMLElement, says: string, keys?: string) {
  if (!el.isConnected) return; if (!box) { box = document.createElement("div"); box.className = "tip"; box.setAttribute("popover", "manual"); box.setAttribute("aria-hidden", "true"); document.body.append(box); addEventListener("scroll", hide, true); addEventListener("keydown", (e) => { if (e.key === "Escape") hide(); }, true); }
  by = el; box.textContent = says; if (keys) { const k = document.createElement("kbd"); k.textContent = keys; box.append(k); } box.hidePopover?.(); box.showPopover?.();
  const at = put(el.getBoundingClientRect(), box.offsetWidth, box.offsetHeight, { w: innerWidth, h: innerHeight }, "start", 6), r = el.getBoundingClientRect(); box.dataset.over = at.over ? "1" : ""; box.style.left = `${Math.max(8, Math.min(r.left + r.width / 2 - box.offsetWidth / 2, innerWidth - box.offsetWidth - 8))}px`; box.style.top = at.top === undefined ? "auto" : `${at.top}px`; box.style.bottom = at.bottom === undefined ? "auto" : `${at.bottom}px`; go(1);
}
export function hide() { clearTimeout(due); if (!by) return; by = null; shutAt = performance.now(); go(0); }
/** A few words about a control, on resting there or on reaching it with the keys. Nothing a person needs is only here. */
export function Tip({ says, keys, children }: { says: string; keys?: string; children: ReactElement<Record<string, unknown>> }) {
  const p = children.props, also = <E,>(name: string, f: (e: E) => void) => (e: E) => { (p[name] as ((e: E) => void) | undefined)?.(e); f(e); };
  return cloneElement(children, {
    ...(p["aria-label"] !== says && !p["aria-describedby"] ? { "aria-description": says } : {}), ...(keys ? { "aria-keyshortcuts": keys.replace("⌘", "Meta+").replace("⇧", "Shift+") } : {}),
    onPointerEnter: also("onPointerEnter", (e: PointerEvent<HTMLElement>) => { if (e.pointerType === "touch") return; const el = e.currentTarget; clearTimeout(due); due = setTimeout(() => show(el, says, keys), performance.now() - shutAt < 300 || by ? 0 : 450); }),
    onPointerLeave: also("onPointerLeave", hide), onPointerDown: also("onPointerDown", hide), onBlur: also("onBlur", hide), onFocus: also("onFocus", (e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(":focus-visible")) show(e.currentTarget, says, keys); }),
  });
}
