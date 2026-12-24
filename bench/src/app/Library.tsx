import { useEffect, useState } from "react";
import type { JobRow } from "../../../src/server/api.ts";
import { many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { from } from "./api.ts";
import { loadShelf, shelf } from "./state.ts";

/** Jobs to start from, in the words of people who had the need. */
export default function Library() {
  const at = shelf.use((s) => s.at), [q, setQ] = useState(""), [jobs, set] = useState<JobRow[] | null>(null), [bad, setBad] = useState(""), [n, again] = useState(0); useEffect(() => { void loadShelf(); }, []);
  useEffect(() => { let on = true; const t = setTimeout(() => from.jobs(60, q).then((j) => { if (on) { set(j); setBad(""); } }, (e: Error) => on && setBad(e.message)), jobs ? 140 : 0); return () => { on = false; clearTimeout(t); }; }, [q, n]);
  return <><div className="place-top"><div><h1>Library</h1><p className="place-says">{at ? `${many(at.platforms, "platform")} and ${many(at.jobs, "job")} people have asked for. Choose one to start from.` : "Jobs people have asked for. Choose one to start from."}</p></div></div>
    <Search value={q} onChange={setQ} label="Find a job" />{bad ? <Failed says={bad} again={() => again(n + 1)} /> : jobs && !jobs.length ? <p className="lead">Nothing has those words. Fewer or other words may find it.</p> : <ul className="shelf-jobs">{jobs?.map((j) => <li key={j.id}><Link to={`/new?job=${encodeURIComponent(j.id)}`}><span>{j.ask}</span><small>{j.who}</small></Link></li>)}</ul>}</>;
}
