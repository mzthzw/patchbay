// Where to go and what to do next, and nothing else. The work itself is on the pages this one leads to.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { data, loadAgents, nameOf } from "../data/state.ts";
import { useSmall } from "../data/ui.ts";
import { say } from "../reading/bring.ts";
import { go } from "../lib/route.ts";
import { cx, many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { from } from "./api.ts";
import { begun, left as leftOf } from "./begun.ts";
import { joined, loadHome, shelf } from "./state.ts";
import { unfinished, ways } from "./ways.ts";
import { onWith } from "./way.ts";

export default function Home() {
  const agents = data.use((s) => s.agents), bad = data.use((s) => s.agentsBad), connections = joined.use((s) => s.all), library = shelf.use((s) => s.at); data.use((s) => s.platforms); useEffect(() => { void loadHome(); }, []);
  return <div className="hub"><Ask /><Carry />
    {bad && !agents ? <Failed says={bad} again={() => { void loadAgents(); void loadHome(); }} /> : <nav aria-label="Where to go"><ul className="hub-ways">{ways({ agents, library, connections, nameOf }).map((w) => <li key={w.id} data-way={w.id}><Link to={w.to} className="hub-name"><b><i className="jack" aria-hidden />{w.name}</b><span className={cx("hub-says", w.loud && "hub-loud", w.says && "hub-in")}>{w.says}</span></Link>{w.act && <Link to={w.act.to} className="button hub-act">{w.act.says}</Link>}</li>)}</ul></nav>}
  </div>;
}
/** Goes on to New agent with the words in it. With none it goes there all the same. */
function Ask() {
  const small = useSmall(), [text, set] = useState(""), form = useRef<HTMLFormElement>(null); const on = (e: FormEvent) => { e.preventDefault(); if (text.trim()) say(text.trim()); go("/new"); };
  return <form ref={form} className="hub-ask" onSubmit={on}><h1><label htmlFor="hub-job">What should the agent do?</label></h1><div><textarea id="hub-job" className="field" rows={1} value={text} onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); form.current?.requestSubmit(); } }} placeholder={small ? "Chase late payers" : "Chase customers who are late paying"} /><button className="button">Start</button></div></form>;
}
/** The one left half made. Its line is kept free, so nothing moves when it is known. */
function Carry() {
  const agents = data.use((s) => !!s.agents), one = data.use((s) => s.agents ? unfinished(s.agents)[0] : undefined), first = begun.use(leftOf), name = one?.name, [left, set] = useState<{ name: string; n: number } | null>(null);
  useEffect(() => { if (!name) return; let on = true; from.where(name).then((w) => { if (on) set({ name, n: w.left }); }, () => { if (on) set({ name, n: 0 }); }); return () => { on = false; }; }, [name]);
  // The first questions come before any agent there is to go on with.
  if (agents && !one && first > 0) return <p className="hub-carry"><span>Carry on with <Link to="/begin" className="text">setting up</Link>, {many(first, "question")} left</span></p>;
  return <p className="hub-carry">{one && left?.name === name && <span>Carry on with <Link to={onWith(one.name)} className="text">{one.title}</Link>{left!.n > 0 && `, ${many(left!.n, "question")} left`}</span>}</p>;
}
