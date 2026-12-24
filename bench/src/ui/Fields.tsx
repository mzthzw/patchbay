import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useFilled, type FilledBy } from "../lib/filled.ts";
import { cx } from "../lib/words.ts";

/** Text kept in the agent: shown as typed, saved when the typing stops or the field is left. A change from elsewhere shows at once unless it is being typed in. */
export function useSaved(value: string, save: (v: string) => void, wait = 700, id = "", by?: FilledBy) {
  const [text, setText] = useState(value), due = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), now = useRef(value), dirty = useRef(false), keep = useRef(save), own = useId(), hand = useFilled(id || own, value, save as (v: never) => void, by); keep.current = save;
  useEffect(() => { if (!dirty.current) { hand.write(value, setText); now.current = value; } }, [value]);
  const put = () => { clearTimeout(due.current); if (!dirty.current) return; dirty.current = false; keep.current(now.current); };
  useEffect(() => () => put(), []);
  return { value: text, onChange: (v: string) => { hand.stop(); setText(v); now.current = v; dirty.current = true; clearTimeout(due.current); due.current = setTimeout(put, wait); }, onBlur: put };
}

export function Label({ says, note, children, id, bad }: { says: string; note?: ReactNode; children: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode; id?: string; bad?: string | false | undefined }) {
  const own = useId(), it = id ?? own; return <div className={cx("label", bad && "label-bad")}><label htmlFor={it}>{says}</label>{children({ id: it, ...(note || bad ? { "aria-describedby": `${it}-note` } : {}), ...(bad ? { "aria-invalid": true as const } : {}) })}{(note || bad) && <p id={`${it}-note`} className="note">{bad || note}</p>}</div>;
}
export function SavedText({ says, value, save, note, placeholder, type = "text", id, filledBy }: { id?: string; filledBy?: FilledBy | undefined; says: string; value: string; save: (v: string) => void; note?: ReactNode; placeholder?: string; type?: string }) { const own = useId(), it = id ?? own, f = useSaved(value, save, 700, it, filledBy); return <Label id={it} says={says} note={note}>{(p) => <input {...p} className="field" type={type} value={f.value} placeholder={placeholder} autoComplete="off" onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />}</Label>; }
export function SavedArea({ says, value, save, note, rows = 3, placeholder, id, filledBy }: { id?: string; filledBy?: FilledBy | undefined; says: string; value: string; save: (v: string) => void; note?: ReactNode; rows?: number; placeholder?: string }) { const own = useId(), it = id ?? own, f = useSaved(value, save, 700, it, filledBy); return <Label id={it} says={says} note={note}>{(p) => <textarea {...p} className="field grow" rows={rows} value={f.value} placeholder={placeholder} onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />}</Label>; }
/** A plain input that saves itself, for use inside a row that has its own label. */
export function SavedLine({ value, save, label, placeholder, className, type = "text", id, filledBy }: { id?: string; filledBy?: FilledBy | undefined; value: string; save: (v: string) => void; label: string; placeholder?: string; className?: string; type?: string }) { const own = useId(), it = id ?? own, f = useSaved(value, save, 700, it, filledBy); return <input id={it} className={cx("field", className)} type={type} aria-label={label} placeholder={placeholder} value={f.value} autoComplete="off" onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />; }

/** Asks once more, in place, before something that is hard to put back. */
export function Sure({ says, ask, yes, act, className = "text" }: { says: ReactNode; ask: string; yes: string; act: () => void; className?: string }) {
  const [open, setOpen] = useState(false), high = useRef(0), first = useRef<HTMLButtonElement>(null), was = useRef<HTMLButtonElement>(null); useEffect(() => { if (open) first.current?.focus(); }, [open]);
  return open ? <span className="sure" style={high.current ? { height: high.current } : undefined} role="group" aria-label={ask} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); requestAnimationFrame(() => was.current?.focus()); } }}><span>{ask}</span><button ref={first} type="button" className="button" onClick={() => { setOpen(false); act(); }}>{yes}</button><button type="button" className="button button-2" onClick={() => setOpen(false)}>Cancel</button></span> : <button ref={was} type="button" className={className} onClick={(e) => { high.current = e.currentTarget.offsetHeight; setOpen(true); }}>{says}</button>;
}
