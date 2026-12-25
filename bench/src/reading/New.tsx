import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode, type RefObject } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import "../css/reading.css";
import { called } from "../app/names.ts";
import { data, loadAgents, nameOf, platform } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { to, useParam } from "../lib/route.ts";
import { carry } from "../lib/spring.ts";
import { useTravel } from "../lib/travel.ts";
import { ago, bytes, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { bring, bundles, chosen, dropped, say, start, take } from "./bring.ts";
import { FileMark, mostly } from "./FileMark.tsx";
import { Say } from "./Say.tsx";
import { server, words } from "./server.ts";
import type { JobRow, Jobs, ReadingRow } from "./shapes.ts";

const FEW = 6, short = (n: number) => `${many(n, "thing")} did not come with it or ${n === 1 ? "needs" : "need"} a look`;
/** What an automation holds that does not come with it, or was not sure. Said before anything is made, since nothing says it later. */
function Left() {
  const auto = bring.use((s) => s.automation), read = bring.use((s) => s.files.length > 0), [all, setAll] = useState(false), left = auto?.left ?? []; useEffect(() => setAll(false), [auto]); if (!auto || !read && !left.length) return null;
  return <li data-key="left" className="brought-left">{read ? <p>With other files beside it, {auto.name} is read together with them. Its steps are not taken over one by one.</p> : <><h3>{short(left.length)}</h3><ul>{(all ? left : left.slice(0, FEW)).map((l, i) => <li key={i}>{l}</li>)}</ul>{left.length > FEW && <button type="button" className="text" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `${left.length - FEW} more`}</button>}</>}</li>;
}
/** Everything brought beside the sentence. */
function Tray() {
  const files = bring.use((s) => s.files), automation = bring.use((s) => s.automation), copy = bring.use((s) => s.copy), some = useRef<HTMLInputElement>(null), folder = useRef<HTMLInputElement>(null), list = useMemo(() => bundles(files), [files]), box = useRef<HTMLUListElement>(null), [open, setOpen] = useState(false), shown = open ? list : list.slice(0, 6);
  useTravel(box, `${list.length}-${!!automation}-${copy?.name}`); useEffect(() => { folder.current?.setAttribute("webkitdirectory", ""); }, []);
  const add = (el: HTMLInputElement) => { const got = chosen(el.files); el.value = ""; if (got.length) void take(got); };
  const line = (key: string, what: ReactNode, note: string, off: () => void, label: string) => <li key={key} data-key={key} className="brought">{what}<small>{note}</small><button type="button" className="quiet" aria-label={`Leave out ${label}`} onClick={off}><Icon name="close" size={14} /></button></li>;
  return <section className="tray" aria-labelledby="tray"><h2 id="tray">Bring what you have</h2>
    <p className="note">Policies, procedures, calls, chats, emails, tickets, spreadsheets, or an automation from n8n or Make. Drop them anywhere on this page.</p>
    <div className="tray-ways"><button type="button" className="button button-2" onClick={() => some.current!.click()}>Choose files</button><button type="button" className="button button-2" onClick={() => folder.current!.click()}>Choose a folder</button><input ref={some} type="file" multiple hidden onChange={(e) => add(e.target)} /><input ref={folder} type="file" hidden onChange={(e) => add(e.target)} /></div>
    <ul ref={box} className="brought-list">
      {copy && line("copy", <><span className="marks">{copy.platforms.slice(0, 3).map((p) => <Mark key={p} logo={platform(p)?.logo} name={nameOf(p)} size={18} beside />)}</span><b>{copy.title}</b></>, "a copy of it", () => bring.set({ copy: null }), copy.title)}
      {automation && line("automation", <><span className="marks">{automation.platforms.slice(0, 4).map((p) => <Mark key={p} logo={platform(p)?.logo} name={nameOf(p)} size={18} beside />)}</span><b>{automation.name}</b></>, `${automation.from}, ${many(automation.steps, "step")}`, () => bring.set({ automation: null }), automation.name)}
      <Left />
      {shown.map((b) => line(b.name, <><FileMark sort={mostly(b.files.map((f) => f.path))} /><b>{b.name.split("/").pop()}</b></>, b.folder ? many(b.files.length, "file") : bytes(b.files[0]!.file.size), () => bring.set((s) => ({ files: s.files.filter((f) => !b.files.includes(f)) })), b.name))}
    </ul>
    <p className="sr" role="status">{automation ? `${automation.name} brought in.${!files.length && automation.left.length ? ` ${short(automation.left.length)}.` : ""}` : ""}</p>
    {list.length > 6 && <button type="button" className="text" onClick={() => setOpen(!open)}>{open ? "Show fewer" : `${list.length - 6} more`}</button>}
  </section>;
}
function Go() {
  const text = bring.use((s) => s.say.trim()), files = bring.use((s) => s.files.length), auto = bring.use((s) => s.automation), copy = bring.use((s) => s.copy), busy = bring.use((s) => s.busy), bad = bring.use((s) => s.bad); const has = [text && "what you wrote", files && many(files, "file"), auto && `${auto.name} from ${auto.from}`, copy && `a copy of ${copy.title}`].filter(Boolean) as string[];
  return <div className="fresh-go" data-below><button type="submit" className="button" aria-disabled={busy || undefined}>{busy ? "Starting" : files ? "Read them" : "Start"}</button>{bad ? <p id="job-bad" className="note note-bad" role="alert"><a href="#job" onClick={(e) => { e.preventDefault(); document.getElementById("job")?.focus(); }}>{bad}</a></p> : <p className="note">{has.length ? `From ${has.length > 1 ? `${has.slice(0, -1).join(", ")} and ${has.at(-1)}` : has[0]}.` : ""}{files ? " Nothing goes into the agent until you keep it." : ""}</p>}</div>;
}

/** Jobs people have asked for, the nearest to the sentence first. */
function Library() {
  const text = useDeferredValue(bring.use((s) => s.say)), chosenJob = bring.use((s) => s.job), wide = ui.use((s) => s.wide), [q, setQ] = useState(""), [area, setArea] = useState(""), [got, setGot] = useState<Jobs | null>(null), [bad, setBad] = useState(""), [tries, again] = useState(0), box = useRef<HTMLUListElement>(null), held = useRef(false), want = q || text;
  useEffect(() => { const stop = new AbortController(), t = setTimeout(() => { if (held.current && !q && got) return; (!q.trim() && !area && text.trim() ? server.like(text, stop.signal).then((g) => g.jobs.length ? g : server.jobs("", "", 24, stop.signal)) : server.jobs(q, area, area ? 80 : 24, stop.signal)).then((g) => { setGot(g); setBad(""); }, (e) => { if (!stop.signal.aborted) setBad(words(e)); }); }, got ? 420 : 0); return () => { clearTimeout(t); stop.abort(); }; }, [want, area, tries]);
  useTravel(box, got); const near = !q.trim() && !area && !!text.trim() && !!got?.of;
  const take = (j: JobRow) => { bring.set({ job: j, bad: "" }); say(j.ask); document.getElementById("job")?.focus(); };
  return <section className="library" aria-labelledby="library"><div className="library-top"><h2 id="library">{near ? "Jobs like yours" : "Jobs to start from"}</h2><Search label="Search jobs" value={q} onChange={setQ} /></div>
    {bad ? <Failed says={bad} again={() => again(tries + 1)} /> : <div className="library-split">
      {wide >= 1100 && <div className="kinds" role="group" aria-label="Kind of work"><button type="button" aria-pressed={!area} onClick={() => setArea("")}><span>All</span></button>{got?.areas.map((a) => <button key={a.id} type="button" aria-pressed={area === a.id} onClick={() => setArea(area === a.id ? "" : a.id)}><span>{called(a.id)}</span><span>{a.n}</span></button>)}</div>}
      {!got ? <p className="slow" role="status" /> : got.jobs.length ? <ul ref={box} className="jobs" onPointerEnter={() => { held.current = true; }} onPointerLeave={() => { held.current = false; }}>{got.jobs.map((j) => <li key={j.id} data-key={j.id}><button type="button" aria-pressed={chosenJob?.id === j.id} onClick={() => take(j)}><span className="job-says">{j.ask}</span><span className="job-end"><small>{j.who}</small><span className="marks">{j.platforms.slice(0, 4).map((p) => { const it = platform(p); return it?.logo.file ? <span key={p} title={it.name}><Mark logo={it.logo} name={it.name} size={16} beside /></span> : null; })}</span></span></button></li>)}</ul> : <p className="none">No job like that here. Write your own above.</p>}
    </div>}
  </section>;
}
function Here() {
  const agents = data.use((s) => s.agents), copy = bring.use((s) => s.copy), [reads, setReads] = useState<ReadingRow[]>([]); useEffect(() => { server.readings().then((r) => setReads(r.filter((x) => !x.agent)), () => {}); }, []);
  return <aside className="here-already">
    {reads.length > 0 && <section aria-labelledby="unfinished"><h2 id="unfinished">Being read</h2><ul className="rows">{reads.map((r) => <li key={r.name}><Link className="row" to={to("reading", { reading: r.name })}><span className="row-words"><b>{r.title}</b><span>{many(r.sources, "file")}, {r.undecided ? `${r.undecided} findings to decide` : "all decided"}</span></span><Icon name="right" /></Link></li>)}</ul></section>}
    <section aria-labelledby="copy"><h2 id="copy">Copy an agent</h2>{agents?.length ? <ul className="rows">{agents.slice(0, 8).map((a) => <li key={a.name}><button type="button" className="row" aria-pressed={copy?.name === a.name} onClick={() => bring.set({ copy: copy?.name === a.name ? null : a, bad: "" })}><span className="row-words"><b>{a.title}</b><span>Changed {ago(a.changed)}</span></span><span className="marks">{a.platforms.slice(0, 4).map((p) => <Mark key={p} logo={platform(p)?.logo} name={nameOf(p)} size={18} beside />)}</span></button></li>)}</ul> : <p className="note">None on this machine yet.</p>}</section>
  </aside>;
}

/** What stands under something that grows or shrinks goes along with it. A window made wider or narrower only lays out anew. */
function useBelow(top: RefObject<HTMLElement | null>, from: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = top.current!, go = el.querySelector<HTMLElement>("[data-below]")!; let was = { w: el.offsetWidth, go: go.offsetTop, from: from.current!.offsetTop };
    const look = new ResizeObserver(() => { const now = { w: el.offsetWidth, go: go.offsetTop, from: from.current!.offsetTop }; if (now.w === was.w) { if (now.go !== was.go) carry(go, 0, was.go - now.go); if (now.from !== was.from) carry(from.current!, 0, was.from - now.from); } was = now; }); look.observe(el); return () => look.disconnect();
  }, []);
}
export default function New() {
  const top = useRef<HTMLFormElement>(null), from = useRef<HTMLDivElement>(null); useBelow(top, from);
  const [drag, setDrag] = useState(false), depth = useRef(0), has = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const [job, setJob] = useParam("job"); useEffect(() => { if (job) server.job(job).then((j) => { bring.set({ job: j, bad: "" }); say(j.ask); setJob(undefined); }, () => setJob(undefined)); }, [job]);
  useEffect(() => { void loadAgents(); if (!matchMedia("(pointer: coarse)").matches) document.getElementById("job")?.focus({ preventScroll: true }); }, []);
  return <div className="fresh" onDragEnter={(e) => { if (!has(e)) return; e.preventDefault(); if (depth.current++ === 0) setDrag(true); }} onDragOver={(e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDragLeave={(e) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setDrag(false); } }} onDrop={(e) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setDrag(false); void dropped(e.dataTransfer).then(take); }}>
    <form className="fresh-top" ref={top} onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <div><h1><label htmlFor="job">What is the job?</label></h1><Say /></div><Tray /><Go />
    </form>
    <div className="fresh-from" ref={from}><Library /><Here /></div>
    <AnimatePresence>{drag && <m.div className="drop-over" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .12 }} aria-hidden><b>Drop to add</b></m.div>}</AnimatePresence>
  </div>;
}
