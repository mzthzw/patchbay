import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { engine } from "../data/ui.ts";
import { accept, answer, decide, decideRest, everything, forYou, guide, hold, lay, look, pieces, planFirst, put, sketchOf, type Ask, type Plan, type Where } from "../data/guide.ts";
import { data, platform } from "../data/state.ts";
import { at, STEPS, useParam } from "../lib/route.ts";
import { cx, does, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Label } from "../ui/Fields.tsx";

const NOW = typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)") : undefined;

export default function Guide() {
  const name = data.use((s) => s.name), b = data.use((s) => s.agent?.blueprint), revision = data.use((s) => s.agent?.revision), [step] = useParam("step"); const g = guide.use((s) => s), mine = g.name === name;
  useEffect(() => { if (name) void look(name, step); }, [name, step]);
  // A change made in the terminal moves the guide on too.
  const first = useRef(revision); useEffect(() => { if (name && revision && revision !== first.current && !guide.get().busy && guide.get().rest !== "going") void look(name, step); first.current = revision; }, [revision]);
  const plan = mine && planFirst(b, g.where);
  if (mine && g.bad && !g.where) return <><h1>Not loaded</h1><Failed says={g.bad} again={() => void look(name, step)} /></>;
  if (!b || !mine || !g.where) return <h1 className="waiting">One moment</h1>;
  return plan ? <PlanView name={name} job={b.job} /> : <Questions name={name} w={g.where} />;
}

// The plan.
function PlanView({ name, job }: { name: string; job: string }) {
  const { plan, off, laid, bad, busy } = guide.use((s) => s), all = plan ? pieces(plan) : [], box = useRef<HTMLDivElement>(null);
  useEffect(() => { void lay(name); }, [name]);
  // One piece after the other leaves its row for the board.
  useEffect(() => {
    if (!plan || laid >= all.length) return; const next = all[laid]!; const go = () => { const mark = box.current?.querySelector<HTMLElement>(`[data-item="${CSS.escape(next.id)}"] .mark`), r = mark?.getBoundingClientRect(); if (r && r.width && r.top > 60 && r.bottom < innerHeight - 40) engine.bornAt(next.key, r); guide.set({ laid: laid + 1 }); };
    if (NOW?.matches) { guide.set({ laid: all.length }); return; } const t = setTimeout(go, laid ? 150 : 420); return () => clearTimeout(t);
  }, [plan, laid]);
  useEffect(() => { const base = data.get().agent?.blueprint; if (plan && base) data.set({ sketch: sketchOf(plan, off, laid, base) }); }, [plan, off, laid]);
  useEffect(() => () => { if (guide.get().plan) data.set({ sketch: null }); }, []);
  if (!plan) return bad ? <><h1>No plan yet</h1><Failed says={bad} again={() => void lay(name)} /></> : <><h1>Reading the job</h1><p className="lead asked">{job}</p></>;
  const host = plan.host ? [plan.host] : [], n = plan.asks.length; let i = 0; const row = (x: { id: string; says: string; why: string; sure: "said" | "likely" | "guess" }, more: { logo?: ReactNode; end?: ReactNode; note?: ReactNode } = {}) => <PlanRow key={x.id} x={x} on={!off.includes(x.id)} n={i++} {...more} />;
  const part = (says: string, rows: ReactNode[]) => rows.length > 0 && <section className="sec"><h2>{says}</h2><ul className="rows">{rows}</ul></section>;
  const mark = (id: string) => { const p = platform(id) ?? data.get().parts?.fronts.find((f) => f.id === id) ?? data.get().parts?.hosts.find((h) => h.id === id); return <Mark logo={p?.logo} name={p?.name ?? id} size={24} beside />; };
  return <div ref={box} className="plan">
    <h1>{plan.title}</h1><p className="lead asked">{plan.job}</p>
    {plan.cannot.length > 0 && <section className="cannot"><h2>Cannot be done</h2><ul>{plan.cannot.map((c) => <li key={c.what}><b>{c.what}</b><p>{c.why}{c.page && <> <a href={c.page} target="_blank" rel="noreferrer">Where it says so</a></>}</p>{c.instead && <p>Instead: {c.instead}</p>}</li>)}</ul></section>}
    {part("Platforms", plan.platforms.map((p) => row(p, { logo: mark(p.platform), note: p.missing })))}
    {part("What it does", plan.actions.map((a) => row(a, { logo: mark(a.platform), end: does(a.effect) })))}
    {part("What it knows", plan.knowledge.map((k) => row(k)))}
    {part("Rules", plan.rules.map((r) => row(r)))}
    {part("Steps", (plan.flow ?? []).map((f) => row(f)))}
    {part("Agents it is split into", (plan.team ?? []).map((t) => row(t)))}
    {part("Where people meet it", plan.fronts.map((f) => row(f, { logo: mark(f.front.id) })))}
    {part("What sets it going", plan.starts.map((s) => row(s)))}
    {part("Where it runs", host.map((h) => row(h, { logo: mark(h.host.id) })))}
    <div className="foot"><button type="button" className="button" disabled={busy} onClick={() => void accept(name)}>Use this plan</button><span>{[n ? `Then ${many(n, "question")}` : "", off.length ? `${off.filter((o) => everything(plan).some((x) => x.id === o)).length} left out` : ""].filter(Boolean).join(". ")}</span><Link to={at(name, "job")} className="text">Change the job</Link></div>
  </div>;
}
function PlanRow({ x, on, n, logo, end, note }: { x: { id: string; says: string; why: string; sure: string }; on: boolean; n: number; logo?: ReactNode; end?: ReactNode; note?: ReactNode }) {
  return <li data-item={x.id} className="come" style={{ animationDelay: `${Math.min(n, 24) * 34}ms` }}><label className="row plan-row"><input type="checkbox" className="check" checked={on} onChange={(e) => put(x.id, e.target.checked)} />{logo}<span className="row-words"><b>{x.says}</b><span>{x.why}</span>{note && <span className="strong">{note}</span>}</span>{x.sure !== "said" && <span className="row-note">{x.sure === "guess" ? "A guess" : "Likely"}</span>}{end && <span className="row-note effect">{end}</span>}</label></li>;
}

// The questions.
function Questions({ name, w }: { name: string; w: Where }) {
  const { again, rest, busy } = guide.use((s) => s), old = again ? w.settled.find((s) => s.ask.id === again) : undefined, ask = old?.ask ?? w.next, given = w.settled.filter((s) => s.by !== "known"), before = old ? given[given.indexOf(old) - 1] : given.at(-1);
  const head = useRef<HTMLHeadingElement>(null), was = useRef(ask?.id), way = useRef(1); if (was.current !== ask?.id) way.current = old ? -1 : 1;
  useEffect(() => { if (was.current === ask?.id) return; was.current = ask?.id; if (guide.get().rest === "going") return; const box = head.current?.closest(".scroll"); if (box) box.scrollTop = 0; (box?.querySelector<HTMLElement>("[data-pick]") ?? head.current)?.focus({ preventScroll: true }); }, [ask?.id]);
  const going = rest === "going", known = w.settled.filter((s) => s.by === "known");
  return <>
    <div className="asking"><AnimatePresence initial={false} mode="popLayout" custom={way.current}><m.div key={ask?.id ?? "end"} custom={way.current} variants={{ from: (d: number) => ({ x: d * 28, opacity: 0 }), here: { x: 0, opacity: 1 }, gone: (d: number) => ({ x: d * -28, opacity: 0 }) }} initial="from" animate="here" exit="gone" transition={{ type: "spring", stiffness: 480, damping: 42, opacity: { duration: .14 } }}>
      {ask ? <><h1 ref={head} tabIndex={-1} id={`ask-${ask.id}`}>{ask.ask}</h1><p className="lead">{ask.why}</p>
        {!going && <Answer key={ask.id} name={name} ask={ask} now={old?.value} busy={busy} />}</> : <End name={name} w={w} head={head} />}
    </m.div></AnimatePresence></div>
    {!old && !going && w.also.map((a) => <section key={a.id} className="sec also"><h2 id={`ask-${a.id}`}>{a.ask}</h2><p className="note">{a.why}</p><Answer name={name} ask={a} busy={busy} small /></section>)}
    <div className="guide-bar">
      {going ? <button type="button" className="button button-2" onClick={hold}>Stop here</button> : <>
        <button type="button" className="button button-2" disabled={!before} onClick={() => guide.set({ again: before!.ask.id })}><Icon name="left" />Back</button>
        {old ? <button type="button" className="button button-2" onClick={() => guide.set({ again: "" })}>Leave it as it is</button> : ask && !forYou(ask) && ask.pick && <button type="button" className="button button-2" disabled={busy} onClick={() => void decide(name, ask.id)}>You decide</button>}
        {!old && ask && !forYou(ask) && w.left > 1 && <button type="button" className="text" disabled={busy} onClick={() => void decideRest(name)}>Decide the rest</button>}
      </>}
      {ask && !old && w.left > 0 && <span className="guide-left">{many(w.left, "question")} left</span>}
    </div>
    <Settled list={[...given].reverse()} now={again} />
    {known.length > 0 && <Settled list={known} known now={again} />}
  </>;
}
function Settled({ list, known, now }: { list: Where["settled"]; known?: boolean; now: string }) {
  if (!list.length) return null;
  return <section className="sec"><h2>{known ? "Known already" : "Settled"}</h2><ul className="rows"><AnimatePresence initial={false}>{list.map((s) => <m.li key={s.ask.id} initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 480, damping: 40 }}><div className="row settled" data-now={s.ask.id === now || undefined}><span className="row-words"><b>{s.did}</b>{(s.why || s.by === "guide") && <span>{s.by === "guide" ? "Decided for you. " : ""}{s.why}</span>}</span><button type="button" className="text" aria-label={`Change: ${s.did}`} onClick={() => guide.set({ again: s.ask.id, rest: "" })}>Change</button></div></m.li>)}</AnimatePresence></ul></section>;
}
function End({ name, w, head }: { name: string; w: Where; head: React.RefObject<HTMLHeadingElement | null> }) {
  const on = STEPS.some((s) => s.id === "try") ? "try" as const : undefined; return <><h1 ref={head} tabIndex={-1}>Nothing left to ask</h1>
    {w.works.length > 0 && <><p className="lead">It can do this now.</p><ul className="rows">{w.works.map((x) => <li key={x} className="line">{x}</li>)}</ul></>}
    {w.problems.length > 0 && <section className="sec"><h2>To put right</h2><ul className="rows">{w.problems.map((p) => <li key={p.at + p.says} className="line">{STEPS.some((s) => s.id === p.step) ? <Link to={at(name, p.step)}>{p.says}</Link> : p.says}</li>)}</ul></section>}
    {on && <p className="end-go"><Link to={at(name, on)} className="button">Try it</Link></p>}</>;
}

/** The controls for one question, by its kind. */
export function Answer({ name, ask, now, busy, small }: { name: string; ask: Ask; now?: unknown; busy: boolean; small?: boolean }) {
  const give = (v: unknown) => { if (!busy) void answer(name, ask.id, v); }, start = now ?? ask.pick?.value;
  const choices = ask.kind === "yes/no" ? ask.choices ?? [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }] : ask.choices ?? [], value = (id: string) => ask.kind === "yes/no" ? id === "yes" : id, same = (id: string, v: unknown) => Object.is(value(id), v) || id === v || (Array.isArray(v) && v.includes(id));
  useEffect(() => { if (small || ask.kind !== "one" && ask.kind !== "yes/no") return; const on = (e: globalThis.KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest("input,textarea,select")) return; const c = choices[Number(e.key) - 1]; if (c) { e.preventDefault(); give(value(c.id)); } }; addEventListener("keydown", on); return () => removeEventListener("keydown", on); });
  if (ask.kind === "one" || ask.kind === "yes/no") return <><ul className="rows choices" aria-labelledby={`ask-${ask.id}`} onKeyDown={arrows}>{choices.map((c, i) => { const pick = ask.pick && same(c.id, ask.pick.value); return <li key={c.id}><button type="button" className="row choice" disabled={busy} data-pick={(now === undefined ? pick : same(c.id, now)) || undefined} onClick={() => give(value(c.id))}>{c.logo && <ChoiceMark id={c.logo} />}<span className="row-words"><b>{c.label}</b>{c.about && <span>{c.about}</span>}{c.leads && <span>{c.leads}</span>}{pick && <span className="strong">Suggested. {ask.pick!.why}</span>}</span>{now !== undefined && same(c.id, now) ? <span className="row-end"><Icon name="check" />Now</span> : !small && i < 9 && <kbd>{i + 1}</kbd>}</button></li>; })}</ul>{ask.other && <Other says={ask.other} give={give} />}</>;
  if (ask.kind === "many") return <Many ask={ask} start={start} give={give} busy={busy} />;
  if (ask.kind === "words") return <Words ask={ask} start={start} give={give} busy={busy} />;
  if (ask.kind === "table") return <Rows ask={ask} start={start} give={give} busy={busy} />;
  if (ask.kind === "file") return <Files give={give} busy={busy} />;
  if (ask.kind === "secret") return <Secret ask={ask} give={give} busy={busy} />;
  return <p className="answer"><button type="button" className="button" disabled={busy} onClick={() => void look(name)}>Check again</button>{ask.open && <a className="button button-2" href={ask.open} target="_blank" rel="noreferrer">Open the page<Icon name="out" /></a>}</p>;
}
function arrows(e: KeyboardEvent<HTMLElement>) { if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return; const all = [...e.currentTarget.querySelectorAll<HTMLElement>("button.choice")], i = all.indexOf(document.activeElement as HTMLElement); e.preventDefault(); all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus(); }
const ChoiceMark = ({ id }: { id: string }) => { const parts = data.use((s) => s.parts), p = platform(id) ?? parts?.fronts.find((f) => f.id === id) ?? parts?.hosts.find((h) => h.id === id); return <Mark logo={p?.logo} name={p?.name ?? id} size={24} beside />; };
function Other({ says, give }: { says: string; give: (v: string) => void }) { const [v, set] = useState(""); return <form className="other" onSubmit={(e) => { e.preventDefault(); if (v.trim()) give(v.trim()); }}><input className="field" aria-label={says} placeholder={says} value={v} onChange={(e) => set(e.target.value)} /><button type="submit" className="button button-2" disabled={!v.trim()}>Use this</button></form>; }
function Many({ ask, start, give, busy }: { ask: Ask; start: unknown; give: (v: unknown) => void; busy: boolean }) {
  const [on, set] = useState<string[]>(Array.isArray(start) ? start.map(String) : []), [more, setMore] = useState(""), pick = Array.isArray(ask.pick?.value) ? ask.pick.value : [];
  return <form onSubmit={(e) => { e.preventDefault(); give(more.trim() ? [...on, more.trim()] : on); }}><ul className="rows">{ask.choices?.map((c) => <li key={c.id}><label className="row plan-row"><input type="checkbox" className="check" checked={on.includes(c.id)} onChange={(e) => set(e.target.checked ? [...on, c.id] : on.filter((x) => x !== c.id))} />{c.logo && <ChoiceMark id={c.logo} />}<span className="row-words"><b>{c.label}</b>{c.about && <span>{c.about}</span>}{c.leads && <span>{c.leads}</span>}</span>{pick.includes(c.id) && <span className="row-note">Suggested</span>}</label></li>)}</ul>{ask.pick?.why && <p className="note">{ask.pick.why}</p>}{ask.other && <p className="other"><input className="field" aria-label={ask.other} placeholder={ask.other} value={more} onChange={(e) => setMore(e.target.value)} /></p>}<p className="answer"><button type="submit" className="button" disabled={busy} data-pick>Go on</button></p></form>;
}
function Words({ ask, start, give, busy }: { ask: Ask; start: unknown; give: (v: unknown) => void; busy: boolean }) {
  const [v, set] = useState(typeof start === "string" ? start : start === undefined || start === null ? "" : String(start)), [bad, setBad] = useState(false); const send = (e?: FormEvent) => { e?.preventDefault(); if (!v.trim()) return setBad(true); give(v.trim()); };
  const same = { className: cx("field", ask.long && "grow"), value: v, placeholder: ask.like, "aria-labelledby": `ask-${ask.id}`, "aria-invalid": bad || undefined, "data-pick": "" };
  return <form onSubmit={send}>{ask.long ? <textarea {...same} rows={4} onChange={(e) => { setBad(false); set(e.target.value); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send(); }} /> : <input {...same} onChange={(e) => { setBad(false); set(e.target.value); }} />}{bad && <p className="note note-bad" role="alert">Nothing is written here yet.</p>}{ask.pick?.why && <p className="note">Suggested. {ask.pick.why}</p>}<p className="answer"><button type="submit" className="button" disabled={busy}>Go on</button></p></form>;
}
type Line = Record<string, string | number>;
function Rows({ ask, start, give, busy }: { ask: Ask; start: unknown; give: (v: unknown) => void; busy: boolean }) {
  const cols = ask.columns ?? [], [rows, set] = useState<Line[]>(Array.isArray(start) ? start as Line[] : [{}]); const edit = (i: number, k: string, v: string | number) => set(rows.map((r, n) => n === i ? { ...r, [k]: v } : r));
  return <form onSubmit={(e) => { e.preventDefault(); give(rows.filter((r) => Object.values(r).some((v) => v !== ""))); }}><div className="grid-wrap"><table className="grid"><thead><tr>{cols.map((c) => <th key={c.name} scope="col" className={c.type === "number" ? "num" : ""}>{c.label}</th>)}<th><span className="sr">Remove</span></th></tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.name}>{c.type === "choice" ? <select className="field" aria-label={`${c.label}, line ${i + 1}`} value={String(r[c.name] ?? "")} onChange={(e) => edit(i, c.name, e.target.value)}>{!c.choices?.includes(String(r[c.name] ?? "")) && <option value={String(r[c.name] ?? "")}>{r[c.name] ?? ""}</option>}{c.choices?.map((x) => <option key={x}>{x}</option>)}</select> : <input className={cx("field", c.type === "number" && "num")} inputMode={c.type === "number" ? "decimal" : undefined} aria-label={`${c.label}, line ${i + 1}`} value={r[c.name] ?? ""} onChange={(e) => edit(i, c.name, c.type === "number" && e.target.value !== "" && !Number.isNaN(Number(e.target.value)) ? Number(e.target.value) : e.target.value)} />}</td>)}<td><button type="button" className="quiet" aria-label={`Remove line ${i + 1}`} onClick={() => set(rows.filter((_, n) => n !== i))}><Icon name="close" size={14} /></button></td></tr>)}</tbody></table></div>
    <p className="answer"><button type="submit" className="button" disabled={busy} data-pick>Go on</button><button type="button" className="button button-2" onClick={() => set([...rows, {}])}>Add a line</button></p>{ask.pick?.why && <p className="note">Suggested. {ask.pick.why}</p>}</form>;
}
function Files({ give, busy }: { give: (v: unknown) => void; busy: boolean }) {
  const [over, setOver] = useState(false), take = async (list: FileList | null) => { if (!list?.length) return; give(await Promise.all([...list].map(async (f) => ({ name: f.name, type: f.type, bytes: f.size, data: await base64(f) })))); };
  return <label className={cx("drop", over && "drop-over")} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files); }}><input type="file" multiple className="sr" disabled={busy} data-pick onChange={(e) => void take(e.target.files)} /><b>Choose files</b><span>or drop them here</span></label>;
}
export const base64 = (f: Blob) => new Promise<string>((yes, no) => { const r = new FileReader(); r.onload = () => yes(String(r.result).split(",")[1] ?? ""); r.onerror = () => no(new Error("The file could not be read.")); r.readAsDataURL(f); });
function Secret({ ask, give, busy }: { ask: Ask; give: (v: unknown) => void; busy: boolean }) {
  const [v, set] = useState<Record<string, string>>({}), [bad, setBad] = useState(false), fields = ask.fields ?? [];
  return <form className="form" onSubmit={(e) => { e.preventDefault(); if (fields.some((f) => !v[f.name]?.trim())) return setBad(true); const all = v; set({}); give(all); }}>{ask.open && <p><a className="button button-2" href={ask.open} target="_blank" rel="noreferrer">Open the page<Icon name="out" /></a></p>}{fields.map((f) => <Label key={f.name} says={f.label} note={f.find} bad={bad && !v[f.name]?.trim() && `${f.label} is empty. ${f.find}`}>{(p) => <input {...p} className="field mono" type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} placeholder={f.example} value={v[f.name] ?? ""} onChange={(e) => set({ ...v, [f.name]: e.target.value })} />}</Label>)}<p className="note">Kept in this machine's keychain.</p><p className="answer"><button type="submit" className="button" disabled={busy}>Save</button></p></form>;
}
export type { Plan };
