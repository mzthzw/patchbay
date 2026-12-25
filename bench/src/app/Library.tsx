import { Fragment, useDeferredValue, useEffect, useMemo, useState } from "react";
import { data } from "../data/state.ts";
import type { JobRow, Jobs as Got } from "../reading/shapes.ts";
import { at as stepAt, go, useParam } from "../lib/route.ts";
import { KINDS, many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { from, type Library as Shelf } from "./api.ts";
import { Examples } from "./Examples.tsx";
import { fits } from "./finder.ts";
import { called } from "./names.ts";
import { Slow } from "./Pages.tsx";
import { examples, loadExamples, loadShelf, shelf } from "./state.ts";
import { Who } from "./Who.tsx";

const e = encodeURIComponent, inArea = (id: string) => `/library?area=${e(id)}`;
const PARTS = ["jobs", "examples", "platforms", "knowledge", "rules", "flows"] as const;
/** What an agent can be made of and started from. */
export default function Library() {
  const at = shelf.use((s) => s.at), whole = examples.use((s) => s.all?.length), [show, setShow] = useParam("show"), part = PARTS.find((p) => p === show) ?? "jobs"; useEffect(() => { void loadShelf(); void loadExamples(); }, []);
  return <><div className="place-top"><div><h1>Library</h1><p className="place-says">Jobs to start an agent from, and what an agent can be made of.</p></div></div>
    <Tabs label="What the library holds" value={part} onChange={(v) => setShow(v === "jobs" ? undefined : v)} tabs={[{ id: "jobs", says: "Jobs", ...(at ? { n: at.jobs } : {}) }, { id: "examples", says: "Examples", ...(whole === undefined ? {} : { n: whole }) }, { id: "platforms", says: "Platforms", ...(at ? { n: at.platforms } : {}) }, { id: "knowledge", says: "Knowledge", ...(at ? { n: at.bases.length } : {}) }, { id: "rules", says: "Rule books", ...(at ? { n: at.books.length } : {}) }, { id: "flows", says: "Flows", ...(at ? { n: at.flows.length } : {}) }]}>{part === "jobs" ? <Jobs /> : part === "examples" ? <Examples /> : part === "platforms" ? <Platforms /> : <Made part={part} />}</Tabs></>;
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

type Base = Shelf["bases"][number]; type Books = Shelf["books"][number]; type Flows = Shelf["flows"][number];
const Uses = ({ of }: { of: string[] }) => { const agents = data.use((s) => s.agents), some = of.length > 3 ? of.slice(0, 2) : of; return of.length ? <span title={of.map((a) => agents?.find((x) => x.name === a)?.title ?? a).join(", ")}>{some.map((a, i) => <Fragment key={a}>{i > 0 && ", "}<Who name={a} /></Fragment>)}{of.length > 3 && ` and ${of.length - 2} more`}</span> : <>No agent yet</>; };
/** A flow nobody has described yet has only its name to say, and that stands beside it already. */
const flowSays = (f: Flows) => f.about.trim().toLowerCase() === f.title.trim().toLowerCase() ? "" : f.about;
const BASES: Column<Base>[] = [{ id: "title", head: "Knowledge base", width: "minmax(180px, 1fr)", cell: (b) => <b>{b.title}</b>, by: (b) => b.title }, { id: "about", head: "What is in it", width: "minmax(240px, 2fr)", cell: (b) => <span title={b.about}>{b.about}</span> }, { id: "holds", head: "Read from", width: "170px", cell: (b) => b.built ? many(b.built.documents, "document") : "Not read yet", by: (b) => b.built?.documents ?? -1 }, { id: "uses", head: "Used by", width: "minmax(140px, 1fr)", cell: (b) => <Uses of={b.agents} />, by: (b) => b.agents.length }];
const BOOKS: Column<Books>[] = [{ id: "title", head: "Rule book", width: "minmax(180px, 1fr)", cell: (b) => <b>{b.title}</b>, by: (b) => b.title }, { id: "about", head: "What it is about", width: "minmax(240px, 2fr)", cell: (b) => <span title={b.about}>{b.about}</span> }, { id: "rules", head: "Rules", width: "80px", end: true, cell: (b) => b.rules, by: (b) => b.rules }, { id: "uses", head: "Used by", width: "minmax(140px, 1fr)", cell: (b) => <Uses of={b.agents} />, by: (b) => b.agents.length }];
const FLOWS: Column<Flows>[] = [{ id: "title", head: "Flow", width: "minmax(180px, 1fr)", cell: (f) => <b>{f.title}</b>, by: (f) => f.title }, { id: "about", head: "What it does", width: "minmax(240px, 2fr)", cell: (f) => <span title={flowSays(f)}>{flowSays(f)}</span> }, { id: "steps", head: "Steps", width: "80px", end: true, cell: (f) => f.steps, by: (f) => f.steps }, { id: "agent", head: "In", width: "minmax(140px, 1fr)", cell: (f) => <Uses of={[f.agent]} />, by: (f) => f.agent }];
/** What the company has made for its agents. Each can be used by several of them. */
function Made({ part }: { part: "knowledge" | "rules" | "flows" }) {
  const at = shelf.use((s) => s.at), busy = !at, none = { knowledge: "What an agent looks things up in: policies, manuals, agreed answers. One is made in an agent's Knowledge step.", rules: "What an agent is held to, clause by clause. One is made from a policy, or in an agent's Rules step.", flows: "Work that goes on over days, in a fixed order. One is made in an agent's Flow step." }[part], agents = data.use((s) => s.agents?.length), empty = <><b>None yet.</b> {none}{agents === 0 && <> There is no agent yet. <Link className="text" to="/new">Make one</Link></>}</>;
  return <div className="shelf-made">{part === "knowledge" ? <Table label="Knowledge bases" rows={at?.bases ?? []} busy={busy} columns={BASES} id={(b) => b.name} open={(b) => go(`/library/knowledge/${e(b.name)}`)} opens={(b) => `Open ${b.title}`} phone={(b) => <><b>{b.title}</b><small>{b.about}</small></>} empty={empty} />
    : part === "rules" ? <Table label="Rule books" rows={at?.books ?? []} busy={busy} columns={BOOKS} id={(b) => b.name} open={(b) => go(`/library/rules/${e(b.name)}`)} opens={(b) => `Open ${b.title}`} phone={(b) => <><b>{b.title}</b><small>{many(b.rules, "rule")}</small></>} empty={empty} />
    : <Table label="Flows" rows={at?.flows ?? []} busy={busy} columns={FLOWS} id={(f) => `${f.agent} ${f.id}`} open={(f) => go(stepAt(f.agent, "flow", { flow: f.id }))} opens={(f) => `Open ${f.title}`} phone={(f) => <><b>{f.title}</b><small>{flowSays(f) || many(f.steps, "step")}</small></>} empty={empty} />}</div>;
}
