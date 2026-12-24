import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useSmall, useWarm } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { Float, type Anchor } from "./Float.tsx";
import { Icon, type IconName } from "./Icon.tsx";
import { letGo, step, useJump } from "./List.tsx";

export interface Do { says: string; act: () => void; note?: string; icon?: IconName; logo?: ReactNode; /** The keys that do the same. */ keys?: string; /** A setting that is on or off, not a thing to do. */ on?: boolean; off?: string | boolean | undefined }
/** "line" draws a line between; `head` names what follows. */
export type Item = Do | "line" | { head: string };

/** The things to do, beside anything: a button, or the point that was pressed. */
export function Actions({ open, close, anchor, title, items, align, byKey, warm }: { warm?: boolean; open: boolean; close: () => void; anchor: Anchor; title: string; items: Item[]; align?: "start" | "end"; byKey?: boolean }) {
  const box = useRef<HTMLDivElement>(null), jump = useJump(), small = useSmall(), all = () => [...box.current?.querySelectorAll<HTMLElement>("[data-do]") ?? []], doing = items.filter((x): x is Do => typeof x === "object" && "act" in x), marks = doing.some((x) => x.icon || x.logo || x.on !== undefined);
  useEffect(() => { if (open) ((byKey || small ? all()[0] : null) ?? box.current)?.focus({ preventScroll: true }); }, [open, small]);
  const keys = (e: KeyboardEvent) => { const list = all(), at = list.indexOf(document.activeElement as HTMLElement), i = step(e.key, at, list.length) ?? jump(e.key, at, doing); if (e.metaKey || e.ctrlKey || i === null || i === undefined) return; e.preventDefault(); list[i]?.focus(); };
  let n = 0; return <Float open={open} warm={warm} close={close} anchor={anchor} title={title} align={align ?? "start"} wide={200} className="float-list" onKeyDown={keys}><div ref={box} role="menu" aria-label={title} tabIndex={-1} className="list menu">
    {items.map((x, i) => x === "line" ? <div key={i} role="separator" className="menu-line" /> : "head" in x ? <div key={i} role="presentation" className="list-head">{x.head}</div> : <button key={i} type="button" data-do={n++} role={x.on === undefined ? "menuitem" : "menuitemcheckbox"} aria-checked={x.on} aria-disabled={x.off ? true : undefined} tabIndex={-1} className="option" onPointerMove={(e) => { if (e.pointerType !== "touch" && document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true }); }} onClick={() => { if (x.off) return; close(); x.act(); }}>
      {marks && <span className="option-tick">{x.logo ?? (x.icon ? <Icon name={x.icon} /> : x.on && <Icon name="check" size={14} />)}</span>}<span className="option-says"><span>{x.says}</span>{(typeof x.off === "string" ? x.off : x.note) && <small>{typeof x.off === "string" ? x.off : x.note}</small>}</span>{x.keys && <kbd className="option-end">{x.keys}</kbd>}
    </button>)}
  </div></Float>;
}
/** A button that opens a list of things to do. */
export function Menu({ label, items, children, className = "quiet", align = "end", off }: { label: string; items: Item[]; children?: ReactNode; className?: string; align?: "start" | "end"; off?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null), [open, setOpen] = useState(false), key = useRef(false), pressed = useRef(false), id = useId(), warm = useWarm();
  return <><button ref={btn} id={id} type="button" className={cx(className, open && "is-open")} aria-haspopup="menu" aria-expanded={open} aria-label={label} disabled={off} {...warm.on} onMouseDown={(e) => e.preventDefault()} onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button !== 0) return; pressed.current = true; key.current = false; btn.current?.focus({ preventScroll: true }); if (open) return setOpen(false); setOpen(true); letGo({ x: e.clientX, y: e.clientY }, (el) => el.closest<HTMLElement>("[data-do]")?.click()); }} onClick={() => { if (pressed.current) { pressed.current = false; return; } key.current = true; setOpen(!open); }} onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); key.current = true; setOpen(true); } }}>{children ?? <Icon name="more" />}</button><Actions warm={warm.it} open={open} close={() => setOpen(false)} anchor={btn} title={label} items={items} align={align} byKey={key.current} /></>;
}
