// The controls a step's form is made of: text and conditions that may name what is known by then, where to go on, who.
import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import type { Field, Step, Tool } from "../../../../src/blueprint/types.ts";
import type { Flow, FlowStep, Late } from "../../../../src/flows/types.ts";
import type { Who } from "../../../../src/rules/types.ts";
import { api, type Blueprint } from "../../data/api.ts";
import type { useCalls } from "../../data/calls.ts";
import { data, notice } from "../../data/state.ts";
import { Found, StepLine, TYPES } from "../../steps/Actions.tsx";
import { Check, Combo, Icon, Label, Menu, Pick, SavedLine, Search, useSaved, type Option } from "../../ui/index.ts";
import { house } from "../state.ts";
import { Value as Control } from "../Value.tsx";
import type { Fault } from "./faults.ts";
import { listOf, type Row } from "./shape.ts";
import { condition, human, upper, whoWords, type Value } from "./tells.ts";

export interface Here { b: Blueprint; f: Flow; row: Row | null; values: Value[]; faults: Fault[]; callOf: ReturnType<typeof useCalls> }
export const At = createContext<Here>(null as never);
/** What is wrong with a field, said at it once there is something in it. An empty one is told of at the top alone. */
const useBad = (id: string, value: string) => { const { faults } = useContext(At); return value.trim() ? faults.find((x) => x.level === "stop" && `st-${x.field}` === id)?.says : undefined; };

/** Text or a condition. What is known by then can be put in where the caret stands. */
export function Said({ says, id, value, save, area, cond, note, placeholder, rows = 3 }: { says: string; id: string; value: string; save: (v: string) => void; area?: boolean; cond?: boolean; note?: ReactNode; placeholder?: string; rows?: number }) {
  const f = useSaved(value, save, 700, id), box = useRef<HTMLInputElement & HTMLTextAreaElement>(null), { values } = useContext(At), bad = useBad(id, f.value), read = cond && f.value.trim() ? condition(f.value) : "", options = useMemo(() => values.map((v): Option => ({ id: v.id, says: v.says, group: v.group, note: v.note, words: v.id })), [values]);
  const put = (x: string) => {
    const el = box.current, a = el?.selectionStart ?? f.value.length, z = el?.selectionEnd ?? a, was = f.value.slice(0, a), it = cond ? `${was && !/[\s(]$/.test(was) ? " " : ""}${x}` : `{${x}}`; f.onChange(was + it + f.value.slice(z));
    requestAnimationFrame(() => { el?.focus({ preventScroll: true }); el?.setSelectionRange(a + it.length, a + it.length); });
  };
  return <div className="st-said"><Label says={says} id={id} note={cond ? <span className="st-read">{read && read !== f.value.trim() ? `Read as: ${read}` : note ?? "\u00a0"}</span> : note} bad={bad}>{(p) => { const all = { ...p, ref: box, value: f.value, placeholder, autoComplete: "off", onBlur: f.onBlur, onChange: (e: { target: { value: string } }) => f.onChange(e.target.value) }; return area ? <textarea {...all} className="field grow" rows={rows} /> : <input {...all} className={cond ? "field mono" : "field"} spellCheck={!cond} />; }}</Label>
    {options.length > 0 && <Pick className="st-put" look="plain" label={`Put a value in: ${says}`} placeholder="Put in" says="Put in" value={null} options={options} align="end" wide={300} search onChange={put} />}</div>;
}

/** Another step of the same list, or its end. */
export function Go({ says, id, value, save, next }: { says: string; id: string; value: string | undefined; save: (v: string | undefined) => void; next?: boolean }) {
  const { f, row } = useContext(At), list = row ? listOf(f.steps, row.list) ?? [] : f.steps, after = row ? list[row.i + 1] : undefined;
  const options: Option[] = [...(next ? [{ id: ".", says: after ? `The next step, ${after.title}` : "The end" }] : []), ...list.filter((s) => s.id !== row?.s.id).map((s) => ({ id: s.id, says: s.title || s.id })), { id: "end", says: row?.list ? "The end of this line" : "The end" }];
  const lost = value && !options.some((o) => o.id === value) ? [{ id: value, says: `${value}, which is not there` }] : [];
  return <Label says={says} id={id}>{(p) => <Pick {...p} value={value ?? (next ? "." : null)} placeholder="Choose a step" options={[...lost, ...options]} onChange={(v) => save(v === "." ? undefined : v)} />}</Label>;
}

const ME = "The person asking";
/** The person asking, a group by its name, or whoever something names, which is kept as it was written. */
export function Whom({ says, id, value, save, note }: { says: string; id: string; value: Who; save: (w: Who) => void; note?: ReactNode }) {
  const groups = house.use((s) => s.at?.groups), options = useMemo((): Option[] => [{ id: ME, says: ME }, ...(groups ?? []).map((g) => ({ id: g.id, says: g.id, note: g.about || undefined }))], [groups]), plain = value === "person" || (typeof value === "object" && "group" in value);
  if (!plain) return <div className="label"><b>{says}</b><p className="st-kept"><span>{upper(whoWords(value))}</span><button type="button" className="text" onClick={() => save("person")}>Choose somebody else</button></p></div>;
  return <Label says={says} id={id} note={note}>{(p) => <Combo {...p} value={value === "person" ? ME : (value as { group: string }).group} options={options} placeholder="Name a group" onChange={(v) => { const t = v.trim(); if (t) save(t === ME ? "person" : { group: t }); }} />}</Label>;
}

export const Span = ({ says, id, value, save }: { says: string; id: string; value: string; save: (v: string) => void }) => <Control kind={{ is: "span" }} id={id} label={says} value={value} onChange={(v) => save(String(v))} />;
/** A time that may be left out. */
export const MaySpan = ({ says, id, value, save, first = "2 working days" }: { says: string; id: string; value: string | undefined; save: (v: string | undefined) => void; first?: string }) => <div className="st-may"><Check on={value !== undefined} set={(on) => save(on ? first : undefined)} says={says} label={says} id={value === undefined ? id : `${id}-on`} />{value !== undefined && <Span says="At most" id={id} value={value} save={save} />}</div>;

type How = "none" | "go" | "ask" | "stop";
/** What happens where there is no answer, or it is a no. */
export function Else({ says, id, value, save, none, asks, stops }: { says: string; id: string; value: Late | undefined; save: (v: Late | undefined) => void; none: string; asks?: boolean; stops: string }) {
  const { f, row } = useContext(At), how: How = !value ? "none" : "go" in value ? "go" : "ask" in value ? "ask" : "stop", list = row ? listOf(f.steps, row.list) ?? [] : f.steps;
  const options: { id: How; says: string }[] = [{ id: "none", says: none }, { id: "go", says: "Go to another step" }, ...(asks ? [{ id: "ask" as const, says: "Ask somebody else as well" }] : []), { id: "stop", says: "End, and say why" }];
  return <div className="st-else"><Label says={says} id={id}>{(p) => <Pick {...p} value={how} options={options} onChange={(h) => save(h === "none" ? undefined : h === "go" ? { go: list.find((s) => s.id !== row?.s.id)?.id ?? "end" } : h === "ask" ? { ask: "person" } : { stop: stops })} />}</Label>
    {value && ("go" in value ? <Go says="Which step" id={`${id}-go`} value={value.go} save={(go) => { if (go) save({ go }); }} /> : "ask" in value ? <Whom says="Who else" id={`${id}-who`} value={value.ask} save={(ask) => save({ ask })} /> : <Said says="What it says" id={`${id}-stop`} value={value.stop} save={(stop) => save({ stop })} />)}</div>;
}

/** Named answers: what a form asks, or what a step gives back. */
export function Answers({ fields, save, what, none, id }: { id: string; fields: Record<string, Field>; save: (next: Record<string, Field>, keeps: string) => void; /** "Another thing it gives back" */ what: string; none: string }) {
  const [more, setMore] = useState(""), all = Object.entries(fields), name = more.trim().toLowerCase().replace(/[^a-z\d]+/g, "_").replace(/^[_\d]+|_+$/g, ""), taken = !!name && !!fields[name];
  const put = (k: string, more: Partial<Record<keyof Field, unknown>>, keeps: string) => save({ ...fields, [k]: Object.fromEntries(Object.entries({ ...fields[k], ...more }).filter(([, v]) => v !== undefined)) as unknown as Field }, keeps);
  return <>{all.length > 0 && <ul className="rows inputs st-inputs">{all.map(([k, x]) => <li key={k}><code>{k}</code><SavedLine label={`What ${human(k)} is`} placeholder="What it is" value={x.about} save={(about) => put(k, { about }, `what ${human(k)} is`)} /><Pick label={`Kind of ${human(k)}`} value={x.type} options={TYPES} onChange={(type) => put(k, { type, choices: type === "choice" ? x.choices ?? [] : undefined }, `the kind of ${human(k)}`)} /><Check on={!!x.required} set={(on) => put(k, { required: on || undefined }, `${human(k)} ${on ? "is" : "is not"} needed`)} label={`${human(k)} is needed`} says="Needed" /><button type="button" className="quiet" aria-label={`Take out ${human(k)}`} onClick={() => { const { [k]: _, ...rest } = fields; save(rest, `${human(k)} taken out`); }}><Icon name="close" size={14} /></button>
    {x.type === "choice" && <SavedLine className="inputs-few" label={`Choices for ${human(k)}`} placeholder="Choices, with commas between" value={x.choices?.join(", ") ?? ""} save={(v) => put(k, { choices: v.split(",").map((c) => c.trim()).filter(Boolean) }, `the choices for ${human(k)}`)} />}</li>)}</ul>}
    <form className="input-add" onSubmit={(e) => { e.preventDefault(); if (!name || taken) return; save({ ...fields, [name]: { type: "text", about: upper(more.trim()), required: true } }, `${human(name)} added`); setMore(""); }}><input id={id} className="field" aria-label={what} placeholder={all.length ? what : none} value={more} autoComplete="off" aria-invalid={taken || undefined} onChange={(e) => setMore(e.target.value)} /><button type="submit" className="button button-2">Add</button></form>{taken && <p className="note note-bad" role="alert">{human(name)} is there already.</p>}</>;
}

/** What a call is sent, where the flow has no value of that name: left to fill in where it is needed, left out where it is not. */
export function fitted(v: unknown, made: Tool["input"], had: Flow["input"]): unknown {
  if (typeof v === "string") { const m = /^\{?input\.(\w+)\}?$/.exec(v); return !m || had[m[1]!] ? v : made[m[1]!]?.required ? "" : undefined; }
  if (Array.isArray(v)) return v.map((x) => fitted(x, made, had)).filter((x) => x !== undefined); if (v === null || typeof v !== "object") return v;
  return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => { const y = fitted(x, made, had); return y === undefined || (y && typeof y === "object" && !Array.isArray(y) && !Object.keys(y).length) ? [] : [[k, y]]; }));
}
/** Calls in their order. `save` is given a way to make the next list from the one there is, since a call takes a moment to fetch. */
export function Calls({ steps, save, id, says, open }: { id: string; steps: Step[]; save: (make: (had: Step[]) => Step[], keeps: string) => void; says: string; open?: boolean }) {
  const { b, f, callOf } = useContext(At), agent = data.use((s) => s.name), [q, setQ] = useState(""), [on, setOn] = useState(!!open);
  const add = async (call: string) => { setQ(""); setOn(false); try { const made = await api.tool(agent, call), s = made.steps[0]!; save((had) => { let own = s.id, n = 2; while (had.some((x) => x.id === own)) own = `${s.id}${n++}`; return [...had, { ...s, id: own, ...("with" in s && s.with ? { with: fitted(s.with, made.input, f.input) as Record<string, unknown> } : {}) }]; }, "a call added"); } catch (x) { notice(`Not added. ${x instanceof Error ? x.message : x}`, { bad: true }); } };
  const shift = (i: number, by: number) => save((had) => { const out = [...had], [it] = out.splice(i, 1); out.splice(i + by, 0, it!); return out; }, "calls in another order");
  return <>{steps.length > 0 && <ol className="act-steps">{steps.map((s, i) => <li key={s.id}><StepLine b={b} agent={agent} s={s} callOf={callOf} save={(next) => save((had) => had.map((x) => x.id === s.id ? next : x), "what a call is sent")} /><Menu label={`Call ${i + 1}`} items={[{ says: "Move up", act: () => shift(i, -1), off: !i }, { says: "Move down", act: () => shift(i, 1), off: i === steps.length - 1 }, "line", { says: "Take out", act: () => save((had) => had.filter((x) => x.id !== s.id), "a call taken out") }]}><Icon name="more" /></Menu></li>)}</ol>}
    {on || (!steps.length && open) ? <div className="st-find" id={id}><Search value={q} onChange={setQ} label="Find a call in its platforms" slash={false} />{q.trim() && <Found q={q} b={b} name={agent} pick={(c) => void add(c)} />}</div> : <button type="button" id={id} className="button button-2" onClick={() => setOn(true)}>{says}</button>}</>;
}
export type StepOf<K extends string> = Extract<FlowStep, Record<K, unknown>>;
