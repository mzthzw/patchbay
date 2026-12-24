// Where lines and findings stand now, as the two sides last measured them, for the cables between. Reading it touches no page.
export interface Side { /** The edge cables leave from. */ x: number; /** The part of it that can be seen. */ top: number; bottom: number; scroll: number; /** Middle of each thing, from the top of what is scrolled. */ at: Map<string, number> }
const side = (): Side => ({ x: 0, top: 0, bottom: 0, scroll: 0, at: new Map() });
/** `file`: which file the page side was measured for. */
export const spots = { page: side(), found: side(), file: "", /** Where the canvas they are drawn on begins. */ left: 0, /** Somebody draws the cables. */ wake: () => {}, nudge: (_dy: number) => {}, box: null as HTMLElement | null };
/** How far down `el` stands in `top`, whatever it is moving through just now. */
export function down(el: HTMLElement, top: HTMLElement): number { let y = 0, at: HTMLElement | null = el; while (at && at !== top) { y += at.offsetTop; at = at.offsetParent as HTMLElement | null; } return y; }
const across = (el: HTMLElement, top: HTMLElement): number => { let x = 0, at: HTMLElement | null = el; while (at && at !== top) { x += at.offsetLeft; at = at.offsetParent as HTMLElement | null; } return x; };
/** Measures one side: its window in the box both stand in, and everything marked `data-spot` in it. The scroller is what its things are placed against. */
export function measure(of: Side, scroller: HTMLElement) {
  const box = spots.box; if (!box) return; const b = box.getBoundingClientRect(), s = scroller.getBoundingClientRect(); of.top = s.top - b.top; of.bottom = s.bottom - b.top; of.scroll = scroller.scrollTop; of.at.clear(); let last: HTMLElement | null = null;
  for (const el of scroller.querySelectorAll<HTMLElement>("[data-spot]")) { of.at.set(el.dataset.spot!, down(el, scroller) + el.offsetHeight / 2); last = el; } if (last) of.x = s.left - b.left + across(last, scroller) + last.offsetWidth / 2; spots.wake();
}
