import { useEffect, useMemo, useRef, useState } from "react";
import "./outputs.css";
import type { Step } from "../../../src/blueprint/types.ts";
import { data, notice } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { at as address, go, useParam } from "../lib/route.ts";
import { ago, bytes, cx, many } from "../lib/words.ts";
import { Copy } from "../ui/Copy.tsx";
import { Label } from "../ui/Fields.tsx";
import { Dialog } from "../ui/Float.tsx";
import { Menu } from "../ui/Menu.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Pick } from "../ui/Pick.tsx";
import { Waiting } from "../ui/Table.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { Workflows, type Serves } from "./Canvas.tsx";
import { Carried } from "./Carried.tsx";
import { Changes } from "./Changes.tsx";
import { Choose } from "./Choose.tsx";
import { Compare } from "./Compare.tsx";
import { drawings } from "./drawing.ts";
import { FilesView } from "./FilesView.tsx";
import { Clash, server } from "./server.ts";
import { Checks, Logins, Next } from "./SetUp.tsx";
import type { Kept, OutPlan, OutRow } from "./shapes.ts";
import { choose, hear, open, outs, want, write } from "./state.ts";
import { scriptOf, Voice } from "./Voice.tsx";
import { heavy, KINDS, proved, signs } from "./ways.ts";
import { keep, zip } from "./zip.ts";

type Tab = "it" | "files" | "carried" | "setup" | "changes";

/** Writes the files into a folder on this machine. What is there already is only written over when somebody says so. */
function Save({ row, agent, on, close }: { row: OutRow; agent: string; on: boolean; close: () => void }) {
  const [to, setTo] = useState(`~/patchbay/${agent}-${row.id}`), [bad, setBad] = useState(""), [clash, setClash] = useState<string[]>([]), [busy, setBusy] = useState(false); useEffect(() => { if (on) { setBad(""); setClash([]); } }, [on]);
  const send = async (over: boolean) => { const p = to.trim(); if (!/^[~/]/.test(p)) { setBad("Give the whole path of the folder, from ~ or /."); document.getElementById("out-to")?.focus(); return; } setBusy(true); try { const got = await server.save(agent, row.id, p, over); close(); notice(`${many(got.files, "file")} saved in ${got.path}`); } catch (x) { if (x instanceof Clash) setClash(x.files); else setBad(x instanceof Error ? x.message : String(x)); } setBusy(false); };
  return <Dialog open={on} close={close} title={`Save ${row.name} to a folder`} foot={<><button type="button" className="button button-2" onClick={close}>Cancel</button><button type="button" className="button" aria-disabled={busy} onClick={() => { if (!busy) void send(clash.length > 0); }}>{clash.length ? "Write over them" : "Save"}</button></>}><form onSubmit={(e) => { e.preventDefault(); if (!busy) void send(clash.length > 0); }}><Label id="out-to" says="Folder on this machine" note="It is made if it is not there." bad={bad}>{(p) => <input {...p} data-first className="field out-path" value={to} autoComplete="off" spellCheck={false} onChange={(e) => { setTo(e.target.value); setBad(""); setClash([]); }} />}</Label>{clash.length > 0 && <div className="out-clash" role="alert"><b>{many(clash.length, "file")} there already would be written over:</b><ul>{clash.slice(0, 6).map((f) => <li key={f}>{f}</li>)}</ul>{clash.length > 6 && <p>and {clash.length - 6} more</p>}</div>}</form></Dialog>;
}

/** What only this output lets somebody choose. */
function Own({ row, plan, kept }: { row: OutRow; plan: OutPlan; kept: Kept | null }) {
  const set = outs.use((s) => s.set[row.id]), all = plan.options.flatMap((o) => o.value.is === "choice" ? [{ ...o, of: o.value.of, was: String(kept?.options?.[o.id] ?? o.now ?? o.usual), is: set?.[o.id] ?? String(kept?.options?.[o.id] ?? o.now ?? o.usual) }] : []); if (!all.length) return null;
  return <div className="out-own">{all.map((o) => { const at = o.of.find((c) => c.id === o.is); return <div key={o.id}><span className="out-own-says">{o.label}</span><Pick label={o.label} value={o.is} onChange={(id) => choose(row.id, o.id, id)} options={o.of.map((c) => ({ id: c.id, says: c.label, ...(c.about ? { note: c.about } : {}) }))} /><p>{at?.about}{kept && o.is !== o.was && <> <b>Write again to use this.</b></>}</p></div>; })}</div>;
}
/** Whom a tool calls, in the order it calls them. */
const platformsOf = (steps: Step[]): string[] => [...new Set(steps.flatMap((s) => "call" in s ? [s.call.split(".")[0]!] : "each" in s ? platformsOf(s.do) : []))];
function Target({ row, rows, small }: { row: OutRow; rows: OutRow[]; small: boolean }) {
  const agent = outs.use((s) => s.name), plan = outs.use((s) => s.plans[row.id]), kept = outs.use((s) => s.kept[row.id]), bad = outs.use((s) => s.bads[row.id]), busy = outs.use((s) => s.writing.includes(row.id)), revision = data.use((s) => s.agent?.revision ?? ""), tools = data.use((s) => s.agent?.blueprint.tools), serves = useMemo<Serves>(() => new Map(tools?.map((t) => [t.name, platformsOf(t.steps)])), [tools]), [tabIn, setTab] = useParam("tab"), [file, setFile] = useParam("file"), [flow, setFlow] = useParam("flow"), [other, setOther] = useParam("with"), [saving, setSaving] = useState(false);
  useEffect(() => { void want(row.id); }, [row.id]);
  const all = useMemo(() => kept ? drawings(kept.files) : [], [kept]), script = useMemo(() => kept && row.kind === "voice" ? scriptOf(kept.files) : null, [kept, row.kind]), paper = row.kind === "papers" ? kept?.files.find((f) => f.path.endsWith(".html")) : undefined, second = rows.find((r) => r.id === other && r.id !== row.id), stale = !!kept && kept.revision !== revision, carries = (stale ? plan?.carries : kept?.carries) ?? plan?.carries ?? kept?.carries, bads = carries?.filter(heavy).length ?? 0, thing = all.length ? "Workflows" : script ? "Script" : paper ? "Handbook" : "";
  const tabs = [...(kept && thing ? [{ id: "it" as Tab, says: all.length === 1 ? "Workflow" : thing, ...(all.length > 1 ? { n: all.length } : {}) }] : []), ...(kept ? [{ id: "files" as Tab, says: "Files", n: kept.files.length }] : []), { id: "carried" as Tab, says: "How it is carried" }, { id: "setup" as Tab, says: kept ? "Set it up" : "Logins it needs" }, ...(kept?.before ? [{ id: "changes" as Tab, says: "What differs" }] : [])], tab = tabs.find((t) => t.id === tabIn)?.id ?? tabs[0]!.id, fills = tab === "it" && (all.length > 0 || !!paper) || tab === "files";
  const ends = () => { if (!kept) return; const name = `${agent}-${row.id}`; if (kept.files.length === 1) keep(kept.files[0]!.path.split("/").at(-1)!, kept.files[0]!.text); else keep(`${name}.zip`, zip(kept.files.map((f) => ({ path: `${name}/${f.path}`, text: f.text })))); };
  const size = kept ? kept.files.reduce((n, f) => n + f.text.length, 0) : 0, cannot = row.cannot ?? "", body = cannot && !kept && kept !== undefined ? <div className="out-cannot"><h3>It cannot be written for {row.name} as the agent stands</h3><p>{cannot}</p><Link className="button" to={`/a/${encodeURIComponent(agent)}`}>Open the agent</Link></div> : (!plan && !kept) || kept === undefined ? bad ? <Failed says={bad} again={() => void want(row.id, true)} /> : <Waiting n={9} tall={40} /> : null;
  return <div className="out-target"><header className="out-top"><div className="out-title"><Mark logo={row.logo} name={row.name} size={34} beside /><div><h2>{row.name}</h2><p>{row.for}. {proved(row)}.</p></div></div>
      <div className="out-do">{kept && <>{small ? null : <button type="button" className="quiet" aria-label={`Download, ${bytes(size)}`} title="Download" onClick={ends}><Icon name="tray" /></button>}{!small && kept.files.length === 1 && <Copy text={kept.files[0]!.text} what="the file" />}{!small && <button type="button" className="button button-2" onClick={() => setSaving(true)}>Save to a folder</button>}</>}{small && <Menu label="More" items={[...(kept ? [{ says: "Download", icon: "tray" as const, note: bytes(size), act: ends }, { says: "Save to a folder", icon: "file" as const, act: () => setSaving(true) }] : []), { says: "Compare with another", icon: "sort" as const, act: () => setOther((rows.find((r) => r.kind === row.kind && r.id !== row.id) ?? rows.find((r) => r.id !== row.id))?.id) }]} />}{!cannot && <button type="button" className="button" aria-disabled={busy} onClick={() => { if (!busy) { setTab(undefined); void write(row.id); } }}>{busy ? "Writing" : kept ? "Write again" : "Write it"}</button>}</div>
      <div className={cx("out-know", small && fills && !body && !stale && !cannot && "out-know-off")}>{/* Where it can be chosen, the choice says it. */ !(plan && !cannot && plan.options.some((o) => o.id === "logins")) && <p className={row.each.how === "not" ? "out-loud" : undefined}><b>{signs(row)}.</b>{row.kind !== "papers" && ` ${row.each.says}`}</p>}{kept ? <p role="status">{stale ? <b>The agent has changed since this was written {ago(kept.at)}.</b> : <>Written {ago(kept.at)}, {many(kept.files.length, "file")}, in {kept.path}. The agent has not changed since.</>}{cannot && ` It cannot be written again as the agent stands. ${cannot}`}</p> : null}</div>{plan && !cannot && <Own row={row} plan={plan} kept={kept ?? null} />}</header>
    {second ? <><div className="out-with"><h3>Beside {second.name}</h3><Pick label="Compare with" look="plain" align="end" value={second.id} onChange={(id) => setOther(id)} options={rows.filter((r) => r.id !== row.id).map((r) => ({ id: r.id, says: r.name, logo: <Mark logo={r.logo} name={r.name} size={18} beside />, group: KINDS.find((k) => k.id === r.kind)!.says }))} /><button type="button" className="text" onClick={() => setOther(undefined)}>Back to {row.name}</button></div><div className="out-body"><Compare a={row} b={second} /></div></>
      : <><div className="out-tabs"><Tabs label={`Parts of ${row.name}`} value={tab} onChange={(t) => setTab(t)} tabs={tabs} />{!small && <Pick label="Compare with" look="plain" align="end" value={null} placeholder="Compare with" onChange={(id: string) => setOther(id)} options={rows.filter((r) => r.id !== row.id).map((r) => ({ id: r.id as string, says: r.name, logo: <Mark logo={r.logo} name={r.name} size={18} beside />, group: KINDS.find((k) => k.id === r.kind)!.says }))} />}</div>
        <div className={cx("out-body", fills && !body && "out-fills")} key={tab}>{body ?? (tab === "it" && kept ? all.length ? <Workflows all={all} at={flow} open={(id) => setFlow(id)} serves={serves} /> : script ? <Voice s={script} /> : paper ? <iframe className="out-paper" title={`Handbook of ${agent}`} sandbox="" srcDoc={paper.text} /> : null
          : tab === "files" && kept ? <FilesView files={kept.files} at={file} open={(p) => setFile(p)} small={small} /> : tab === "changes" && kept?.before ? <Changes before={kept.before.files} was={kept.before.carries} now={kept.files} carries={kept.carries} />
          : tab === "setup" ? <Ready kept={kept ?? null} row={row} logins={kept?.logins ?? plan!.logins} /> : <>{bads > 0 && <p className="out-read"><b>{many(bads, "part")} to read before you rely on it.</b></p>}<Carried carries={carries!} /></>)}</div></>}
    <Save row={row} agent={agent} on={saving} close={() => setSaving(false)} /></div>;
}
const Ready = ({ kept, row, logins }: { kept: Kept | null; row: OutRow; logins: Kept["logins"] }) => <div className="out-ready">{kept && kept.next.length > 0 && <section><h3>In this order</h3><Next all={kept.next} /></section>}<section className="out-ready-wide"><h3>Logins to make</h3><Logins all={logins} where={row.name} /></section>{kept && <section><h3>What was checked</h3><Checks all={kept.checked} out={row} /></section>}</div>;

/** Where the agent goes: chosen by kind, written, looked at, and set up. */
export default function Outputs() {
  const name = data.use((s) => s.name), title = data.use((s) => s.agent?.blueprint.title), missing = data.use((s) => s.agentBad), revision = data.use((s) => s.agent?.revision ?? ""), rows = outs.use((s) => s.name === name ? s.rows : null), bad = outs.use((s) => s.bad), [to] = useParam("to"), wide = ui.use((s) => s.wide), scroller = useRef<HTMLDivElement>(null), row = rows?.find((r) => r.id === to), narrow = wide < 1100, lost = !!to && !!rows && !row;
  useEffect(() => { if (name) void open(name); }, [name]); useEffect(hear, []);
  if (missing) return <div className="out-alone"><h1>Not opened</h1><Failed says={missing.says} /></div>;
  const href = (id: string) => address(name, "outputs", { to: id }), head = <div className="out-intro"><h1>Outputs</h1><p className="lead">{title ?? "The agent"}, written out for wherever it is to live.</p></div>;
  if (!rows) return <div className="out-page-one">{head}{bad ? <Failed says={bad} again={() => void open(name, true)} /> : <Waiting n={7} tall={64} />}</div>;
  return <div className={cx("outs", row && "out-two", row && narrow && "out-narrow")}>
    {!(row && narrow) && <div ref={scroller} className="out-left" key="left">{row ? <div className="out-left-top"><h1>Outputs</h1><Link className="text" to={address(name, "outputs")}>See all</Link></div> : <>{head}{lost && <p className="out-lost" role="alert">Nothing is written for that yet. These are the places it can go.</p>}</>}<Choose rows={rows} picked={row?.id ?? ""} revision={revision} href={href} scroller={scroller} /></div>}
    {row && narrow && <div className="out-switch"><h1 className="sr">Outputs</h1><Link className="quiet" to={address(name, "outputs")} aria-label="All outputs"><Icon name="left" /></Link><Pick label="Output" look="plain" value={row.id} onChange={(id) => go(href(id))} options={rows.map((r) => ({ id: r.id, says: r.name, logo: <Mark logo={r.logo} name={r.name} size={18} beside />, group: KINDS.find((k) => k.id === r.kind)!.says }))} /></div>}
    {row && <Target key={row.id} row={row} rows={rows} small={wide < 760} />}</div>;
}
