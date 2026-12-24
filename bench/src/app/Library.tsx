import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { data } from "../data/state.ts";
import type { JobRow, Jobs as Got } from "../reading/shapes.ts";
import { useParam } from "../lib/route.ts";
import { KINDS, many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { from } from "./api.ts";
import { fits } from "./finder.ts";
import { called } from "./names.ts";
import { Slow } from "./Pages.tsx";
import { loadShelf, shelf } from "./state.ts";

const e = encodeURIComponent, inArea = (id: string) => `/library?area=${e(id)}`;
/** What an agent can be made of and started from. */
export default function Library() {
  const at = shelf.use((s) => s.at), [show, setShow] = useParam("show"), part = show === "platforms" ? "platforms" : "jobs"; useEffect(() => { void loadShelf(); }, []);
  return <><div className="place-top"><div><h1>Library</h1><p className="place-says">Jobs people have asked for, and the platforms an agent can work with.</p></div></div>
    <Tabs label="What the library holds" value={part} onChange={(v) => setShow(v === "jobs" ? undefined : v)} tabs={[{ id: "jobs", says: "Jobs", ...(at ? { n: at.jobs } : {}) }, { id: "platforms", says: "Platforms", ...(at ? { n: at.platforms } : {}) }]}>{part === "jobs" ? <Jobs /> : <Platforms />}</Tabs></>;
}

/** Areas of work first, then the jobs of one. Words typed look through all of them, or through the area that is open. */
function Jobs() {
  const [area] = useParam("area"), [q, setQ] = useState(""), [got, set] = useState<{ of: string; at: Got } | null>(null), [bad, setBad] = useState(""), [n, again] = useState(0), of = `${area}\n${q.trim()}`; useEffect(() => setQ(""), [area]);
  useEffect(() => { let on = true; const t = setTimeout(() => from.jobs(q.trim(), area, area || q.trim() ? 80 : 1).then((at) => { if (on) { set({ of, at }); setBad(""); } }, (e: Error) => on && setBad(e.message)), q ? 140 : 0); return () => { on = false; clearTimeout(t); }; }, [of, n]);
  const open = !!area || !!q.trim(), ready = got && !!got.of.trim() === open;
  return <><div className="shelf-find"><Search value={q} onChange={setQ} label={area ? `Find a job in ${called(area)}` : "Find a job"} /></div>
    {area && <div className="shelf-area"><h2>{called(area)}</h2><Link className="text" to="/library">All areas</Link></div>}
    {bad ? <Failed says={bad} again={() => again(n + 1)} /> : !ready ? <Slow /> : !open ? <ul className="shelf-areas">{got.at.areas.toSorted((a, b) => called(a.id).localeCompare(called(b.id), "en-GB")).map((a) => <li key={a.id}><Link to={inArea(a.id)}><b>{called(a.id)}</b><span>{many(a.n, "job")}</span></Link></li>)}</ul>
      : got.at.jobs.length ? <ul className="shelf-jobs">{got.at.jobs.map((j) => <Job key={j.id} j={j} area={!area} />)}</ul> : <p className="lead">No job has those words. Fewer or other words may find one.</p>}</>;
}
const Job = ({ j, area }: { j: JobRow; area: boolean }) => <li><Link to={`/new?job=${e(j.id)}`}><b>{called(j.id.split("/").at(-1)!)}</b><span>{j.ask}</span><small>{area && `${called(j.area)}. `}{j.who}</small></Link></li>;

function Platforms() {
  const all = data.use((s) => s.platforms), bad = data.use((s) => s.platformsBad), [q, setQ] = useState(""), words = useDeferredValue(q.trim());
  const groups = useMemo(() => { const list = (all ?? []).filter((p) => !words || fits(words, p.name, `${p.vendor} ${p.category}`) > 0).toSorted((a, b) => a.name.localeCompare(b.name, "en-GB")), kinds = [...new Set([...KINDS, ...list.map((p) => p.category)])]; return kinds.map((k) => ({ k, list: list.filter((p) => p.category === k) })).filter((g) => g.list.length); }, [all, words]);
  return <><div className="shelf-find"><Search value={q} onChange={setQ} label="Find a platform" /></div>
    {!all ? bad ? <Failed says={bad} /> : <Slow /> : !groups.length ? <p className="lead">No platform goes by that name here.</p> : groups.map(({ k, list }) => <section key={k} className="shelf-kind" style={{ containIntrinsicSize: `auto ${60 + Math.ceil(list.length / 5) * 44}px` }}><h2>{k}<small>{list.length}</small></h2><ul>{list.map((p) => <li key={p.id}><Link to={`/library/${e(p.id)}`}><Mark logo={p.logo} name={p.name} size={22} beside /><span>{p.name}</span></Link></li>)}</ul></section>)}</>;
}
