import { useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { Here } from "./Here.tsx";

export interface Tab<T extends string = string> { id: T; says: string; /** A number after the name. */ n?: number; off?: boolean }
/** Pages of the same thing, one on show. Give each page to `children`, by the tab that is on. */
export function Tabs<T extends string>({ value, onChange, tabs, label, children }: { value: T; onChange: (id: T) => void; tabs: Tab<T>[]; label: string; children?: ReactNode }) {
  const id = useId(), box = useRef<HTMLDivElement>(null), can = tabs.filter((t) => !t.off);
  // The open one stands in view, with a little of its neighbour beside it. Only the line of tabs moves, never the page.
  useLayoutEffect(() => { const line = box.current, el = line?.querySelector<HTMLElement>('[aria-selected="true"]'); if (!line || !el || line.scrollWidth <= line.clientWidth) return; const a = el.offsetLeft - 28, z = el.offsetLeft + el.offsetWidth + 28; if (a < line.scrollLeft) line.scrollLeft = a; else if (z > line.scrollLeft + line.clientWidth) line.scrollLeft = z - line.clientWidth; }, [value, tabs.length]);
  const keys = (e: KeyboardEvent) => { const i = can.findIndex((t) => t.id === value), to = e.key === "ArrowRight" ? can[(i + 1) % can.length] : e.key === "ArrowLeft" ? can[(i - 1 + can.length) % can.length] : e.key === "Home" ? can[0] : e.key === "End" ? can.at(-1) : null; if (!to) return; e.preventDefault(); onChange(to.id); const el = box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(to.id)}"]`); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: "nearest", inline: "nearest" }); };
  return <><div ref={box} role="tablist" aria-label={label} className="tabset" onKeyDown={keys}>{tabs.map((t) => <button key={t.id} type="button" role="tab" id={`${id}-${t.id}`} data-id={t.id} aria-selected={t.id === value} aria-controls={children !== undefined ? `${id}-page` : undefined} tabIndex={t.id === value ? 0 : -1} disabled={t.off} className="tab" onClick={() => onChange(t.id)}>{t.says}{t.n !== undefined && <span className="tab-n">{t.n.toLocaleString("en-GB")}</span>}</button>)}<Here at={value} /></div>
    {children !== undefined && <div role="tabpanel" id={`${id}-page`} aria-labelledby={`${id}-${value}`} tabIndex={-1} className="tab-page">{children}</div>}</>;
}
