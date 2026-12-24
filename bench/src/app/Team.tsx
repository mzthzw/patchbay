// Who else may open these pages and what they may do there, and the people of the company an agent can ask.
import { useEffect, useRef, useState } from "react";
import type { Guest, Right } from "../../../src/server/api.ts";
import { data, notice } from "../data/state.ts";
import { ago } from "../lib/words.ts";
import { Choices } from "../ui/Choice.tsx";
import { CopyLine } from "../ui/Copy.tsx";
import { Label, Sure } from "../ui/Fields.tsx";
import { Sheet } from "../ui/Float.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Pick } from "../ui/Pick.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { from, type Settings } from "./api.ts";
import { house } from "./state.ts";
import { Who } from "./Who.tsx";

type May = Guest["may"]; const words = (x: unknown) => x instanceof Error ? x.message : String(x);
const Mays = ({ may }: { may: May }) => { const all = may["*"], some = Object.entries(may).filter(([a, r]) => a !== "*" && r !== all); return <>{all === "change" ? "Change every agent" : all === "try" ? "Try every agent" : !some.length && "Nothing"}{some.map(([a, r], i) => <span key={a}>{(all || i > 0) && ", "}{i || all ? r : r === "try" ? "Try" : "Change"} <Who name={a} /></span>)}</>; };
const COLUMNS: Column<Guest>[] = [{ id: "name", head: "Name", width: "minmax(160px, 1fr)", cell: (g) => <b>{g.name}</b>, by: (g) => g.name }, { id: "may", head: "May", width: "minmax(220px, 2fr)", cell: (g) => <span><Mays may={g.may} /></span> }, { id: "last", head: "Last here", width: "150px", cell: (g) => g.last ? ago(Date.parse(g.last)) : "Not yet", by: (g) => g.last ?? "" }];
type Person = Settings["people"][number];
const PEOPLE: Column<Person>[] = [{ id: "name", head: "Name", width: "minmax(160px, 1fr)", cell: (p) => <b>{p.name}</b>, by: (p) => p.name }, { id: "email", head: "Address", width: "minmax(200px, 1.4fr)", cell: (p) => p.email ?? "", by: (p) => p.email ?? "" }, { id: "groups", head: "Groups", width: "minmax(160px, 1fr)", cell: (p) => p.groups.join(", "), by: (p) => p.groups.join() }];

export function Team() {
  const [all, set] = useState<Guest[] | null>(null), [bad, setBad] = useState(""), [n, again] = useState(0), [open, setOpen] = useState<Guest | "new" | null>(null), people = house.use((s) => s.at!.people); useEffect(() => { let on = true; from.guests().then((x) => { if (on) { set(x); setBad(""); } }, (e) => on && setBad(words(e))); return () => { on = false; }; }, [n]);
  return <><section aria-labelledby="guests"><div className="opts-top"><div><h2 id="guests">Who else can open this</h2><p className="place-says">Each has an address of their own. What they try, they try with their own sign-ins.</p></div><button type="button" className="button" onClick={() => setOpen("new")}>Add somebody</button></div>
    {bad && !all ? <Failed says={bad} again={() => again(n + 1)} /> : <Table label="Who else can open this" rows={all ?? []} busy={!all} columns={COLUMNS} id={(g) => g.id} open={setOpen} opens={(g) => `Change what ${g.name} may do`} phone={(g) => <><b>{g.name}</b><small><Mays may={g.may} /></small></>} empty="Nobody else yet." />}</section>
    {people.length > 0 && <section className="opts-next" aria-labelledby="asked"><h2 id="asked">Who an agent can ask</h2><Table label="People of the company" rows={people} columns={PEOPLE} id={(p) => p.id} phone={(p) => <><b>{p.name}</b><small>{p.groups.join(", ")}</small></>} /></section>}
    <One of={open} close={() => setOpen(null)} done={() => again((x) => x + 1)} /></>;
}

function One({ of, close, done }: { of: Guest | "new" | null; close: () => void; done: () => void }) {
  const [last, keep] = useState(of), [turn, setTurn] = useState(0); useEffect(() => { if (of) { keep(of); setTurn((n) => n + 1); } }, [of]); const x = of ?? last; return x ? <Edit key={`${x === "new" ? x : x.id} ${turn}`} g={x === "new" ? null : x} open={!!of} close={close} done={done} /> : null;
}
const RIGHTS = [{ id: "try" as const, says: "Try" }, { id: "change" as const, says: "Change" }];
function Edit({ g, open, close, done }: { g: Guest | null; open: boolean; close: () => void; done: () => void }) {
  const agents = data.use((s) => s.agents), [name, setName] = useState(g?.name ?? ""), [may, setMay] = useState<May>(g?.may ?? { "*": "try" }), [bad, setBad] = useState(""), [no, setNo] = useState(""), [busy, setBusy] = useState(false), [address, setAddress] = useState(""), field = useRef<HTMLInputElement>(null), some = Object.keys(may).filter((a) => a !== "*");
  const change = (a: string, r: Right | null) => setMay((m) => { const { [a]: _, ...rest } = m; return r ? { ...rest, [a]: r } : rest; });
  const act = async (what: () => Promise<unknown>) => { setBusy(true); setNo(""); try { await what(); done(); return true; } catch (e) { setNo(words(e)); return false; } finally { setBusy(false); } };
  const save = async () => { if (!name.trim()) { setBad("Say who it is."); field.current?.focus(); return; } if (g) { if (await act(() => from.changeGuest(g.id, { name: name.trim(), may }))) close(); } else await act(async () => { const made = await from.addGuest({ name: name.trim(), may }); setAddress(new URL(made.open, location.origin).href); }); };
  if (address) return <Sheet open={open} close={close} title={`The address for ${name.trim()}`} note="It has their key in it and is shown only now. Give it to nobody else." keep foot={<button type="button" className="button" onClick={close}>Done</button>}><CopyLine text={address} what="Address" /></Sheet>;
  return <Sheet open={open} close={close} title={g ? g.name : "Add somebody"} foot={<button type="button" className="button" aria-busy={busy || undefined} onClick={() => void save()}>{g ? "Save" : "Make their address"}</button>}><div className="opt-one">
    {no && <p className="signin-bad" role="alert"><b>{no}</b></p>}
    <Label says="Name" id="guest-name" bad={bad}>{(p) => <input {...p} ref={field} className="field" autoComplete="off" value={name} onChange={(e) => { setName(e.target.value); setBad(""); }} />}</Label>
    <section><h3>Every agent</h3><Choices label="Every agent" value={may["*"] ?? "none"} onChange={(r) => change("*", r === "none" ? null : r)} options={[{ id: "none", says: "Nothing", note: "Only the agents named below" }, { id: "try", says: "Try", note: "Talk to it, run its tests, and see everything it is made of" }, { id: "change", says: "Change", note: "All of it" }]} /></section>
    <section><h3>Some otherwise</h3>{some.length > 0 && <ul className="guest-some">{some.map((a) => <li key={a}><span><Who name={a} /></span><Choices look="line" label="May" value={may[a]!} onChange={(r) => change(a, r)} options={RIGHTS} /><button type="button" className="quiet" aria-label={`Take out ${a}`} onClick={() => change(a, null)}>Take out</button></li>)}</ul>}
      <Pick label="Add an agent" placeholder="Add an agent" value={null} options={(agents ?? []).filter((a) => !some.includes(a.name)).map((a) => ({ id: a.name, says: a.title, note: a.name }))} onChange={(a) => change(a, may["*"] === "change" ? "try" : "change")} /></section>
    {g && <section><Sure says={`Take ${g.name} out`} ask="Their address stops at once, on pages that are open too." yes="Take out" act={() => void act(() => from.endGuest(g.id)).then((ok) => { if (ok) { close(); notice(`${g.name} can no longer open this`); } })} /></section>}
  </div></Sheet>;
}
