import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useFilled, type FilledBy } from "../lib/filled.ts";
import { sift } from "../lib/find.ts";
import { useSmall, useWarm } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { Float } from "./Float.tsx";
import { Icon } from "./Icon.tsx";
import { letGo, List, step, useJump, type Option } from "./List.tsx";

/** What a label or a row gives its control. */
export interface Named { id?: string; /** Its name, where no label stands over it. */ label?: string; "aria-describedby"?: string; "aria-invalid"?: true; /** Somebody else filled it in: who, and why. */ filledBy?: FilledBy | undefined }
interface Same<T extends string> extends Named { options: Option<T>[]; placeholder?: string; /** Set by itself: on for more than nine. */ search?: boolean; empty?: ReactNode; off?: boolean; /** Still being fetched. */ busy?: boolean; className?: string; /** "plain": no edge, for a bar. */ look?: "field" | "plain"; align?: "start" | "end"; wide?: number; foot?: ReactNode; /** In place of the name of what is picked. */ says?: ReactNode }
export type PickOne<T extends string = string> = Same<T> & { many?: false; value: T | null; onChange: (id: T) => void };
export type PickMany<T extends string = string> = Same<T> & { many: true; value: T[]; onChange: (ids: T[]) => void };

const told = (names: string[]) => names.length < 4 ? names.join(", ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;

/** Pick one, or several, from a list. */
export function Pick<T extends string>(p: PickOne<T> | PickMany<T>) {
  const { label, placeholder = "Pick", off, busy, look = "field", align = "start", wide, className, foot, empty } = p, own = useId(), id = p.id ?? own, list = `${own}-list`, small = useSmall();
  const btn = useRef<HTMLButtonElement>(null), field = useRef<HTMLInputElement>(null), [open, setOpen] = useState(false), [q, setQ] = useState(""), [at, setAt] = useState(0), [move, setMove] = useState(0), pressed = useRef(false), jump = useJump(), warm = useWarm(), [top, setTop] = useState<string[]>([]); useFilled(id, p.many ? p.value.join() : p.value, p.onChange as (v: never) => void, p.filledBy);
  // What is picked stands at the top of a list to pick several from. It keeps that order until the list is opened again.
  const options = useMemo(() => { if (!top.length) return p.options; const up = new Set(top), grouped = p.options.some((o) => o.group); return [...p.options.filter((o) => up.has(o.id)).map((o) => grouped ? { ...o, group: "Picked" } : o), ...p.options.filter((o) => !up.has(o.id))]; }, [p.options, top]);
  const search = p.search ?? options.length > 9, on = useMemo(() => new Set<string>(p.many ? p.value : p.value === null ? [] : [p.value]), [p.many, p.value]), found = useMemo(() => sift(options, q), [options, q]), chosen = options.filter((o) => on.has(o.id)), title = label ?? placeholder;
  const start = (to?: number) => { if (off) return; setQ(""); if (p.many) setTop(p.options.length > 7 && p.value.length < p.options.length ? [...p.value] : []); const i = p.many ? 0 : to ?? options.findIndex((o) => on.has(o.id)); setAt(Math.max(0, i)); setMove((n) => n + 1); setOpen(true); }, shut = () => setOpen(false);
  const go = (i: number) => { setAt(i); setMove((n) => n + 1); };
  const take = (o: Option<T>) => { if (p.many) p.onChange(on.has(o.id) ? p.value.filter((x) => x !== o.id) : [...p.value, o.id]); else { if (o.id !== p.value) p.onChange(o.id); setOpen(false); } };
  useEffect(() => { if (open && search && !small) field.current?.focus({ preventScroll: true }); }, [open, search, small]);
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return; const typed = open && search;
    if (!open) { if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); start(); return; } const i = jump(e.key, options.findIndex((o) => on.has(o.id)), options); if (i !== null) { e.preventDefault(); start(i); } return; }
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (q) { setQ(""); go(0); } else shut(); return; }
    if (e.key === "Tab") { const o = found[at]; btn.current?.focus({ preventScroll: true }); if (!p.many && o && !o.off && !e.shiftKey) take(o); shut(); return; }
    if (e.key === "Enter" || (e.key === " " && !typed)) { e.preventDefault(); const o = found[at]; if (o && !o.off) take(o); return; }
    const i = step(e.key, at, found.length, typed && !!q); if (i !== null) { e.preventDefault(); go(i); return; } if (!typed) { const j = jump(e.key, at, found); if (j !== null) { e.preventDefault(); go(j); } }
  };
  const press = (e: PointerEvent) => { if (e.pointerType !== "mouse" || e.button !== 0 || off) return; pressed.current = true; if (open) return shut(); btn.current?.focus({ preventScroll: true }); start(); letGo({ x: e.clientX, y: e.clientY }, (el) => el.closest(`[id="${list}"]`) && el.closest<HTMLElement>("[data-i]")?.click()); };
  const logo = !p.many && chosen[0]?.logo;
  return <>
    <button ref={btn} type="button" id={id} role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? list : undefined} aria-activedescendant={open && !search && !small && found[at] ? `${list}-${at}` : undefined} aria-label={label} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]} aria-busy={busy || undefined} disabled={off} className={cx("pick", look === "field" ? "field" : "pick-plain", !chosen.length && "pick-none", className)} {...warm.on} onPointerDown={press} onMouseDown={(e) => e.preventDefault()} onClick={() => { if (pressed.current) { pressed.current = false; return; } if (open) shut(); else start(); }} onKeyDown={keys}>
      {logo}<span className="pick-says">{p.says ?? (busy ? "Fetching" : chosen.length ? told(chosen.map((o) => o.says)) : placeholder)}</span><Icon name="down" />
    </button>
    <Float open={open} warm={warm.it} close={shut} anchor={btn} title={title} align={align} wide={wide ?? "anchor"} className="float-list" onKeyDown={keys} foot={p.many ? <button type="button" className="button" onClick={shut}>Done</button> : undefined}>
      {search && <div className="list-search"><Icon name="search" /><input ref={field} type="text" role="combobox" aria-expanded aria-controls={list} aria-activedescendant={found[at] ? `${list}-${at}` : undefined} aria-autocomplete="list" aria-label={`Search ${title.toLowerCase()}`} placeholder="Search" autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="done" value={q} onChange={(e) => { setQ(e.target.value); go(0); }} />{p.many && chosen.length > 0 && <button type="button" className="text" tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => p.onChange([])}>None of these</button>}</div>}
      <List id={list} label={title} options={found} at={at} setAt={setAt} on={on} many={!!p.many} pick={take} q={q} empty={busy ? "Fetching" : empty} tab={small && !search} move={move} />
      {foot && <div className="list-foot">{foot}</div>}
    </Float>
  </>;
}

interface ComboProps extends Named { value: string; onChange: (v: string, o?: Option) => void; options: Option[]; placeholder?: string; off?: boolean; className?: string; /** Only what is on the list counts. What is typed goes back to what it was when it is not there. */ strict?: boolean; empty?: ReactNode; busy?: boolean; /** Told while it is being typed. */ onType?: (v: string) => void; mono?: boolean }
/** Type anything, or choose from what is known. Saved with Enter, on leaving the field, or by choosing. */
export function Combo({ value, onChange, options, label, placeholder, off, className, strict, empty, busy, onType, mono, ...p }: ComboProps) {
  const own = useId(), id = p.id ?? own, list = `${own}-list`, field = useRef<HTMLInputElement>(null), wrap = useRef<HTMLDivElement>(null), shownAs = (v: string) => strict ? options.find((o) => o.id === v)?.says ?? v : v;
  const [text, setText] = useState(shownAs(value)), [open, setOpen] = useState(false), [typed, setTyped] = useState(false), [at, setAt] = useState(-1), [move, setMove] = useState(0), found = useMemo(() => typed ? sift(options, text) : options, [options, text, typed]), title = label ?? placeholder ?? "Choose", dirty = useRef(false), warm = useWarm(), hand = useFilled(id, value, onChange as (v: never) => void, p.filledBy);
  useEffect(() => { if (!dirty.current) hand.write(shownAs(value), setText); }, [value, options]);
  const go = (i: number) => { setAt(i); setMove((n) => n + 1); }, start = () => { if (off || open) return; setTyped(false); go(options.findIndex((o) => o.id === value || o.says === value)); setOpen(true); };
  const take = (o: Option) => { dirty.current = false; setText(strict ? o.says : o.id); setOpen(false); field.current?.focus({ preventScroll: true }); if (o.id !== value) onChange(o.id, o); };
  const keep = () => { if (!dirty.current) return; dirty.current = false; const o = options.find((x) => x.id === text || x.says.toLowerCase() === text.trim().toLowerCase()); if (strict) { if (o) { setText(o.says); if (o.id !== value) onChange(o.id, o); } else if (!text.trim()) onChange(""); else setText(shownAs(value)); } else { const v = o ? o.id : text.trim(); setText(v); if (v !== value) onChange(v, o); } };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || e.metaKey || e.ctrlKey) return; if (e.key === "Escape" && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); return; } if (e.key === "Tab") { setOpen(false); return; }
    if (e.key === "Enter") { if (open && at >= 0 && found[at] && !found[at]!.off) { e.preventDefault(); take(found[at]!); } else { if (open || dirty.current) e.preventDefault(); keep(); setOpen(false); } return; }
    if (!["ArrowDown", "ArrowUp", "PageDown", "PageUp"].includes(e.key)) return; e.preventDefault(); if (!open) return start(); const i = step(e.key, at, found.length, true); if (i !== null) go(i);
  };
  return <div ref={wrap} className={cx("combo", className)} {...warm.on}>
    <input ref={field} id={id} type="text" role="combobox" aria-label={label} aria-describedby={p["aria-describedby"]} aria-invalid={p["aria-invalid"]} aria-expanded={open} aria-controls={open ? list : undefined} aria-autocomplete="list" aria-activedescendant={open && found[at] ? `${list}-${at}` : undefined} aria-busy={busy || undefined} disabled={off} className={cx("field", mono && "mono")} placeholder={placeholder} autoComplete="off" autoCapitalize="off" spellCheck={false} value={text}
      onChange={(e) => { hand.stop(); dirty.current = true; setText(e.target.value); setTyped(true); onType?.(e.target.value); setOpen(true); setAt(strict ? 0 : -1); setMove((n) => n + 1); }} onClick={start} onKeyDown={keys} onBlur={() => { keep(); }} />
    <button type="button" className="field-end" tabIndex={-1} aria-label={`${title}: show the list`} disabled={off} onMouseDown={(e) => e.preventDefault()} onClick={() => { field.current?.focus({ preventScroll: true }); if (open) setOpen(false); else start(); }}><Icon name="down" /></button>
    <Float open={open && (found.length > 0 || strict === true || !!busy)} warm={warm.it} close={() => setOpen(false)} anchor={wrap} title={title} here className="float-list"><List id={list} label={title} options={found} at={at} setAt={setAt} on={new Set([value])} pick={take} q={typed ? text : ""} empty={busy ? "Fetching" : empty} move={move} /></Float>
  </div>;
}
