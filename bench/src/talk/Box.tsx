// Where a message is written: words, what they are about, files let go on it, and the names that @ finds.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { api } from "../data/api.ts";
import { data, notice, platform } from "../data/state.ts";
import { go, to, where } from "../lib/route.ts";
import { cx, many } from "../lib/words.ts";
import { chosen, dropped, take, type Sheaf } from "../reading/bring.ts";
import { Float } from "../ui/Float.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { List, step, type Option } from "../ui/List.tsx";
import { Mark } from "../ui/Mark.tsx";
import { asking, things } from "./asked.ts";
import { sendTyped, stop, tag, talk, untag } from "./store.ts";
import { aboutSays } from "./Turns.tsx";

const TALL = 200;
/** Files for an agent are kept in its folder and named in the message. With none open, they are what a new one is made from. */
export async function bringIn(some: Sheaf[]) {
  if (!some.length) return; const agent = where.get().route.agent; if (!agent) { await take(some); go(to("new")); return; }
  let kept = 0; for (const f of some.slice(0, 40)) try { const path = `from-chat/${f.path}`; await api.put(agent, path, f.file); kept++; if (some.length < 7) tag({ kind: "file", says: f.path, agent, at: path }); } catch (e) { notice(`${f.path} was not kept. ${e instanceof Error ? e.message : ""}`, { bad: true }); }
  if (some.length >= 7 && kept) tag({ kind: "file", says: many(kept, "file"), agent, at: "from-chat" }); if (some.length > 40) notice("The first 40 were taken. Bring a folder in on the page for what it knows.");
}
export function Box({ asked }: { asked: number }) {
  const text = talk.use((s) => s.text), tags = talk.use((s) => s.tags), working = talk.use((s) => s.live?.set), secret = talk.use((s) => s.secret), agents = data.use((s) => s.agents), platforms = data.use((s) => s.platforms), open = data.use((s) => s.agent?.blueprint);
  const area = useRef<HTMLTextAreaElement>(null), box = useRef<HTMLDivElement>(null), pick = useRef<HTMLInputElement>(null), id = useId(), [caret, setCaret] = useState(0), [shut, setShut] = useState(-1), [at, setAt] = useState(0), [bad, setBad] = useState("");
  const now = asking(text, caret), finding = !!now && now.from !== shut, q = now?.q ?? "", found = useMemo(() => finding ? things(q, agents ?? [], platforms ?? [], open?.name ? open : undefined) : [], [finding, q, agents, platforms, open]);
  const options = useMemo<Option[]>(() => found.map((t) => ({ id: t.id, says: t.says, note: t.note, group: t.group, ...(t.platform ? { logo: <Mark logo={platform(t.platform)?.logo} name={t.says} size={18} beside /> } : {}) })), [found]), on = finding && (options.length > 0 || q.length < 14);
  useLayoutEffect(() => { const el = area.current; if (!el) return; el.style.height = "0"; el.style.height = `${Math.min(TALL, el.scrollHeight)}px`; }, [text]);
  useEffect(() => setAt(0), [q]);
  useEffect(() => { if (asked) area.current?.focus({ preventScroll: true }); }, [asked]);
  // A part put here from the page is about to be asked about.
  const had = useRef(tags.length); useEffect(() => { if (tags.length > had.current) area.current?.focus({ preventScroll: true }); had.current = tags.length; }, [tags.length]);
  const choose = (o: { id: string }) => { const t = found.find((x) => x.id === o.id); if (!t || !now) return; tag(t.about); const next = text.slice(0, now.from) + text.slice(caret); talk.set({ text: next }); setCaret(now.from); requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(now.from, now.from); }); };
  const send = () => { if (sendTyped()) setBad(""); else { setBad("Write what to ask or change first."); area.current?.focus(); } };
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (on) { const n = step(e.key, at, options.length, true); if (n !== null) { e.preventDefault(); setAt(n); return; } if ((e.key === "Enter" || e.key === "Tab") && options[at]) { e.preventDefault(); choose(options[at]); return; } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setShut(now!.from); return; } }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
    else if (e.key === "Backspace" && !caret && !e.currentTarget.selectionEnd && tags.length) { e.preventDefault(); untag(tags.length - 1); }
    else if (e.key === "Escape" && working) { e.preventDefault(); e.stopPropagation(); void stop(); }
  };
  const paste = (e: ClipboardEvent) => { const files = chosen(e.clipboardData.files); if (files.length) { e.preventDefault(); void bringIn(files); } };
  const placed = (e: { currentTarget: HTMLTextAreaElement }) => setCaret(e.currentTarget.selectionStart);
  return <div className="tk-box">
    {secret && <p className="tk-secret" role="alert">That holds {secret.what}, so it was not sent. {secret.name ? `${secret.name} has a field for it` : "There is a field for it"} on <Link to={secret.open} className="text">this page</Link>.<button type="button" className="quiet" aria-label="Close this" onClick={() => talk.set({ secret: null })}><Icon name="close" size={14} /></button></p>}
    <div ref={box} className="tk-field" onPointerDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); area.current?.focus(); } }}>
      {tags.length > 0 && <ul className="tk-tags" aria-label="What it is about">{tags.map((a, i) => <li key={`${a.kind}${a.at ?? a.agent ?? a.words}`}><span>{aboutSays(a)}</span><button type="button" aria-label={`Take out ${a.says}`} onClick={() => { untag(i); area.current?.focus(); }}><Icon name="close" size={12} /></button></li>)}</ul>}
      <label className="sr" htmlFor={`${id}t`}>Message</label>
      <textarea ref={area} id={`${id}t`} rows={1} value={text} placeholder={tags.length ? "What about it?" : "Ask, or say what to change"} maxLength={20_000} aria-describedby={bad ? `${id}b` : undefined} aria-invalid={bad ? true : undefined} aria-haspopup="listbox" aria-controls={on ? `${id}l` : undefined} aria-autocomplete="list" aria-activedescendant={on && options[at] ? `${id}l-${at}` : undefined}
        onChange={(e) => { talk.set({ text: e.target.value, ...(secret ? { secret: null } : {}) }); setBad(""); placed(e); if (shut >= 0 && e.target.value[shut] !== "@") setShut(-1); }} onSelect={placed} onKeyDown={keys} onPaste={paste} onBlur={() => now && setShut(now.from)} />
      <div className="tk-does"><button type="button" className="quiet" aria-label="Bring a file" title="Bring a file" onClick={() => pick.current?.click()}><Icon name="file" /></button><input ref={pick} type="file" multiple hidden onChange={(e) => { void bringIn(chosen(e.target.files)); e.target.value = ""; }} />
        <span />{working && <button type="button" className="quiet" aria-label="Stop" title="Stop, Esc" onClick={() => void stop()}><Icon name="stop" /></button>}<button type="button" className={cx("tk-send", (text.trim() || tags.length > 0) && "tk-ready")} aria-label="Send" title="Send, Enter" onClick={send}><Icon name="send" /></button></div>
    </div>
    {bad && <p id={`${id}b`} className="tk-wrong" role="alert">{bad}</p>}
    <Float open={on} close={() => now && setShut(now.from)} anchor={box} title="Name something" wide="anchor" here><List id={`${id}l`} label="Agents, platforms and files" options={options} at={at} setAt={setAt} on={new Set<string>()} pick={choose} q={q} empty={q ? `Nothing here is called “${q}”` : "Type the name of a platform or an agent"} /></Float>
  </div>;
}
export const isFiles = (t: DataTransfer | null) => !!t && [...t.types].includes("Files");
export const bringDrop = async (t: DataTransfer) => bringIn(await dropped(t));
