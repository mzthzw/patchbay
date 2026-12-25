// What stands where a list would, while there is nothing in it: the ways to put the first thing there.
import { useEffect, useMemo, useState } from "react";
import { data } from "../data/state.ts";
import type { JobRow } from "../reading/shapes.ts";
import { many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { from } from "./api.ts";
import { fitting, FIRST_JOBS, firstPlatforms } from "./begun.ts";
import { called } from "./names.ts";
import { house, loadHouse } from "./state.ts";

const e = encodeURIComponent;
/** What the company said it works with. Null until it is known. */
const useOwn = (): string[] | null => { const at = house.use((s) => s.at), bad = house.use((s) => s.bad); useEffect(() => { if (!house.get().at) void loadHouse(); }, []); return useMemo(() => at ? at.house.set["company.platforms"] as string[] | undefined ?? [] : bad ? [] : null, [at, bad]); };
export const Job = ({ j, area }: { j: JobRow; area: boolean }) => <li><Link to={`/new?job=${e(j.id)}`}><b>{called(j.id.split("/").at(-1)!)}</b><span>{j.ask}</span><small>{area && `${called(j.area)}. `}{j.who}</small></Link></li>;

/** Six jobs: on the company's own platforms where it has named some, then ones many firms have. */
export function StartJobs() {
  const own = useOwn(), [jobs, setJobs] = useState<JobRow[]>([]);
  useEffect(() => {
    if (!own) return; let on = true; const none = () => null;
    void Promise.all([Promise.all(own.slice(0, 5).map((p) => from.jobsWith(p).catch(none))), Promise.all(FIRST_JOBS.map((id) => from.job(id).catch(none)))]).then(([near, usual]) => { if (!on) return; const fit = own.length ? fitting(near.flatMap((x) => x?.jobs ?? []), own, 6) : []; setJobs([...fit, ...usual.filter((j) => !!j && !fit.some((f) => f.id === j.id)) as JobRow[]].slice(0, 6)); });
    return () => { on = false; };
  }, [own]);
  return <><p className="lead">No agents yet. {jobs.length ? "Start from one of these jobs, or say your own under New agent." : "Say what the first one should do under New agent."}</p>{jobs.length > 0 && <><ul className="shelf-jobs" aria-label="Jobs to start from">{jobs.map((j) => <Job key={j.id} j={j} area />)}</ul><p className="place-more"><Link className="text" to="/library">All jobs</Link></p></>}</>;
}

/** The company's own platforms first, then the ones most jobs ask for. Pressing one goes to where it is signed in to. */
export function StartPlatforms() {
  const own = useOwn(), all = data.use((s) => s.platforms), some = useMemo(() => own && all ? firstPlatforms(own, all) : [], [own, all]);
  return <><p className="lead">Nothing is signed in to yet. Agents can be made without it, and tried on made-up records. To sign in, press a platform.</p>
    {some.length > 0 && <><ul className="start-marks" aria-label="Platforms to sign in to">{some.map((p) => <li key={p.id}><Link to={`/connections/${e(p.id)}`}><Mark logo={p.logo} name={p.name} size={28} beside /><span>{p.name}</span></Link></li>)}</ul><p className="place-more"><Link className="text" to="/library?show=platforms">All {many(all!.length, "platform")}</Link></p></>}</>;
}
