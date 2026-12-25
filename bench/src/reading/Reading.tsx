import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import "../css/reading.css";
import { data, loadAgents, notice, platform } from "../data/state.ts";
import { everything, guide } from "../data/guide.ts";
import { ui } from "../data/ui.ts";
import { onWith, way } from "../app/way.ts";
import { go, to, where } from "../lib/route.ts";
import { cx, many } from "../lib/words.ts";
import { Sheet } from "../ui/Float.tsx";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { dropped, send } from "./bring.ts";
import { Icon } from "../ui/Icon.tsx";
import { Both } from "./Both.tsx";
import { Files } from "./Files.tsx";
import { Findings, platformOf } from "./Findings.tsx";
import { undecided, WAYS } from "./links.ts";
import { Page } from "./Page.tsx";
import { server, words } from "./server.ts";
import { sight, spots } from "./spots.ts";
import { hear, open, reading, show } from "./state.ts";
import type { Pin } from "../board/rope.ts";
import { Wires, type Wire } from "./wires.ts";

const INK = { light: "#2a2a2a", dark: "#d6d6d6" }, GREY = { light: "#9a9a9a", dark: "#8a8a8a" }, /** Two ends further apart than this are joined only when picked: a cable straight down the edge looks like a scroll bar. */ STEEP = 340;
/** One cable for each finding and line, from the page to the list. Solid: written. Grey: done. Broken: done otherwise. */
function Cables() {
  const found = reading.use((s) => s.at!.found), order = reading.use((s) => s.order), file = reading.use((s) => s.file), text = reading.use((s) => !!s.texts[s.file]), pick = reading.use((s) => s.pick), line = reading.use((s) => s.line), ground = ui.use((s) => s.ground), canvas = useRef<HTMLCanvasElement>(null), picked = useRef(""), ends = useRef(new Map<string, [string, string]>());
  const [wires] = useState(() => new Wires((id) => {
    const it = ends.current.get(id); if (!it) return null; const { page, found: list, left, file: of } = spots, [find, at] = it, y = page.at.get(at), z = list.at.get(find); if (y === undefined || z === undefined) return null;
    const a = y - page.scroll + page.top, b = z - list.scroll + list.top, seen = !sight(page, y) && !sight(list, z) && (picked.current === find || Math.abs(a - b) < STEEP), pins: [Pin, Pin] = [{ x: page.x - left, y: a, dx: 1, dy: 0 }, { x: list.x - left, y: b, dx: -1, dy: 0 }];
    return seen && of ? pins : [...pins, true];
  }, true));
  useEffect(() => { spots.wake = () => wires.wake(); spots.nudge = (dy) => wires.nudge(dy); wires.attach(canvas.current); const size = new ResizeObserver(() => { spots.left = canvas.current ? canvas.current.offsetLeft + (canvas.current.parentElement?.offsetLeft ?? 0) : 0; wires.wake(); }); size.observe(canvas.current!); return () => { spots.wake = () => {}; spots.nudge = () => {}; size.disconnect(); wires.attach(null); }; }, [wires]);
  useEffect(() => wires.setGround(ground), [wires, ground]);
  useLayoutEffect(() => {
    picked.current = pick; ends.current.clear(); const by = new Map(found.map((f) => [f.id, f])), out: Wire[] = []; if (text) for (const o of order) { const f = by.get(o.id); if (!f) continue; const own = platform(platformOf(f) ?? "")?.logo.colour, seen = new Set<string>(); for (const way of WAYS) for (const p of f[way]) { if (p.source !== file || seen.has(p.at) || out.length > 180) continue; seen.add(p.at); const id = `${file}|${f.id}|${p.at}`; ends.current.set(id, [f.id, p.at]); out.push({ id, colour: own ?? (way === "written" || pick === f.id ? INK : GREY)[ground], dashed: way === "otherwise", dim: pick ? pick !== f.id : !!line && line !== p.at, over: pick === f.id, slack: 8 }); } }
    wires.set(out);
  }, [found, order, file, text, pick, line, ground, wires]);
  return <div className="rd-between"><canvas ref={canvas} className="rd-cables" aria-hidden /><Beyond /></div>;
}

/** What the picked finding came from that is out of sight just now: how many places, and which way. Told by hand, so a scroll draws nothing again. */
function Beyond() {
  const pick = reading.use((s) => s.pick), file = reading.use((s) => s.file), text = reading.use((s) => !!s.texts[s.file]), found = reading.use((s) => s.at!.found), up = useRef<HTMLButtonElement>(null), down = useRef<HTMLButtonElement>(null), next = useRef({ up: "", down: "" });
  const lines = useMemo(() => { const f = pick ? found.find((x) => x.id === pick) : undefined; return f ? [...new Set(WAYS.flatMap((w) => f[w]).filter((p) => p.source === file).map((p) => p.at))] : []; }, [pick, file, found]);
  useEffect(() => {
    const put = (el: HTMLButtonElement | null, n: number, way: string) => { if (!el) return; const on = n > 0; el.dataset.on = String(on); el.tabIndex = on ? 0 : -1; el.setAttribute("aria-hidden", String(!on)); if (!on) return; const says = String(n), b = el.querySelector("b")!; if (b.textContent !== says) { b.textContent = says; el.setAttribute("aria-label", `${many(n, "more place")} ${way}`); } };
    const tell = () => { let a = 0, b = 0, ya = -1, yb = 1e9; if (spots.file === file) for (const at of lines) { const y = spots.page.at.get(at); if (y === undefined) continue; const s = sight(spots.page, y); if (s < 0) { a++; if (y > ya) { ya = y; next.current.up = at; } } else if (s > 0) { b++; if (y < yb) { yb = y; next.current.down = at; } } } put(up.current, a, "above"); put(down.current, b, "below"); };
    spots.tell = tell; tell(); return () => { spots.tell = () => {}; };
  }, [lines, file, text]);
  const it = (way: "up" | "down", ref: typeof up) => <button ref={ref} type="button" className={`rd-beyond rd-beyond-${way}`} data-on="false" tabIndex={-1} aria-hidden="true" onClick={() => show(file, next.current[way], true)}><Icon name={way} size={14} /><b /></button>;
  return <>{it("up", up)}{it("down", down)}</>;
}

const PART: Record<string, string> = { reading: "Reading the files", cases: "Reading what was said", rules: "Finding what holds", testing: "Testing it on what was kept back", tests: "Writing tests" };
function Bar({ files }: { files: boolean }) {
  const at = reading.use((s) => s.at)!, part = reading.use((s) => s.part), running = at.state === "running" || at.state === "waiting" && at.sources.length > 0, read = at.sources.filter((s) => s.state === "read").length, n = part?.of ? (part.done ?? 0) / part.of : at.sources.length ? read / at.sources.length : 0;
  return <header className="rd-bar-top"><h1>{at.title}</h1>{files && <button type="button" className="button button-2" aria-haspopup="dialog" onClick={() => reading.set({ files: true })}>Files</button>}
    <p role="status">{running ? <>{part ? PART[part.part] : `Read ${read} of ${at.sources.length}`}{part?.of ? `, ${part.done ?? 0} of ${part.of}` : ""}</> : at.state === "failed" ? part?.says ?? "The reading stopped before it was done. What was found so far is here." : at.reader.by === "patterns" ? "Read without a model: only sums, times, “must”, “never” and who approves were looked for." : `${many(at.sources.length, "file")}, ${many(at.found.length, "finding")}`}</p>
    <span className="rd-progress" aria-hidden style={{ opacity: running ? 1 : 0 }}><i style={{ transform: `scaleX(${n.toFixed(4)})` }} /></span></header>;
}

/** What was kept, and on to the agent. */
function Foot() {
  const at = reading.use((s) => s.at)!, saving = reading.use((s) => s.saving), basic = way.use((s) => s.way), [busy, setBusy] = useState(false), left = undecided(at.found).length, out = at.found.filter((f) => f.decided?.is === "left out").length, taken = at.untaken?.filter((u) => u.decided?.is === "kept").length ?? 0, kept = at.found.length - left - out + taken, done = at.state === "done", [bad, setBad] = useState("");
  const make = async () => {
    if (busy) return; if (!kept) { setBad("Keep something first. An agent is made only from what you keep."); return; } if (saving) { setBad("Still saving. Try again in a moment."); return; } setBusy(true); setBad("");
    try { const { agent, plan } = await server.agent(at.name), name = agent.blueprint.name; data.set({ name, agent, sketch: null, agentBad: null, picked: [] }); guide.set({ name, plan, off: everything(plan).filter((i) => i.sure === "guess").map((i) => i.id), laid: 0, where: null, bad: "", busy: false, again: "", rest: "" }); void loadAgents(); go(onWith(name)); } catch (e) { setBad(`Not made. ${words(e)}`); } setBusy(false);
  };
  // Notices stand above this bar: its height is told to the page while it is there.
  const bar = useRef<HTMLDivElement>(null), some = at.found.length > 0; useEffect(() => { const el = bar.current, root = document.documentElement.style; if (!el) return; const size = new ResizeObserver(() => root.setProperty("--rd-foot", `${el.offsetHeight}px`)); size.observe(el); return () => { size.disconnect(); root.removeProperty("--rd-foot"); }; }, [some]);
  if (!some) return null; const told = [`${kept} kept`, out && `${out} left out`, left && `${left} not decided`].filter(Boolean).join(", ");
  return <div ref={bar} className="rd-go" data-stays="foot"><p>{told}.{left > 0 && kept > 0 && " What is not decided stays here and does not go in."}</p>{at.agent ? <><Link className="button" to={onWith(at.agent, basic)}>Open the agent</Link><button type="button" className="button button-2" aria-disabled={busy || undefined} onClick={() => void make()}>Make another</button></> : <button type="button" className="button" aria-disabled={busy || undefined} onClick={() => void make()}>{busy ? "Making the plan" : done ? "Make the agent" : "Make it from what is kept so far"}</button>}{bad && <p className="note note-bad" role="alert">{bad}</p>}</div>;
}

export default function Reading() {
  const name = where.use((s) => s.route.reading ?? ""), at = reading.use((s) => s.name === name ? s.at : null), bad = reading.use((s) => s.bad), wide = ui.use((s) => s.wide), tab = reading.use((s) => s.tab), files = reading.use((s) => s.files), body = useRef<HTMLDivElement>(null), filesBox = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), page = useRef<HTMLDivElement>(null), found = useRef<HTMLDivElement>(null), [drag, setDrag] = useState(false), depth = useRef(0), has = (e: DragEvent) => e.dataTransfer.types.includes("Files");
  useEffect(() => { if (name) void open(name); return hear(); }, [name]); const three = wide >= 1180, one = wide < 860, ready = !!at; useLayoutEffect(() => { spots.box = body.current; return () => { spots.box = null; }; }, [ready, one]);
  const foot = useMemo(() => <Foot />, []);
  if (bad && !at) return <div className="rd-alone">{bad.lost ? <><h1>Nothing is being read here</h1><p className="lead">There is no reading by this name. It may have been removed.</p><Link className="button" to={to("new")}>Start a new agent</Link></> : <><h1>Not opened</h1><Failed says={bad.says} again={() => void open(name, true)} /></>}</div>;
  if (!at) return <div className="rd-alone"><h1 className="sr">Reading</h1><p className="slow" role="status">Opening</p></div>;
  const drop = async (e: DragEvent) => { if (!has(e)) return; e.preventDefault(); depth.current = 0; setDrag(false); const some = await dropped(e.dataTransfer); if (some.length) { notice(`Bringing in ${many(some.length, "file")}`); await send(name, some); void open(name); } };
  const pageBox = <div ref={page} className="rd-page" tabIndex={-1}><Page scroller={page} /></div>, foundBox = <div ref={found} className="rd-side" tabIndex={-1}><Findings scroller={found} foot={foot} /></div>;
  return <div className="rd" onDragEnter={(e) => { if (!has(e)) return; e.preventDefault(); if (depth.current++ === 0) setDrag(true); }} onDragOver={(e) => { if (has(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }} onDragLeave={(e) => { if (has(e) && --depth.current <= 0) { depth.current = 0; setDrag(false); } }} onDrop={(e) => void drop(e)}>
    <Bar files={!three && !one} />
    {one ? <div className="rd-one"><Tabs label="Parts of the reading" value={tab} onChange={(t) => reading.set({ tab: t })} tabs={[{ id: "files", says: "Files", n: at.sources.length }, { id: "page", says: "Page" }, { id: "found", says: "Found", n: at.found.length }]} /><div className="rd-body" ref={body}><div className={cx("rd-pane", tab !== "files" && "rd-hide")} ref={filesBox}><Files scroller={filesBox} /></div><div className={cx("rd-hold", tab !== "page" && "rd-hide")}>{pageBox}</div><div className={cx("rd-hold", tab !== "found" && "rd-hide")}>{foundBox}</div></div></div>
      : <div className={cx("rd-body", three && "rd-three")} ref={body}>{three && <div className="rd-pane" ref={filesBox}><Files scroller={filesBox} /></div>}{pageBox}<Cables />{foundBox}</div>}
    {!three && !one && <Sheet open={files} close={() => reading.set({ files: false })} title="Files"><div className="rd-pane" ref={panel}><Files scroller={panel} /></div></Sheet>}
    <Both /><AnimatePresence>{drag && <m.div className="drop-over" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .12 }} aria-hidden><b>Drop to read these too</b></m.div>}</AnimatePresence>
  </div>;
}
