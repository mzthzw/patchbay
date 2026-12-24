// What the agent may do: the actions it has, those that would help, and how far it may go in each platform.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Field, Step, Tool } from "../../../src/blueprint/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import { api, type Blueprint, type Hit, type Suggestion } from "../data/api.ts";
import { callsOf, homeOf, platformFor, telling, useCalls } from "../data/calls.ts";
import { change, data, nameOf, notice, platform } from "../data/state.ts";
import { stance, STANCE } from "../lib/access.ts";
import { diff } from "../lib/patch.ts";
import { at, useParam } from "../lib/route.ts";
import { valueOf, wordsOf } from "../lib/shape.ts";
import { useTravel } from "../lib/travel.ts";
import { does, strongest } from "../lib/words.ts";
import { Check, Choices, Failed, Icon, Mark, Menu, NumberField, Pick, SavedArea, SavedLine, Search, Sure } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { Access } from "./Access.tsx";
import { CallPage } from "./Call.tsx";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A tool's name as people would say it. */
export const said = (tool: string) => cap(tool.replaceAll("_", " "));
const downs = new Map<string, number>();

export default function Actions({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const [id] = useParam("platform"), [call] = useParam("call"), [tool] = useParam("action"), [record] = useParam("record"), name = data.use((s) => s.name), key = `${name}|${call || (tool ? `t:${tool}` : id ? `${id}|${record}` : "")}`, was = useRef(key), first = useRef(key), gone = useRef(false); gone.current ||= first.current !== key;
  // Each view inside the step is read from where it was left.
  useLayoutEffect(() => { const s = scroller.current; if (!s) return; if (was.current !== key) { s.scrollTop = downs.get(key) ?? 0; was.current = key; } const look = () => downs.set(key, s.scrollTop); s.addEventListener("scroll", look, { passive: true }); return () => s.removeEventListener("scroll", look); }, [key]);
  return <div key={key} className={gone.current ? "come" : undefined}>{call && id ? <CallPage id={id} call={call} /> : tool ? <Action name={tool} scroller={scroller} /> : id ? <Access id={id} scroller={scroller} /> : <All />}</div>;
}

function useTools(b: Blueprint | undefined) { const ids = useMemo(() => telling(b), [b?.tools, b?.platforms]); return useCalls(b, ids); }
const marksOf = (b: Blueprint, t: Tool) => [...new Set(callsOf(t.steps).map((c) => platformFor(b, c)?.id ?? c.split(".")[0]!))];

function All() {
  const b = data.use((s) => s.agent?.blueprint), name = data.use((s) => s.name), [q, setQ] = useParam("q"), [fit, setFit] = useState<Suggestion[]>([]), callOf = useTools(b), list = useRef<HTMLUListElement>(null), tools = b?.tools ?? []; useTravel(list, tools.map((t) => t.name).join());
  useEffect(() => { if (b && name) api.suggest(name, "actions").then(setFit, () => {}); }, [name, !!b, b?.tools.length, b?.platforms.length]); if (!b) return <h1>What may it do?</h1>;
  if (!b.platforms.length) return <><h1>What may it do?</h1><p className="lead">It works in no platforms yet.</p><Link className="button" to={at(name, "platforms")}>Pick platforms</Link></>;
  const used = new Set(tools.flatMap((t) => callsOf(t.steps).map((c) => homeOf(b, c)))), some = fit.filter((s) => !(s.calls?.length && s.calls.every((c) => used.has(c))));
  return <><h1>What may it do?</h1>
    <div className="wall-bar"><Search value={q} onChange={(v) => setQ(v || undefined)} label="Search everything its platforms can do" /></div>
    {q.trim() ? <Found q={q} b={b} name={name} used={used} pick={(id) => void addCall(name, id)} /> : <>
      {some.length > 0 && <section className="fits"><h2>For this job</h2><ul className="rows">{some.map((s) => <li key={s.id}><button type="button" className="row" onClick={() => change(asNamed(b, s.patch), `${s.label} added.`)}>{s.calls?.[0] && <Logo b={b} id={platformFor(b, s.calls[0])?.id ?? ""} />}<span className="row-words"><b>{s.label}</b><span>{s.why}</span></span>{s.effect && <Effect_ e={s.effect} />}<span className="row-end">Add</span></button></li>)}</ul></section>}
      <section className="sec"><h2>Actions</h2>{tools.length ? <ul ref={list} className="rows">{tools.map((t) => { const e = effect(t, callOf); return <li key={t.name} data-key={t.name} id={`tools.${t.name}`} data-share={`part:tools.${t.name}`}><Link className="row act-row" to={at(name, "actions", { action: t.name })}><span className="act-marks">{marksOf(b, t).slice(0, 3).map((p) => <Logo key={p} b={b} id={p} size={22} />)}</span><span className="row-words"><b>{said(t.name)}</b><span>{t.use}</span></span>{e && <Effect_ e={e} />}<Icon name="right" size={14} /></Link></li>; })}</ul> : <p className="note">It has none. Search for one, or let it find calls by itself in a platform below.</p>}</section>
      <section className="sec"><h2>By platform</h2><ul className="rows">{b.platforms.map((p) => { const here = p.alias ?? p.id, is = stance(b, p, (c) => callOf(c)?.effect); return <li key={here} id={`platforms.${here}`} data-share={`part:platforms.${here}`}><Link className="row" to={at(name, "actions", { platform: here })}><Logo b={b} id={p.id} size={26} /><span className="row-words"><b>{nameOf(p.id)}{p.alias && p.alias !== p.id ? `, ${p.alias}` : ""}</b><span>{is ? STANCE[is] : "Set call by call"}</span></span><Icon name="right" size={14} /></Link></li>; })}</ul></section>
    </>}
  </>;
}
const Logo = ({ id, size = 26 }: { b: Blueprint; id: string; size?: number }) => <Mark logo={platform(id)?.logo} name={nameOf(id)} size={size} beside />;
const Effect_ = ({ e }: { e: Effect }) => <span className={e === "read" ? "row-note effect" : "row-note effect strong"}>{cap(does(e))}</span>;
const effect = (t: Tool, callOf: (id: string) => { effect: Effect } | null | undefined): Effect | undefined => { const all = callsOf(t.steps).map(callOf); return all.some((c) => c === undefined) ? undefined : strongest(all.flatMap((c) => c ? [c.effect] : [])); };
/** A list sent whole becomes only what is new in it, so nothing changed meanwhile is written over. */
const asNamed = (b: Blueprint, patch: unknown): Record<string, unknown> => { const p = patch as { tools?: Tool[] }; return Array.isArray(p.tools) && Object.keys(p).length === 1 ? { tools: Object.fromEntries(p.tools.filter((t) => !b.tools.some((x) => x.name === t.name)).map((t) => [t.name, t])) } : p as Record<string, unknown>; };
async function addCall(name: string, call: string) { try { const t = await api.tool(name, call); if (data.get().name === name) change({ tools: data.get().agent!.blueprint.tools.length ? { [t.name]: t } : [t] }, `${said(t.name)} added.`); } catch (e) { notice(`Not added. ${e instanceof Error ? e.message : e}`, { bad: true }); } }

/** Calls found by words, in the agent's platforms. */
function Found({ q, b, name, used, pick, says = "Add" }: { q: string; b: Blueprint; name: string; used?: Set<string>; pick: (id: string) => void; says?: string }) {
  const [got, setGot] = useState<{ q: string; list: Hit[] } | null>(null), [bad, setBad] = useState(""), words = q.trim(), where = b.platforms.map((p) => p.id).join(), [tries, again] = useState(0);
  useEffect(() => { const c = new AbortController(), t = setTimeout(() => api.find({ q: words, platforms: where, limit: 40 }, c.signal).then((list) => { setGot({ q: words, list }); setBad(""); }, (e: Error) => { if (!c.signal.aborted) setBad(e.message); }), 120); return () => { clearTimeout(t); c.abort(); }; }, [words, where, tries]);
  if (bad) return <Failed says={bad} again={() => again((n) => n + 1)} />; if (!got) return <p className="none" role="status">Looking</p>;
  return got.list.length ? <ul className="rows" aria-label="Found">{got.list.map((h) => { const on = used?.has(h.id), here = platformFor(b, h.id); return <li key={h.id} className="item"><Logo b={b} id={h.platform} /><span className="row-words"><Link className="found-name" to={at(name, "actions", { platform: here?.alias ?? h.platform, call: h.id })}>{h.title}</Link><span>{nameOf(h.platform)}, {h.record}</span></span><Effect_ e={h.effect} /><button type="button" className="button button-2 found-add" disabled={on} aria-label={`${says} ${h.title}`} onClick={() => pick(h.id)}>{on ? "Added" : says}</button></li>; })}</ul> : <p className="none">None of its platforms has a call for “{q}”. <Link className="text" to={at(name, "platforms", { q })}>Look among all platforms</Link></p>;
}

const TYPES: { id: Field["type"]; says: string }[] = [{ id: "text", says: "Text" }, { id: "number", says: "Number" }, { id: "whole", says: "Whole number" }, { id: "yes/no", says: "Yes or no" }, { id: "date", says: "Date" }, { id: "choice", says: "One of a few" }, { id: "list", says: "List" }, { id: "file", says: "File" }];
type Asks = "rules" | "never" | "always" | "over";

/** One action: when it is used, what it is given, the calls it makes and whether it asks. */
function Action({ name }: { name: string; scroller: RefObject<HTMLDivElement | null> }) {
  const b = data.use((s) => s.agent?.blueprint), agent = data.use((s) => s.name), t = b?.tools.find((x) => x.name === name), callOf = useTools(b), [, setTool] = useParam("action"), [find, setFind] = useState<string | null>(null);
  const up = <p className="up"><Link className="text" to={at(agent, "actions")}><Icon name="left" size={14} />Actions</Link></p>; if (!b) return up; if (!t) return <>{up}<h1>It has no action called {said(name).toLowerCase()}</h1></>;
  const set = (more: Record<string, unknown>, keeps: string) => change({ tools: { [name]: more } }, undefined, `${said(name)}: ${keeps}`), e = effect(t, callOf), ask: Asks = t.ask === undefined ? "rules" : typeof t.ask === "string" ? t.ask : "over", numbers = Object.entries(t.input).filter(([, f]) => f.type === "number" || f.type === "whole").map(([k]) => k), over = typeof t.ask === "object" ? t.ask : null, usual = e ? (b.rules.ask[e] ?? (e === "read" ? "never" : "always")) === "always" ? "asks first" : "goes ahead" : "";
  const steps = (next: Step[], keeps: string) => set({ steps: next }, keeps);
  const add = async (call: string) => { setFind(null); try { const made = await api.tool(agent, call), s = made.steps[0]!; let id = s.id, n = 2; while (t.steps.some((x) => x.id === id)) id = `${s.id}${n++}`; change({ tools: { [name]: { steps: [...t.steps, { ...s, id }], input: Object.fromEntries(Object.entries(made.input).filter(([k]) => !t.input[k])) } } }, undefined, `${said(name)}: a call added`); } catch (x) { notice(`Not added. ${x instanceof Error ? x.message : x}`, { bad: true }); } };
  return <div id={`tools.${name}`} data-share={`part:tools.${name}`}>{up}<h1>{said(name)}</h1>
    <div className="form"><SavedArea id={`tools.${name}.use`} says="When to use it" value={t.use} rows={2} save={(use) => set({ use }, "when to use it")} /></div>
    <section className="sec"><h2>What it is given</h2><Inputs name={name} input={t.input} set={set} /></section>
    <section className="sec"><h2>{callsOf(t.steps).length === 1 ? "The call it makes" : "What it does, in order"}</h2>
      <ol className="act-steps">{t.steps.map((s, i) => <li key={s.id}><StepLine b={b} agent={agent} s={s} callOf={callOf} save={(next) => set({ steps: { [s.id]: diff(s, next) } }, `the step ${s.id}`)} />
        <Menu label={`Step ${i + 1}`} items={[{ says: "Move up", act: () => steps(moved(t.steps, i, -1), "steps in another order"), off: i === 0 }, { says: "Move down", act: () => steps(moved(t.steps, i, 1), "steps in another order"), off: i === t.steps.length - 1 }, { says: "Take out", icon: "bin", act: () => steps(t.steps.filter((x) => x !== s), "a step taken out"), off: t.steps.length === 1 && "An action needs one step" }]}><Icon name="more" /></Menu></li>)}</ol>
      {find === null ? <button type="button" className="button button-2" onClick={() => setFind("")}><Icon name="plus" />Add a call</button> : <div className="step-find"><Search value={find} onChange={setFind} label="Search calls" slash={false} /><button type="button" className="text" onClick={() => setFind(null)}>Cancel</button>{find.trim() && <Found q={find} b={b} name={agent} pick={(c) => void add(c)} />}</div>}
    </section>
    <section className="sec"><h2>Does it ask first?</h2>
      <Choices<Asks> id={`tools.${name}.ask`} label="Does it ask first?" value={ask} options={[{ id: "rules", says: "As the rules say", note: usual && `It ${does(e!)}, so it ${usual}.` }, { id: "never", says: "Never" }, { id: "always", says: "Every time" }, { id: "over", says: "Over an amount", off: numbers.length ? false : "It is given no number to go by" }]} onChange={(to) => set({ ask: to === "rules" ? null : to === "over" ? { over: 100, field: `input.${numbers[0]}` } : to }, "when it asks")} />
      {over && <div className="act-over"><NumberField label="Amount" value={over.over} least={0} any onChange={(n) => n !== null && set({ ask: { over: n } }, "the amount")} /><Pick label="Of" value={over.field.replace(/^input\./, "")} options={numbers.map((n) => ({ id: n, says: said(n) }))} onChange={(n) => set({ ask: { field: `input.${n}` } }, "the amount")} /><SavedLine label="Currency" placeholder="Currency" value={over.currency ?? ""} save={(c) => set({ ask: { currency: c.trim().toUpperCase() || null } }, "the currency")} /></div>}
    </section>
    <p className="end"><Sure says="Remove this action" ask="Remove it?" yes="Remove" act={() => { setTool(undefined); change({ tools: { [name]: null } }, `${said(name)} removed.`); }} /></p>
  </div>;
}
const moved = <T,>(all: T[], i: number, by: number): T[] => { const out = [...all], [it] = out.splice(i, 1); out.splice(i + by, 0, it!); return out; };

function Inputs({ name, input, set }: { name: string; input: Tool["input"]; set: (more: Record<string, unknown>, keeps: string) => void }) {
  const [more, setMore] = useState(""), all = Object.entries(input), id = more.trim().toLowerCase().replace(/[^a-z\d]+/g, "_").replace(/^_+|_+$/g, ""), taken = !!id && !!input[id], put = (k: string, f: Record<string, unknown> | null, says: string) => set({ input: { [k]: f } }, says);
  return <>{all.length > 0 && <ul className="rows inputs">{all.map(([k, f]) => <li key={k} id={`tools.${name}.input.${k}`}><code>{k}</code><SavedLine label={`What ${k} is`} placeholder="What it is" value={f.about} save={(about) => put(k, { about }, `what ${k} is`)} /><Pick label={`Kind of ${k}`} value={f.type} options={TYPES} onChange={(type) => put(k, { type, choices: type === "choice" ? f.choices ?? [] : null }, `the kind of ${k}`)} /><Check on={!!f.required} set={(on) => put(k, { required: on || null }, `${k} ${on ? "is" : "is not"} needed`)} label={`${k} is needed`} says="Needed" /><button type="button" className="quiet" aria-label={`Remove ${k}`} onClick={() => put(k, null, `${k} removed`)}><Icon name="close" size={14} /></button>
    {f.type === "choice" && <SavedLine className="inputs-few" label={`Choices for ${k}`} placeholder="Choices, with commas between" value={f.choices?.join(", ") ?? ""} save={(v) => put(k, { choices: v.split(",").map((x) => x.trim()).filter(Boolean) }, `the choices for ${k}`)} />}</li>)}</ul>}
    <form className="input-add" onSubmit={(e) => { e.preventDefault(); if (!id || taken) return; put(id, { type: "text", about: cap(more.trim()) }, `${id} added`); setMore(""); }}><input className="field" aria-label="Another thing it is given" placeholder={all.length ? "Something else it is given" : "Nothing yet. Name something, such as due date"} value={more} autoComplete="off" aria-invalid={taken || undefined} onChange={(e) => setMore(e.target.value)} /><button type="submit" className="button button-2">Add</button></form>{taken && <p className="note note-bad" role="alert">It is given {id} already.</p>}</>;
}

/** Values inside a step's call, each on a line by its path. */
const lines = (v: unknown, at: string[] = []): { at: string[]; v: unknown }[] => v !== null && typeof v === "object" && Object.keys(v).length ? Object.entries(v).flatMap(([k, x]) => lines(x, [...at, k])) : at.length ? [{ at, v }] : [];
function putAt(v: unknown, at: string[], to: unknown): unknown { if (!at.length) return to; const [k, ...rest] = at as [string, ...string[]]; if (Array.isArray(v)) { const out = [...v]; if (to === undefined && !rest.length) out.splice(Number(k), 1); else out[Number(k)] = putAt(v[Number(k)], rest, to); return out; } const out = { ...(v as Record<string, unknown> | undefined) }; if (to === undefined && !rest.length) delete out[k]; else out[k] = putAt(out[k], rest, to); return out; }

function StepLine({ b, agent, s, callOf, save }: { b: Blueprint; agent: string; s: Step; callOf: ReturnType<typeof useCalls>; save: (s: Step) => void }) {
  if ("each" in s) return <div className="step"><b>For each of <code>{s.each}</code>, {s.most} at most</b><ol className="act-steps">{s.do.map((x, i) => <li key={x.id}><StepLine b={b} agent={agent} s={x} callOf={callOf} save={(next) => save({ ...s, do: s.do.map((y, n) => n === i ? next : y) })} /></li>)}</ol></div>;
  if ("stop" in s) return <div className="step"><b>Stops here</b><SavedLine label="When it stops" value={s.when} save={(when) => save({ ...s, when })} className="mono" /><SavedLine label="What it says then" value={s.stop} save={(stop) => save({ ...s, stop })} /></div>;
  if ("code" in s) return <div className="step"><b>Runs <code>{s.code}</code></b></div>;
  const op = callOf(s.call), p = platformFor(b, s.call);
  return <div className="step"><div className="step-call"><Logo b={b} id={p?.id ?? ""} size={22} /><span className="row-words"><Link className="found-name" to={at(agent, "actions", { platform: p?.alias ?? p?.id ?? s.call.split(".")[0], call: s.call })}>{op?.title ?? s.call}</Link><span className="mono">{op ? `${op.call.method} ${op.call.path}` : op === null ? "There is no such call" : ""}</span></span>{op && <Effect_ e={op.effect} />}</div>
    {lines(s.with).map(({ at, v }) => <div key={at.join(".")} className="step-with"><code>{at.filter((x) => !/^\d+$/.test(x)).join(".")}</code><SavedLine className="mono" label={at.join(".")} value={wordsOf(v)} save={(t) => save({ ...s, with: putAt(s.with, at, valueOf(t, typeof v === "number" ? "number" : typeof v === "boolean" ? "yes or no" : "text")) as Record<string, unknown> })} /></div>)}
    <div className="step-with"><span>Only when</span><SavedLine className="mono" label="Only when" placeholder="Always" value={s.when ?? ""} save={(w) => { const { when: _, ...rest } = s; save(w.trim() ? { ...s, when: w.trim() } : rest); }} /></div></div>;
}
