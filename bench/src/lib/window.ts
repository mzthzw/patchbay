import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

/** Where each row starts, and where the last one ends. */
export function tops(n: number, size: number | ((i: number) => number)): Float64Array { const t = new Float64Array(n + 1); for (let i = 0; i < n; i++) t[i + 1] = t[i]! + (typeof size === "number" ? size : size(i)); return t; }
/** The row at a height. */
export function rowAt(t: Float64Array, y: number): number { let a = 0, b = t.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (t[m]! <= y) a = m; else b = m - 1; } return Math.max(0, a); }
/** The rows on show between two heights, with a few to spare, in steps so that a small scroll changes nothing. */
export function range(t: Float64Array, y: number, h: number, spare = 6, step = 4): [number, number] { const n = t.length - 1; if (!n) return [0, 0]; const a = Math.max(0, rowAt(t, y) - spare), b = Math.min(n, rowAt(t, y + h) + 1 + spare); return [a - a % step, Math.min(n, Math.ceil(b / step) * step)]; }

/** Only the rows in view are made. `holder` is the list, `scroller` the box it is scrolled in, which may hold other things above it. */
export function useWindow(scroller: RefObject<HTMLElement | null>, holder: RefObject<HTMLElement | null>, n: number, size: number | ((i: number) => number), on = true) {
  const t = useMemo(() => tops(n, size), [n, size]), [seen, setSeen] = useState<[number, number]>([0, Math.min(n, 24)]), off = useRef(0), now = useRef(t); now.current = t;
  useLayoutEffect(() => {
    const box = scroller.current, me = holder.current; if (!on || !box || !me) return; let had: [number, number] = [-1, -1];
    const look = (sync: boolean) => { const next = range(now.current, box.scrollTop - off.current, box.clientHeight || 600); if (next[0] === had[0] && next[1] === had[1]) return; had = next; const same = (was: [number, number]) => was[0] === next[0] && was[1] === next[1] ? was : next; if (sync) flushSync(() => setSeen(same)); else setSeen(same); };
    const measure = () => { off.current = me === box ? 0 : me.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop; look(false); }; measure();
    const scrolled = () => look(true), size = new ResizeObserver(measure); box.addEventListener("scroll", scrolled, { passive: true }); size.observe(box); return () => { box.removeEventListener("scroll", scrolled); size.disconnect(); };
  }, [scroller, holder, t, on]);
  const from = on ? Math.min(seen[0], n) : 0, to = on ? Math.min(Math.max(seen[1], from), n) : n;
  return { from, to, before: t[from]!, after: t[n]! - t[to]!, total: t[n]!, /** Brings a row into view, and no further than it has to. */ show: (i: number, middle = false) => { const box = scroller.current; if (!box || i < 0 || i >= n) return; const a = t[i]! + off.current, b = t[i + 1]! + off.current, h = box.clientHeight; if (middle) box.scrollTop = a - (h - (b - a)) / 2; else if (a < box.scrollTop) box.scrollTop = a - 4; else if (b > box.scrollTop + h) box.scrollTop = b - h + 4; } };
}
