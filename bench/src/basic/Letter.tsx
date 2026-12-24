// Letting it into one system: the request for whoever runs it, or the steps for somebody who does it themselves, and the one
// place where what comes back is put in.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Started } from "../../../src/server/connect.ts";
import { mail, request, type Door } from "../../../src/basic/signin.ts";
import type { Said } from "./known.ts";
import { Choices, Copy, CopyLine, Icon, Label, Mark, Sheet } from "../ui/index.ts";
import { platform } from "../data/state.ts";
import { from } from "../app/api.ts";
import { wrong } from "../app/SignIn.tsx";
import { loadSigned, safe, signed } from "./joined.ts";

type At = "ask" | "self";
const words = (e: unknown) => e instanceof Error ? e.message : String(e);

export function Letter({ said, door, open, close, first }: { said: Said; door: Door; open: boolean; close: () => void; first: At }) {
  const [at, set] = useState<At>(first); useEffect(() => { if (open) set(first); }, [open, first]);
  return <Sheet open={open} close={close} title={`Letting it into ${door.name}`}><div className="letter">
    {door.administrator && <Choices look="line" label="Who does it" value={at} onChange={(v) => set(v as At)} options={[{ id: "ask", says: "Ask somebody" }, { id: "self", says: "I run it myself" }]} />}
    {door.administrator && at === "ask" ? <Asking said={said} door={door} /> : <Steps said={said} door={door} />}
    <Back door={door} close={close} asked={door.administrator && at === "ask"} />
  </div></Sheet>;
}

function Asking({ said, door }: { said: Said; door: Door }) {
  const a = useMemo(() => request(said.b, door), [said.b, door]), save = () => { const u = URL.createObjectURL(new Blob([a.text], { type: "text/plain" })), l = document.createElement("a"); l.href = u; l.download = `Letting it into ${door.name}.txt`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  return <section aria-labelledby="letter-h"><h3 id="letter-h">For whoever runs {door.name} where you work</h3>
    <div className="letter-do"><Copy text={a.text} what="the letter" says="Copy the letter" className="letter-first" /><a className="button button-2" href={mail(a)}><Icon name="mail" />Open it as a mail</a><button type="button" className="button button-2" onClick={save}><Icon name="file" />Save it as a file</button></div>
    <div className="letter-page" tabIndex={0} role="group" aria-label="The letter">{a.text}</div></section>;
}

function Steps({ said, door }: { said: Said; door: Door }) {
  const a = useMemo(() => request(said.b, door), [said.b, door]); if (!a.steps.length) return null;
  return <section aria-labelledby="steps-h"><h3 id="steps-h">{door.way?.steps.length ? "What to do first" : "What has to be in place first"}</h3><ol className="letter-steps">{a.steps.map((s) => <li key={s.says}><p>{s.says}{s.at && safe(s.at) && <> <a className="text" href={s.at} target="_blank" rel="noreferrer">Open the page<span className="sr"> in a new window</span></a></>}</p>{s.copy.map((c) => <div key={c.label} className="letter-copy"><span>{c.label}</span><CopyLine text={c.value} what={c.label} /></div>)}</li>)}</ol>
    <p className="note">{a.long}{a.pages[0] && safe(a.pages[0]) && <> <a className="text" href={a.pages[0]} target="_blank" rel="noreferrer">{door.name}’s own page about this</a></>}</p></section>;
}

/** The window that a sign-in opens in has to be opened by the press itself, before the server has said where it goes. */
const blank = () => { const w = window.open("about:blank", "_blank"); if (w) w.opener = null; return w; };
export function useStart(door: Door, done: () => void) {
  const [state, set] = useState<{ busy?: true; bad?: string; code?: { code: string; at: string }; open?: string }>({}), way = door.way, opens = !!way && way.kind !== "key" && way.kind !== "account" && way.kind !== "device";
  const go = async (fields: Record<string, string>, to: "live" | "sandbox" = "live") => {
    if (!way || state.busy) return; const w = opens ? blank() : null; set({ busy: true }); let got: Started;
    try { got = await from.signIn(door.platform, { way: way.id, to, whose: door.use.as, fields }); } catch (e) { w?.close(); return set({ bad: words(e) }); }
    void loadSigned(signed.get().name);
    if ("open" in got) { if (!safe(got.open)) { w?.close(); return set({ bad: `${door.name} gave an address that is not safe to open.` }); } if (w) w.location.href = got.open; return set({ open: got.open }); }
    w?.close(); if ("code" in got) return set({ code: got }); set(got.connection.state === "broken" ? { bad: got.connection.says ?? "It was not let in." } : {}); if (got.connection.state !== "broken") done();
  };
  return { ...state, go, clear: () => set({}) };
}

/** What came back. A secret is typed here and nowhere else; it leaves this form for the keychain and the form forgets it. */
function Back({ door, close, asked }: { door: Door; close: () => void; asked: boolean }) {
  const way = door.way, fields = way?.fields ?? [], [v, setV] = useState<Record<string, string>>({}), [no, setNo] = useState(false), s = useStart(door, close), list = useRef<HTMLDivElement>(null), kept = door.connection?.saved?.map((x) => x.name) ?? [], bad = wrong(fields, v, kept), [trial, setTrial] = useState(false), away = !!s.open || !!s.code;
  // Let in at the vendor's page while this stood open.
  useEffect(() => { if (away && door.standing === "in") close(); }, [away, door.standing]);
  if (!way) return null;
  const send = (e: FormEvent) => { e.preventDefault(); if (bad.length) { setNo(true); requestAnimationFrame(() => list.current?.focus()); return; } const all = Object.fromEntries(Object.entries(v).filter(([, x]) => x.trim())); setV({}); setNo(false); void s.go(all, trial ? "sandbox" : "live"); };
  return <section aria-labelledby="back-h"><h3 id="back-h">{fields.length ? asked ? "When the answer comes" : "What you have now" : "Then sign in"}</h3>
    <form className="letter-form" onSubmit={send} noValidate autoComplete="off">
      {no && bad.length > 0 && <div className="letter-bad" ref={list} tabIndex={-1} role="alert"><p>{bad.length === 1 ? "One thing to put right" : `${bad.length} things to put right`}</p><ul>{bad.map((x) => <li key={x.field}><a className="text" href={`#in-${x.field}`} onClick={(e) => { e.preventDefault(); document.getElementById(`in-${x.field}`)?.focus(); }}>{x.says}</a></li>)}</ul></div>}
      {fields.map((f) => <Label key={f.name} id={`in-${f.name}`} says={f.label} note={`${f.find}${f.secret ? ". It goes into this computer's keychain and is not shown again." : ""}`} bad={no && bad.find((x) => x.field === f.name)?.says}>{(p) => <input {...p} className="field" type={f.secret ? "password" : "text"} autoComplete={f.secret ? "new-password" : "off"} spellCheck={false} autoCapitalize="none" data-secret={f.secret || undefined} value={v[f.name] ?? ""} placeholder={kept.includes(f.name) ? "Kept already" : undefined} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />}</Label>)}
      {door.connection?.sandbox && <Choices look="line" label="Which one" value={trial ? "trial" : "own"} onChange={(x) => setTrial(x === "trial")} options={[{ id: "own", says: `Your own ${door.name}` }, { id: "trial", says: "A trial copy of it" }]} />}
      {s.bad && <p className="note note-bad" role="alert">It did not work. {s.bad}</p>}
      {s.code && <div className="letter-code" role="status"><p>Open the page and type this in.</p><CopyLine text={s.code.code} what="the code" />{safe(s.code.at) && <a className="button" href={s.code.at} target="_blank" rel="noreferrer">Open the page</a>}</div>}
      {s.open && <p className="note" role="status">{door.name} is open in another window. Come back here when you have said yes there. <a className="text" href={s.open} target="_blank" rel="noreferrer">Open it again</a></p>}
      <div><button type="submit" className="button" aria-disabled={s.busy}>{s.busy ? "One moment" : way.kind === "key" || way.kind === "account" ? "Keep it and check it" : `Sign in to ${door.name}`}</button></div>
    </form></section>;
}
export const DoorMark = ({ door, size = 28 }: { door: Door; size?: number }) => <Mark logo={platform(door.platform)?.logo} name={door.name} size={size} beside />;
