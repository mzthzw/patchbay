// One agent, all of it: the whole way through it, what is still open, where it has been written out to, and what it was
// before. What is set is set in its steps; here is only what concerns the agent as a whole.
import { useEffect, useRef, useState } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { upper } from "../../../src/path/words.ts";
import type { Problem, StepId } from "../../../src/server/api.ts";
import { Left } from "../data/save.ts";
import { data, loadAgents, nameOf, notice, platform, refresh } from "../data/state.ts";
import { usePath } from "../path/data.ts";
import { PathView } from "../path/PathView.tsx";
import { bring } from "../reading/bring.ts";
import { at, go, guideAt, STEPS, where } from "../lib/route.ts";
import { ago, many } from "../lib/words.ts";
import { Dialog } from "../ui/Float.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Failed } from "../ui/Parts.tsx";
import { OUT, STEP, tests } from "./Agents.tsx";
import { stepIn } from "./flow/shape.ts";
import { from, type Version, type VersionFull } from "./api.ts";
import { Slow } from "./Pages.tsx";
import { minute } from "./state.ts";
import { told } from "./told.ts";

/** The page of a step, or the guide's question for it while the step has no page. */
const stepAt = (agent: string, id: StepId) => { const page = STEPS.find((s) => s.id === (id === "write" ? "outputs" : id)); return page ? at(agent, page.id) : guideAt(agent, id); };

export default function One() {
  const name = where.use((s) => s.route.agent), full = data.use((s) => s.name === name ? s.agent : null), row = data.use((s) => s.agents?.find((a) => a.name === name)), { path } = usePath(), [drop, setDrop] = useState(false); minute.use((s) => s.n);
  if (!full) return <><h1>{row?.title ?? "Agent"}</h1><Slow /></>;
  const { blueprint: b, problems, state } = full, open = problems.filter((p) => p.level === "stop"), notes = problems.filter((p) => p.level === "note");
  const remove = () => { setDrop(false); void from.remove(name).then(() => { notice(`${b.title} was removed`); void loadAgents(); go("/agents"); }, (e: Error) => notice(`Not removed. ${e.message}`, { bad: true })); };
  return <><div className="place-top"><div className="one-top"><h1>{b.title}</h1><p className="place-says">{b.job}</p></div>
      <div className="one-do"><Link className="button" to={open.length ? guideAt(name) : stepAt(name, "write")}>{open.length ? "Carry on" : "Write it out"}</Link><Menu label="More for this agent" className="button button-2" items={[{ says: "Make a copy", act: () => { if (row) { bring.set({ copy: row, bad: "" }); go("/new"); } }, off: row ? undefined : "Its details are still on their way" }, "line", { says: "Remove", act: () => setDrop(true) }]}>More</Menu></div></div>
    <section className="one-path" aria-label="The whole way through it">{!path || path.stations.length ? <PathView fit path={path ?? null} /> : <p className="one-none">The way through it is drawn here once it has something to do. <Link className="text" to={guideAt(name)}>Go to the guide</Link></p>}</section>
    <div className="one-two">
      <section aria-labelledby="one-open"><h2 id="one-open">{open.length ? "Still open" : "Nothing is open"}</h2>{open.length || notes.length ? <Open name={name} b={b} open={open} notes={notes} /> : <p className="place-says">Every part of it is there.</p>}</section>
      <Versions name={name} revision={full.revision} />
    </div>
    <dl className="facts one-facts">
      <div><dt>Written out to</dt><dd>{state.written?.length ? state.written.map((w) => <span key={w.to + w.path}><Link className="text" to={at(name, "outputs", { to: w.to })}>{OUT[w.to] ?? w.to}</Link><small>{ago(w.at)}{w.changed && <>, <b>changed since</b></>}</small></span>) : <>Not yet<small><Link className="text" to={at(name, "outputs")}>See where it can go</Link></small></>}</dd></div>
      <div><dt>Tests</dt><dd>{row ? tests({ ...row, state }) : ""}<small>{many(b.tests.length, "test")} in all</small></dd></div>
      <div><dt>Works with</dt><dd>{b.platforms.length ? b.platforms.map((p) => <span key={p.alias ?? p.id} className="named"><Mark logo={platform(p.id)?.logo} name={nameOf(p.id)} size={18} beside /><Link className="text" to={`/library/${encodeURIComponent(p.id)}`}>{nameOf(p.id)}</Link></span>) : "Nothing yet"}</dd></div>
      <Limits b={b} />
    </dl>
    <Dialog open={drop} close={() => setDrop(false)} title={`Remove ${b.title}?`} note="It goes from the list. Its folder is moved to agents/.removed on this machine. What was written out stays where it is." foot={<><button type="button" className="button button-2" onClick={() => setDrop(false)}>Cancel</button><button type="button" className="button" onClick={remove}>Remove</button></>}>{null}</Dialog></>;
}

/** What stops it from being finished, by step, each leading to where it is put right. */
function Open({ name, b, open, notes }: { name: string; b: Blueprint; open: Problem[]; notes: Problem[] }) {
  const by = [...new Set(open.map((p) => p.step))];
  const says = (p: Problem) => { const [part, flow] = p.at.split("."), f = p.step === "flow" && part === "flows" && b.flows?.find((x) => x.id === flow); return f ? <Link className="text" to={at(name, "flow", ((step) => ({ flow, step, about: step ? undefined : "1" }))(stepIn(f.steps, p.at)))}>{upper(p.says)}</Link> : upper(p.says); };
  return <ul className="one-open">{by.map((id) => <li key={id}><Link className="text" to={stepAt(name, id)}>{STEP[id]}</Link><ul>{open.filter((p) => p.step === id).map((p) => <li key={p.at + p.says}>{says(p)}</li>)}</ul></li>)}
    {notes.length > 0 && <li><b>Worth a look</b><ul>{notes.map((p) => <li key={p.at + p.says}>{says(p)}</li>)}</ul></li>}</ul>;
}

function Limits({ b }: { b: NonNullable<ReturnType<typeof data.get>["agent"]>["blueprint"] }) {
  const all = b.guards?.limits ?? [], spend = b.rules.spend, always = Object.entries(b.rules.ask).filter(([, v]) => v === "always").length;
  return <div><dt>Limits</dt><dd>{all.map((l) => <span key={l.per}>{[l.calls && many(l.calls, "call"), l.writes && many(l.writes, "change")].filter(Boolean).join(" and ")} in one {l.per}</span>)}{spend && <span>{spend.perDay.toLocaleString("en-GB", { style: "currency", currency: spend.currency })} a day</span>}{!all.length && !spend && "The usual ones"}{always > 0 && <small>Asks before {many(always, "kind")} of change</small>}</dd></div>;
}

const stamp = (at: string | Date) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
/** The server writes the time a version was made in universal time; here it is the reader's own. */
const whySays = (why: string) => why.replace(/(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/, (_, day: string, time: string) => stamp(`${day}T${time}Z`));
const called = (id: string) => { const p = data.get().parts; return platform(id)?.name ?? [...(p?.fronts ?? []), ...(p?.hosts ?? []), ...(p?.models ?? [])].find((x) => x.id === id)?.name; };
const BY: Record<Version["by"], string> = { page: "On the page", terminal: "In the terminal", file: "In the file", guide: "In the guide", "coding agent": "By the coding agent", chat: "In the chat" }, FEW = 5;
/** What it was before, newest first. Any of them can be looked at and gone back to. */
function Versions({ name, revision }: { name: string; revision: string }) {
  data.use((s) => s.parts); const [got, set] = useState<Version[] | null>(null), [bad, setBad] = useState(""), [n, again] = useState(0), [all, setAll] = useState(false), [open, setOpen] = useState<Version | null>(null);
  useEffect(() => { let on = true; from.versions(name).then((v) => { if (on) { set(v); setBad(""); } }, (e: Error) => on && setBad(e.message)); return () => { on = false; }; }, [name, revision, n]);
  return <section aria-labelledby="one-was"><h2 id="one-was">Versions</h2>
    {!got ? bad ? <Failed says={bad} again={() => again(n + 1)} /> : <Slow /> : <ol className="one-was">{(all ? got : got.slice(0, FEW)).map((v, i) => { const says = told(v.says, called); return <li key={v.revision}><div><p>{says.slice(0, 3).join(". ")}{says.length > 3 && ` and ${many(says.length - 3, "other thing")}`}</p><small>{BY[v.by]}, {ago(v.at)}{v.why && `. ${whySays(v.why)}`}{v.problems > 0 && `. ${v.problems} to finish`}{v.written?.length ? `. Written out to ${v.written.join(", ")}` : ""}</small></div>{i === 0 ? <span className="one-now">As it is now</span> : <button type="button" className="text" onClick={() => setOpen(v)} aria-label={`Go back to the version of ${ago(v.at)}`}>Go back</button>}</li>; })}</ol>}
    {got && got.length > FEW && <button type="button" className="text one-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fewer" : `All ${got.length} versions`}</button>}
    <Back name={name} v={open} close={() => setOpen(null)} /></section>;
}
/** What going back would change, before it is done. */
function Back({ name, v, close }: { name: string; v: Version | null; close: () => void }) {
  const [got, set] = useState<VersionFull | null>(null), [bad, setBad] = useState(""), [busy, setBusy] = useState(false), last = useRef(v); if (v) last.current = v; const id = v?.revision;
  useEffect(() => { if (!id) return; let on = true; set(null); setBad(""); from.version(name, id).then((x) => on && set(x), (e: Error) => on && setBad(e.message)); return () => { on = false; }; }, [name, id]);
  const back = () => { if (!id || busy) return; setBusy(true); from.back(name, id).then(async () => { close(); await refresh(); void loadAgents(); notice("Gone back. The version before is still in the list"); }, (e: Error) => { if (!(e instanceof Left)) return setBad(e.message); close(); void refresh(); notice("Kept what was there"); }).finally(() => setBusy(false)); };
  return <Dialog open={!!v} close={close} title={`Go back to ${last.current ? stamp(last.current.at) : ""}`} note="Everything after it stays in the list, so this can be turned round too." foot={<><button type="button" className="button button-2" onClick={close}>Cancel</button><button type="button" className="button" aria-busy={busy || undefined} disabled={!got} onClick={back}>Go back</button></>}>
    {bad ? <Failed says={bad} /> : !got ? <Slow says="Comparing" /> : got.back.says.length ? <><h3>What would change</h3><ul className="one-diff">{told(got.back.says, called).map((s, i) => <li key={i}>{s}</li>)}</ul></> : <p>It is the same as now.</p>}</Dialog>;
}
