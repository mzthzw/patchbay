// The line a condition is written on. What is wrong is underlined at its own letters and said below; what may come next is
// offered at the caret. One with a mistake in it is not saved.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Fields } from "../../../src/rules/kinds.ts";
import type { RuleBook } from "../../../src/rules/types.ts";
import { saysWhen } from "../reading/plain.ts";
import { mistakes, offers, type Offer } from "../lib/rulings.ts";
import { cx } from "../lib/words.ts";
import { Float } from "../ui/Float.tsx";
import { Label } from "../ui/index.ts";
import { List, step, type Option } from "../ui/List.tsx";

const NO = new Set<string>();
export function Condition({ id, says, value, save, book, fields, placeholder, note, plain = true }: { id?: string; says: string; value: string; save: (v: string) => void; book: RuleBook; fields: Fields; placeholder?: string; note?: string; /** Says it in words underneath. */ plain?: boolean }) {
  const own = useId(), list = `${own}-list`, box = useRef<HTMLDivElement>(null), area = useRef<HTMLTextAreaElement>(null), [text, setText] = useState(value), [caret, setCaret] = useState(value.length), [open, setOpen] = useState(false), [at, setAt] = useState(-1), [move, setMove] = useState(0), dirty = useRef(false), due = useRef<ReturnType<typeof setTimeout>>(undefined), keep = useRef(save), put = useRef<number | null>(null); keep.current = save;
  useEffect(() => { if (!dirty.current) setText(value); }, [value]);
  const wrong = useMemo(() => mistakes(text, book, fields), [text, book, fields]), stops = wrong.filter((w) => !w.note), first = wrong[0], now = useRef({ text, stops: stops.length }); now.current = { text, stops: stops.length };
  const store = () => { clearTimeout(due.current); if (!dirty.current || now.current.stops) return; dirty.current = false; const v = now.current.text.trim(); if (v !== value.trim()) keep.current(v); };
  const later = useRef(store); later.current = store; useEffect(() => () => later.current(), []);
  const next = useMemo(() => open ? offers(text, caret, book, fields) : { from: 0, to: 0, list: [] as Offer[] }, [open, text, caret, book, fields]), options = useMemo<Option[]>(() => next.list.map((o) => ({ id: o.id, says: o.says, note: undefined, end: o.note, group: o.group })), [next]);
  useLayoutEffect(() => { if (put.current === null || !area.current) return; area.current.setSelectionRange(put.current, put.current); put.current = null; }, [text]);
  const write = (v: string, to: number, start = -1) => { dirty.current = true; put.current = to; setText(v); setCaret(to); setAt(start); setMove((n) => n + 1); clearTimeout(due.current); due.current = setTimeout(() => later.current(), 700); };
  const take = (o: Offer) => { const to = next.from + o.id.length - (o.back ?? 0); write(text.slice(0, next.from) + o.id + text.slice(next.to), to); area.current?.focus({ preventScroll: true }); setOpen(true); };
  const mend = () => { if (first?.fix) { write(text.slice(0, first.at) + first.fix + text.slice(first.to), first.at + first.fix.length); area.current?.focus({ preventScroll: true }); } };
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return; if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); return setOpen(false); } if (e.key === " " && e.ctrlKey) { e.preventDefault(); return setOpen(true); } if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); const o = open ? next.list[at] : undefined; if (o) take(o); else { setOpen(false); store(); } return; } if (e.key === "Tab") return setOpen(false);
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.shiftKey) { if (!open) { if (e.key === "ArrowUp") return; e.preventDefault(); setOpen(true); return setAt(0); } const i = step(e.key, at, next.list.length, true); if (i !== null) { e.preventDefault(); setAt(i); setMove((n) => n + 1); } }
  };
  const look = () => { const el = area.current; if (el && el.selectionStart === el.selectionEnd) setCaret(el.selectionStart); }, parts: [string, boolean, boolean][] = []; let done = 0;
  for (const w of wrong.toSorted((a, b) => a.at - b.at)) { if (w.at < done) continue; if (w.at > done) parts.push([text.slice(done, w.at), false, false]); parts.push([text.slice(w.at, w.to) || " ", true, !!w.note]); done = Math.max(w.to, w.at); } parts.push([text.slice(done), false, false]);
  return <div className="cond"><Label id={id ?? own} says={says} note={note}>{(p) => <div ref={box} className={cx("cond-box field", stops.length > 0 && "cond-bad")}>
    <div className="cond-under" aria-hidden>{parts.map(([t, bad, n], i) => bad ? <span key={i} className={n ? "cond-note" : "cond-wrong"}>{t}</span> : t)}{"\u200b"}</div>
    <textarea {...p} ref={area} rows={1} role="combobox" aria-autocomplete="list" aria-expanded={open && next.list.length > 0} aria-controls={open ? list : undefined} aria-activedescendant={open && next.list[at] ? `${list}-${at}` : undefined} aria-invalid={stops.length > 0 || undefined} aria-errormessage={stops.length ? `${own}-says` : undefined} value={text} placeholder={placeholder} spellCheck={false} autoCapitalize="off" autoComplete="off"
      onChange={(e) => { const to = e.target.selectionStart, typed = /[\p{L}\p{N}_."]$/u.test(e.target.value.slice(0, to)); write(e.target.value, to, typed ? 0 : -1); setOpen(true); }} onSelect={look} onClick={() => { look(); setAt(-1); setOpen(true); }} onKeyDown={keys} onBlur={() => { setOpen(false); store(); }} />
    <Float open={open && next.list.length > 0} close={() => setOpen(false)} anchor={box} title={says} here className="float-list"><List id={list} label="What may come next" options={options} at={at} setAt={setAt} on={NO} pick={(o) => { const it = next.list.find((x) => x.id === o.id); if (it) take(it); }} move={move} /></Float>
  </div>}</Label>
    <div id={`${own}-says`} className="cond-says" aria-live="polite">{first ? <p className={first.note ? undefined : "strong"}>{sentence(first.says)}{first.fix && <> <button type="button" className="text" onMouseDown={(e) => e.preventDefault()} onClick={mend}>Write {first.fix}</button></>}{!first.note && dirty.current && <small>Not saved until this is right.</small>}</p> : plain ? <p>{sentence(saysWhen(text, book.facts))}</p> : null}</div>
  </div>;
}
export const sentence = (s: string) => { const t = s.trim(); return `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.?!]$/.test(t) ? "" : "."}`; };
