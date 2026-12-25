import { useEffect, useMemo, useState } from "react";
import "./guards.css";
import { data } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { to } from "../lib/route.ts";
import { many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Waiting } from "../ui/Table.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { held, results, stand } from "./held.ts";
import { Risks } from "./Risks.tsx";
import { attack, guards, hear, open, stop } from "./state.ts";
import { Way } from "./Way.tsx";

/** How things stand, in one sentence of numbers. */
function Sum() {
  const full = guards.use((s) => s.at!), waiting = guards.use((s) => s.waiting.length), of = guards.use((s) => s.of), n = useMemo(() => { const c = { code: 0, read: 0, open: 0, left: 0 }; for (const r of full.risks) { const s = stand(r); if (r.accepted) c.left++; else if (s === "code" || s === "read") c[s]++; else c.open++; } return c; }, [full.risks]), done = useMemo(() => [...results(full.tried, full.revision).values()], [full.tried, full.revision]), now = done.filter((d) => d.now), bad = now.filter((d) => !held(d.t)).length;
  const parts = [n.open && `${n.open} can happen now`, n.code && `code holds ${n.code}`, n.read && `a second reader holds ${n.read}`, n.left && `${n.left} left as ${n.left === 1 ? "it is" : "they are"}`].filter(Boolean).join(", ");
  return <header className="gd-top"><div><h1>Guardrails</h1><p>{full.risks.length ? <><b>{many(full.risks.length, "thing")} could go wrong.</b> {parts.replace(/^./, (c) => c.toUpperCase())}.</> : "Nothing to guard yet."}</p></div>{full.attacks.length > 0 && <div className="gd-top-do"><p role="status" className={waiting ? "gd-counting" : undefined}>{waiting ? `Trying ${of - waiting + 1} of ${of}` : now.length && now.length < full.attacks.length ? `${now.length} of ${many(full.attacks.length, "try", "tries")} made, ${bad ? `${bad} got through` : "all held"}` : now.length ? bad ? `${bad} of ${many(now.length, "try", "tries")} got through` : `${many(now.length, "try", "tries")}, all held` : done.length ? "Changed since it was last tried" : `${many(full.attacks.length, "try", "tries")}, on practice platforms`}</p><button type="button" className={waiting ? "button button-2" : "button"} onClick={() => void (waiting ? stop() : attack())}>{waiting ? "Stop" : "Try to break it"}</button></div>}</header>;
}
/** What could go wrong with this agent, what stands in the way, and what happens when somebody tries. */
export default function Guards() {
  const name = data.use((s) => s.name), agent = data.use((s) => !!s.agent), missing = data.use((s) => s.agentBad), ready = guards.use((s) => s.name === name && !!s.at), bad = guards.use((s) => s.bad), old = guards.use((s) => s.old), wide = ui.use((s) => s.wide), [tab, setTab] = useState<"risks" | "way">("risks"), n = guards.use((s) => s.at?.risks.length ?? 0); useEffect(() => { if (name) void open(name); }, [name]); useEffect(hear, []);
  // The agent is there and its guardrails are not: asking again would never help.
  if (old && !ready && agent && !missing) return <div className="gd-alone"><h1>Guardrails</h1><p className="lead" role="alert">The server on this machine is older than this page and cannot show guardrails yet. Nothing is wrong with the agent.</p><p className="gd-old">Bring Patchbay on this machine up to date and start it again.</p><Link className="button" to={to("job", { agent: name })}>Open the agent</Link></div>;
  if (missing || (bad && !ready)) return <div className="gd-alone"><h1>Guardrails</h1><Failed says={missing?.says ?? bad} again={() => void open(name, true)} /></div>; if (!ready || !agent) return <div className="gd-alone"><h1>Guardrails</h1><Waiting n={7} tall={52} /></div>;
  const way = <div className="gd-way" tabIndex={-1}><Way /></div>, risks = <div className="gd-risks" tabIndex={-1}><Risks /></div>; return <div className="gd"><Sum />{wide >= 1000 ? <div className="gd-two">{way}{risks}</div> : <div className="gd-one"><Tabs label="Guardrails" value={tab} onChange={setTab} tabs={[{ id: "risks", says: "What could go wrong", n }, { id: "way", says: "The way through" }]} />{tab === "risks" ? risks : way}</div>}</div>;
}
