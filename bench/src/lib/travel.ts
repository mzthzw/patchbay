import { useLayoutEffect, useRef, type RefObject } from "react";
import { carry } from "./spring.ts";

/** Whatever carries `data-key` inside `box` travels to its new place when `on` changes, and comes in softly if it is new. */
export function useTravel(box: RefObject<HTMLElement | null>, on: unknown, scroller?: RefObject<HTMLElement | null>) {
  const was = useRef<{ at: Map<string, [number, number]>; scroll: number; on: unknown } | null>(null);
  useLayoutEffect(() => {
    if (!box.current) return; const now = new Map<string, [number, number]>(), els: [string, HTMLElement][] = []; const scroll = scroller?.current?.scrollTop ?? 0;
    for (const el of box.current.querySelectorAll<HTMLElement>("[data-key]")) { now.set(el.dataset.key!, [el.offsetLeft, el.offsetTop]); els.push([el.dataset.key!, el]); }
    const old = was.current; was.current = { at: now, scroll, on };
    if (old && old.on !== on) for (const [key, el] of els) { const a = old.at.get(key), b = now.get(key)!; if (a) carry(el, a[0] - b[0], a[1] - old.scroll - (b[1] - scroll)); else carry(el, 0, 0, { opacity: 0, scale: .94 }); }
  });
}
