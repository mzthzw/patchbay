// The order the work goes in: the picture of it, the same as a list whose steps can be changed, moved and put in, and
// beside the list whatever is open.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Flow as FlowT, FlowStep } from "../../../../src/flows/types.ts";
import type { Kind } from "../../../../src/path/types.ts";
import type { Blueprint } from "../../data/api.ts";
import { useCalls } from "../../data/calls.ts";
import { data, nameOf, platform } from "../../data/state.ts";
import { ui } from "../../data/ui.ts";
import { where } from "../../lib/route.ts";
import { fieldsOf } from "../../lib/shape.ts";
import { useTravel } from "../../lib/travel.ts";
import { cx, many } from "../../lib/words.ts";
import { usePath } from "../../path/data.ts";
import { PathView } from "../../path/PathView.tsx";
import { Icon, Mark, Menu, Sheet, Tabs, useWindow, type Item } from "../../ui/index.ts";
import { Slow } from "../Pages.tsx";
import { house, loadHouse } from "../state.ts";
import { addFlow, moveStep, takeStep } from "./act.ts";
import { FlowForm, PutIn, StepForm } from "./Form.tsx";
import { useHappens } from "./events.tsx";
import { callsFor, type Faults } from "./faults.ts";
import { Mark_ } from "./Mark.tsx";
import { addStep, openFlow, openStep, shutAll } from "./open.ts";
import { At, type Here } from "./parts.tsx";
import { find, inside, listOf, rowsOf, type ListId } from "./shape.ts";
import { acts, condition, does, eventHomes, every, leads, listed, markOf, platformsOf, startSays, valuesFor, waysOn, type CallOf } from "./tells.ts";
import { useFaults } from "./useFaults.ts";

type Line = { key: string; depth: number; tall: number } & ({ is: "start" } | { is: "line"; says: string } | { is: "add"; list: ListId; after?: string | undefined; says: string } | { is: "step"; s: FlowStep; list: ListId; i: number; of: number; next: string; ways: number; bad: number });
const stops = (f: Faults, id: string) => f.of.get(id)?.filter((x) => x.level === "stop").length ?? 0;
/** Everything on the list, each with its height, so that only what is in view need be made. */
function linesOf(f: FlowT, faults: Faults): Line[] {
  const go = (steps: FlowStep[], list: ListId, depth: number): Line[] => [...steps.flatMap((s, i): Line[] => {
    const next = steps[i + 1]?.id ?? "end", ways = waysOn(s, next).length, bad = stops(faults, s.id);
    return [{ is: "step", key: s.id, depth, tall: ("choose" in s && !s.when ? 42 : 62) + 20 * ways + (bad ? 20 : 0), s, list, i, of: steps.length, next, ways, bad }, ...inside(s).flatMap((x, n): Line[] => [...("together" in s ? [{ is: "line" as const, key: `line ${x.list}`, depth: depth + 1, tall: 34, says: `Line ${n + 1}` }] : []), ...go(x.steps, x.list, depth + 1)])];
  }), { is: "add", key: `add ${list}`, depth, tall: depth ? 44 : 62, list, after: steps.at(-1)?.id, says: list === "" ? "Add a step" : list.endsWith("/") ? "Add a step for each" : "Add a step to this line" }];
  return [{ is: "start", key: "start ", depth: 0, tall: 62 }, ...go(f.steps, "", 0)];
}
const Cable = ({ depth, end }: { depth: number; end?: boolean }) => <>{Array.from({ length: depth + 1 }, (_, d) => <i key={d} aria-hidden className={cx("st-cable", end && d === depth && "st-cable-end")} style={{ left: d * 30 + 14 }} />)}</>;

const StepRow = memo(function StepRow({ flow, s, i, of, list, next, depth, tall, at, n, open, mark, says, acts, logos, names, bad }: { flow: string; s: FlowStep; i: number; of: number; list: ListId; next: string; depth: number; tall: number; at: number; n: number; open: boolean; mark: Kind; says: string; acts: string; logos: string; names: Map<string, string>; bad: number }) {
  const items: Item[] = [{ says: "Put a step in after it", icon: "plus", act: () => addStep(flow, { after: s.id, list }) }, { says: "Move up", act: () => moveStep(flow, s.id, -1), off: !i }, { says: "Move down", act: () => moveStep(flow, s.id, 1), off: i === of - 1 }, "line", { says: "Take out", act: () => takeStep(flow, s.id) }];
  const to = (id: string | undefined) => id === "end" ? list ? "the end of this line" : "the end" : names.get(id ?? "") ?? id ?? "";
  return <li data-key={s.id} className={cx("st-row", open && "st-open")} style={{ height: tall, paddingLeft: depth * 30 }} aria-posinset={at} aria-setsize={n}><Cable depth={depth} /><Mark_ kind={mark} /><div className="st-words"><button type="button" className="st-name" data-step={s.id} aria-current={open || undefined} onClick={() => openStep(flow, s.id)}><b>{s.title || s.id}</b><span className="sr">, {acts}</span></button>
      {(says || !("choose" in s) || s.when) && <p className="st-does">{logos && logos.split(" ").map((p) => <Mark key={p} logo={platform(p)?.logo} name={nameOf(p)} size={15} beside />)}<span>{s.when && `Only if ${condition(s.when)}. `}{says || (s.when ? "" : "Nothing said yet")}</span></p>}
      {waysOn(s, next).map((o, k) => <p key={k} className="st-way">{leads(s, o)}: {o.to && o.to !== "end" ? <button type="button" className="text" onClick={() => openStep(flow, o.to!)}>{to(o.to)}</button> : o.to ? to(o.to) : o.asks ? `asks ${o.asks} as well` : `ends, “${o.says}”`}</p>)}
      {bad > 0 && <p className="st-bad">{many(bad, "thing")} still to settle</p>}</div>
    <Menu label={`${s.title || s.id}: more`} items={items}><Icon name="more" /></Menu></li>;
});

function Steps({ b, f, faults, callOf, open, scroller }: { b: Blueprint; f: FlowT; faults: Faults; callOf: CallOf; open: string; scroller: RefObject<HTMLDivElement | null> }) {
  const all = useMemo(() => linesOf(f, faults), [f, faults]), size = useMemo(() => (i: number) => all[i]!.tall, [all]), box = useRef<HTMLOListElement>(null), win = useWindow(scroller, box, all.length, size), names = useMemo(() => new Map(every(f.steps).map((s) => [s.id, s.title || s.id])), [f]), order = useMemo(() => new Map(rowsOf(f.steps).map((r, i) => [r.s.id, i + 1])), [f]);
  // The words for an event and for a person come from lists that may arrive after the page.
  useHappens(useMemo(() => eventHomes(b, f), [b, f])); house.use((s) => s.at?.people);
  useTravel(box, f.steps, scroller); const show = useRef(win.show); show.current = win.show;
  // Opened from the picture or by its address: its line is brought into view, and no further than it has to be.
  useEffect(() => { if (open) { const i = all.findIndex((l) => l.key === open); if (i >= 0) show.current(i); } }, [open]);
  return <ol ref={box} className="st-list" aria-label="Steps">{win.before > 0 && <li aria-hidden style={{ height: win.before }} />}{all.slice(win.from, win.to).map((l) => l.is === "step"
    ? <StepRow key={l.key} flow={f.id} s={l.s} i={l.i} of={l.of} list={l.list} next={l.next} depth={l.depth} tall={l.tall} at={order.get(l.key)!} n={order.size} open={open === l.key} mark={markOf(l.s, callOf)} says={does(b, f, l.s)} acts={acts(b, l.s, callOf)} logos={platformsOf(b, l.s).slice(0, 4).join(" ")} names={names} bad={l.bad} />
    : l.is === "start" ? <li key={l.key} data-key={l.key} className={cx("st-row", open === " " && "st-open")} style={{ height: l.tall }}><i aria-hidden className="st-cable st-cable-first" style={{ left: 14 }} /><Mark_ kind="start" /><div className="st-words"><button type="button" className="st-name" aria-current={open === " " || undefined} onClick={() => openFlow(f.id)}><b>{f.starts.length ? listed(f.starts.map((s, i) => { const t = startSays(b, s); return i ? t.charAt(0).toLowerCase() + t.slice(1) : t; }), "or") : "Nothing starts it yet"}</b></button><p className="st-does"><span>What starts it, what it is given, and its limits</span></p></div></li>
    : l.is === "line" ? <li key={l.key} data-key={l.key} className="st-row st-line-name" style={{ height: l.tall, paddingLeft: l.depth * 30 }}><Cable depth={l.depth} />{l.says}</li>
    : <li key={l.key} data-key={l.key} className="st-row st-add" style={{ height: l.tall, paddingLeft: l.depth * 30 }}><Cable depth={l.depth} end /><button type="button" onClick={() => addStep(f.id, { list: l.list, ...(l.after ? { after: l.after } : {}) })}><span className="st-plus"><Icon name="plus" size={14} /></span>{l.says}</button></li>)}{win.after > 0 && <li aria-hidden style={{ height: win.after }} />}</ol>;
}

/** What is open, beside the list where there is room and over it where there is not. */
function Side({ wide, on, title, kind, close, id, children }: { wide: boolean; on: boolean; title: string; kind: string; close?: (() => void) | undefined; id: string; children: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null), box = useRef<HTMLElement>(null), was = useRef(id), kept = useRef({ title, kind, children }); if (on) kept.current = { title, kind, children };
  useLayoutEffect(() => { if (was.current === id) return; was.current = id; if (!wide || !close) return; if (box.current) box.current.scrollTop = 0; box.current?.scrollIntoView({ block: "nearest" }); head.current?.focus({ preventScroll: true }); }, [id, wide]);
  if (!wide) return <Sheet open={on} close={() => close?.()} title={kept.current.title} note={kept.current.kind}><div key={id} className="st-form">{kept.current.children}</div></Sheet>;
  return <aside ref={box} className="st-side" aria-labelledby="st-side" onKeyDown={(e) => { if (e.key === "Escape" && close && !e.defaultPrevented) { e.preventDefault(); close(); } }}><header><div><h2 ref={head} id="st-side" tabIndex={-1}>{title}</h2><p>{kind}</p></div>{close && <button type="button" className="quiet" aria-label="Close" onClick={close}><Icon name="close" /></button>}</header><div key={id} className="st-form st-come">{children}</div></aside>;
}

function One({ b, f, scroller }: { b: Blueprint; f: FlowT; scroller: RefObject<HTMLDivElement | null> }) {
  const search = where.use((s) => s.search), q = useMemo(() => new URLSearchParams(search), [search]), mine = !q.get("flow") || q.get("flow") === f.id, step = mine ? q.get("step") ?? "" : "", adding = mine && q.has("add"), about = mine && q.has("about"), wide = ui.use((s) => s.wide >= 1080);
  const ids = useMemo(() => callsFor(b, f), [f, b.tools]), callOf = useCalls(b, ids), faults = useFaults(b, f, callOf), row = step ? find(f.steps, step) ?? null : null;
  const values = useMemo(() => row || about ? valuesFor(f, step, (c) => { const o = callOf(c); return o ? fieldsOf(o.result, false).filter((x) => !x.inside).slice(0, 60).map(({ path, type }) => ({ path, type })) : []; }) : [], [f, step, callOf, about]);
  const at = useMemo<Here>(() => ({ b, f, row, values, faults: faults.of.get(step) ?? [], callOf }), [b, f, row?.s, row?.i, row?.of, values, faults, callOf]);
  const back = useRef(""); if (step) back.current = step; const close = () => { shutAll(f.id); const id = back.current; requestAnimationFrame(() => scroller.current?.querySelector<HTMLElement>(`[data-step="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })); };
  const list = q.get("add") ?? "", after = q.get("after") ?? undefined, next = after ? find(f.steps, after)?.s.title : undefined, bad = [...faults.of].find(([, l]) => l.some((x) => x.level === "stop"))?.[0];
  return <At.Provider value={at}><div className="st-two-cols"><section className="st-left" aria-labelledby="st-steps-h"><header><h2 id="st-steps-h">{f.steps.length ? many(order(f), "step") : "No steps yet"}</h2>{faults.stops > 0 && <button type="button" className="text" onClick={() => bad ? openStep(f.id, bad) : openFlow(f.id)}>{many(faults.stops, "thing")} still to settle</button>}</header><Steps b={b} f={f} faults={faults} callOf={callOf} open={step || (about ? " " : "")} scroller={scroller} /></section>
    {adding ? <Side wide={wide} on id={`add ${list} ${after ?? ""}`} title="Put a step in" kind={next ? `After “${next}”` : list ? "First on this line" : "First of all"} close={close}><PutIn list={listOf(f.steps, list) ? list : ""} after={after} /></Side>
      : step ? <Side wide={wide} on id={step} title={row ? row.s.title || step : "It is not here"} kind={row ? acts(b, row.s, callOf) : ""} close={close}>{row ? <StepForm /> : <p>There is no step called {step} in this flow now. It may have been taken out.</p>}</Side>
      : <Side wide={wide} on={about} id="flow" title={f.title} kind="The whole of it" close={wide && !about ? undefined : close}><FlowForm own={faults.own} /></Side>}</div></At.Provider>;
}
const order = (f: FlowT) => every(f.steps).length;

/** Names a new piece of work. */
function Fresh({ says, done }: { says: string; done?: () => void }) {
  const [name, setName] = useState(""), [bad, setBad] = useState(false);
  return <form className="st-fresh" noValidate onSubmit={(e) => { e.preventDefault(); if (!name.trim()) { setBad(true); document.getElementById("st-fresh")?.focus(); return; } const id = addFlow(name.trim()); done?.(); if (id) openFlow(id); }}><label htmlFor="st-fresh">What is the piece of work?</label><div><input id="st-fresh" className="field" value={name} autoComplete="off" placeholder="One return, from the label to the refund" aria-invalid={bad || undefined} aria-describedby={bad ? "st-fresh-bad" : undefined} onChange={(e) => { setName(e.target.value); setBad(false); }} /><button className="button">{says}</button>{done && <button type="button" className="button button-2" onClick={done}>Cancel</button>}</div>{bad && <p id="st-fresh-bad" className="note note-bad" role="alert">Give it a name first.</p>}</form>;
}

export default function Flow({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const name = where.use((s) => s.route.agent), search = where.use((s) => s.search), b = data.use((s) => s.name === name ? s.agent?.blueprint : undefined), { path } = usePath(), [more, setMore] = useState(false), said = house.use((s) => !!s.at); useEffect(() => { if (!said) void loadHouse(); }, []);
  if (!b) return <div className="st"><div className="place-top"><div className="one-top"><h1>How does the work go?</h1></div></div><section className="one-path st-path" aria-hidden><PathView fit path={null} /></section><Slow /></div>;
  const flows = b.flows ?? [], f = flows.find((x) => x.id === new URLSearchParams(search).get("flow")) ?? flows[0], n = b.tools.length;
  return <div className="st"><div className="place-top"><div className="one-top"><h1>How does the work go?</h1><p className="place-says">{flows.length ? "These steps happen in this order, every time. It keeps its place for as long as the work takes." : `It has no set order. When something starts it, ${n > 1 ? `the model picks from its ${many(n, "action")} as it goes.` : "the model decides as it goes."}`}</p></div>{flows.length > 0 && !more && <div className="one-do"><button type="button" className="button button-2" onClick={() => setMore(true)}>Add a flow</button></div>}</div>
    {more && <Fresh says="Add" done={() => setMore(false)} />}
    <section className="one-path st-path" aria-label="The whole way through it">{path && !path.stations.length ? null : <PathView fit path={path ?? null} />}</section>
    {!flows.length ? <div className="st-none"><h2>Set an order</h2><p>Worth it where every step has to happen, where somebody has to say yes on the way, or where the work waits for days.</p><Fresh says="Set an order" /></div>
      : flows.length > 1 ? <Tabs label="Flows" value={f!.id} tabs={flows.map((x) => ({ id: x.id, says: x.title }))} onChange={(id) => shutAll(id)}><One key={f!.id} b={b} f={f!} scroller={scroller} /></Tabs> : <One key={f!.id} b={b} f={f!} scroller={scroller} />}</div>;
}
