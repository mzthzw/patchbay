import { useEffect } from "react";
import { data, platform } from "../data/state.ts";
import { useParam, where } from "../lib/route.ts";
import { EFFECTS, many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Calls, OneCall } from "./Calls.tsx";
import { Slow } from "./Pages.tsx";
import { HOW } from "./SignIn.tsx";
import { joined, loadJoined } from "./state.ts";
import { homeOf } from "./way.ts";

/** One platform: what it is for, how much of it an agent can use, and which agents do. */
export default function Platform() {
  const id = where.use((s) => s.route.part.platform ?? ""), [call] = useParam("call"), ready = data.use((s) => !!s.platforms), agents = data.use((s) => s.agents), mine = joined.use((s) => s.all?.find((c) => c.platform === id)); useEffect(() => { void loadJoined(); }, []); const p = platform(id);
  if (!p) return ready ? <><h1>No platform called “{id}”</h1><p className="lead">It may go by another name here.</p><Link className="button" to="/library?show=platforms">All platforms</Link></> : <><h1 className="sr">Platform</h1><Slow /></>;
  if (call) return <OneCall id={id} call={call} name={p.name} />;
  const uses = agents?.filter((a) => a.platforms.includes(id)) ?? [], all = Object.values(p.calls).reduce((a, b) => a + b, 0);
  return <><div className="place-top"><div className="named named-big"><span data-share={id}><Mark logo={p.logo} name={p.name} size={40} beside /></span><div><h1>{p.name}</h1><p className="place-says">{p.does}</p></div></div><Link className="button button-2" to="/library?show=platforms">All platforms</Link></div>
    <dl className="facts"><div><dt>Calls</dt><dd>{p.need ? "Its description has to be fetched first" : many(all, "call")}{EFFECTS.filter((x) => p.calls[x.id]).map((x) => <small key={x.id}>{x.head}: {p.calls[x.id].toLocaleString("en-GB")}</small>)}</dd></div><div><dt>Kind</dt><dd>{p.category}{p.vendor !== p.name && <small>From {p.vendor}</small>}</dd></div><div><dt>Connection</dt><dd>{mine ? HOW[mine.state] : "Not signed in to"}<Link className="text" to={`/connections/${encodeURIComponent(id)}`}>{mine ? "See the connection" : "Sign in"}</Link></dd></div><div><dt>Used by</dt><dd>{uses.length ? uses.map((a) => <Link key={a.name} className="text" to={homeOf(a.name)}>{a.title}</Link>) : "No agent yet"}</dd></div></dl>{p.need ? null : <Calls id={id} name={p.name} />}</>;
}
