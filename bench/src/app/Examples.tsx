import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Example } from "../../../src/server/examples.ts";
import { Refused } from "../data/api.ts";
import { bases, loadBases } from "../data/knowledge.ts";
import { data, live, loadAgents, notice } from "../data/state.ts";
import { go } from "../lib/route.ts";
import { Choices } from "../ui/Choice.tsx";
import { Label } from "../ui/Fields.tsx";
import { Dialog } from "../ui/Float.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { from } from "./api.ts";
import { Slow } from "./Pages.tsx";
import { examples, loadExamples, loadShelf } from "./state.ts";
import { homeOf } from "./way.ts";
import { bringsSays, copySays, insteadOf, NOREADS, notRead, notReadSays, readsOn, takenHere, takenSays } from "./words.ts";

/** Whole agents that come with Patchbay, to look into and to begin from. */
export function Examples() {
  const all = examples.use((s) => s.all), bad = examples.use((s) => s.bad), rows = data.use((s) => s.platforms), [copy, setCopy] = useState<Example | null>(null), [open, setOpen] = useState(false);
  if (!all) return bad ? <Failed says={bad} again={() => void loadExamples()} /> : <Slow />;
  if (!all.length) return <p className="lead">No examples yet. <Link className="text" to="/new">Say what an agent should do</Link>, or start from one of the jobs.</p>;
  return <><ul className="shelf-examples">{all.map((x) => { const on = x.platforms.map((id) => ({ id, row: rows?.find((p) => p.id === id) })); return <li key={x.id}>
    <div><h2>{x.title}</h2><p>{x.job}</p>{x.brings.length > 0 && <small>Comes with {bringsSays(x.brings)}</small>}</div>
    <ul aria-label={`Platforms of ${x.title}`}>{on.map(({ id, row }) => <li key={id}><Mark logo={row?.logo} name={row?.name ?? id} size={20} beside /><span>{row?.name ?? id}</span></li>)}</ul>
    <button type="button" className="button button-2" aria-label={`Make a copy of ${x.title}`} onClick={() => { setCopy(x); setOpen(true); }}>Make a copy</button></li>; })}</ul>
    {copy && <CopyOf key={copy.id} it={all.find((x) => x.id === copy.id) ?? copy} open={open} close={() => setOpen(false)} />}</>;
}

/** Its name, and for each name that is taken here, which of the two is meant. The knowledge that comes along is read before the
 * agent opens; where some of it cannot be, that is said here, with the way to where it can be read. */
function CopyOf({ it, open, close }: { it: Example; open: boolean; close: () => void }) {
  const own = useId(), [title, setTitle] = useState(it.title), [says, setSays] = useState<Record<string, "here" | "bring">>({}), [no, setNo] = useState(""), [tried, setTried] = useState(false), [busy, setBusy] = useState(false), sum = useRef<HTMLDivElement>(null), [reads, setReads] = useState(NOREADS), [made, setMade] = useState<{ name: string; title: string; not: ReturnType<typeof notRead> } | null>(null), told = useRef<HTMLParagraphElement>(null);
  // Shut or left while it goes on: the copy is made all the same, and nobody is taken anywhere.
  const watched = useRef(open); useEffect(() => { watched.current = open; if (open) { setMade(null); setTried(false); } return () => { watched.current = false; }; }, [open]);
  const knows = it.brings.filter((b) => b.kind === "knowledge"), names = knows.map((b) => says[b.id] === "bring" ? b.free : b.name), begun = !!reads.base || reads.over > 0;
  const taken = takenHere(it.brings), idOf = (x: string) => `${own}-${x}`, bad = tried ? [...(title.trim() ? [] : [{ id: "name", says: "Give the copy a name" }]), ...taken.filter((b) => !says[b.id]).map((b) => ({ id: b.id, says: `Say which ${b.title} it should use` }))] : [];
  const look = () => requestAnimationFrame(() => sum.current?.focus());
  const send = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; setTried(true); setNo(""); if (!title.trim() || taken.some((b) => !says[b.id])) return look(); setBusy(true); setReads(NOREADS);
    const off = live((x) => { if (x.type === "built") setReads((r) => readsOn(r, x, names)); });
    try {
      const full = await from.copyExample(it.id, { title: title.trim(), instead: insteadOf(taken, says) }), of = { name: full.name, title: full.title, not: notRead(full.read) }; void loadAgents(); void loadShelf(); void loadExamples(); if (bases.get().all) void loadBases();
      if (of.not.length && watched.current) { setBusy(false); setMade(of); requestAnimationFrame(() => told.current?.focus()); }
      else { if (!watched.current) setBusy(false); notice(`${of.title} was made${watched.current ? "" : " and is under Agents"}${of.not.length ? `. ${notReadSays(of.not)}` : ""}`, of.not.length ? { bad: true } : undefined); if (watched.current) go(homeOf(of.name)); }
    }
    // Somebody took a name meanwhile: the list is read again, and what is taken now is asked below.
    catch (x) { setBusy(false); setNo((x as Error).message); if (x instanceof Refused && x.status === 409) { setNo("A name was taken here meanwhile. Say below which is meant."); void loadExamples(); } look(); }
    finally { off(); }
  };
  const wrong = (id: string) => bad.find((b) => b.id === id)?.says;
  if (made) return <Dialog open={open} close={close} keep title={`${made.title} was made`} foot={<><button type="button" className="button button-2" onClick={close}>Close</button><button type="button" className="button" onClick={() => go(homeOf(made.name))}>Open the agent</button></>}>
    <p ref={told} tabIndex={-1} className="copy-told">{notReadSays(made.not)}</p>
    <ul className="copy-not">{made.not.map((b) => <li key={b.base}><div><b>{b.title}</b><p>{b.says}</p></div><Link className="button button-2" to={`/library/knowledge/${encodeURIComponent(b.base)}`} aria-label={`Open ${b.title}`}>Open</Link></li>)}</ul>
    <p className="note">{made.not.length === 1 ? "Open it to see what it reads from and to have it read." : "Open each to see what it reads from and to have it read."}</p></Dialog>;
  const leave = () => { if (busy) notice(`${title.trim()} is still being made. It will be under Agents.`); close(); };
  return <Dialog open={open} close={leave} keep title="Make a copy" note="The example stays as it is. The copy is yours to change." foot={<><button type="button" className="button button-2" onClick={leave}>{busy ? "Close" : "Cancel"}</button><button type="submit" form={idOf("form")} className="button" aria-busy={busy || undefined}>Make a copy</button></>}>
    <form id={idOf("form")} className="form" noValidate onSubmit={(e) => void send(e)}>
      <div ref={sum} className="signin-bad" role="alert" tabIndex={-1} hidden={!bad.length && !no}>{no ? <b>{no}</b> : bad.length > 0 && <><b>{bad.length === 1 ? "One thing to put right" : `${bad.length} things to put right`}</b><ul>{bad.map((b) => <li key={b.id}><a className="text" href={`#${idOf(b.id)}`} onClick={(e) => { e.preventDefault(); const to = document.getElementById(idOf(b.id)); (to?.matches("input") ? to : to?.querySelector<HTMLElement>("[tabindex='0'], button"))?.focus(); }}>{b.says}</a></li>)}</ul></>}</div>
      <Label id={idOf("name")} says="Name" bad={wrong("name")}>{(p) => <input {...p} className="field" value={title} autoComplete="off" maxLength={80} onChange={(e) => setTitle(e.target.value)} />}</Label>
      {taken.map((b) => <Label key={b.id} id={idOf(b.id)} says={takenSays(b)} bad={wrong(b.id)}>{(p) => <Choices {...p} label={takenSays(b)} value={says[b.id] ?? null} onChange={(v) => setSays((s) => ({ ...s, [b.id]: v }))} options={[{ id: "here", says: "Use the one that is here", note: "The copy then works with yours" }, { id: "bring", says: "Bring the example's as well", note: `Kept as ${b.free}. Yours is not touched` }]} />}</Label>)}
      <div className="copy-reads" hidden={!busy && !knows.length}><p aria-live="polite">{busy ? copySays(reads, knows.map((b, i) => ({ name: names[i]!, title: b.title }))) : `${knows.length === 1 ? "Its knowledge base is" : `Its ${knows.length} knowledge bases are`} read before it opens.`}</p>
        <div className="copy-bar" data-on={busy ? begun ? "part" : "some" : undefined} {...(busy ? { role: "progressbar", "aria-label": "Making the copy", ...(begun ? { "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(reads.part * 100) } : {}) } : { "aria-hidden": true })}><i style={busy && begun ? { transform: `scaleX(${Math.max(.02, reads.part)})` } : undefined} /></div>
        {busy && <p className="copy-shut">You may close this. The copy goes on, and will be under Agents.</p>}</div>
    </form></Dialog>;
}
