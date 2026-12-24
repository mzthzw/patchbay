import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { store } from "./store.ts";
import { advance, spring } from "./spring.ts";

export const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
/** True on a phone, where lists and panels open as sheets. */
const small = store({ on: false });
if (typeof matchMedia !== "undefined") { const m = matchMedia("(max-width: 640px)"), look = () => small.set(() => ({ on: m.matches })); look(); m.addEventListener("change", look); }
export const useSmall = () => small.use((s) => s.on);

/** Open and shut on one spring. Shutting while it opens turns it round where it is. `draw` gets 0 for shut and 1 for open. */
export function useShown<E extends HTMLElement>(open: boolean, draw: (el: E, p: number) => void, w = 32, z = .9) {
  const [on, setOn] = useState(open); if (open && !on) setOn(true);
  const ref = useRef<E>(null), s = useRef(spring(0)), frame = useRef(0), way = useRef(open), paint = useRef(draw); paint.current = draw; way.current = open;
  const run = () => {
    const el = ref.current; if (!el) return; cancelAnimationFrame(frame.current); s.current.to = way.current ? 1 : 0; if (calm()) { s.current.x = s.current.to; s.current.v = 0; }
    paint.current(el, s.current.x); let last = 0; const go = (t: number) => { const dt = last ? Math.min(.034, (t - last) / 1000) : 1 / 60; last = t; const more = advance(s.current, dt, w, z, .004); if (ref.current) paint.current(ref.current, s.current.x); if (more) frame.current = requestAnimationFrame(go); else if (!way.current) setOn(false); }; frame.current = requestAnimationFrame(go);
  };
  useLayoutEffect(() => { if (on) run(); }, [open, on]); useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return { on, ref, /** Held by a finger at `p`. */ hold: (p: number) => { cancelAnimationFrame(frame.current); s.current.x = p; s.current.v = 0; if (ref.current) paint.current(ref.current, p); }, /** Let go, with the speed it had. */ go: (v = 0) => { s.current.v = v; run(); } };
}
