// What it handed to a person here, and what that person does with it: whoever is trying it plays them.
import { useState } from "react";
import type { Handed, Place } from "../../../src/live/types.ts";
import type { ToldOf } from "../../../src/runtime/telling.ts";
import { colleague, type Did } from "../data/tries.ts";
import { nameOf, platform } from "../data/state.ts";
import { said } from "../lib/words.ts";
import { Label, Mark } from "../ui/index.ts";

const STATE: Record<Handed["state"], string> = { waiting: "Not taken yet", taken: "Taken", "given back": "Given back", closed: "Closed" };
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit" });
const placeOf = (p: Place) => "front" in p ? `${p.channel} in ${nameOf(p.front)}` : "tool" in p ? said(p.tool) : "this page";

/** Somebody who was told by code. The words are those they get. */
export const Told = ({ t }: { t: ToldOf }) => <li className="tr-note"><details><summary>Told {t.who}, {placeOf(t.where)}</summary><p><b>{t.title}</b></p><p>{t.text}</p></details></li>;

export function HandedOver({ h, name, conversation, busy, to }: { h: Handed; name: string; conversation: string; busy: boolean; to: (c: string | undefined) => void }) {
  const [text, setText] = useState(""), draft = h.drafts?.at(-1)?.text, open = h.state === "waiting" || h.state === "taken", talk = h.said.filter((s) => s.since), id = `handed-${h.id}`;
  // What is written while an answer is still on its way stays.
  const act = (a: Did) => { const sent = a === "take" ? "" : text.trim(); void colleague(name, conversation, h.id, a, h.taken?.by ?? h.who, sent).then((c) => { if (sent) setText((t) => t.trim() === sent ? "" : t); to(c); }); };
  return <section className="tr-handed" aria-labelledby={id}><h2 id={id}>Handed to {h.who}</h2><p className="tr-stands">{STATE[h.state]}{h.taken && h.state === "taken" && h.taken.by !== h.who ? ` by ${h.taken.by}` : ""}{h.state === "waiting" && h.next ? `, due ${when(h.next.at)}` : ""}{h.shut && h.state === "waiting" ? `. Nobody is there${h.shut.until ? ` until ${when(h.shut.until)}` : ""}` : ""}</p>
    <dl><div><dt>Why</dt><dd>{h.because.says}</dd></div><div><dt>Wants</dt><dd>{h.wants}</dd></div>{h.agentSays && <div><dt>The agent says</dt><dd>{h.agentSays}</dd></div>}
      {h.done.length > 0 && <div><dt>Done</dt><dd><ul>{h.done.map((d, i) => <li key={i}><Mark logo={platform(d.platform)?.logo} name={nameOf(d.platform)} size={14} beside />{d.what}</li>)}</ul></dd></div>}
      {h.open.length > 0 && <div><dt>Still open</dt><dd><ul>{h.open.map((x) => <li key={x}>{x}</li>)}</ul></dd></div>}{h.note && <div><dt>Note to the agent</dt><dd>{h.note}</dd></div>}{h.closed?.says && <div><dt>On closing</dt><dd>{h.closed.says}</dd></div>}</dl>
    {talk.length > 0 && <ol className="tr-since" aria-label="Said since">{talk.map((s, i) => <li key={i}><b>{s.name ?? (s.by === "colleague" ? h.who : s.by === "agent" ? "The agent" : "The person")}</b> {s.text}</li>)}</ol>}
    {open && <><Label says={`Write as ${h.taken?.by ?? h.who}`}>{(at) => <textarea {...at} className="field" rows={2} value={text} onChange={(e) => setText(e.target.value)} />}</Label>
      {draft && !text && <p className="tr-draft">{draft} <button type="button" className="text" onClick={() => setText(draft)}>Use this draft</button></p>}
      <div className="tr-do">{h.state === "waiting" && <button type="button" className="button" disabled={busy} onClick={() => act("take")}>Take it</button>}<button type="button" className="button button-2" disabled={busy || !text.trim()} onClick={() => act("say")}>Send</button><button type="button" className="text" disabled={busy} onClick={() => act("back")}>Give it back</button><button type="button" className="text" disabled={busy} onClick={() => act("close")}>Close</button></div></>}
  </section>;
}
