import { useDeferredValue, useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import type { Start } from "../../../src/blueprint/types.ts";
import { api, type AgentRow } from "../data/api.ts";
import { change, create, data, loadAgents, notice, platform } from "../data/state.ts";
import { at, go, STEPS } from "../lib/route.ts";
import { engine } from "../data/ui.ts";
import { ago } from "../lib/words.ts";
import { EventPick } from "../app/flow/events.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed, Label, Menu, NumberField, Pick, SavedArea, SavedText, Sure, TimeField } from "../ui/index.ts";
import { PlatformWall } from "./Platforms.tsx";

/** The first page: say what it is for, or open one that is here. */
export function Start({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const agents = data.use((s) => s.agents), bad = data.use((s) => s.agentsBad), job = data.use((s) => s.name ? "" : s.agent?.blueprint.job ?? ""); const [short, setShort] = useState(false), [busy, setBusy] = useState(false), field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { void loadAgents(); }, []);
  const start = async (e?: FormEvent) => { e?.preventDefault(); if (busy) return; if (!job.trim()) { setShort(true); field.current?.focus(); return; } setBusy(true); try { await create(job.trim()); } catch (x) { notice(`Not started. ${x instanceof Error ? x.message : x}`, { bad: true }); setBusy(false); } };
  return <>
    <h1><label htmlFor="job">What is the job?</label></h1>
    <form className="job" onSubmit={start}>
      <textarea id="job" ref={field} className="field grow job-field" rows={3} value={job} aria-invalid={short || undefined} aria-describedby={short ? "job-bad" : undefined} placeholder="Find customers who are late paying us and send each one a reminder" onChange={(e) => { setShort(false); change({ job: e.target.value }); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void start(); }} />
      {short && <p id="job-bad" className="note note-bad" role="alert">Say what the agent is for.</p>}
      <button type="submit" className="button" disabled={busy}>Start</button>
    </form>
    {bad ? <Failed says={bad} again={loadAgents} /> : agents && agents.length > 0 && <section className="sec"><h2>Agents</h2><ul className="rows">{agents.map((a) => <AgentLine key={a.name} a={a} />)}</ul></section>}
    <section className="sec"><h2>Platforms</h2><PlatformWall scroller={scroller} /></section>
  </>;
}
function AgentLine({ a }: { a: AgentRow }) {
  const all = data.use((s) => s.platforms); const how = a.state.problems ? `${a.state.problems} to finish` : a.state.tests ? `${a.state.tests.passed} of ${a.state.tests.of} tests pass` : a.state.written ? "Written" : "";
  return <li><Link className="row agent-row" onClick={(e) => { if (!(e.metaKey || e.ctrlKey || e.shiftKey)) e.currentTarget.querySelectorAll(".marks .mark").forEach((m, i) => { if (a.platforms[i]) engine.bornAt(a.platforms[i], m.getBoundingClientRect()); }); }} to={at(a.name, STEPS.some((s) => s.id === a.state.step) ? a.state.step : "job")}><span className="row-words"><b>{a.title}</b><span>{a.job}</span></span><span className="marks" aria-label={a.platforms.map((p) => platform(p)?.name ?? p).join(", ")}>{all && a.platforms.slice(0, 5).map((p) => <Mark key={p} logo={platform(p)?.logo} name={p} size={20} beside />)}{a.platforms.length > 5 && <small>+{a.platforms.length - 5}</small>}</span><span className="agent-when"><span>{how}</span><small>{ago(a.changed)}</small></span></Link></li>;
}

export const KINDS: { on: Start["on"]; says: string; make: () => Start }[] = [
  { on: "message", says: "When someone writes", make: () => ({ on: "message" }) },
  { on: "schedule", says: "On a schedule", make: () => ({ on: "schedule", cron: "30 8 * * 1-5", zone: Intl.DateTimeFormat().resolvedOptions().timeZone, do: "" }) },
  { on: "event", says: "When something happens in a platform", make: () => ({ on: "event", platform: data.get().agent?.blueprint.platforms[0]?.id ?? "", event: "", do: "" }) },
  { on: "email", says: "When mail arrives", make: () => ({ on: "email", address: "", do: "" }) },
  { on: "file", says: "When a file arrives", make: () => ({ on: "file", where: "", do: "" }) },
  { on: "webhook", says: "When another system calls", make: () => ({ on: "webhook", path: "/start", do: "" }) },
  { on: "agent", says: "When another agent passes work on", make: () => ({ on: "agent" }) },
  { on: "nothing", says: "When something has not happened by a time", make: () => ({ on: "nothing", call: "", cron: "0 17 * * 1-5", zone: Intl.DateTimeFormat().resolvedOptions().timeZone, do: "" }) },
  { on: "condition", says: "When a figure passes a line", make: () => ({ on: "condition", call: "", figure: "", over: 0, every: "1h", do: "" }) },
];
const DAYS = [["*", "Every day"], ["1-5", "Weekdays"], ["1", "Mondays"], ["2", "Tuesdays"], ["3", "Wednesdays"], ["4", "Thursdays"], ["5", "Fridays"], ["6", "Saturdays"], ["0", "Sundays"]] as const;

export default function Job() {
  const b = useDeferredValue(data.use((s) => s.agent?.blueprint)), name = data.use((s) => s.name); if (!b) return <h1>What is the job?</h1>;
  const set = (i: number, s: Start | null) => change({ starts: s ? b.starts.map((x, k) => k === i ? s : x) : b.starts.filter((_, k) => k !== i) }), left = KINDS.filter((k) => k.on !== "message" || !b.starts.some((s) => s.on === "message"));
  return <>
    <h1>What is the job?</h1>
    <div className="form">
      <SavedArea says="Job" value={b.job} save={(job) => change({ job })} />
      <SavedText says="Name" value={b.title} save={(title) => { if (title.trim()) change({ title: title.trim() }); }} />
      <SavedArea says="How it should work" rows={6} value={b.instructions} save={(instructions) => change({ instructions })} placeholder="What it checks first, how it writes, what it leaves to a person" />
    </div>
    <section className="sec" id="starts" data-share="part:starts"><h2>What sets it going</h2>
      <ul className="rows starts">{b.starts.map((s, i) => <li key={`${s.on}-${i}`} className="start"><StartLine s={s} set={(n) => set(i, n)} /><button type="button" className="quiet" aria-label={`Remove: ${KINDS.find((k) => k.on === s.on)?.says}`} onClick={() => set(i, null)}><Icon name="close" size={14} /></button></li>)}</ul>
      <p className="add-one"><Menu label="Add a start" className="button button-2" align="start" items={left.map((k) => ({ says: k.says, act: () => change({ starts: [...b.starts, k.make()] }) }))}><Icon name="plus" />Add</Menu></p>
    </section>
    <section className="sec end"><Sure says="Remove this agent" ask={`Remove ${b.title}? Its files move to agents/.removed.`} yes="Remove" act={() => { api.remove(name).then(() => { notice(`${b.title} removed.`); void loadAgents(); go("/"); }, (e: Error) => notice(`Not removed. ${e.message}`, { bad: true })); }} /></section>
  </>;
}
export function StartLine({ s, set }: { s: Start; set: (s: Start) => void }) {
  const says = KINDS.find((k) => k.on === s.on)!.says, what = "do" in s ? <SavedText says="What it does then" placeholder="Read it, and check that everything is there" value={s.do} save={(v) => set({ ...s, do: v })} /> : null; const list = data.use((x) => x.agent?.blueprint.platforms ?? NONE);
  if (s.on === "message" || s.on === "agent") return <b className="start-says">{says}</b>;
  if (s.on === "schedule" || s.on === "nothing") {
    const [m = "", h = "", dom, mon, days = "*"] = s.cron.split(/\s+/), plain = /^\d+$/.test(m) && /^\d+$/.test(h) && dom === "*" && mon === "*" && DAYS.some(([d]) => d === days);
    return <div className="start-form">{s.on === "nothing" && <><b className="start-says">{says}</b><SavedText says="Read that is made then" placeholder="xero.accounting.payments.list" value={s.call} save={(call) => set({ ...s, call })} /></>}{plain ? <span className="start-two"><Label says="Days">{(p) => <Pick {...p} value={days} options={DAYS.map(([id, says]) => ({ id: id as string, says }))} onChange={(d) => set({ ...s, cron: `${m} ${h} * * ${d}` })} />}</Label><Label says={`Time, ${s.zone.split("/").at(-1)!.replaceAll("_", " ")}`}>{(p) => <TimeField {...p} value={`${h.padStart(2, "0")}:${m.padStart(2, "0")}`} onChange={(v) => { const [H, M] = v.split(":"); set({ ...s, cron: `${+M!} ${+H!} * * ${days}` }); }} />}</Label></span> : <SavedText says="Schedule, as cron" value={s.cron} save={(cron) => set({ ...s, cron })} />}{what}</div>;
  }
  if (s.on === "event") return <div className="start-form"><span className="start-two"><Label says="Platform">{(p) => <Pick {...p} placeholder="Choose" value={s.platform || null} options={(list.some((p) => p.id === s.platform) || !s.platform ? list : [{ id: s.platform }, ...list]).map(({ id }) => ({ id, says: platform(id)?.name ?? id, logo: <Mark logo={platform(id)?.logo} name={id} size={18} beside /> }))} empty="No platforms are plugged in yet." onChange={(id) => { if (id !== s.platform) set({ ...s, platform: id, event: "" }); }} />}</Label><EventPick platform={list.find((p) => p.alias === s.platform)?.id ?? s.platform} name={platform(s.platform)?.name ?? s.platform} value={s.event} save={(event) => set({ ...s, event })} /></span>{what}</div>;
  if (s.on === "condition") { const over = s.over !== undefined; return <div className="start-form"><b className="start-says">{says}</b><SavedText says="Read the figure comes from" placeholder="xero.accounting.accounts.list" value={s.call} save={(call) => set({ ...s, call })} /><span className="start-three"><SavedText says="Figure" placeholder="Balance" value={s.figure} save={(figure) => set({ ...s, figure })} /><Label says="Which way">{(p) => <Pick {...p} value={over ? "over" : "under"} options={WAYS} onChange={(way) => { const { over: a, under: b, ...rest } = s, v = a ?? b ?? 0; set(way === "over" ? { ...rest, over: v } : { ...rest, under: v }); }} />}</Label><Label says="Line">{(p) => <NumberField {...p} any value={s.over ?? s.under ?? 0} onChange={(v) => { if (v !== null) set(over ? { ...s, over: v } : { ...s, under: v }); }} />}</Label></span>{what}</div>; }
  const at = s.on === "email" ? { label: "Address mail is sent to", v: s.address, put: (address: string) => set({ ...s, address }), ex: "accounts@yourfirm.example" } : s.on === "file" ? { label: "Folder it watches", v: s.where, put: (where: string) => set({ ...s, where }), ex: "Invoices/In" } : { label: "Path other systems call", v: s.path, put: (path: string) => set({ ...s, path }), ex: "/start" };
  return <div className="start-form"><b className="start-says">{says}</b><SavedText says={at.label} placeholder={at.ex} value={at.v} save={at.put} />{what}</div>;
}
const NONE: never[] = [], WAYS = [{ id: "over" as const, says: "goes over" }, { id: "under" as const, says: "goes under" }];
