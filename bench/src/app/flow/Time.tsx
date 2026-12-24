// What a flow knows of time: the days that are worked, clocks that count what is allowed, and days the work hangs on.
import { useContext, useState } from "react";
import type { Clock, Flow } from "../../../../src/flows/types.ts";
import type { Calendar } from "../../../../src/rules/types.ts";
import { sayDay } from "../../lib/dates.ts";
import { Check, DateField, Icon, Label, Pick, SavedText, TimeField } from "../../ui/index.ts";
import { zoneList } from "../Value.tsx";
import { keepFlow } from "./act.ts";
import { At, Go, Part, Said, Span, Spans } from "./parts.tsx";
import { calendarSays, hoursOf, WEEK, weekDays, weekText } from "./said.ts";
import { clockSays, human } from "./tells.ts";
import { Whom } from "./Who.tsx";

const idOf = (says: string) => says.trim().toLowerCase().replace(/[^a-z\d]+/g, "_").replace(/^[_\d]+|_+$/g, "").slice(0, 40);
function Add({ id, label, placeholder, had, add }: { id: string; label: string; placeholder: string; had: object | undefined; add: (id: string, says: string) => void }) {
  const [says, setSays] = useState(""), it = idOf(says), taken = !!it && !!had && it in had;
  return <><form className="input-add" onSubmit={(e) => { e.preventDefault(); if (!it || taken) return; add(it, says.trim()); setSays(""); }}><input id={id} className="field" aria-label={label} placeholder={placeholder} value={says} autoComplete="off" aria-invalid={taken || undefined} onChange={(e) => setSays(e.target.value)} /><button type="submit" className="button button-2">Add</button></form>{taken && <p className="note note-bad" role="alert">{human(it)} is there already.</p>}</>;
}

export function WorkingDays() {
  const { f } = useContext(At), c = f.calendar, on = weekDays(c?.week), [from, to] = hoursOf(c), zone = c?.zone ?? "UTC", off = c?.off ?? [], [bad, setBad] = useState(""), zones = zoneList(zone);
  const put = (more: Partial<Calendar>, keeps: string) => keepFlow(f.id, (x) => ({ ...x, calendar: { ...(x.calendar ?? { zone: "UTC" }), ...more } }), keeps);
  const hours = (a: string, z: string) => { if (a >= z) return setBad("The day has to end later than it begins."); setBad(""); put({ hours: `${a}-${z}` }, "hours that are worked"); };
  return <Part says="Working days" note={`${calendarSays(c)}. Time limits and reminders in working days go by these.`}><div className="st-in">
    <div className="st-week" role="group" aria-label="Days that are worked" id="st-calendar">{WEEK.map(([id, says]) => <Check key={id} on={on.includes(id)} label={says} says={<span aria-label={says}>{says.slice(0, 3)}</span>} set={(yes) => { const next = yes ? [...on, id] : on.filter((d) => d !== id); if (next.length) put({ week: weekText(next) }, "days that are worked"); }} />)}</div>
    <div className="st-three"><Label says="From" id="st-hours">{(p) => <TimeField {...p} value={from} onChange={(v) => hours(v, to)} />}</Label><Label says="To" id="st-hours-to">{(p) => <TimeField {...p} value={to} onChange={(v) => hours(from, v)} />}</Label><Label says="In the time of" id="st-zone">{(p) => <Pick {...p} search value={zone} options={zones} onChange={(z) => put({ zone: z }, "whose time it goes by")} />}</Label></div>
    {bad && <p className="note note-bad" role="alert">{bad}</p>}
    <div><b className="st-b">Days off</b>{off.length > 0 && <ul className="st-off">{off.map((d) => <li key={d}>{sayDay(d)}<button type="button" className="quiet" aria-label={`Take out ${sayDay(d)}`} onClick={() => put({ off: off.filter((x) => x !== d) }, `${sayDay(d)} is worked`)}><Icon name="close" size={14} /></button></li>)}</ul>}
      <DateField key={off.length} id="st-off" label="A day nobody works" placeholder="Add a day nobody works" clear value={null} onChange={(d) => { if (d && !off.includes(d)) put({ off: [...off, d].sort() }, `${sayDay(d)} is a day off`); }} /></div></div></Part>;
}

type Out = "tell" | "go" | "stop";
function OneClock({ k, c, open, turn }: { k: string; c: Clock; open: boolean; turn: () => void }) {
  const { f } = useContext(At), name = human(k), id = `st-clocks.${k}`, how: Out = "tell" in c.out ? "tell" : "go" in c.out ? "go" : "stop";
  const put = (more: { [K in keyof Clock]?: Clock[K] | undefined }, keeps: string) => keepFlow(f.id, (x) => { const { from, warn, ...rest } = { ...x.clocks![k]!, ...more } as Clock; return { ...x, clocks: { ...x.clocks, [k]: { ...rest, ...(from ? { from } : {}), ...(warn ? { warn } : {}) } } }; }, `${name}: ${keeps}`);
  return <li><div className="st-clock"><button type="button" className="st-more" id={id} aria-expanded={open} onClick={turn}><Icon name="right" size={14} /><span>{c.about || name}<small>{clockSays(c)}</small></span></button>
    {open && <div className="st-in"><SavedText id={`${id}-about`} says="What it counts" value={c.about} save={(about) => put({ about }, "what it counts")} /><Span id={`${id}.lasts`} says="Lasts" value={c.lasts} save={(lasts) => put({ lasts }, "how long it lasts")} />
      <Said id={`${id}.from`} cond says="Counts from" placeholder="When it is started" value={c.from ?? ""} save={(v) => put({ from: v.trim() || undefined }, "what it counts from")} />
      <div className="st-else"><Label says="When it runs out" id={`${id}.out`}>{(p) => <Pick {...p} value={how} options={[{ id: "tell", says: "Tell somebody, and go on" }, { id: "go", says: "Go to a step" }, { id: "stop", says: "End, and say why" }]} onChange={(h) => { if (h !== how) put({ out: h === "tell" ? { tell: f.stuck } : h === "go" ? { go: f.steps[0]?.id ?? "end" } : { stop: `Time ran out: ${c.about || name}.` } }, "what happens when it runs out"); }} />}</Label>
        {"tell" in c.out ? <Whom id={`${id}.out-who`} says="Who is told" chain="tell" value={c.out.tell} save={(tell) => put({ out: { tell } }, "who is told when it runs out")} /> : "go" in c.out ? <Go id={`${id}.out-go`} says="Which step" value={c.out.go} save={(go) => { if (go) put({ out: { go } }, "where it goes when it runs out"); }} /> : <Said id={`${id}.out-stop`} says="What it says" value={c.out.stop} save={(stop) => put({ out: { stop } }, "what it says when it runs out")} />}</div>
      <div className="st-may"><Check id={`${id}.warn`} on={!!c.warn} says="Say so before it runs out" label="Say so before it runs out" set={(on) => put({ warn: on ? { before: ["2 working days"], who: "tell" in c.out ? c.out.tell : f.stuck } : undefined }, "whether it says so before")} />{c.warn && <><Spans id={`${id}.before`} all={c.warn.before} first="This long before" again="And again" add="Say so once more" fresh="1 working day" one save={(before) => put({ warn: { ...c.warn!, before } }, "how long before it says so")} /><Whom id={`${id}.warn-who`} says="Who is told then" chain="tell" value={c.warn.who} save={(who) => put({ warn: { ...c.warn!, who } }, "who is told before it runs out")} /></>}</div></div>}</div>
    <button type="button" className="quiet" aria-label={`Take out ${name}`} onClick={() => keepFlow(f.id, (x) => { const { [k]: _, ...rest } = x.clocks ?? {}; return without(x, "clocks", rest); }, `${name} taken out`)}><Icon name="close" size={14} /></button></li>;
}
const without = (f: Flow, key: "clocks" | "dates", rest: object): Flow => { const { [key]: _, ...more } = f; return (Object.keys(rest).length ? { ...more, [key]: rest } : more) as Flow; };
export function Clocks() {
  const { f } = useContext(At), all = Object.entries(f.clocks ?? {}), [open, setOpen] = useState("");
  return <Part says="Clocks" note="Time allowed, counted only while the clock runs. A step starts it, pauses it or stops it.">{all.length > 0 && <ul className="st-lines">{all.map(([k, c]) => <OneClock key={k} k={k} c={c} open={open === k} turn={() => setOpen(open === k ? "" : k)} />)}</ul>}
    <Add id="st-clocks" label="Another clock" placeholder="Name a clock, such as time to reply" had={f.clocks} add={(id, about) => { keepFlow(f.id, (x) => ({ ...x, clocks: { ...x.clocks, [id]: { about, lasts: "20 working days", out: { tell: x.stuck } } } }), `${human(id)} added`); setOpen(id); }} /></Part>;
}
export function Dates() {
  const { f } = useContext(At), all = Object.entries(f.dates ?? {});
  return <Part says="Days the work hangs on" note="When one moves, what was arranged moves with it.">{all.length > 0 && <ul className="st-lines">{all.map(([k, d]) => <li key={k}><div className="st-clock"><Said id={`st-dates.${k}`} cond says={d.about || human(k)} placeholder="input.start_date" value={d.is} save={(is) => keepFlow(f.id, (x) => ({ ...x, dates: { ...x.dates, [k]: { ...x.dates![k]!, is: is.trim() } } }), `the day ${human(k)}`)} /></div><button type="button" className="quiet" aria-label={`Take out ${human(k)}`} onClick={() => keepFlow(f.id, (x) => { const { [k]: _, ...rest } = x.dates ?? {}; return without(x, "dates", rest); }, `${human(k)} taken out`)}><Icon name="close" size={14} /></button></li>)}</ul>}
    <Add id="st-dates" label="Another day" placeholder="Name a day, such as first day at work" had={f.dates} add={(id, about) => keepFlow(f.id, (x) => ({ ...x, dates: { ...x.dates, [id]: { about, is: "" } } }), `${human(id)} added`)} /></Part>;
}
