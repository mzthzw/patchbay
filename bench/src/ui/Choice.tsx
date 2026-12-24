import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { advance, spring } from "../lib/spring.ts";
import { useFilled } from "../lib/filled.ts";
import { calm } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { Box } from "./Float.tsx";
import type { Option } from "./List.tsx";
import type { Named } from "./Pick.tsx";

/** On or off, and it holds at once. */
export function Switch({ on, set, label, says, note, off, ...p }: Named & { on: boolean; set: (on: boolean) => void; says?: ReactNode; note?: ReactNode; off?: boolean }) { const own = useId(), id = p.id ?? own; useFilled(id, on, set as (v: never) => void, p.filledBy); return <button type="button" role="switch" className="switch" id={id} aria-checked={on} aria-label={says ? undefined : label} aria-describedby={note ? `${id}-n` : p["aria-describedby"]} disabled={off} onClick={() => set(!on)}><span className="switch-way"><span /></span>{says && <span className="switch-says">{says}{note && <small id={`${id}-n`}>{note}</small>}</span>}</button>; }

/** One thing ticked or not. "mixed": some of what is under it. */
export function Check({ on, set, label, says, note, off, className, ...p }: Named & { on: boolean | "mixed"; set: (on: boolean) => void; says?: ReactNode; note?: ReactNode; off?: boolean; className?: string }) {
  const el = useRef<HTMLInputElement>(null), own = useId(), id = p.id ?? own; useFilled(id, on, set as (v: never) => void, p.filledBy); useEffect(() => { if (el.current) el.current.indeterminate = on === "mixed"; }, [on]);
  return <label className={cx("tick", off && "tick-off", className)}><input ref={el} type="checkbox" className="sr" id={id} checked={on === true} disabled={off} aria-label={says ? undefined : label} aria-describedby={note ? `${id}-n` : p["aria-describedby"]} onChange={() => set(on !== true)} /><Box on={on} />{says && <span className="tick-says">{says}{note && <small id={`${id}-n`}>{note}</small>}</span>}</label>;
}

/** One of a few, all in view. "rows": each on its own line with what it means. "line": side by side, for short names. */
export function Choices<T extends string>({ value, onChange, options, label, look = "rows", off, className, ...p }: Named & { value: T | null; onChange: (id: T) => void; options: Option<T>[]; look?: "rows" | "line"; off?: boolean; className?: string }) {
  const own = useId(), id = p.id ?? own; useFilled(id, value, onChange as (v: never) => void, p.filledBy); const box = useRef<HTMLDivElement>(null), can = options.filter((o) => !o.off), at = Math.max(0, options.findIndex((o) => o.id === value && !o.off)), first = value === null || !options.some((o) => o.id === value) ? options.findIndex((o) => !o.off) : at;
  const keys = (e: KeyboardEvent) => { const d = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0, ends = e.key === "Home" ? can[0] : e.key === "End" ? can.at(-1) : null, i = can.findIndex((o) => o.id === (document.activeElement as HTMLElement).dataset.id), to = ends ?? (d ? can[(i + d + can.length) % can.length] : null); if (!to) return; e.preventDefault(); onChange(to.id); box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(to.id)}"]`)?.focus(); };
  return <div ref={box} role="radiogroup" id={id} aria-label={label} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]} className={cx(look === "rows" ? "choices" : "segments", className)} onKeyDown={keys}>
    {look === "line" && <Under at={options.findIndex((o) => o.id === value)} n={options.length} />}
    {options.map((o, i) => <button key={o.id} type="button" role="radio" data-id={o.id} aria-checked={o.id === value} aria-disabled={o.off ? true : undefined} disabled={off} tabIndex={i === first ? 0 : -1} className={look === "rows" ? "choice-row" : "segment"} title={look === "line" && typeof o.off === "string" ? o.off : undefined} onClick={() => { if (!o.off && o.id !== value) onChange(o.id); }}>
      {look === "rows" && <Box round on={o.id === value} />}{o.logo}<span className="option-says"><span>{o.says}</span>{look === "rows" && (typeof o.off === "string" ? o.off : o.note) && <small>{typeof o.off === "string" ? o.off : o.note}</small>}</span>{look === "rows" && o.end !== undefined && <span className="option-end">{o.end}</span>}
    </button>)}
  </div>;
}
/** What lies under the chosen one. It slides over from where it was, and bends to a new place on the way. */
function Under({ at, n }: { at: number; n: number }) {
  const el = useRef<HTMLSpanElement>(null), x = useRef(spring(0)), w = useRef(spring(0)), frame = useRef(0), first = useRef(true);
  useLayoutEffect(() => {
    const me = el.current!, row = me.parentElement!, draw = () => { me.style.transform = `translateX(${x.current.x.toFixed(2)}px)`; me.style.width = `${w.current.to}px`; me.style.opacity = at < 0 ? "0" : "1"; };
    const look = (jump: boolean) => { const on = row.querySelectorAll<HTMLElement>('[role="radio"]')[at]; if (!on) return draw(); x.current.to = on.offsetLeft; w.current.to = on.offsetWidth; cancelAnimationFrame(frame.current); if (jump || calm()) { x.current.x = x.current.to; x.current.v = 0; return draw(); } let last = 0; const go = (t: number) => { const dt = last ? Math.min(.034, (t - last) / 1000) : 1 / 60; last = t; const more = advance(x.current, dt, 30, .86); draw(); if (more) frame.current = requestAnimationFrame(go); }; frame.current = requestAnimationFrame(go); };
    look(first.current); first.current = false; let once = false; const size = new ResizeObserver(() => { if (once) look(true); once = true; }); size.observe(row); return () => { size.disconnect(); cancelAnimationFrame(frame.current); };
  }, [at, n]);
  return <span ref={el} className="segment-under" aria-hidden />;
}
