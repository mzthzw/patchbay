import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { data, nameOf, platform } from "../data/state.ts";
import { useTravel } from "../lib/travel.ts";
import { cx } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Pick } from "../ui/Pick.tsx";
import { Tip } from "../ui/Tip.tsx";
import { agreed, GROUPS, groupOf, KINDS, linksOf, tally, undecided, unit } from "./links.ts";
import { Tally } from "./marks.tsx";
import { Price, Questions } from "./Open.tsx";
import { plainly } from "./Page.tsx";
import { saysWhen } from "./plain.ts";
import { Rule, Try, wrongWith } from "./Rule.tsx";
import { down, measure, spots } from "./spots.ts";
import { busy, calmly, chosen, decide, pick as pickIt, pickLine, reading, settle, show, undo } from "./state.ts";
import type { Found, Passage, Reading } from "./shapes.ts";

/** The platform a finding is about, where it is about one. */
export const platformOf = (f: Found): string | undefined => { if (f.kind !== "platform") return undefined; const p = f.gives.patch?.platforms; return [...(Array.isArray(p) ? p.map((x) => typeof x === "string" ? x : String((x as { id?: string }).id ?? "")) : p && typeof p === "object" ? Object.keys(p) : []), f.id].find((id) => platform(id)); };
const kindOf = (f: Found) => KINDS.find((k) => k.id === f.kind)?.one ?? "";
const where = (at: Reading, p: Passage) => { const s = at.sources.find((x) => x.id === p.source); return `${s?.title ?? p.source}${p.at ? s?.strip ? ` at ${p.at}` : `, ${p.at}` : ""}`; };
const see = (p: Passage) => { show(p.source, p.at, true); reading.set({ tab: "page" }); };

/** Words from a file, and where they stand. Going there is a press. */
function Quote({ p, at }: { p: Passage; at: Reading }) { const here = reading.use((s) => s.file === p.source && s.seek?.at === p.at); return <button type="button" className="rd-quote" aria-current={here || undefined} onClick={() => see(p)}><q>{plainly(p.words)}</q><small>{where(at, p)}</small></button>; }
function Quotes({ says, list, at }: { says: string; list: Passage[]; at: Reading }) {
  const [all, setAll] = useState(false); if (!list.length) return null; const some = all ? list : list.slice(0, 2);
  return <section><h4>{says}</h4>{some.map((p) => <Quote key={p.source + p.at + p.words} p={p} at={at} />)}{list.length > 2 && <button type="button" className="text" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${list.length - 2} more`}</button>}</section>;
}

/** What is written beside what is done, and the choice between them. */
function Sides({ f, at }: { f: Found; at: Reading }) {
  const one = unit(at), is = chosen(f), [a, b] = [f.written[0], f.done[0] ?? f.otherwise[0]], left = a ?? f.done[0], right = a && !f.done.length && f.written[1] ? f.written[1] : a ? b : f.otherwise[0], doc = (p: Passage) => f.written.includes(p);
  const side = (p: Passage | undefined) => p && <div><h4>{doc(p) ? f.written.length > 1 && !f.done.length ? where(at, p) : "On paper" : `In the ${one}s`}</h4><Quote p={p} at={at} />{!doc(p) && f.count && <p className="rd-meta"><Tally kept={f.count.kept} of={f.count.of} held={f.tested?.kept} heldOf={f.tested?.of} />{tally(f, one)}</p>}</div>;
  return <div className="rd-differ"><div className="rd-sides">{side(left)}{side(right)}</div>
    {f.ask && <fieldset className="rd-ask"><legend>{f.ask.says}</legend><div>{f.ask.choices.map((c, i) => <button key={c.label} type="button" className="rd-choice" aria-pressed={is === i} onClick={() => decide({ found: { [f.id]: is === i ? null : { is: "kept", choice: i } } }, is === i ? "" : `Kept: ${c.label}`)}><span className="rd-round" aria-hidden />{c.label}</button>)}</div></fieldset>}</div>;
}

/** Changes the words, and the condition of a rule. */
function Change({ f, done }: { f: Found; done: () => void }) {
  const id = useId(), rule = f.gives.rule, [says, setSays] = useState(f.says), [when, setWhen] = useState(rule?.when ?? ""), [tried, setTried] = useState(false), first = useRef<HTMLTextAreaElement>(null), wrong = wrongWith(when), empty = !says.trim() ? "Say it in a sentence." : ""; useEffect(() => { const el = first.current!; el.focus({ preventScroll: true }); el.select(); }, []);
  return <form className="rd-change" onSubmit={(e) => { e.preventDefault(); setTried(true); if (empty || wrong) { document.getElementById(empty ? `${id}-says` : `${id}-when`)?.focus(); return; } decide({ found: { [f.id]: { is: "changed", says: says.trim(), ...(rule && when.trim() && when !== rule.when ? { when: when.trim() } : {}), ...(chosen(f) >= 0 ? { choice: chosen(f) } : {}) } } }, "Changed"); done(); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); done(); } }}>
    <label htmlFor={`${id}-says`}>In words</label><textarea ref={first} id={`${id}-says`} className="field grow" rows={2} value={says} onChange={(e) => setSays(e.target.value)} aria-invalid={tried && !!empty || undefined} aria-describedby={tried && empty ? `${id}-bad` : undefined} />{tried && empty && <p id={`${id}-bad`} className="note note-bad" role="alert">{empty}</p>}
    {rule && <><label htmlFor={`${id}-when`}>Condition</label><input id={`${id}-when`} className="field rd-code" value={when} spellCheck={false} autoComplete="off" onChange={(e) => setWhen(e.target.value)} aria-invalid={!!wrong || undefined} aria-describedby={`${id}-reads`} /><p id={`${id}-reads`} className={cx("note", !!wrong && "note-bad")} role={wrong ? "alert" : undefined}>{wrong || (when.trim() ? `Reads: when ${saysWhen(when)}` : "No condition: always.")}</p></>}
    <div className="rd-acts"><button type="submit" className="button">Save</button><button type="button" className="button button-2" onClick={done}>Cancel</button></div>
  </form>;
}

const STATE = { kept: "Kept", changed: "Changed", "left out": "Left out" } as const;
const Finding = memo(function Finding({ f, at, open, change, setChange }: { f: Found; at: Reading; open: boolean; change: boolean; setChange: (id: string) => void }) {
  const one = unit(at), differ = groupOf(f) === "differ", p = platformOf(f), is = f.decided?.is, counts = tally(f, one), from = f.written[0], id = useId();
  const set = (to: "kept" | "left out") => decide({ found: { [f.id]: is === to || (to === "kept" && is === "changed") ? null : { is: to } } }, is ? "" : STATE[to]);
  return <li data-key={f.id} data-find={f.id} className={cx("rd-found", open && "rd-open", is === "left out" && "rd-out")}>
    <span data-spot={f.id} className={cx("rd-jack", open && "rd-jack-on")} aria-hidden><span /></span>
    <div className="rd-head"><button type="button" className="rd-says" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => pickIt(open ? "" : f.id)}>{p && <Mark logo={platform(p)?.logo} name={nameOf(p)} size={20} beside />}<span>{plainly(f.says)}</span></button>
      <p className="rd-meta"><span>{kindOf(f)}</span>{!differ && f.count && <Tally kept={f.count.kept} of={f.count.of} held={f.tested?.kept} heldOf={f.tested?.of} />}{!differ && counts && <span>{counts}</span>}{!differ && from && <span>{where(at, from)}</span>}</p></div>
    <div className="rd-do">{is ? <button type="button" className="rd-is" aria-label={`${STATE[is]}. Take it back`} onClick={() => decide({ found: { [f.id]: null } })}>{is !== "left out" && <Icon name="check" size={14} />}{STATE[is]}</button> : <>{!f.ask && <button type="button" className="button button-2" onClick={() => set("kept")}>Keep</button>}<Tip says="Leave out" keys="L"><button type="button" className="quiet" aria-label={`Leave out: ${f.says}`} onClick={() => set("left out")}><Icon name="close" size={14} /></button></Tip></>}</div>
    {differ && <Sides f={f} at={at} />}
    {open && <div id={id} className="rd-more">
      {change ? <Change f={f} done={() => setChange("")} /> : <div className="rd-acts"><button type="button" className="text" onClick={() => setChange(f.id)}>Change the words</button>{differ && !f.ask && !is && <button type="button" className="text" onClick={() => set("kept")}>Keep as it is</button>}</div>}
      <div className="rd-from"><Quotes says="Written" list={differ ? f.written.slice(1) : f.written} at={at} /><Quotes says="Not so here" list={f.otherwise} at={at} /><Quotes says={`Done in the ${one}s`} list={f.done} at={at} /></div>
      {f.gives.answer && <section className="rd-rule"><h4>As an answer</h4><p>{f.gives.answer.ask}</p><p>{plainly(f.gives.answer.says)}</p></section>}
      {f.gives.rule && <><Rule f={f} rule={f.gives.rule} />{at.cases.length > 0 && <Try f={f} />}</>}
    </div>}
  </li>;
}, (a, b) => a.f === b.f && a.open === b.open && a.change === b.change && a.at.sources === b.at.sources && a.at.cases === b.at.cases);

export function Findings({ scroller, foot }: { scroller: RefObject<HTMLDivElement | null>; foot: ReactNode }) {
  const at = reading.use((s) => s.at)!, order = reading.use((s) => s.order), pick = reading.use((s) => s.pick), line = reading.use((s) => s.line), file = reading.use((s) => s.file), made = reading.use((s) => s.made.length), [kind, setKind] = useState("all"), [change, setChange] = useState(""), box = useRef<HTMLDivElement>(null); data.use((s) => s.platforms);
  const by = useMemo(() => new Map(at.found.map((f) => [f.id, f])), [at.found]), from = useMemo(() => line ? new Set((linksOf(at.found).get(file)?.get(line) ?? []).map((l) => l.finding)) : null, [line, file, at.found]);
  const shown = order.filter((o) => { const f = by.get(o.id); return f && (from ? from.has(o.id) : kind === "all" || (kind === "left" ? !f.decided : f.kind === kind)); }), held = at.found.length - order.length, easy = agreed(at.found), left = undecided(at.found).length, kinds = KINDS.filter((k) => at.found.some((f) => f.kind === k.id));
  // What was open above closes and what is picked opens: the picked one keeps its place on the screen.
  const row = (id: string) => box.current?.querySelector<HTMLElement>(`[data-find="${CSS.escape(id)}"]`), stood = useRef(new Map<string, number>()), moved = useRef({ scrollTop: 0 }), key = `${pick}|${line}|${kind}|${change}|${shown.map((s) => s.id).join()}`, keyWas = useRef(key), pickWas = useRef(pick);
  useLayoutEffect(() => {
    const el = scroller.current; if (!el) return; if (key !== keyWas.current) { const before = el.scrollTop, still = pick || pickWas.current || (before > 8 ? [...stood.current].find(([, y]) => y >= before)?.[0] ?? "" : ""), was = stood.current.get(still), r = still && row(still); if (r && was !== undefined) { const now = down(r, el); if (el.scrollTop + (now - was) !== el.scrollTop) el.scrollTop += now - was; const y = now - el.scrollTop; if (pick && (y < 48 || y > el.clientHeight - 120)) el.scrollTop = now - 72; } moved.current = { scrollTop: moved.current.scrollTop + el.scrollTop - before }; keyWas.current = key; pickWas.current = pick; }
    stood.current.clear(); for (const x of box.current!.querySelectorAll<HTMLElement>("[data-find]")) stood.current.set(x.dataset.find!, down(x, el));
  });
  useTravel(box, key, moved as unknown as RefObject<HTMLElement>); useLayoutEffect(() => { if (scroller.current) measure(spots.found, scroller.current); });
  useEffect(() => { const el = scroller.current!, scrolled = () => { busy.down = el.scrollTop > 60; const dy = spots.found.scroll - el.scrollTop; if (!dy) return; spots.found.scroll = el.scrollTop; spots.nudge(dy); }, size = new ResizeObserver(() => measure(spots.found, el)); el.addEventListener("scroll", scrolled, { passive: true }); size.observe(el); if (box.current) size.observe(box.current); return () => { el.removeEventListener("scroll", scrolled); size.disconnect(); busy.list = busy.down = false; }; }, []);
  useEffect(() => { if (pick && change && change !== pick) setChange(""); }, [pick]);
  const keys = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement; if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, textarea, [role=listbox], [aria-haspopup]")) return; const all = [...box.current!.querySelectorAll<HTMLElement>("[data-find]")], me = t.closest<HTMLElement>("[data-find]"), i = me ? all.indexOf(me) : -1, id = me?.dataset.find;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { const to = all[i + (e.key === "ArrowDown" ? 1 : -1)]; if (to) { e.preventDefault(); to.querySelector<HTMLElement>(".rd-says")!.focus(); } return; }
    if (e.key === "Escape" && (pick || line)) { e.stopPropagation(); if (pick) pickIt(""); else pickLine(""); return; } if (e.key === "u") { undo(); return; } const f = id && by.get(id); if (!f) return;
    if (e.key === "k" && !f.ask) decide({ found: { [f.id]: f.decided?.is === "kept" ? null : { is: "kept" } } }); else if (e.key === "l") decide({ found: { [f.id]: f.decided?.is === "left out" ? null : { is: "left out" } } }); else if (e.key === "c") { e.preventDefault(); if (pick !== f.id) pickIt(f.id); setChange(f.id); }
  };
  const lineOf = at.sources.find((s) => s.id === file);
  return <div ref={box} className="rd-list" data-picked={pick || undefined} onKeyDown={keys} onPointerEnter={() => { busy.list = true; }} onPointerLeave={() => { busy.list = false; calmly(); }}>
    <div className="rd-tools" data-stays="head"><h2>Found</h2>{line ? <><span className="rd-of">From {lineOf?.title}{lineOf?.strip ? " at" : ","} {line}</span><button type="button" className="text" onClick={() => pickLine("")}>Show all</button></> : <><Pick label="Show" look="plain" value={kind} options={[{ id: "all", says: "Everything", end: at.found.length }, { id: "left", says: "Not decided", end: left }, ...kinds.map((k) => ({ id: k.id as string, says: k.more, end: at.found.filter((f) => f.kind === k.id).length }))]} onChange={setKind} />
      <span className="rd-tools-end">{made > 0 && <button type="button" className="text" onClick={undo}>Undo</button>}{easy.length > 0 && <button type="button" className="button button-2" onClick={() => decide({ found: Object.fromEntries(easy.map((f) => [f.id, { is: "kept" as const }])) }, `Kept ${easy.length} written and done`)}>Keep {easy.length} agreed</button>}</span></>}</div>
    {!line && kind === "all" && <Price />}
    {held > 0 && <button type="button" className="rd-new" onClick={settle}>{held} more found</button>}
    {GROUPS.map((g) => { const some = shown.filter((s) => s.group === g.id); return some.length > 0 && <section key={g.id} aria-labelledby={`rd-${g.id}`}><div className="rd-group" data-key={`group-${g.id}`}><h3 id={`rd-${g.id}`}>{g.says}</h3>{g.note && <p>{g.note}</p>}</div><ul>{some.map((s) => <Finding key={s.id} f={by.get(s.id)!} at={at} open={pick === s.id} change={change === s.id} setChange={setChange} />)}</ul></section>; })}
    {!shown.length && <p className="rd-none">{at.found.length ? line ? "Nothing was taken from this line." : "None of this kind." : at.state === "running" || at.state === "waiting" ? "Nothing found yet." : "Nothing was found in these files."}</p>}
    {!line && kind === "all" && <><Questions />{foot}</>}
  </div>;
}
