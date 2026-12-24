import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import "../css/reading.css";
import { data, loadAgents, nameOf, platform } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { face } from "../lib/measure.ts";
import { to, useParam } from "../lib/route.ts";
import { useTravel } from "../lib/travel.ts";
import { ago, bytes, does, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { bring, bundles, chosen, dropped, moved, say, start, take } from "./bring.ts";
import { server, words } from "./server.ts";
import type { Heard, JobRow, Jobs, ReadingRow } from "./shapes.ts";
import { Wires } from "./wires.ts";

const GREY = "#8b8b8b", KINDS = [{ id: "platform", says: "Uses", none: "Which tools" }, { id: "action", says: "Does", none: "What it does" }, { id: "when", says: "When", none: "When it starts" }, { id: "who", says: "Who", none: "Who it is for" }] as const;
const title = (id: string) => { const t = id.replaceAll("-", " "); return t[0]!.toUpperCase() + t.slice(1); };

/** Most that stand side by side under their words. The rest are in the plan. */
const MOST = 10, shown = <T,>(all: T[]) => all.length > MOST ? all.slice(0, MOST - 1) : all;

/** The sentence, and under it what it already says, each thing on a cable from the very words. */
function Say() {
  const text = bring.use((s) => s.say), raw = bring.use((s) => s.heard), of = bring.use((s) => s.of), bad = bring.use((s) => s.bad), wide = ui.use((s) => s.wide), ground = ui.use((s) => s.ground), all = data.use((s) => s.platforms), n = face.use((s) => s.n), small = wide < 860;
  const heard = useMemo(() => moved(raw, of, text), [raw, of, text]), [over, setOver] = useState(""), box = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), mirror = useRef<HTMLDivElement>(null), row = useRef<HTMLUListElement>(null), canvas = useRef<HTMLCanvasElement>(null), places = useRef(new Map<string, [number, number, number, number]>());
  const [wires] = useState(() => new Wires((id) => { const p = places.current.get(id); return p ? [{ x: p[0], y: p[1], dx: 0, dy: 1 }, { x: p[2], y: p[3], dx: 0, dy: -1 }] : null; }, true));
  const cells = useMemo(() => shown(KINDS.flatMap((k): (Heard | typeof KINDS[number])[] => { const mine = heard.filter((h) => h.kind === k.id); return mine.length ? mine : [k]; })), [heard]), colour = (h: Heard) => (h.platform && platform(h.platform)?.logo.colour) || GREY;
  useTravel(row, cells.map((c) => c.id).join());
  useEffect(() => { wires.attach(small ? null : canvas.current); return () => wires.attach(null); }, [wires, small]);
  useEffect(() => wires.setGround(ground), [wires, ground]);
  useLayoutEffect(() => {
    if (small) return; const base = box.current!.getBoundingClientRect(), now = places.current; now.clear();
    for (const el of mirror.current!.querySelectorAll<HTMLElement>("[data-heard]")) { const id = el.dataset.heard!, cell = !now.has(id) && row.current!.querySelector<HTMLElement>(`[data-key="${CSS.escape(id)}"]`), r = el.getClientRects()[0]; if (cell && r) now.set(id, [r.left - base.left + r.width / 2, r.bottom - base.top - 3, cell.offsetLeft + 9, cell.offsetTop + 9]); }
    wires.set(heard.filter((h) => now.has(h.id)).map((h) => ({ id: h.id, colour: colour(h), slack: 6, dashed: h.sure === "guess", dim: !!over && over !== h.id, over: over === h.id })));
  }, [heard, text, over, wide, n, small, all, wires]);
  const pieces = useMemo(() => { const spans = heard.flatMap((h) => h.at.map(([a, b]) => ({ a, b, h }))).sort((x, y) => x.a - y.a), out: ReactNode[] = []; let at = 0; for (const { a, b, h } of spans) { if (a < at) continue; out.push(text.slice(at, a), <span key={`${h.id}-${a}`} data-heard={h.id} style={{ "--wire": colour(h) } as object}>{text.slice(a, b)}</span>); at = b; } return [...out, text.slice(at) + "\u200b"]; }, [heard, text, all]);
  const pick = (h: Heard) => { const el = field.current!, [a, b] = h.at[0]!; el.focus(); el.setSelectionRange(a, b); };
  return <div className="say" ref={box}>
    <div className="say-field"><div className="say-mirror" ref={mirror} aria-hidden>{pieces}</div><textarea ref={field} id="job" value={text} rows={1} spellCheck aria-invalid={!!bad || undefined} aria-describedby={bad ? "job-bad" : undefined} placeholder="Every morning, find customers who are late paying us and send each one a reminder" onChange={(e) => say(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void start(); } }} /></div>
    <canvas ref={canvas} aria-hidden hidden={small} />
    <ul className="heard" ref={row} aria-label="What this says so far">{cells.map((c) => "none" in c ? <li key={c.id} data-key={`none-${c.id}`} className="heard-none"><span className="jack" /><span>{c.none}</span></li> : <li key={c.id} data-key={c.id} style={{ "--wire": colour(c) } as object}><button type="button" onClick={() => pick(c)} onPointerEnter={() => setOver(c.id)} onPointerLeave={() => setOver("")} onFocus={() => setOver(c.id)} onBlur={() => setOver("")}><span className="jack" /><small>{c.kind === "action" ? title(does(c.effect ?? "read")) : KINDS.find((k) => k.id === c.kind)!.says}</small><b>{c.platform && <span data-share={c.platform}><Mark logo={platform(c.platform)?.logo} name={c.says} size={22} beside /></span>}<span>{c.says}</span></b></button></li>)}{heard.length > cells.length && <li key="more" data-key="more" className="heard-none"><span className="jack" /><span>{heard.length - cells.length} more</span></li>}</ul>
  </div>;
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
      {shown.map((b) => line(b.name, <><Sheaf n={b.files.length} /><b>{b.name.split("/").pop()}</b></>, b.folder ? many(b.files.length, "file") : bytes(b.files[0]!.file.size), () => bring.set((s) => ({ files: s.files.filter((f) => !b.files.includes(f)) })), b.name))}
    </ul>
    {list.length > 6 && <button type="button" className="text" onClick={() => setOpen(!open)}>{open ? "Show fewer" : `${list.length - 6} more`}</button>}
  </section>;
}
/** One sheet, or a few behind one another. */
const Sheaf = ({ n }: { n: number }) => <svg width="18" height="18" viewBox="0 0 18 18" fill="var(--ground)" stroke="currentColor" strokeWidth="1.2" aria-hidden>{n > 1 && <path d="M6.500 1.600h9v11.500" fill="none" />}{n > 1 && <path d="M4.500 3.600h9v11.500" fill="none" />}<rect x="2.500" y={n > 1 ? 5.6 : 2.6} width={n > 1 ? 9 : 12} height={n > 1 ? 10.8 : 13.8} rx=".8" /></svg>;

function Go() {
  const text = bring.use((s) => s.say.trim()), files = bring.use((s) => s.files.length), auto = bring.use((s) => s.automation), copy = bring.use((s) => s.copy), busy = bring.use((s) => s.busy), bad = bring.use((s) => s.bad); const has = [text && "what you wrote", files && many(files, "file"), auto && `${auto.name} from ${auto.from}`, copy && `a copy of ${copy.title}`].filter(Boolean) as string[];
  return <div className="new-go"><button type="submit" className="button" aria-disabled={busy || undefined}>{busy ? "Starting" : files ? "Read them" : "Start"}</button>{bad ? <p id="job-bad" className="note note-bad" role="alert"><a href="#job" onClick={(e) => { e.preventDefault(); document.getElementById("job")?.focus(); }}>{bad}</a></p> : <p className="note">{has.length ? `From ${has.length > 1 ? `${has.slice(0, -1).join(", ")} and ${has.at(-1)}` : has[0]}.` : ""}{files ? " Nothing goes into the agent until you keep it." : ""}</p>}</div>;
}

/** Jobs people have asked for, the nearest to the sentence first. */
function Library() {
  const text = useDeferredValue(bring.use((s) => s.say)), chosenJob = bring.use((s) => s.job), wide = ui.use((s) => s.wide), [q, setQ] = useState(""), [area, setArea] = useState(""), [got, setGot] = useState<Jobs | null>(null), [bad, setBad] = useState(""), [tries, again] = useState(0), box = useRef<HTMLUListElement>(null), held = useRef(false), want = q || text;
  useEffect(() => { const stop = new AbortController(), t = setTimeout(() => { if (held.current && !q && got) return; server.jobs(want, area, 24, stop.signal).then((g) => { setGot(g); setBad(""); }, (e) => { if (!stop.signal.aborted) setBad(words(e)); }); }, got ? 420 : 0); return () => { clearTimeout(t); stop.abort(); }; }, [want, area, tries]);
  useTravel(box, got); const near = !q && !!text.trim() && !!got?.of;
  const take = (j: JobRow) => { bring.set({ job: j, bad: "" }); say(j.ask); document.getElementById("job")?.focus(); };
  return <section className="library" aria-labelledby="library"><div className="library-top"><h2 id="library">{near ? "Jobs like yours" : "Jobs to start from"}</h2><Search label="Search jobs" value={q} onChange={setQ} /></div>
    {bad ? <Failed says={bad} again={() => again(tries + 1)} /> : <div className="library-split">
      {wide >= 1100 && <div className="kinds" role="group" aria-label="Kind of work"><button type="button" aria-pressed={!area} onClick={() => setArea("")}><span>All</span></button>{got?.areas.map((a) => <button key={a.id} type="button" aria-pressed={area === a.id} onClick={() => setArea(area === a.id ? "" : a.id)}><span>{title(a.id)}</span><span>{a.n}</span></button>)}</div>}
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

export default function New() {
  const [drag, setDrag] = useState(false), depth = useRef(0), has = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  const [job, setJob] = useParam("job"); useEffect(() => { if (job) server.job(job).then((j) => { bring.set({ job: j, bad: "" }); say(j.ask); setJob(undefined); }, () => setJob(undefined)); }, [job]);
  useEffect(() => { void loadAgents(); if (!matchMedia("(pointer: coarse)").matches) document.getElementById("job")?.focus({ preventScroll: true }); }, []);
  return <div className="new" onDragEnter={(e) => { if (!has(e)) return; e.preventDefault(); if (depth.current++ === 0) setDrag(true); }} onDragOver={(e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDragLeave={(e) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setDrag(false); } }} onDrop={(e) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setDrag(false); void dropped(e.dataTransfer).then(take); }}>
    <form className="new-top" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <div><h1><label htmlFor="job">What is the job?</label></h1><Say /></div><Tray /><Go />
    </form>
    <div className="new-from"><Library /><Here /></div>
    <AnimatePresence>{drag && <m.div className="drop-over" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .12 }} aria-hidden><b>Drop to add</b></m.div>}</AnimatePresence>
  </div>;
}
