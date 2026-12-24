// Where lines and findings stand now, as the two sides last measured them, for the cables between. Reading it touches no page.
export interface Side { /** The edge cables leave from. */ x: number; /** The part of it that can be seen. */ top: number; bottom: number; /** Taken off that by what stays put at its top and at its foot. */ head: number; foot: number; scroll: number; /** Middle of each thing, from the top of what is scrolled. */ at: Map<string, number> }
const side = (): Side => ({ x: 0, top: 0, bottom: 0, head: 0, foot: 0, scroll: 0, at: new Map() });
/** `file`: which file the page side was measured for. */
export const spots = { page: side(), found: side(), file: "", /** Where the canvas they are drawn on begins. */ left: 0, /** Somebody draws the cables. */ wake: () => {}, nudge: (_dy: number) => {}, /** Somebody says how much is out of sight. */ tell: () => {}, box: null as HTMLElement | null };
/** How far down `el` stands in `top`, whatever it is moving through just now. */
export function down(el: HTMLElement, top: HTMLElement): number { let y = 0, at: HTMLElement | null = el; while (at && at !== top) { y += at.offsetTop; at = at.offsetParent as HTMLElement | null; } return y; }
const across = (el: HTMLElement, top: HTMLElement): number => { let x = 0, at: HTMLElement | null = el; while (at && at !== top) { x += at.offsetLeft; at = at.offsetParent as HTMLElement | null; } return x; };
const tall = (scroller: HTMLElement, which: string) => scroller.querySelector<HTMLElement>(`[data-stays="${which}"]`)?.offsetHeight ?? 0;
/** Whether something at `y` from the top of what is scrolled can be seen: 0, or how it is out of sight: -1 above, 1 below. */
export const sight = (of: Side, y: number, room = 10): -1 | 0 | 1 => { const at = y - of.scroll + of.top; return at < of.top + of.head + room ? -1 : at > of.bottom - of.foot - room ? 1 : 0; };
/** Measures one side: its window in the box both stand in, and everything marked `data-spot` in it. The scroller is what its things are placed against. */
export function measure(of: Side, scroller: HTMLElement) {
  const box = spots.box; if (!box) return; const b = box.getBoundingClientRect(), s = scroller.getBoundingClientRect(); of.top = s.top - b.top; of.bottom = s.bottom - b.top; of.scroll = scroller.scrollTop; of.head = tall(scroller, "head"); of.foot = tall(scroller, "foot"); of.at.clear(); let last: HTMLElement | null = null;
  for (const el of scroller.querySelectorAll<HTMLElement>("[data-spot]")) { of.at.set(el.dataset.spot!, down(el, scroller) + el.offsetHeight / 2); last = el; } if (last) of.x = s.left - b.left + across(last, scroller) + last.offsetWidth / 2; spots.wake();
}
