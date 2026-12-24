// The first time somebody is here: one question at a time, each of which can wait. What is answered is kept at once, and
// coming back goes on where it stopped. The platforms picked are plugged in on the board beside it.
import * as m from "motion/react-m";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { addPlatform } from "../data/edit.ts";
import { data, loadParts, nameOf, open, platform, worker } from "../data/state.ts";
import type { JobRow } from "../reading/shapes.ts";
import { say } from "../reading/bring.ts";
import { go, useParam } from "../lib/route.ts";
import { cx, many } from "../lib/words.ts";
import { PlatformWall } from "../steps/Platforms.tsx";
import { Choices } from "../ui/Choice.tsx";
import { Label } from "../ui/Fields.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Pick } from "../ui/Pick.tsx";
import { TimeField } from "../ui/When.tsx";
import { from } from "./api.ts";
import { after, begun, DAYS, fitting, keep, moneyOf, named, PARTS, partsFor, week, type Named, type Part } from "./begun.ts";
import { Slow } from "./Pages.tsx";
import { HOW, SignIn } from "./SignIn.tsx";
import { house, joined, keepHouse, loadHouse, loadJoined } from "./state.ts";
import { setWay, way, type Way } from "./way.ts";
import { MODEL } from "./words.ts";

const e = encodeURIComponent, here = (id: Part) => `/begin?at=${id}`, words = (x: unknown) => x instanceof Error ? x.message : String(x);
const LIST = new Intl.ListFormat("en-GB");
interface Wrong { at: string; says: string }
const uses = () => data.get().agent?.blueprint.platforms.map((p) => p.id) ?? [];

const useParts = () => { const some = data.use((s) => !s.name && !!s.agent?.blueprint.platforms.length); return useMemo(() => partsFor(some), [some]); };

export default function Begin({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const [want] = useParam("at"), kept = begun.use((s) => s.at), id = PARTS.find((p) => p.id === want)?.id ?? kept, parts = useParts(), at = Math.max(0, parts.findIndex((p) => p.id === id)), was = useRef(at), way = at < was.current ? -1 : 1, all = house.use((s) => s.at), bad = house.use((s) => s.bad), rows = data.use((s) => s.platforms);
  useEffect(() => { void loadHouse(); void loadJoined(); open(""); return () => { const { name, agent } = data.get(); if (!name && agent) data.set({ agent: { ...agent, blueprint: { ...agent.blueprint, platforms: [], title: "New agent" } } }); }; }, []);
  useEffect(() => { was.current = at; if (want !== id) go(here(id), "replace"); if (begun.get().at !== id || !begun.get().started) keep({ at: id, over: false }); scroller.current?.scrollTo(0, 0); }, [id, want]);
  // What was picked before stands on the board again, and what is picked now is kept a moment later.
  const picked = data.use((s) => s.name ? undefined : s.agent?.blueprint.platforms), [ready, setReady] = useState(false);
  // An address kept from when there was something to sign in to.
  useEffect(() => { if (ready && id === "signin" && !picked?.length) go(here("view"), "replace"); }, [ready, id, picked]);
  useEffect(() => { if (ready || !all || !rows || !picked) return; setReady(true); const had = (all.house.set["company.platforms"] as string[] | undefined ?? []).filter((p) => platform(p) && !picked.some((x) => x.id === p)); if (had.length) data.set((s) => s.agent && !s.name ? { agent: { ...s.agent, blueprint: { ...s.agent.blueprint, platforms: [...s.agent.blueprint.platforms, ...had.map((p) => ({ id: p, as: "service" as const, auth: "" }))] } } } : {}); }, [all, rows, picked]);
  const list = picked?.map((p) => p.id).join(); useEffect(() => { if (!ready || list === undefined) return; const now = list ? list.split(",") : [], had = house.get().at?.house.set["company.platforms"] as string[] | undefined; if ((had ?? []).join() === list) return; const t = setTimeout(() => void keepHouse({ set: { "company.platforms": now } }).catch(() => {}), 500); return () => clearTimeout(t); }, [list, ready]);
  const View = VIEW[id];
  return <div className="begin"><Along at={at} parts={parts} /><div>{!all ? <><h1>{parts[at]!.name}</h1>{bad ? <Failed says={bad} again={() => void loadHouse()} /> : <Slow />}</> : <m.div key={id} initial={{ opacity: 0, x: 14 * way }} animate={{ opacity: 1, x: 0 }} transition={{ duration: .22, ease: [.2, .7, .3, 1] }}><View scroller={scroller} /></m.div>}</div></div>;
}

/** The questions on one cable: a socket for each, filled when it is answered. */
function Along({ at, parts }: { at: number; parts: ReturnType<typeof partsFor> }) {
  const done = begun.use((s) => s.done);
  return <nav className="begin-line" aria-label="The first questions"><ol>{parts.map((p, i) => <li key={p.id}><Link to={here(p.id)} aria-current={i === at ? "step" : undefined} aria-label={`${p.name}${done.includes(p.id) ? ", answered" : ""}`} title={p.name}><i className={cx("begin-jack", done.includes(p.id) && "begin-in", i === at && "begin-at")} aria-hidden /></Link></li>)}</ol><span aria-hidden>{at + 1} of {parts.length}</span></nav>;
}

interface Asked { id: Part; q: string; says?: ReactNode; /** Its fields are sent with Enter. */ form?: boolean; go?: string; /** Keeps what was answered. Gives what stands in the way of it. */ keep: () => Wrong[] | Promise<Wrong[]>; /** Where it goes from here, when that is not the next question. */ next?: () => string | undefined; later?: string; onLater?: () => boolean; children: ReactNode }
/** One question, and the two ways on from it. */
function Ask({ id, q, says, form, go: onward = "Go on", keep: hold, next, later = "Leave it for later", onLater, children }: Asked) {
  const [bad, setBad] = useState<Wrong[]>([]), [no, setNo] = useState(""), [busy, setBusy] = useState(false), head = useRef<HTMLHeadingElement>(null), sum = useRef<HTMLDivElement>(null), parts = useParts(), before = parts[parts.findIndex((p) => p.id === id) - 1];
  // The first one is not jumped to: whoever comes by the address starts at the top of the page.
  const came = useRef(false); useEffect(() => { if (came.current) return; came.current = true; if (document.activeElement && document.activeElement !== document.body) head.current?.focus({ preventScroll: true }); }, []);
  const on = () => { const to = after(id, uses().length > 0); if (to) go(here(to)); else { keep({ over: true, at: "worker" }); go("/"); } };
  const send = async () => {
    if (busy) return; setBusy(true); setNo("");
    try { const wrong = await hold(); setBad(wrong); if (wrong.length) { requestAnimationFrame(() => sum.current?.focus()); return; } keep({ done: [...new Set([...begun.get().done, id])] }); const to = next?.(); if (to) go(to); else on(); }
    catch (x) { setNo(`Not kept. ${words(x)}`); requestAnimationFrame(() => sum.current?.focus()); } finally { setBusy(false); }
  };
  const inside = <><h1 ref={head} tabIndex={-1}>{q}</h1>{says && <p className="begin-says">{says}</p>}
    <div ref={sum} className="signin-bad" role="alert" tabIndex={-1} hidden={!bad.length && !no}>{no ? <b>{no}</b> : bad.length > 0 && <><b>{bad.length === 1 ? "One thing to put right" : `${bad.length} things to put right`}</b><ul>{bad.map((b) => <li key={b.at}><a className="text" href={`#${b.at}`} onClick={(x) => { x.preventDefault(); document.getElementById(b.at)?.focus(); }}>{b.says}</a></li>)}</ul></>}</div>
    {children}
    <div className="foot begin-foot"><button type={form ? "submit" : "button"} className="button" aria-busy={busy || undefined} onClick={form ? undefined : () => void send()}>{onward}</button><button type="button" className="text" onClick={() => { if (!onLater?.()) on(); }}>{later}</button>{before && <Link className="text begin-back" to={here(before.id)}>Back</Link>}</div></>;
  return form ? <form noValidate onSubmit={(x) => { x.preventDefault(); void send(); }}>{inside}</form> : <div>{inside}</div>;
}

const LOOKS_FOR = "Claude Code and Codex";
function Worker() {
  const all = data.use((s) => s.parts?.workers), found = all?.filter((w) => w.id !== "none"), [pick, setPick] = useState<string | null>(worker() ?? null), [looking, setLooking] = useState(false), on = found?.some((w) => w.id === pick) || pick === "none" ? pick : found?.[0]?.id ?? "none";
  const again = () => { setLooking(true); void loadParts().finally(() => setLooking(false)); };
  return <Ask id="worker" q="Which coding agent does the writing?" says="Most of an agent is made by answering questions. What has to be written as code is given to a coding agent in a terminal on this machine, under the sign-in it already has." keep={() => { try { localStorage.setItem("patchbay.worker", on ?? "none"); } catch { /* It is asked for again next time. */ } return []; }}>
    {!found ? <Slow /> : <>{found.length > 0 ? <Choices label="Coding agent" value={on} onChange={setPick} options={[...found.map((w) => ({ id: w.id as string, says: w.name, note: w.version ? `Version ${w.version}, found on this machine` : "Found on this machine" })), { id: "none", says: "None", note: "Whatever has to be written waits until one is chosen" }]} /> : <p>None was found on this machine. Looked for {LOOKS_FOR}. Everything that needs no code works without one.</p>}
      <p className="begin-more"><button type="button" className="text" aria-busy={looking || undefined} onClick={again}>Look again</button>{found.length > 0 && <span>Looked for {LOOKS_FOR}</span>}</p></>}
  </Ask>;
}

function Models() {
  const all = house.use((s) => s.at!), models = all.models, set = all.house.set["model.through"] as string | undefined, [pick, setPick] = useState<string | null>(null), on = pick ?? set ?? models.find((x) => x.state === "ready")?.through ?? models[0]?.through ?? null, one = models.find((x) => x.through === on), [key, setKey] = useState(""), [bad, setBad] = useState(""), [looking, setLooking] = useState(false), byKey = on === "anthropic" || on === "openai", name = MODEL[on ?? ""] ?? on ?? "";
  const again = () => { setLooking(true); void loadHouse().finally(() => setLooking(false)); };
  return <Ask id="models" form q="How are models reached?" says="An agent thinks with a model. This is the account that is asked and that pays for it. Each agent can have another." keep={async () => {
    setBad(""); if (!on) return []; if (one?.state !== "ready" && byKey) { if (!key.trim()) { setBad(`${name} needs a key.`); return [{ at: "begin-key", says: `The key for ${name} is empty.` }]; } await from.modelKey(on, key.trim()); setKey(""); }
    if (set !== on) await keepHouse({ set: { "model.through": on } }); else if (byKey) await loadHouse(); return [];
  }}>
    <Choices label="How models are reached" value={on} onChange={(v) => { setPick(v); setBad(""); setKey(""); }} options={models.map((x) => ({ id: x.through, says: MODEL[x.through] ?? x.through, note: x.state === "ready" ? x.says ?? "Ready on this machine" : x.through === "anthropic" || x.through === "openai" ? "With a key of the company's own" : "With the cloud account this machine is signed in to" }))} />
    {one && one.state !== "ready" && <div className="begin-under">{byKey ? <Label says={`Key for ${name}`} id="begin-key" bad={bad} note="Kept in this machine's keychain. It is never written to a file or shown again.">{(p) => <input {...p} className="field mono" type="password" value={key} autoComplete="off" spellCheck={false} onChange={(x) => setKey(x.target.value)} />}</Label> : <><p>{name} cannot be reached from this machine yet.{one.says && <> {one.says}, then look again.</>}</p><p className="begin-more"><button type="button" className="text" aria-busy={looking || undefined} onClick={again}>Look again</button></p></>}</div>}
  </Ask>;
}

const listOf = (kind: "currency" | "timeZone") => { try { return Intl.supportedValuesOf(kind); } catch { return kind === "currency" ? ["EUR", "GBP", "USD"] : ["UTC"]; } };
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function Company() {
  const all = house.use((s) => s.at!), had = all.house.set, signs = had["company.signs"] as { name: string; email: string } | "person" | undefined, hours = (had["company.hours"] as string | undefined ?? "09:00-17:00").split("-");
  const [f, set] = useState(() => ({ name: all.house.title, money: had["company.currency"] as string | undefined ?? moneyOf(navigator.language), zone: had["company.zone"] as string | undefined ?? Intl.DateTimeFormat().resolvedOptions().timeZone, days: had["company.week"] as string[] | undefined ?? ["mon", "tue", "wed", "thu", "fri"], from: hours[0]!, to: hours[1]!, who: signs && signs !== "person" ? "other" as const : "person" as "person" | "other", person: signs && signs !== "person" ? signs.name : "", email: signs && signs !== "person" ? signs.email : "" })), [bad, setBad] = useState<Record<string, string>>({}), put = (x: Partial<typeof f>) => set((s) => ({ ...s, ...x }));
  const money = useMemo(() => { const n = new Intl.DisplayNames("en-GB", { type: "currency" }), first = ["GBP", "EUR", "USD"]; return listOf("currency").map((id) => ({ id, says: n.of(id) ?? id, end: id })).sort((a, b) => (first.indexOf(b.id) + 1 ? 1 : 0) - (first.indexOf(a.id) + 1 ? 1 : 0) || a.says.localeCompare(b.says, "en-GB")); }, []), zones = useMemo(() => [...new Set([f.zone, ...listOf("timeZone")])].map((id) => ({ id, says: id.replaceAll("_", " ") })), []);
  return <Ask id="company" form q="What is the company called?" says="Every agent starts from this, so it knows what day it is at work and what an amount is in." keep={async () => {
    const wrong: Wrong[] = []; if (!f.name.trim()) wrong.push({ at: "begin-name", says: "The company has no name yet." }); if (!f.money) wrong.push({ at: "begin-money", says: "No currency is picked." }); if (!f.days.length) wrong.push({ at: "begin-days", says: "No working day is picked." });
    if (f.who === "other") { if (!f.person.trim()) wrong.push({ at: "begin-person", says: "Whoever signs off has no name yet." }); if (!MAIL.test(f.email.trim())) wrong.push({ at: "begin-email", says: "That is not a work email address." }); } setBad(Object.fromEntries(wrong.map((w) => [w.at, w.says]))); if (wrong.length) return wrong;
    await keepHouse({ title: f.name.trim(), set: { "company.currency": f.money, "company.zone": f.zone, "company.week": f.days, "company.hours": `${f.from}-${f.to}`, "company.signs": f.who === "person" ? "person" : { name: f.person.trim(), email: f.email.trim() } } }); return [];
  }}>
    <div className="begin-two"><div className="begin-all"><Label says="Name" id="begin-name" bad={bad["begin-name"]}>{(p) => <input {...p} className="field" value={f.name} autoComplete="organization" onChange={(x) => put({ name: x.target.value })} />}</Label></div>
      <Label says="Currency" id="begin-money" bad={bad["begin-money"]}>{(p) => <Pick {...p} value={f.money} placeholder="Pick one" options={money} search onChange={(v) => put({ money: v })} />}</Label><Label says="Time zone" id="begin-zone">{(p) => <Pick {...p} value={f.zone} options={zones} search onChange={(v) => put({ zone: v })} />}</Label>
      <Label says="Working days" id="begin-days" bad={bad["begin-days"]}>{(p) => <Pick {...p} many value={f.days} says={f.days.length ? week(f.days) : undefined} options={DAYS.map(([id, says]) => ({ id: id as string, says }))} onChange={(v) => put({ days: DAYS.map(([id]) => id as string).filter((d) => v.includes(d)) })} />}</Label>
      <div className="begin-hours"><Label says="From" id="begin-from">{(p) => <TimeField {...p} value={f.from} onChange={(v) => put({ from: v })} />}</Label><Label says="To" id="begin-to">{(p) => <TimeField {...p} value={f.to} onChange={(v) => put({ to: v })} />}</Label></div></div>
    <section className="sec"><h2>Who says yes before money moves or something is deleted?</h2><Choices label="Who says yes" value={f.who} onChange={(who) => put({ who })} options={[{ id: "person", says: "Whoever asked the agent" }, { id: "other", says: "Somebody else", note: "Can be set differently for each agent and each amount" }]} />
      {f.who === "other" && <div className="begin-two begin-under"><Label says="Their name" id="begin-person" bad={bad["begin-person"]}>{(p) => <input {...p} className="field" value={f.person} autoComplete="off" onChange={(x) => put({ person: x.target.value })} />}</Label><Label says="Their work email" id="begin-email" bad={bad["begin-email"]}>{(p) => <input {...p} className="field" type="email" value={f.email} autoComplete="off" onChange={(x) => put({ email: x.target.value })} />}</Label></div>}</section>
  </Ask>;
}

function Places({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const n = data.use((s) => s.agent?.blueprint.platforms.length ?? 0), [open, setOpen] = useState(false), [text, setText] = useState(""), [got, setGot] = useState<Named | null>(null);
  const add = () => { const all = data.get().platforms; if (!all || !text.trim()) return; const read = named(text, all), had = new Set(uses()); for (const p of read.found) if (!had.has(p.id)) addPlatform(p.id); setGot(read); setText([...read.which.map((w) => w.says), ...read.none].join("\n")); };
  const one = (says: string, id: string) => { if (!uses().includes(id)) addPlatform(id); setGot((g) => g && { ...g, which: g.which.filter((w) => w.says !== says) }); setText((t) => t.split("\n").filter((x) => x !== says).join("\n")); };
  return <Ask id="platforms" q="What does the company work with?" says={n ? `${many(n, "platform")} picked.` : "Pick them here, or paste a list. Nothing is signed in to yet."} keep={() => uses().length ? [] : [{ at: "begin-list", says: "No platform is picked yet." }]}>
    {open ? <div className="begin-list"><Label says="Their names" id="begin-list" note="One on each line, or with commas between.">{(p) => <textarea {...p} className="field grow" rows={4} value={text} autoFocus onChange={(x) => setText(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter" && (x.metaKey || x.ctrlKey)) { x.preventDefault(); add(); } }} />}</Label>
      <p className="begin-more"><button type="button" className="button button-2" onClick={add}>Add them</button><button type="button" className="text" onClick={() => { setOpen(false); setGot(null); }}>Close</button></p>
      <div role="status">{got && <>{got.found.length > 0 && <p>{LIST.format(got.found.map((p) => p.name))} {got.found.length === 1 ? "is" : "are"} on the board.</p>}{got.which.map((w) => <p key={w.says} className="begin-which"><span>Which “{w.says}”?</span>{w.of.map((p) => <button key={p.id} type="button" className="button button-2" onClick={() => one(w.says, p.id)}><Mark logo={p.logo} name={p.name} size={16} beside />{p.name}</button>)}</p>)}{got.none.length > 0 && <p>Not known here: {LIST.format(got.none)}. Look for {got.none.length === 1 ? "it" : "them"} below, perhaps under another name.</p>}</>}</div></div>
      : <p className="begin-more"><button type="button" id="begin-list" className="button button-2" onClick={() => setOpen(true)}>Paste a list</button></p>}
    <PlatformWall scroller={scroller} />
  </Ask>;
}

function Signing() {
  const picked = data.use((s) => s.agent?.blueprint.platforms), all = joined.use((s) => s.all), [want, setWant] = useParam("platform"), ids = picked?.map((p) => p.id) ?? [], inside = (id: string) => all?.some((c) => c.platform === id && c.state === "connected") ?? false;
  const left = ids.filter((x) => !inside(x)), id = ids.includes(want) ? want : left[0] ?? ids[0], on = id ? left.filter((x) => x !== id && ids.indexOf(x) > ids.indexOf(id))[0] : undefined, to = (x: string) => `/begin?at=signin&platform=${e(x)}`, row = useRef<HTMLUListElement>(null);
  useEffect(() => { row.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [id]);
  if (!id) return <><h1>Signing in</h1><Slow /></>;
  const name = nameOf(id), open = !inside(id);
  return <Ask key={id} id="signin" q={`Sign in to ${name}`} says="Until you do, an agent is tried on made-up records, so any of these can wait." go={on ? `Go on to ${nameOf(on)}` : "Go on"} keep={() => []} next={() => on ? to(on) : undefined} later={open && on ? `Leave ${name} for later` : "Leave the rest for later"} onLater={() => { if (!open || !on) return false; go(to(on)); return true; }}>
    <ul ref={row} className="begin-row" aria-label="What was picked">{ids.map((x) => { const p = platform(x), c = all?.find((y) => y.platform === x); return <li key={x}><button type="button" aria-current={x === id ? "true" : undefined} aria-label={`${nameOf(x)}, ${c ? HOW[c.state] : "Not signed in"}`} title={`${nameOf(x)}. ${c ? HOW[c.state] : "Not signed in"}`} onClick={() => setWant(x, "push")}>{p && <Mark logo={p.logo} name={p.name} size={26} beside />}{inside(x) && <Icon name="check" size={14} />}</button></li>; })}</ul>
    <SignIn key={id} platform={id} level={2} />
  </Ask>;
}

function View() {
  const kept = way.use((s) => s.way), [pick, setPick] = useState<Way>(kept);
  return <Ask id="view" q="How much do you want to see of an agent?" says="Both are the same agent. You can change over at the top of its pages whenever you like." keep={() => { setWay(pick); return []; }}>
    <Choices label="How much is shown" value={pick} onChange={setPick} options={[{ id: "basic", says: "Basic", note: "What it does, in sentences. Press a word to change it. The rest is set the usual way" }, { id: "advanced", says: "Advanced", note: "Every action, call, right and setting, step by step" }]} /></Ask>;
}

function First() {
  const [text, set] = useState(""), [bad, setBad] = useState(""), [some, setSome] = useState<JobRow[] | null>(null), ids = data.use((s) => s.agent?.blueprint.platforms.map((p) => p.id).join() ?? ""), rows = data.use((s) => !!s.platforms);
  useEffect(() => { if (!rows) return; let on = true; const has = ids.split(",").filter(Boolean); Promise.all(has.length ? has.slice(0, 5).map((p) => from.jobsWith(p)) : [from.jobsWith("")]).then((x) => on && setSome(fitting(x.flatMap((y) => y.jobs), has, 4)), () => on && setSome([])); return () => { on = false; }; }, [ids, rows]);
  const over = () => keep({ over: true, at: "worker" });
  return <Ask id="first" form q="What should the first agent do?" says="Say it as you would to somebody who starts on Monday." go="Start" keep={() => { if (text.trim()) { setBad(""); return []; } setBad("Say what it is for."); return [{ at: "begin-job", says: "Say what it is for, or pick a job below." }]; }} next={() => { over(); say(text.trim()); return "/new"; }} later="Not now">
    <Label says="The job" id="begin-job" bad={bad}>{(p) => <textarea {...p} className="field grow job-field" rows={3} value={text} placeholder="Chase customers who are late paying" onChange={(x) => set(x.target.value)} onKeyDown={(x) => { if (x.key === "Enter" && (x.metaKey || x.ctrlKey)) { x.preventDefault(); x.currentTarget.form?.requestSubmit(); } }} />}</Label>
    <section className="sec"><h2>Jobs others wanted done{ids && " on these platforms"}</h2>{!some ? <Slow /> : some.length ? <ul className="begin-jobs">{some.map((j) => <li key={j.id}><Link to={`/new?job=${e(j.id)}`} onClick={over}>{j.ask}</Link></li>)}</ul> : <p className="note">None that fit.</p>}<p className="begin-more"><Link className="text" to="/library">All jobs</Link></p></section>
  </Ask>;
}

const VIEW: Record<Part, (p: { scroller: RefObject<HTMLDivElement | null> }) => ReactNode> = { worker: Worker, models: Models, company: Company, platforms: Places, signin: Signing, view: View, first: First };
