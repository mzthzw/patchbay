// The record: what was said, what was changed for it, and what came back, each under a thin rule.
import { memo, useEffect, useState } from "react";
import type { About, EntryOf } from "../../../src/talk/types.ts";
import type { Turn } from "../../../src/talk/view.ts";
import { platform } from "../data/state.ts";
import { clock, cx, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { takeBack } from "./filled.ts";
import { called } from "./who.ts";
import { again, isFresh, pageOf, pass, reword, stop, talk, type Sent } from "./store.ts";
import { Coming } from "./Words.tsx";

const KIND: Record<About["kind"], string> = { part: "", words: "", run: "Test", fault: "Fault", file: "File", platform: "Platform", agent: "Agent" };
export const aboutSays = (a: About) => a.kind === "words" ? `“${(a.words ?? a.says).slice(0, 120)}”` : `${KIND[a.kind] ? `${KIND[a.kind]}: ` : ""}${a.says}`;
const To = ({ a }: { a: About }) => { const to = a.kind === "platform" && a.at ? `/library/${encodeURIComponent(a.at)}` : a.agent && a.at ? pageOf(a.agent, a.at) : undefined; return to ? <Link to={to}>{aboutSays(a)}</Link> : <>{aboutSays(a)}</>; };

/** What the person said. */
function Ask({ text, about, at, side }: { text: string; about?: About[] | undefined; at: number; side?: "page" | "terminal" }) {
  return <div className={cx("tk-ask", side === "terminal" && "tk-from")}><p className="sr">You{side === "terminal" ? ", in the terminal" : ""}</p>{!!about?.length && <ul className="tk-of">{about.map((a, i) => <li key={i}><To a={a} /></li>)}</ul>}{text && <p className="tk-said">{text}</p>}<p className="tk-when">{side === "terminal" && "In the terminal, "}<time dateTime={new Date(at).toISOString()} title={new Date(at).toLocaleString("en-GB")}>{clock(at).slice(0, 5)}</time></p></div>;
}
function Changed({ e, undone, fresh, from }: { e: EntryOf<"changed">; undone: boolean; fresh: boolean; from: number }) {
  return <ul className={cx("tk-rows", undone && "tk-undone")} aria-label={undone ? "Taken back" : "What was changed"}>{e.rows.map((r, i) => {
    const to = pageOf(e.agent, r.at), p = r.platform ? platform(r.platform) : undefined, in_ = <><span className="tk-mark">{r.platform ? <Mark logo={p?.logo} name={p?.name ?? r.platform} size={18} beside /> : <span className="jack" aria-hidden />}</span><span className="tk-what"><b>{r.says}</b><span className={cx("tk-move", (r.was?.length ?? 0) > 48 && "tk-long")}>{r.was !== undefined && r.was !== "there" && <><span className="sr">from </span><s>{r.was}</s><Icon name="right" size={14} /><span className="sr">to </span></>}<span>{r.now}</span></span></span></>;
    return <li key={r.at} className={cx(fresh && "tk-new")} style={fresh ? { animationDelay: `${Math.min(600, (from + i) * 40)}ms` } : undefined}>{to && !undone ? <Link to={to}>{in_}</Link> : <div>{in_}</div>}</li>;
  })}</ul>;
}
/** What is being done this moment, in the place where the answer will be. After a while it says for how long. */
function Now({ says, since }: { says: string; since: number }) {
  const [s, set] = useState(0); useEffect(() => { const t = setInterval(() => set(Math.floor((Date.now() - since) / 1000)), 1000); return () => clearInterval(t); }, [since]);
  return <p className="tk-now"><span key={says.replace(/\d+/g, "")} className="tk-turn">{says || "Taken up"}</span>{s > 5 && <span className="time">{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`}</span>}</p>;
}
function Looked({ all }: { all: string[] }) {
  const [open, set] = useState(false), list = all.filter((x, i) => x !== all[i - 1]); if (!list.length) return null; if (list.length < 3) return <p className="tk-looked">{list.join(". ")}</p>;
  return <div className="tk-looked"><button type="button" aria-expanded={open} onClick={() => set(!open)}><span>{list.at(-1)}, and {many(list.length - 1, "thing")} before it</span><Icon name={open ? "up" : "down"} size={14} /></button>{open && <ol>{list.slice(0, -1).map((x, i) => <li key={i}>{x}</li>)}</ol>}</div>;
}
/** Who else could take a message that nobody has taken. */
function Waits({ set }: { set: string }) {
  const who = talk.use((s) => s.who), here = who?.sessions.length, others = who?.offers.filter((o) => o.ready && o.kind !== "joined") ?? [];
  return <div className="tk-waits"><p>{here ? "Next, when this is done" : "Waits for a session in the terminal"}</p>{!here && others.map((o) => <button key={o.kind} type="button" className="text" onClick={() => void pass(set, o.kind)}>{o.kind === "none" ? "Answer without a model" : `Ask ${called(o.kind, o.name, 0).replace(/^A /, "a ")}`}</button>)}<button type="button" className="text" onClick={() => void stop(set)}>Take it out</button></div>;
}
const undoes = (set: string, n: number) => <button type="button" className="text" onClick={() => void takeBack(set)}>{n > 1 ? `Undo all ${n}` : "Undo"}</button>;

export const One = memo(function One({ t, live, waits, cut }: { t: Turn; live: { text: string; says: string; since: number } | null; waits: boolean; cut: string | undefined }) {
  let said = 0, rows = 0; const parts = t.done.map((d, i) => {
    if (d.type === "said") return <Coming key={`a${said++}`} text={d.text} whole fresh={isFresh(d.id)} />;
    if (d.type === "changed") { const from = rows; rows += d.rows.length; return <Changed key={d.id} e={d} undone={t.undone} fresh={isFresh(d.id)} from={from} />; }
    return <p key={`w${i}`} className="tk-looked">Opened <Link to={d.to} className="text">{d.says ?? d.to.split("?")[0]}</Link></p>;
  });
  if (live?.text || cut) parts.push(<Coming key={`a${said}`} text={live?.text || cut || ""} whole={!live} fresh />);
  const how = t.ended?.how, bad = how === "failed" || how === "limit";
  return <li className="tk-turn-row" data-turn={t.id}>
    {t.ask ? <Ask text={t.ask.text} about={t.ask.about} at={t.ask.at} side={t.ask.side} /> : t.secret ? <div className="tk-ask"><p>{`${t.secret.what[0]!.toUpperCase()}${t.secret.what.slice(1)} was typed here. It was not sent or kept.`}</p>{t.secret.open && <Link to={t.secret.open} className="text">Put it where it belongs</Link>}</div> : <p className="tk-alone">Changed from the terminal</p>}
    <Looked all={t.looked} />{parts}
    {live && !live.text && <Now says={live.says} since={live.since} />}
    {rows > 0 && !live && <p className="tk-foot">{t.undone ? "Taken back" : undoes(t.id, rows)}</p>}
    {waits && !t.ended && <Waits set={t.id} />}
    {t.stopped && how === "stopped" && <p className="tk-looked">Stopped{rows && !t.undone ? ". What was changed is still there." : ""}</p>}
    {bad && <div className="tk-bad"><p>{t.ended?.says ?? "It could not be answered."}</p>{t.ended?.fix?.startsWith("/") ? <Link to={t.ended.fix} className="text">Change it</Link> : t.ended?.fix ? <p>{t.ended.fix}</p> : null}{t.ask && <button type="button" className="text" onClick={() => talk.set((s) => ({ text: s.text || t.ask!.text, tags: s.tags.length ? s.tags : t.ask!.about ?? [] }))}>Ask again</button>}</div>}
  </li>;
});
/** One sent from here that the server has not said it has. */
export const Going = ({ m }: { m: Sent }) => <li className={cx("tk-turn-row", !m.bad && "tk-going")}><Ask text={m.text} about={m.about} at={m.at} />{m.bad && <div className="tk-bad"><p>Not sent. {m.bad}</p><button type="button" className="text" onClick={() => again(m.id)}>Send again</button><button type="button" className="text" onClick={() => reword(m.id)}>Take it back</button></div>}</li>;
