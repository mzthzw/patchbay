import { useEffect } from "react";
import { data, platform } from "../data/state.ts";
import { guideAt, where } from "../lib/route.ts";
import { ago } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { HOW } from "./Connections.tsx";
import { Slow } from "./Pages.tsx";
import { joined, loadJoined } from "./state.ts";

/** One platform: whether it is signed in, as whom, and which agents are tried on it. */
export default function Connection() {
  const id = where.use((s) => s.route.part.platform ?? ""), all = joined.use((s) => s.all), bad = joined.use((s) => s.bad), agents = data.use((s) => s.agents), ready = data.use((s) => !!s.platforms); useEffect(() => { void loadJoined(); }, []);
  const known = platform(id), mine = all?.filter((c) => c.platform === id) ?? [], name = known?.name; if (!name && !ready || !all && !bad) return <><h1 className="sr">Connection</h1><Slow /></>;
  if (!name) return <><h1>No platform called “{id}”</h1><p className="lead">It may have another name in the library.</p><Link className="button" to="/connections">All connections</Link></>;
  return <><div className="place-top"><div className="named named-big"><span data-share={id}><Mark logo={known?.logo} name={name} size={40} beside /></span><div><h1>{name}</h1><p className="place-says">{known?.does}</p></div></div><Link className="button button-2" to="/connections">All connections</Link></div>
    {bad && !all ? <Failed says={bad} again={() => void loadJoined()} /> : !mine.length ? <p className="lead">Not signed in to.</p> : mine.map((c) => <dl key={c.whose} className="facts"><div><dt>State</dt><dd>{HOW[c.state]}{c.says && <small>{c.says}</small>}</dd></div>{c.account && <div><dt>Account</dt><dd>{c.account}{c.to && <small>{c.to === "sandbox" ? "A sandbox" : "The live account"}</small>}</dd></div>}<div><dt>Signed in as</dt><dd>{c.as ?? "An account of its own"}</dd></div>{c.checked && <div><dt>Checked</dt><dd>{ago(c.checked)}</dd></div>}<div><dt>Tried by</dt><dd>{c.agents.length ? c.agents.map((a) => <Link key={a} className="text" to={guideAt(a)}>{agents?.find((x) => x.name === a)?.title ?? a}</Link>) : "No agent yet"}</dd></div></dl>)}</>;
}
