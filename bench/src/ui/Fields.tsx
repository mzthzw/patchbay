import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cx } from "../lib/words.ts";

/** Text kept in the agent: shown as typed, saved when the typing stops or the field is left. A change from elsewhere shows at once unless it is being typed in. */
export function useSaved(value: string, save: (v: string) => void, wait = 700) {
  const [text, setText] = useState(value), due = useRef<ReturnType<typeof setTimeout> | undefined>(undefined), now = useRef(value), dirty = useRef(false), keep = useRef(save); keep.current = save;
  useEffect(() => { if (!dirty.current) { setText(value); now.current = value; } }, [value]);
  const put = () => { clearTimeout(due.current); if (!dirty.current) return; dirty.current = false; keep.current(now.current); };
  useEffect(() => () => put(), []);
  return { value: text, onChange: (v: string) => { setText(v); now.current = v; dirty.current = true; clearTimeout(due.current); due.current = setTimeout(put, wait); }, onBlur: put };
}

export function Label({ says, note, children, id, bad }: { says: string; note?: ReactNode; children: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: true }) => ReactNode; id?: string; bad?: string | false | undefined }) {
  const own = useId(), it = id ?? own; return <div className={cx("label", bad && "label-bad")}><label htmlFor={it}>{says}</label>{children({ id: it, ...(note || bad ? { "aria-describedby": `${it}-note` } : {}), ...(bad ? { "aria-invalid": true as const } : {}) })}{(note || bad) && <p id={`${it}-note`} className="note">{bad || note}</p>}</div>;
}
export function SavedText({ says, value, save, note, placeholder, type = "text" }: { says: string; value: string; save: (v: string) => void; note?: ReactNode; placeholder?: string; type?: string }) { const f = useSaved(value, save); return <Label says={says} note={note}>{(p) => <input {...p} className="field" type={type} value={f.value} placeholder={placeholder} autoComplete="off" onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />}</Label>; }
export function SavedArea({ says, value, save, note, rows = 3, placeholder }: { says: string; value: string; save: (v: string) => void; note?: ReactNode; rows?: number; placeholder?: string }) { const f = useSaved(value, save); return <Label says={says} note={note}>{(p) => <textarea {...p} className="field grow" rows={rows} value={f.value} placeholder={placeholder} onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />}</Label>; }
/** A plain input that saves itself, for use inside a row that has its own label. */
export function SavedLine({ value, save, label, placeholder, className, type = "text" }: { value: string; save: (v: string) => void; label: string; placeholder?: string; className?: string; type?: string }) { const f = useSaved(value, save); return <input className={cx("field", className)} type={type} aria-label={label} placeholder={placeholder} value={f.value} autoComplete="off" onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />; }

/** "8", "830", "8.30pm" and "17:05" all read as a time of day. */
export function timeOf(says: string): string | null {
  const m = says.trim().toLowerCase().match(/^(\d{1,2})(?:[:.h ]?(\d{2}))?\s*(am|pm)?$/); if (!m) return null; let h = Number(m[1]); const min = Number(m[2] ?? 0); if (m[3] === "pm" && h < 12) h += 12; if (m[3] === "am" && h === 12) h = 0;
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null;
}
/** A time typed as people type it. Up and down move it by a quarter of an hour. */
export function TimeField({ value, save, label }: { value: string; save: (v: string) => void; label: string }) {
  const [text, set] = useState(value); useEffect(() => set(value), [value]); const put = () => { const t = timeOf(text); if (t && t !== value) save(t); set(t ?? value); };
  return <input className="field time" aria-label={label} title={label} inputMode="numeric" autoComplete="off" value={text} onChange={(e) => set(e.target.value)} onFocus={(e) => e.target.select()} onBlur={put} onKeyDown={(e) => { if (e.key === "Enter") put(); if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return; e.preventDefault(); const [h = 0, m = 0] = (timeOf(text) ?? value).split(":").map(Number), n = (h * 60 + m + (e.key === "ArrowUp" ? 15 : -15) + 1440) % 1440, t = `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`; set(t); save(t); }} />;
}

export function Switch({ on, set, label, says }: { on: boolean; set: (on: boolean) => void; label: string; says?: ReactNode }) { return <button type="button" role="switch" className="switch" aria-checked={on} aria-label={says ? undefined : label} onClick={() => set(!on)}><span className="switch-way"><span /></span>{says}</button>; }

/** Asks once more, in place, before something that is hard to put back. */
export function Sure({ says, ask, yes, act, className = "text" }: { says: ReactNode; ask: string; yes: string; act: () => void; className?: string }) {
  const [open, setOpen] = useState(false), first = useRef<HTMLButtonElement>(null), was = useRef<HTMLButtonElement>(null); useEffect(() => { if (open) first.current?.focus(); }, [open]);
  return open ? <span className="sure" role="group" aria-label={ask} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); requestAnimationFrame(() => was.current?.focus()); } }}><span>{ask}</span><button ref={first} type="button" className="button" onClick={() => { setOpen(false); act(); }}>{yes}</button><button type="button" className="button button-2" onClick={() => setOpen(false)}>Cancel</button></span> : <button ref={was} type="button" className={className} onClick={() => setOpen(true)}>{says}</button>;
}
