// What opens when a part of a sentence is pressed: the one question it answers, with the answers there are.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cronOf, DAYS, nth, when as readWhen, type When } from "../../../src/basic/when.ts";
import type { Choice, Edit, Part, Patch } from "../../../src/basic/types.ts";
import { sign, zone } from "../../../src/basic/words.ts";
import { platform } from "../data/state.ts";
import { Check, Choices, Combo, Mark, NumberField, Pick, TimeField, type Option } from "../ui/index.ts";

export type Save = (patch: Patch) => void;
const shown = (o: Choice): Option => ({ id: o.id, says: o.says, ...(o.note ? { note: o.note } : {}), ...(o.platform ? { logo: <Mark logo={platform(o.platform)?.logo} name={o.says} size={20} beside /> } : {}) });

/** Typed text is saved with the button, with Enter where it is one line, or on leaving. Escape leaves it as it was. */
function Text({ edit, save, close, id }: { edit: Extract<Edit, { kind: "text" }>; save: Save; close: () => void; id: string }) {
  const [v, set] = useState(edit.value), now = useRef(v), drop = useRef(false), was = useRef(edit); now.current = v;
  const put = () => { if (drop.current) return; drop.current = true; const t = now.current.trim(); if (t !== was.current.value.trim()) save(was.current.put(t)); };
  useEffect(() => () => put(), []);
  const field = { id, className: edit.long ? "field grow basic-long" : "field", value: v, "aria-label": edit.ask, "data-first": "", autoComplete: "off", spellCheck: true };
  return <form className="basic-form" onKeyDown={(e) => { if (e.key === "Escape") drop.current = true; if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); close(); } }} onSubmit={(e) => { e.preventDefault(); close(); }}>
    {edit.long ? <textarea {...field} rows={3} onChange={(e) => set(e.target.value)} /> : <input {...field} type="text" onChange={(e) => set(e.target.value)} />}
    <div className="basic-do"><button type="submit" className="button">Done</button><button type="button" className="button button-2" onClick={() => { drop.current = true; close(); }}>Leave it as it was</button></div>
  </form>;
}

function One({ edit, save, id }: { edit: Extract<Edit, { kind: "one" }>; save: Save; id: string }) {
  const a = edit.amount; return <><Choices id={id} label={edit.ask} value={edit.value} options={edit.options.map(shown)} onChange={(v) => save(edit.put(v))} />
    {a && edit.value === a.on && <div className="basic-under"><label htmlFor={`${id}-amount`}>From this amount</label><NumberField id={`${id}-amount`} value={a.value} least={0} before={sign(a.currency) ?? a.currency} onChange={(n) => { if (n !== null) save(a.put(n)); }} /></div>}</>;
}

function Some({ edit, save }: { edit: Extract<Edit, { kind: "some" }>; save: Save }) {
  const [no, setNo] = useState(false), on = new Set(edit.value), own = useId();
  return <fieldset className="basic-some" aria-describedby={no ? own : undefined}><legend className="sr">{edit.ask}</legend>{edit.options.map((o) => <Check key={o.id} on={on.has(o.id)} says={<span className="basic-with">{o.platform && <Mark logo={platform(o.platform)?.logo} name={o.says} size={18} beside />}{o.says}</span>} note={o.note} set={(yes) => { if (!yes && edit.value.length === 1 && edit.least) return setNo(true); setNo(false); save(edit.put(yes ? [...edit.value, o.id] : edit.value.filter((x) => x !== o.id))); }} />)}
    {no && <p id={own} className="note note-bad" role="alert">{edit.least}</p>}</fieldset>;
}

function Amount({ edit, save, id }: { edit: Extract<Edit, { kind: "number" | "money" }>; save: Save; id: string }) {
  const money = edit.kind === "money"; return <><NumberField id={id} label={edit.ask} value={edit.value} least={money ? 0 : edit.least ?? 0} {...(money ? { before: sign(edit.currency) ?? edit.currency } : edit.unit ? { unit: edit.unit } : {})} onChange={(n) => { if (n !== null) save(edit.put(n)); }} />
    {edit.none && <Check on={edit.value === null} says={edit.none} set={(yes) => { if (yes) save(edit.put(null)); else save(edit.put(money ? 100 : Math.max(edit.least ?? 1, 30))); }} />}</>;
}

const EVERY: { id: When["every"]; says: string }[] = [{ id: "day", says: "Every day" }, { id: "weekday", says: "On weekdays" }, { id: "week", says: "On some days of the week" }, { id: "month", says: "Once a month" }, { id: "hours", says: "Every few hours" }, { id: "minutes", says: "Every few minutes" }];
const at = (w: When) => "at" in w ? w.at : "09:00";
/** From one kind to another, keeping the time of day and the days where both have them. */
const turned = (w: When, to: When["every"]): When => to === "week" ? { every: to, days: "days" in w && Array.isArray(w.days) ? w.days : w.every === "weekday" ? [1, 2, 3, 4, 5] : [1], at: at(w) } : to === "month" ? { every: to, date: 1, at: at(w) } : to === "hours" || to === "minutes" ? { every: to, n: to === "hours" ? 1 : 15, from: 8, to: 17, days: "1-5" } : { every: to as "day", at: at(w) };
const HOURS = Array.from({ length: 25 }, (_, h) => ({ id: String(h), says: `${String(h).padStart(2, "0")}:00` }));
let zones: string[] | undefined; const allZones = () => zones ??= Intl.supportedValuesOf("timeZone");

function Times({ edit, save, id }: { edit: Extract<Edit, { kind: "when" }>; save: Save; id: string }) {
  const { cron, zone: z } = edit.value, w = readWhen(cron), put = (n: When) => save(edit.put({ cron: cronOf(n), zone: z })), [least, setLeast] = useState(false);
  const dates = [...Array.from({ length: 28 }, (_, i) => ({ id: String(i + 1), says: `The ${nth(i + 1)}` })), { id: "last", says: "The last day" }];
  return <div className="basic-form">
    <Pick id={id} label="How often" value={w.every} options={[...EVERY, ...(w.every === "other" ? [{ id: "other" as const, says: "As set in Advanced" }] : [])]} onChange={(to) => { if (to !== "other") put(turned(w, to)); }} />
    {w.every === "week" && <><div className="basic-days" role="group" aria-label="Days">{[1, 2, 3, 4, 5, 6, 0].map((d) => <button key={d} type="button" className="basic-day" aria-pressed={w.days.includes(d)} aria-label={DAYS[d]} onClick={() => { const days = w.days.includes(d) ? w.days.filter((x) => x !== d) : [...w.days, d]; if (!days.length) return setLeast(true); setLeast(false); put({ ...w, days }); }}>{DAYS[d]!.slice(0, 3)}</button>)}</div>{least && <p className="note note-bad" role="alert">It needs one day at least.</p>}</>}
    {w.every === "month" && <Pick label="Day of the month" value={String(w.date)} options={dates} onChange={(d) => put({ ...w, date: d === "last" ? "last" : Number(d) })} />}
    {"at" in w && <TimeField label="At what time" value={w.at} onChange={(t) => put({ ...w, at: t })} />}
    {"n" in w && <><NumberField label="How many between" value={w.n} least={1} most={w.every === "hours" ? 12 : 59} unit={w.every} onChange={(n) => { if (n) put({ ...w, n }); }} />
      <Check on={w.from !== undefined} says="Only in some hours of the day" set={(yes) => { const { from: _, to: __, ...all } = w; put(yes ? { ...w, from: 8, to: 17 } : all); }} />
      {w.from !== undefined && <div className="basic-two"><Pick label="From" value={String(w.from)} options={HOURS.slice(0, w.to! + 1)} onChange={(h) => put({ ...w, from: Number(h) })} /><Pick label="Until" value={String(w.to! + 1)} options={HOURS.slice(w.from + 1)} onChange={(h) => put({ ...w, to: Number(h) - 1 })} /></div>}
      <Check on={w.days === "1-5"} says="Only on weekdays" set={(yes) => { const { days: _, ...all } = w; put(yes ? { ...w, days: "1-5" } : all); }} /></>}
    <Combo label="By the clock of" strict value={z} options={allZones().map((x) => ({ id: x, says: zone(x) === "UTC" ? "UTC" : `${zone(x)} (${x.split("/")[0]!.replace(/_/g, " ")})` }))} onChange={(v) => { if (v) save(edit.put({ cron, zone: v })); }} />
  </div>;
}

export function Editor({ part, save, close, id, children }: { part: Part; save: Save; close: () => void; id: string; children?: ReactNode }) {
  const e = part.edit; return <>{e && (e.kind === "text" ? <Text edit={e} save={save} close={close} id={id} /> : e.kind === "one" ? <One edit={e} save={save} id={id} /> : e.kind === "some" ? <Some edit={e} save={save} /> : e.kind === "when" ? <Times edit={e} save={save} id={id} /> : <Amount edit={e} save={save} id={id} />)}{children}</>;
}
