import { useLayoutEffect, useRef } from "react";
import { advance, spring } from "../lib/spring.ts";
import { face } from "../lib/measure.ts";

/** The line under the present item of a row. It slides and stretches from where it was. */
export function Here({ at }: { at: string }) {
  const el = useRef<HTMLSpanElement>(null), x = useRef(spring(0)), w = useRef(spring(0)), frame = useRef(0), n = face.use((s) => s.n);
  useLayoutEffect(() => {
    const me = el.current!, row = me.parentElement!; const draw = () => { me.style.transform = `translateX(${x.current.x.toFixed(2)}px) scaleX(${(w.current.x / 100).toFixed(4)})`; };
    const look = (jump: boolean) => { const on = row.querySelector<HTMLElement>('[aria-current="step"],[aria-selected="true"]'); if (!on) { w.current.to = 0; } else { const holder = on.offsetParent === row ? on : on.offsetParent as HTMLElement | null ?? on, pad = Number.parseFloat(getComputedStyle(on).paddingLeft) || 0; const left = on.offsetParent === row ? on.offsetLeft : (holder?.offsetLeft ?? 0) + on.offsetLeft; const inset = on.role === "tab" ? 0 : pad; x.current.to = left + inset; w.current.to = on.offsetWidth - inset * 2; }
      if (jump || matchMedia("(prefers-reduced-motion: reduce)").matches) { x.current.x = x.current.to; w.current.x = w.current.to; draw(); return; }
      let last = 0; cancelAnimationFrame(frame.current); const go = (t: number) => { const dt = last ? Math.min(.034, (t - last) / 1000) : 1 / 60; last = t; const a = advance(x.current, dt, 26, .86), b = advance(w.current, dt, 26, .9); draw(); if (a || b) frame.current = requestAnimationFrame(go); }; frame.current = requestAnimationFrame(go); };
    look(!w.current.x);
    // An observer calls once as it begins to look. Only a real change of size, of the row or of any item in it, is taken as one, so a slide under way goes on.
    const items = [row, ...row.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x !== me), size = () => items.map((x) => x.offsetWidth).join(); let was = size(); const seen = new ResizeObserver(() => { const now = size(); if (now === was) return; was = now; look(true); }); for (const x of items) seen.observe(x); return () => { seen.disconnect(); cancelAnimationFrame(frame.current); };
  }, [at, n]);
  return <span ref={el} className="here" aria-hidden />;
}
