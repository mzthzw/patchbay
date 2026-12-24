// What needs a person, newest first, each done where it stands.
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import type { Ask } from "../../../src/guide/types.ts";
import type { Need, Waiting } from "../../../src/server/api.ts";
import { data, notice, platform } from "../data/state.ts";
import { useTravel } from "../lib/travel.ts";
import { ago, cx, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { from } from "./api.ts";
import { answer, home, loadHome, minute, waits } from "./state.ts";

export const keyOf = (n: Need) => n.kind === "yes" ? n.waiting : n.kind === "handed" ? n.handed : n.kind === "question" ? `${n.agents[0]}/${n.ask}` : n.kind === "failed" ? n.run : n.kind === "sign-in" ? `in/${n.platform}` : n.kind === "missed" ? `missed/${n.agents[0]}/${n.since}` : `wrong/${n.agents[0]}`;
const titleOf = (name: string | undefined) => name ? data.get().agents?.find((a) => a.name === name)?.title ?? home.get().at?.agents.find((a) => a.name === name)?.title ?? name : "";

export function Needs({ needs, scroller }: { needs: Need[]; scroller: RefObject<HTMLElement | null> }) {
  const box = useRef<HTMLOListElement>(null); useTravel(box, needs, scroller);
  return <><ol ref={box} className="needs"><AnimatePresence initial={false} mode="popLayout">{needs.map((n) => { const key = keyOf(n); return <m.li key={key} data-key={key} className="need" exit={{ opacity: 0, x: 40 }} transition={{ type: "spring", stiffness: 420, damping: 40, opacity: { duration: .14 } }}><One n={n} /></m.li>; })}</AnimatePresence></ol>
    {!needs.length && <p className="needs-none">Nothing is waiting for you.</p>}</>;
}
function One({ n }: { n: Need }) {
  switch (n.kind) {
    case "yes": return <Yes n={n} />;
    case "question": return <Question n={n} />;
    case "handed": return <Plain n={n} head={n.says}><Handed id={n.handed} open={n.open} /></Plain>;
    case "sign-in": { const p = platform(n.platform); return <Plain n={n} mark={<Mark logo={p?.logo} name={p?.name ?? n.platform} size={18} beside />} head={`${p?.name ?? n.platform} is signed out`} says={n.says} who={n.agents.length > 1 ? `${many(n.agents.length, "agent")} use it` : titleOf(n.agents[0])}><Link className="button button-2 button-s" to={n.open}>Sign in again</Link></Plain>; }
    case "failed": return <Plain n={n} head={n.says}><Link className="button button-2 button-s" to={n.open}>See what happened</Link></Plain>;
    case "missed": return <Plain n={n} head={n.says} says={n.missed.why}><Link className="button button-2 button-s" to={n.open}>Look at its starts</Link></Plain>;
    case "wrong": return <Plain n={n} head={n.says}><Link className="button button-2 button-s" to={n.open}>Put it right</Link></Plain>;
  }
}
/** Every row starts the same way: which agent, and since when. */
function Head({ n, who }: { n: Need; who?: ReactNode }) { minute.use((s) => s.n); return <p className="need-who"><span>{who ?? titleOf(n.agents[0])}</span><time dateTime={n.since}>{ago(n.since)}</time></p>; }
const Plain = ({ n, mark, head, says, who, children }: { n: Need; mark?: ReactNode; head: string; says?: ReactNode; who?: string; children?: ReactNode }) => <><Head n={n} who={who} /><h3>{mark}{head}</h3>{says && <p className="need-says">{says}</p>}<div className="need-do">{children}</div></>;

function Handed({ id, open }: { id: string; open: string }) { const w = waits.use((s) => s.all?.find((x) => x.id === id)); return <>{w?.kind === "handed" && <p className="need-says">{w.wants.says}</p>}<Link className="button button-2 button-s" to={open}>{w?.kind === "handed" && w.state === "taken" ? "Go on" : "Take over"}</Link></>; }

/** A value as a person reads it. */
export const plain = (v: unknown): string => v === null || v === undefined ? "" : typeof v === "string" ? v : Array.isArray(v) ? v.map(plain).join(", ") : typeof v === "object" ? Object.entries(v).map(([k, x]) => `${k}: ${plain(x)}`).join(", ") : String(v);
const nameOf = (k: string) => { const s = k.replace(/[_-]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(); return s[0]!.toUpperCase() + s.slice(1); };
/** All of what will be sent, nothing left out: values that came from outside say where from. */
export function Sent({ w }: { w: Waiting["writes"][number] }) {
  const all = w.send && typeof w.send === "object" && !Array.isArray(w.send) ? Object.entries(w.send) : [["value", w.send] as const];
  return <dl className="sent">{all.map(([k, v]) => { const s = plain(v), from = w.from?.[k]; return <div key={k} className={cx(s.length > 60 && "sent-long")}><dt>{nameOf(k)}</dt><dd>{s}{from && <small>From {from}</small>}</dd></div>; })}</dl>;
}
/** One thing that will be written: its first words, and all of it when opened. */
export function Write({ w, open: first = false }: { w: Waiting["writes"][number]; open?: boolean }) {
  const [open, set] = useState(first), id = useId(), p = platform(w.platform), all = w.send && typeof w.send === "object" ? Object.values(w.send) : [w.send], says = all.map(plain).filter((s) => s && s.length < 90).slice(0, 2).join(", ");
  return <li className="write"><button type="button" aria-expanded={open} aria-controls={id} onClick={() => set(!open)}><Mark logo={p?.logo} name={p?.name ?? w.platform} size={16} beside /><span><b>{w.title}</b> {!open && says}</span><Icon name={open ? "up" : "down"} size={14} /></button><div id={id} hidden={!open}>{open && <Sent w={w} />}</div></li>;
}
function Yes({ n }: { n: Need & { kind: "yes" } }) {
  const w = waits.use((s) => s.all?.find((x) => x.id === n.waiting)), busy = waits.use((s) => !!s.busy[n.waiting]); const [more, set] = useState(false); if (w && w.kind !== "yes") return null; const few = w && !more ? w.writes.slice(0, w.writes.length > 5 ? 4 : 5) : w?.writes ?? [];
  return <><Head n={n} /><h3>{n.says}</h3>{w && <>
    {w.because.map((b) => <p key={b.says} className="need-says">{b.says}{b.rule && <small>{b.rule}</small>}{b.from && <small>{b.from}</small>}</p>)}
    <ul className="writes">{few.map((x, i) => <Write key={i} w={x} open={w.writes.length === 1} />)}</ul>{few.length < w.writes.length && <button type="button" className="text" onClick={() => set(true)}>{w.writes.length - few.length} more</button>}</>}
    <div className="need-do">{w?.form ? <Link className="button button-s" to={n.open}>Fill in and answer</Link> : <><button type="button" className="button button-s" disabled={!w || busy} onClick={() => void answer(n.waiting, { yes: true }, "Yes. It goes on now.")}>Yes</button><button type="button" className="button button-2 button-s" disabled={!w || busy} onClick={() => void answer(n.waiting, { yes: false }, "No. Nothing was sent.")}>No</button></>}
      {w && <span className="need-until">{w.until ? `For ${w.who}, ends ${new Date(w.until).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : `For ${w.who}`}</span>}</div></>;
}

/** The next thing an unfinished agent has to know. Answered here where a press will do it. */
function Question({ n }: { n: Need & { kind: "question" } }) {
  const name = n.agents[0]!, [ask, set] = useState<Ask | null>(null), [busy, wait] = useState(false); useEffect(() => { let on = true; from.where(name).then((w) => { if (on && w.next?.id === n.ask) set(w.next); }, () => {}); return () => { on = false; }; }, [name, n.ask]);
  const give = async (body: unknown) => { if (busy) return; wait(true); try { const { did } = await from.answer(name, { ask: n.ask, ...body as object }); notice(did[0] ?? "Taken."); await loadHome(); } catch (e) { notice(`Not taken. ${e instanceof Error ? e.message : e}`, { bad: true }); } wait(false); };
  const here = ask && (ask.kind === "one" || ask.kind === "yes/no") && (ask.choices?.length ?? 0) > 0 && ask.choices!.length < 5;
  return <><Head n={n} /><h3>{n.says}</h3>{ask && <p className="need-says">{ask.why}</p>}
    {here ? <ul className="need-choices">{ask.choices!.map((c) => <li key={c.id}><button type="button" disabled={busy} onClick={() => void give({ value: ask.kind === "yes/no" ? c.id === "yes" : c.id })}><b>{c.label}</b>{c.about && <span>{c.about}</span>}</button></li>)}</ul> : null}
    <div className="need-do">{ask?.pick && <button type="button" className="button button-2 button-s" disabled={busy} title={ask.pick.why} onClick={() => void give({ decide: true })}>You decide</button>}<Link className={here ? "text" : "button button-2 button-s"} to={n.open}>{here ? "Open the agent" : "Answer it"}</Link></div></>;
}
