// What the company says once: about itself, for all its agents, who may open these pages; and how they look on this machine.
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { data, loadParts, notice, quiet, worker } from "../data/state.ts";
import { setGround, ui } from "../data/ui.ts";
import { useParam } from "../lib/route.ts";
import { Choices, Switch } from "../ui/Choice.tsx";
import { Label, Sure } from "../ui/Fields.tsx";
import { Sheet } from "../ui/Float.tsx";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Pick } from "../ui/Pick.tsx";
import { Tabs } from "../ui/Tabs.tsx";
import { from } from "./api.ts";
import { useCompany, Wrongs, type Wrong } from "./Company.tsx";
import { Options } from "./Options.tsx";
import { Slow } from "./Pages.tsx";
import { again as playAgain, want, wanted } from "./start/sound.ts";
import { house, keepHouse, loadHouse } from "./state.ts";
import { Team } from "./Team.tsx";
import { setWay, way } from "./way.ts";
import { MODEL } from "./words.ts";

const PARTS = [{ id: "company", says: "Company" }, { id: "agents", says: "All agents" }, { id: "models", says: "Models" }, { id: "people", says: "People" }, { id: "privacy", says: "Privacy" }, { id: "machine", says: "This machine" }, { id: "look", says: "Look" }] as const;
type Part = (typeof PARTS)[number]["id"]; const words = (x: unknown) => x instanceof Error ? x.message : String(x);
/** Groups of settings that have a page of their own here. */
const PRIVACY = ["privacy", "memory", "records"], MODELS = ["model", "calls"];

export default function Settings() {
  const [show, setShow] = useParam("part"), part: Part = PARTS.find((p) => p.id === show)?.id ?? "company", at = house.use((s) => !!s.at), bad = house.use((s) => s.bad); useEffect(() => { void loadHouse(); }, []);
  // What is only on this machine needs nothing from the server.
  const own = part === "machine" ? <Machine /> : part === "look" ? <Look /> : null;
  return <><div className="place-top"><div><h1>Settings</h1><p className="place-says">What every agent made here starts from, and how this looks to you.</p></div></div>
    <Tabs label="Settings" value={part} onChange={(v) => setShow(v === "company" ? undefined : v)} tabs={[...PARTS]}><div className="set">{own ?? (!at ? bad ? <Failed says={bad} again={() => void loadHouse()} /> : <Slow /> : part === "company" ? <Company /> : part === "agents" ? <Options key="agents" find not={[...PRIVACY, ...MODELS]} /> : part === "models" ? <Models /> : part === "people" ? <Team /> : <Options key="privacy" only={PRIVACY} />)}</div></Tabs></>;
}

function Company() {
  const at = house.use((s) => s.at!.house), all = data.use((s) => s.platforms), [has, setHas] = useState(() => at.set["company.platforms"] as string[] | undefined ?? []), logos = useMemo(() => (all ?? []).map((p) => ({ id: p.id, says: p.name, logo: <Mark logo={p.logo} name={p.name} size={18} beside /> })), [all]);
  const { fields, keep } = useCompany(<div className="set-has"><Label says="Platforms it works with" id="set-has">{(p) => <Pick {...p} many search value={has} options={logos} busy={!all} placeholder="None picked" onChange={setHas} />}</Label></div>), [bad, setBad] = useState<Wrong[]>([]), [no, setNo] = useState(""), [busy, setBusy] = useState(false), sum = useRef<HTMLDivElement>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (busy) return; const was = house.get().at!.house; setBusy(true); setNo("");
    try {
      const wrong = await keep(); setBad(wrong); if (wrong.length) { requestAnimationFrame(() => sum.current?.focus()); return; } await keepHouse({ set: { "company.platforms": has } });
      const back = Object.fromEntries(Object.keys(house.get().at!.house.set).filter((k) => k.startsWith("company.")).map((k) => [k, was.set[k] ?? null])); notice("Saved", { undo: () => { quiet(); void keepHouse({ title: was.title, set: back }).catch((x) => notice(`Not undone. ${words(x)}`, { bad: true })); } });
    } catch (x) { setNo(`Not saved. ${words(x)}`); requestAnimationFrame(() => sum.current?.focus()); } finally { setBusy(false); }
  };
  return <form className="set-form" noValidate onSubmit={(e) => void save(e)}><div ref={sum} className="signin-bad" role="alert" tabIndex={-1} hidden={!bad.length && !no}>{no ? <b>{no}</b> : bad.length > 0 && <Wrongs bad={bad} />}</div>{fields}<p className="set-save"><button className="button" aria-busy={busy || undefined}>Save</button></p></form>;
}

const STATE = { ready: "Ready", "not signed in": "Not signed in", "not looked": "Not looked at yet" } as const, KEYED = ["anthropic", "openai"];
function Models() {
  const models = house.use((s) => s.at!.models), [open, setOpen] = useState<string | null>(null), [looking, setLooking] = useState(false), look = () => { setLooking(true); void loadHouse().finally(() => setLooking(false)); };
  return <><section aria-labelledby="ways"><div className="opts-top"><h2 id="ways">How they are reached</h2><button type="button" className="text" aria-busy={looking || undefined} onClick={look}>Look again</button></div>
    <ul className="ways">{models.map((x) => <li key={x.through}><b>{MODEL[x.through] ?? x.through}</b><span>{STATE[x.state]}{x.says && !(KEYED.includes(x.through) && x.state !== "ready") && <small>{x.says}</small>}</span>{KEYED.includes(x.through) && <button type="button" className="button button-2" onClick={() => setOpen(x.through)}>{x.state === "ready" ? "Change the key" : "Give a key"}</button>}</li>)}</ul></section>
    <section className="opts-next"><Options only={MODELS} /></section><Key of={open} ready={models.find((x) => x.through === open)?.state === "ready"} close={() => setOpen(null)} /></>;
}
function Key({ of, ready, close }: { of: string | null; ready: boolean; close: () => void }) {
  const [last, keep] = useState(of), [had, setHad] = useState(ready), [key, setKey] = useState(""), [bad, setBad] = useState(""), [busy, setBusy] = useState(false), field = useRef<HTMLInputElement>(null); useEffect(() => { setKey(""); setBad(""); if (of) { keep(of); setHad(ready); } }, [of]); const x = of ?? last; if (!x) return null; const name = MODEL[x] ?? x;
  const act = async (what: () => Promise<unknown>, says: string) => { setBusy(true); try { await what(); setKey(""); await loadHouse(); close(); notice(says); } catch (e) { setBad(words(e)); field.current?.focus(); } finally { setBusy(false); } };
  const save = () => { if (!key.trim()) { setBad("There is no key in that."); field.current?.focus(); return; } void act(() => from.modelKey(x, key.trim()), `The key for ${name} is kept`); };
  return <Sheet open={!!of} close={close} title={`Key for ${name}`} note="It goes to this machine's keychain. It is never written to a file or shown again." keep={!!key} foot={<button type="button" className="button" aria-busy={busy || undefined} onClick={save}>Keep it</button>}>
    <form className="opt-one" onSubmit={(e) => { e.preventDefault(); save(); }}><Label says="Key" id="set-key" bad={bad}>{(p) => <input {...p} ref={field} className="field mono" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => { setKey(e.target.value); setBad(""); }} />}</Label>{had && <div><Sure says="Take the key out" ask={`Agents that ask ${name} stop answering.`} yes="Take it out" act={() => void act(() => from.dropModelKey(x), `The key for ${name} is gone from this machine`)} /></div>}</form></Sheet>;
}

function Machine() {
  const found = data.use((s) => s.parts?.workers), some = found?.filter((w) => w.id !== "none") ?? [], [pick, setPick] = useState<string | null>(worker() ?? null), [looking, setLooking] = useState(false), on = pick === "none" || some.some((w) => w.id === pick) ? pick : some[0]?.id ?? "none";
  return <><section aria-labelledby="hand"><div className="opts-top"><div><h2 id="hand">Coding agent</h2><p className="place-says">It writes what has to be code, in a terminal on this machine.</p></div><button type="button" className="text" aria-busy={looking || undefined} onClick={() => { setLooking(true); void loadParts(true).finally(() => setLooking(false)); }}>Look again</button></div>
    {!found ? <Slow /> : some.length ? <Choices label="Coding agent" value={on} onChange={(v) => { setPick(v); try { localStorage.setItem("patchbay.worker", v); } catch { /* It is asked for again next time. */ } }} options={[...some.map((w) => ({ id: w.id as string, says: w.name, note: w.version ? `Version ${w.version}` : undefined })), { id: "none", says: "None", note: "Whatever has to be written waits until one is chosen" }]} /> : <p>Neither Claude Code nor Codex was found. Everything that needs no code works without one.</p>}</section>
    <section className="opts-next" aria-labelledby="first"><h2 id="first">First questions</h2><p className="place-says">What was asked the first time. Your answers are filled in.</p><p className="begin-more"><Link className="button button-2" to="/begin?at=worker">Go through them again</Link></p></section></>;
}

function Look() {
  const ground = ui.use((s) => s.want), kept = way.use((s) => s.way), [loud, setLoud] = useState(wanted);
  return <div className="set-look"><section aria-labelledby="ground"><h2 id="ground">Light or dark</h2><Choices look="line" label="Light or dark" value={ground} onChange={setGround} options={[{ id: "system", says: "As the machine" }, { id: "light", says: "Light" }, { id: "dark", says: "Dark" }]} /></section>
    <section aria-labelledby="much"><h2 id="much">Agents open in</h2><Choices look="line" label="Agents open in" value={kept} onChange={setWay} options={[{ id: "basic", says: "Basic" }, { id: "advanced", says: "Advanced" }]} /></section>
    <section aria-labelledby="opening"><h2 id="opening">Opening</h2><Switch on={loud} set={(on) => { setLoud(on); want(on); }} label="Sound" says="Sound" /><p><button type="button" className="text" onClick={playAgain}>Play it again</button></p></section></div>;
}
