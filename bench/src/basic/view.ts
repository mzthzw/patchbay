// What of the page can be seen, and bringing something there only when it cannot.
import { calm } from "../lib/shown.ts";

const scrolls = (el: Element) => el.closest<HTMLElement>("[data-scroll]");
/** The part of the window the page has: below the bar at the top, above the one at the foot. */
function seenOf(el: Element): { top: number; bottom: number } { const s = scrolls(el), r = s?.getBoundingClientRect(), low = s?.firstElementChild ? parseFloat(getComputedStyle(s.firstElementChild).getPropertyValue("--low")) || 0 : 0; return { top: r?.top ?? 0, bottom: (r?.bottom ?? innerHeight) - low }; }
const go = (el: Element, block: ScrollLogicalPosition) => el.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block });
/** One more thing in what is being told. What stands in view already moves nothing. `under`: what lies over the top of the page. */
export function follow(el: Element, under: Element | null) {
  const { top, bottom } = seenOf(el), r = el.getBoundingClientRect(), t = top + (under && getComputedStyle(under).position === "sticky" ? under.getBoundingClientRect().height : 0);
  if (r.top >= t && (r.bottom <= bottom || r.height > bottom - t)) return; go(el, r.height > bottom - t ? "start" : "nearest");
}
/** Something just opened or set going: brought to the top when it begins above what can be seen or far down in it. */
export function bring(el: Element, far = .6) { const { top, bottom } = seenOf(el), y = el.getBoundingClientRect().top; if (y < top || y > top + (bottom - top) * far) go(el, "start"); }
/** Keeps a row where it stood while what lay open above it closes. */
export function hold(el: Element, was: number) { const d = el.getBoundingClientRect().top - was, s = scrolls(el); if (s && d) s.scrollTop += d; }
