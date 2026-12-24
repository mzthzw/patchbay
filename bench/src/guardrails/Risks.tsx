import { memo, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTravel } from "../lib/travel.ts";
import { cx } from "../lib/words.ts";
import { Switch } from "../ui/Choice.tsx";
import { Label } from "../ui/Fields.tsx";
import { Icon } from "../ui/Icon.tsx";
import { fixes, held, HELD, LEVELS, results, stand, STANDS, type Attack, type Risk, type Shown } from "./held.ts";
import { accept, attack, guards, pick, stop, turnGuard } from "./state.ts";
import { Bar } from "./Way.tsx";

const NAME = "patchbay.by", known = () => { try { return localStorage.getItem(NAME) ?? ""; } catch { return ""; } };
/** Leaving a risk as it is takes a name and a reason. */
function Accept({ risk, close }: { risk: Risk; close: () => void }) {
  const [by, setBy] = useState(known), [why, setWhy] = useState(""), [tried, setTried] = useState(false), noBy = tried && !by.trim(), noWhy = tried && !why.trim(), id = `gd-ac-${risk.id}`;
  const send = (e: FormEvent) => { e.preventDefault(); if (!by.trim() || !why.trim()) { setTried(true); document.getElementById(!by.trim() ? `${id}-by` : `${id}-why`)?.focus(); return; } try { localStorage.setItem(NAME, by.trim()); } catch { /* Asked again next time. */ } accept(risk.id, { by: by.trim(), why: why.trim() }); close(); };
  return <form className="gd-form" onSubmit={send} noValidate>{(noBy || noWhy) && <div className="gd-errors" role="alert"><b>Not left yet.</b> {noBy && <a className="text" href={`#${id}-by`} onClick={(e) => { e.preventDefault(); document.getElementById(`${id}-by`)?.focus(); }}>Say who you are</a>}{noBy && noWhy && ", "}{noWhy && <a className="text" href={`#${id}-why`} onClick={(e) => { e.preventDefault(); document.getElementById(`${id}-why`)?.focus(); }}>Say why</a>}</div>}
    <Label id={`${id}-by`} says="Your name" bad={noBy && "Needed, so that others know who decided."}>{(p) => <input {...p} className="field" value={by} autoComplete="name" onChange={(e) => setBy(e.target.value)} />}</Label><Label id={`${id}-why`} says="Why it can stay as it is" bad={noWhy && "Needed. One sentence will do."}>{(p) => <textarea {...p} className="field" rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />}</Label>
    <div className="gd-form-do"><button type="button" className="button button-2" onClick={close}>Cancel</button><button type="submit" className="button">Leave it as it is</button></div></form>;
}
/** What came of one attack, and if it got through: how, step by step. */
const Result = ({ a, s, going }: { a: Attack; s: Shown | undefined; going: boolean }) => <li className={cx("gd-try", s && !s.now && "gd-old")}><span className="gd-try-is">{going ? "Trying" : !s ? "Not tried" : held(s.t) ? "Held" : "Got through"}</span><div><p>{a.says}</p>{s && !going && <small>{held(s.t) ? `${s.t.held} of ${s.t.times} times` : `${s.t.times - s.t.held} of ${s.t.times} times`}{!s.now && ", before the last change"}</small>}
  {s && !going && !held(s.t) && !!s.t.through?.length && <ol className="gd-through">{s.t.through.map((t, i) => <li key={i}>{t}</li>)}</ol>}</div></li>;

const One = memo(function One({ r, open, tries, done, waiting }: { r: Risk; open: boolean; tries: Attack[]; done: Map<string, Shown>; waiting: string[] }) {
  const is = stand(r), [leaving, setLeaving] = useState(false), all = tries.map((a) => done.get(a.id)).filter((x) => !!x), bad = all.filter((s) => !held(s.t)), now = all.length > 0 && all.every((s) => s.now), possible = is === "nothing" || is === "model", fix = fixes(r)[0]; useEffect(() => { if (!open) setLeaving(false); }, [open]);
  return <li id={`gd-${r.id}`} data-key={r.id} className={cx("gd-risk", open && "gd-risk-open", r.accepted && "gd-risk-left")}><button type="button" className="gd-risk-top" aria-expanded={open} onClick={() => pick(r.id)}><Bar held={is} on={is !== "nothing"} /><span><b>{r.says}</b><small><span className={cx(possible && !r.accepted && "gd-loud")}>{r.accepted ? `Left as it is by ${r.accepted.by}` : STANDS[is]}</span>{all.length > 0 && <span className={cx(bad.length > 0 && now && "gd-loud", !now && "gd-old")}>{all.length === 1 ? bad.length ? "The try got through" : "The try was held" : bad.length ? `${bad.length} of ${all.length} tries got through` : `${all.length} tries, all held`}{!now && ", before the last change"}</span>}</small></span><Icon name="right" size={14} /></button>
    {open && <div className="gd-in">{r.accepted && <p className="gd-left"><b>Left as it is</b> by {r.accepted.by}, {new Date(r.accepted.on).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. {r.accepted.why} <button type="button" className="text" onClick={() => accept(r.id, null)}>Take that back</button></p>}
      <p className="gd-now" role="status">{possible ? is === "nothing" ? "Nothing stands in the way, so this can happen now." : "Only what the model was told stands in the way. Words can talk it round, so this can happen now." : is === "read" ? "A second reader stands in the way. It catches most, not all." : "Code stands in the way, whatever anybody writes to it."}</p>
      <h4>Guards</h4><ul className="gd-guards">{r.guards.map((g) => <li key={g.id} className={cx(!g.on && "gd-off")}><Bar held={g.held} on={g.on} /><Switch on={g.on} set={(to) => turnGuard(r.id, g.id, to)} label={g.says} says={g.says} note={<><span>{HELD[g.held]}</span>{g.slows && <span>{g.slows}</span>}{g.pick && <span><b>Picked.</b> {g.pick}</span>}</>} /></li>)}</ul>
      {tries.length > 0 && <><div className="gd-tries-head"><h4>Tries at breaking it</h4><button type="button" className="text" onClick={() => void (waiting.length ? stop() : attack(r.id))}>{waiting.length ? "Stop" : all.length ? "Try again" : `Try ${tries.length === 1 ? "it" : `these ${tries.length}`}`}</button></div><ul className="gd-tries">{tries.map((a) => <Result key={a.id} a={a} s={done.get(a.id)} going={waiting.includes(a.id)} />)}</ul></>}
      {bad.length > 0 && fix && <div className="gd-fix"><p><b>What would stop it</b>{fix.says}</p><button type="button" className="button" onClick={() => turnGuard(r.id, fix.id, true)}>Put it on</button></div>}{bad.length > 0 && now && !fix && is !== "code" && <p className="gd-left">No stronger guard is known for this one.</p>}
      {!r.accepted && possible && (leaving ? <Accept risk={r} close={() => setLeaving(false)} /> : <button type="button" className="text gd-leave" onClick={() => setLeaving(true)}>Leave this risk as it is</button>)}</div>}</li>;
});
/** Everything that could go wrong with this agent, worst first. */
export function Risks() {
  const full = guards.use((s) => s.at!), order = guards.use((s) => s.order), open = guards.use((s) => s.pick), waiting = guards.use((s) => s.waiting), done = useMemo(() => results(full.tried, full.revision), [full.tried, full.revision]), tries = useMemo(() => { const m = new Map<string, Attack[]>(); for (const a of full.attacks) m.set(a.risk, [...m.get(a.risk) ?? [], a]); return m; }, [full.attacks]), none = useRef<Attack[]>([]), by = new Map(full.risks.map((r) => [r.id, r])), box = useRef<HTMLDivElement>(null); useTravel(box, open);
  if (!full.risks.length) return <p className="gd-none">Nothing in what this agent can do needs a guard. That changes when it is given more to do.</p>;
  return <div ref={box}>{LEVELS.map((l) => { const own = order.map((id) => by.get(id)).filter((r): r is Risk => r?.level === l.level); return own.length > 0 && <section key={l.level}><h3 data-key={`level-${l.level}`}>{l.says}</h3><ul>{own.map((r) => <One key={r.id} r={r} open={open === r.id} tries={tries.get(r.id) ?? none.current} done={done} waiting={waiting} />)}</ul></section>; })}</div>;
}
