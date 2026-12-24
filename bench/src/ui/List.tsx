import { memo, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from "react";
import { hit } from "../lib/find.ts";
import { useSmall } from "../lib/shown.ts";
import { useWindow } from "../lib/window.ts";
import { cx } from "../lib/words.ts";
import { Box, type Styled } from "./Float.tsx";
import { Icon } from "./Icon.tsx";

export interface Option<T extends string = string> { id: T; says: string; /** A line under the name. */ note?: string | undefined; logo?: ReactNode; group?: string | undefined; /** At the end of the row, in grey. */ end?: ReactNode; /** Cannot be picked. Say why where there is a reason. */ off?: string | boolean | undefined; /** Other words it is found by. */ words?: string }
type Row = { head: string } | { i: number };
const HEAD = 30;

const Line = memo(function Line({ o, i, id, here, on, many, q, n }: { o: Option; i: number; id: string; here: boolean; on: boolean; many: boolean; q: string; n: number }) {
  const part = q ? hit(o.says, q) : null, note = typeof o.off === "string" ? o.off : o.note;
  return <div id={`${id}-${i}`} role="option" aria-selected={on} aria-disabled={o.off ? true : undefined} aria-setsize={n} aria-posinset={i + 1} data-i={i} className={cx("option", note && "option-two", here && "option-here")}>
    {many ? <Box on={on} /> : <span className="option-tick">{on && <Icon name="check" size={14} />}</span>}{o.logo}<span className="option-says"><span>{part ? <>{part[0]}<b>{part[1]}</b>{part[2]}</> : o.says}</span>{note && <small>{note}</small>}</span>{o.end !== undefined && <span className="option-end">{o.end}</span>}
  </div>;
});

/** The list itself. What is typed and which row is next is held by what opened it. Long lists make only the rows in view. */
export function List<T extends string>({ id, label, options, at, setAt, on, many = false, pick, q = "", empty, tab, move, wrap }: { id: string; label: string; options: Option<T>[]; at: number; setAt: (i: number) => void; on: ReadonlySet<string>; many?: boolean; pick: (o: Option<T>) => void; q?: string; empty?: ReactNode; /** Takes the focus itself, where there is no field above it. */ tab?: boolean; /** Goes up each time the row is to be brought into view. */ move?: number; wrap?: RefObject<HTMLDivElement | null> }) {
  const own = useRef<HTMLDivElement>(null), box = wrap ?? own, long = options.length > 120, small = useSmall(), one = small ? 46 : 34, two = small ? 58 : 52, last = useRef({ x: 0, y: 0 });
  const rows = useMemo(() => { const out: Row[] = []; let g: string | undefined; options.forEach((o, i) => { if (o.group && o.group !== g) out.push({ head: o.group }); g = o.group; out.push({ i }); }); return out; }, [options]);
  const size = useMemo(() => (r: number) => { const row = rows[r]!; if ("head" in row) return HEAD; const o = options[row.i]!; return o.note || typeof o.off === "string" ? two : one; }, [rows, options, one]);
  const seen = useWindow(box, box, rows.length, size, long), first = useRef(true);
  useLayoutEffect(() => { const r = rows.findIndex((x) => "i" in x && x.i === at), el = box.current; if (!el || at < 0) return; if (long) seen.show(at === 0 ? 0 : r, first.current); else { const o = el.querySelector<HTMLElement>(`[data-i="${at}"]`); if (o) { const a = o.offsetTop, b = a + o.offsetHeight, h = el.clientHeight; if (first.current) el.scrollTop = a - (h - o.offsetHeight) / 2; else if (at === 0) el.scrollTop = 0; else if (a < el.scrollTop + 4) el.scrollTop = a - 4; else if (b > el.scrollTop + h - 4) el.scrollTop = b - h + 4; } } first.current = false; }, [move, options]);
  const of = (t: EventTarget) => { const el = (t as HTMLElement).closest<HTMLElement>("[data-i]"); return el ? Number(el.dataset.i) : -1; };
  return <div ref={box} id={id} role="listbox" aria-label={label} aria-multiselectable={many || undefined} tabIndex={tab ? 0 : -1} aria-activedescendant={tab && options[at] ? `${id}-${at}` : undefined} className={cx("list", long && "list-long")} style={{ "--one": `${one}px`, "--two": `${two}px` } as Styled}
    onPointerMove={(e) => { if (e.pointerType === "touch" || (e.clientX === last.current.x && e.clientY === last.current.y)) return; last.current = { x: e.clientX, y: e.clientY }; const i = of(e.target); if (i >= 0 && i !== at) setAt(i); }} onMouseDown={(e) => { if (!tab) e.preventDefault(); }} onClick={(e) => { const o = options[of(e.target)]; if (o && !o.off) pick(o); }}>
    {options.length === 0 && <p className="list-none">{empty ?? (q ? `Nothing called “${q}”.` : "Nothing to pick from.")}</p>}
    {seen.before > 0 && <div style={{ height: seen.before }} />}
    {rows.slice(seen.from, seen.to).map((r) => "head" in r ? <div key={`h-${r.head}`} role="presentation" className="list-head">{r.head}</div> : <Line key={options[r.i]!.id} o={options[r.i]!} i={r.i} id={id} here={r.i === at} on={on.has(options[r.i]!.id)} many={many} q={q} n={options.length} />)}
    {seen.after > 0 && <div style={{ height: seen.after }} />}
  </div>;
}

/** Where the keys go in a list. Null when the key is not one of the list's. `typed`: letters go to a field, so Home and End are the field's too. */
export function step(key: string, at: number, n: number, typed = false, page = 9): number | null {
  if (!n) return null; switch (key) { case "ArrowDown": return at + 1 >= n ? 0 : at + 1; case "ArrowUp": return at <= 0 ? n - 1 : at - 1; case "PageDown": return Math.min(n - 1, at + page); case "PageUp": return Math.max(0, at - page); case "Home": return typed ? null : 0; case "End": return typed ? null : n - 1; default: return null; }
}
/** Letters typed one after another find a row by how it starts. The same letter again goes to the next one. */
export function useJump() { const had = useRef({ s: "", t: 0 }); return (key: string, at: number, all: { says: string }[], now = Date.now()): number | null => { if (key.length !== 1 || (key === " " && now - had.current.t > 700)) return null; const s = now - had.current.t > 700 ? key : had.current.s + key; had.current = { s, t: now }; const w = s.toLowerCase(), same = [...w].every((c) => c === w[0]), want = same ? w[0]! : w, start = same ? at + 1 : Math.max(0, at); for (let k = 0; k < all.length; k++) { const i = (start + k) % all.length; if (all[i]!.says.toLowerCase().startsWith(want)) return i; } return null; }; }
/** Press, slide to a row and let go: that row, as in any list of the system's own. */
export function letGo(from: { x: number; y: number }, act: (el: HTMLElement) => void) { const t = performance.now(), up = (e: PointerEvent) => { removeEventListener("pointerup", up, true); if (performance.now() - t < 220 || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) return; const el = document.elementFromPoint(e.clientX, e.clientY); if (el instanceof HTMLElement) act(el); }; addEventListener("pointerup", up, true); }
