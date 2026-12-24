// The company as it is wired now, and beside it what needs a person.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from "react";
import type { Effect } from "../../../src/catalogue/types.ts";
import type { Home as Now, JobRow } from "../../../src/server/api.ts";
import { create, live, notice } from "../data/state.ts";
import { useSmall } from "../data/ui.ts";
import { ago, cx, does, EFFECTS, many } from "../lib/words.ts";
import type { IconName } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { from } from "./api.ts";
import { Bay, type End, type Hand, type Middle, type Wired } from "./bay/Bay.tsx";
import { Needs } from "./Needs.tsx";
import { Slow } from "./Pages.tsx";
import { firm, home, loadHome, minute } from "./state.ts";

const says = (e: Partial<Record<Effect, number>>) => EFFECTS.filter((x) => e[x.id]).map((x) => `${does(x.id)} ${e[x.id]}`).slice(0, 3).join(", ");
/** Places people meet an agent that belong to no company. */
const OWN: Record<string, IconName> = { web: "page", email: "mail", widget: "widget", sms: "text", voice: "call", api: "code", mcp: "code" };
const KIND = { connected: "on", waiting: "practice", practice: "practice", broken: "loose" } as const;
export default function Home({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const at = home.use((s) => s.at), bad = home.use((s) => s.bad); useEffect(() => { void loadHome(); }, []);
  if (!at) return <div className="home-wait">{bad ? <><h1>Not loaded</h1><Failed says={bad} again={() => void loadHome()} /></> : <><h1 className="sr">Home</h1><Slow /></>}</div>;
  return at.agents.length ? <Wiring at={at} scroller={scroller} /> : <First />;
}

function Wiring({ at, scroller }: { at: Now; scroller: RefObject<HTMLDivElement | null> }) {
  const small = useSmall(), head = useRef<HTMLDivElement>(null), [room, setRoom] = useState(0), hand = useRef<Hand | null>(null);
  useLayoutEffect(() => { const box = scroller.current!; const look = () => setRoom(small ? 0 : Math.max(320, box.clientHeight - (head.current?.offsetHeight ?? 0) - 34)); look(); const seen = new ResizeObserver(look); seen.observe(box); if (head.current) seen.observe(head.current); return () => seen.disconnect(); }, [small, scroller]);
  const platforms = useMemo<End[]>(() => at.platforms.map((p) => ({ id: p.id, name: p.name, logo: p.logo, to: `/connections/${p.id}`, state: KIND[p.state], ...(p.state === "broken" ? { note: "signed out" } : p.state === "waiting" ? { note: "waiting" } : p.state === "practice" ? { note: "practice" } : {}) })), [at.platforms]);
  const fronts = useMemo<End[]>(() => at.fronts.map((f) => ({ id: `front:${f.id}`, name: f.name, logo: f.logo, to: `/agents?front=${f.id}`, ...(OWN[f.id] ? { icon: OWN[f.id]! } : {}) })), [at.fronts]);
  // Only what the picture is made of. What an agent is doing comes to its own line by itself.
  const key = at.agents.map((a) => `${a.name}|${a.title}`).join("\n"), agents = useMemo<Middle[]>(() => at.agents.map((a) => ({ id: a.name, title: a.title, to: `/a/${a.name}` })), [key]);
  const asks = useMemo(() => new Set(at.needs.flatMap((n) => n.kind === "yes" || n.kind === "question" || n.kind === "handed" ? n.agents : [])), [at.needs]), Doing = useMemo(() => ({ id }: { id: string }) => <DoingNow id={id} asks={asks.has(id)} />, [asks]);
  const wires = useMemo<Wired[]>(() => at.wires.map((w) => ({ agent: w.agent, end: w.front ? `front:${w.front}` : w.platform!, says: w.front ? "answers" : says(w.effects) })), [at.wires]);
  const take = useCallback((h: Hand) => { hand.current = h; }, []);
  // Work goes along the cables as it is done.
  useEffect(() => live((e) => {
    const h = hand.current; if (!h) return;
    if (e.type === "ran" && e.step?.kind === "call" && e.step.platform) h.run(`${e.run.id}/${e.step.id}`, e.run.agent, e.step.platform, e.step.state === "running" ? "out" : e.step.state === "asking" ? "ask" : "back");
    else if (e.type === "ran" && !e.step && e.run.start.front) h.run(e.run.id, e.run.agent, `front:${e.run.start.front}`, e.run.state === "running" ? "back" : "out");
    else if (e.type === "call" && e.agent) h.run(e.id, e.agent, e.platform, e.state === "running" ? "out" : e.state === "asking" ? "ask" : "back");
  }), []);
  const kinds = new Set(platforms.map((p) => p.state)), { week } = at, name = firm.use((s) => s.title) || "Home";
  const top = <div ref={head} className="home-head"><div><h1>{name}</h1><p className="home-week"><Link to="/runs">{many(week.runs, "run")}</Link> in seven days{week.failed > 0 && <>, <Link to="/runs?state=failed">{week.failed} failed</Link></>}{week.missed > 0 && <>, {week.missed} did not start</>}. {many(week.writes, "change")} made.</p></div>
        {kinds.size > 1 && <ul className="home-key" aria-label="Cables">{([["on", "Signed in"], ["practice", "Practice"], ["loose", "Signed out"]] as const).map(([k, s]) => kinds.has(k) && <li key={k}><Key kind={k} />{s}</li>)}</ul>}</div>;
  // What needs somebody stands in the column of the frame (Side.tsx). On a phone it comes here, before the picture of it all.
  return <div className={cx("home", small && "home-small")}>{small && <>{top}<section className="home-needs" aria-labelledby="needs-you"><h2 id="needs-you">Needs you{at.needs.length > 0 && <span>{at.needs.length}</span>}</h2><Needs needs={at.needs} scroller={scroller} /></section></>}
    <section className="home-bay" aria-label="How it is wired">{!small && top}<Bay platforms={platforms} agents={agents} fronts={fronts} wires={wires} room={room} hand={take} Doing={Doing} /></section>
  </div>;
}
const Key = ({ kind }: { kind: "on" | "practice" | "loose" }) => <svg width="26" height="10" viewBox="0 0 26 10" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>{kind === "loose" ? <><path d="M9 7c5 0 7-3 16-3" /><path d="m4 9 4-2" strokeWidth="4.500" /></> : <path d="M2 4c8 3.500 14 3.500 22 0" strokeDasharray={kind === "practice" ? ".1 4.400" : undefined} />}</svg>;
/** Beside an agent's name: what it is doing, or did last. */
function DoingNow({ id, asks }: { id: string; asks: boolean }) {
  const d = home.use((s) => s.now[id]); minute.use((s) => s.n); return <><span className="bay-note">{d ? d.busy ? d.says : <>{d.says}<span className="bay-when">, {ago(d.at)}</span></> : "Has not run yet"}</span>{(d?.busy || asks) && <i className={d?.busy ? "bay-busy" : "bay-asks"} aria-hidden />}{asks && <span className="sr">, waits for you</span>}</>;
}

/** Nobody has made an agent here yet. */
function First() {
  const [job, setJob] = useState(""), [bad, setBad] = useState(""), [busy, wait] = useState(false), [jobs, setJobs] = useState<JobRow[]>([]), field = useRef<HTMLTextAreaElement>(null); useEffect(() => { from.jobs(6).then(setJobs, () => {}); }, []);
  const go = async (e: FormEvent) => { e.preventDefault(); if (!job.trim()) { setBad("Say what it should do first."); field.current?.focus(); return; } wait(true); try { await create(job.trim()); } catch (x) { notice(`Not started. ${x instanceof Error ? x.message : x}`, { bad: true }); wait(false); } };
  return <div className="first"><form onSubmit={(e) => void go(e)} noValidate><h1><label htmlFor="first-job">What should the first agent do?</label></h1><textarea ref={field} id="first-job" className="field" rows={5} value={job} aria-invalid={!!bad || undefined} aria-describedby={bad ? "first-bad" : undefined} onChange={(e) => { setJob(e.target.value); setBad(""); }} placeholder="Every morning, find customers who are late paying, check what we agreed with them, and write each one a reminder for me to say yes to." />{bad && <p id="first-bad" className="bad" role="alert">{bad}</p>}<div className="first-do"><button className="button" aria-disabled={busy || undefined}>Lay out a plan</button><Link className="text" to="/new">Start from files or something you have</Link></div></form>
    <div className="first-more"><section><h2>Before that, if you like</h2><p>Set the company, how models are reached, and the platforms you use, once for every agent.</p><Link className="button button-2" to="/begin">Set up this company</Link></section>
      {jobs.length > 0 && <section><h2>What others have asked for</h2><ul className="first-jobs">{jobs.map((j) => <li key={j.id}><button type="button" onClick={() => { setJob(j.ask); field.current?.focus(); }}>{j.ask}</button></li>)}</ul></section>}</div></div>;
}
