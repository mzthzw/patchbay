// The settings a company says once for all its agents: what each stands at, and one of them opened to be changed.
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { said, wrong } from "../../../src/options/kinds.ts";
import type { Shown } from "../../../src/options/types.ts";
import { data, nameOf, notice, quiet } from "../data/state.ts";
import { useParam } from "../lib/route.ts";
import { cx, many } from "../lib/words.ts";
import { Choices, Switch } from "../ui/Choice.tsx";
import { Sheet } from "../ui/Float.tsx";
import { Search } from "../ui/Parts.tsx";
import { fits } from "./finder.ts";
import { house, keepHouse } from "./state.ts";
import { blank, filled, ready, Value } from "./Value.tsx";
import { GROUP } from "./words.ts";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), words = (x: unknown) => x instanceof Error ? x.message : String(x);
/** What holds, in words. Where nothing is set and there is no usual value, that is said too. */
const stands = (o: Shown) => { const v = o.now ?? o.usual; return v === null || v === undefined ? "Left to each agent" : cap(inFull(o, v)); };
/** As `said`, with names where the value holds only an id. */
function inFull(o: Shown, v: unknown): string {
  const { value: k } = o, from = k.is === "pick" ? k.from : undefined; if (from !== "models" && from !== "platforms" && from !== "people" && from !== "agents") return said(k, v);
  const { parts, agents } = data.get(), name = (id: string) => (from === "models" ? parts?.models.find((m) => m.id === id)?.name : from === "platforms" ? nameOf(id) : from === "agents" ? agents?.find((a) => a.name === id)?.title : house.get().at?.people.find((p) => p.id === id)?.name) ?? id; return Array.isArray(v) ? v.length ? v.map(String).map(name).join(", ") : said(k, v) : name(String(v));
}
/** The usual, and why. Where nothing is usual, the reason says it all. */
const usually = (o: Shown) => { const none = o.usual === null || o.usual === undefined || Array.isArray(o.usual) && !o.usual.length; return none ? `Usual: ${o.why.charAt(0).toLowerCase()}${o.why.slice(1)}` : `Usual: ${inFull(o, o.usual)}. ${o.why}`; };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** `only`: these groups. `find`: with a search, which looks through every group, and all but `not` before anything is typed. */
export function Options({ only, not, find }: { only?: string[]; not?: string[]; find?: boolean }) {
  data.use((s) => s.parts); const all = house.use((s) => s.at!.options), fixed = house.use((s) => s.at!.house.fixed), [q, setQ] = useState(""), typed = useDeferredValue(q.trim()), [show, setShow] = useState<"all" | "set">("all"), [open, setOpen] = useParam("set"), one = all.find((o) => o.id === open) ?? null, ours = all.filter((o) => o.now !== undefined).length;
  const groups = useMemo(() => Object.entries(GROUP).map(([id, name]) => ({ id, name, list: all.filter((o) => o.group === id && (show === "all" || o.now !== undefined) && (typed ? fits(typed, o.label, `${name} ${o.about}`) > 0 : show === "set" || (!only || only.includes(id)) && !not?.includes(id))) })).filter((g) => g.list.length), [all, typed, show, only?.join(), not?.join()]);
  return <>{find && <div className="opts-find"><Search value={q} onChange={setQ} label="Find a setting" /><Choices look="line" label="Which settings" value={show} onChange={setShow} options={[{ id: "all", says: "All" }, { id: "set", says: ours ? `Set here, ${ours}` : "Set here" }]} /></div>}
    {!groups.length ? <p className="lead">{typed ? "No setting has those words." : show === "set" ? "Nothing is set here yet. Every agent starts from the usual." : "No settings here."}</p> : <div className={cx("opts", groups.length > 1 && "opts-many")}>{groups.map((g) => <section key={g.id}><h2>{g.name}</h2><ul>{g.list.map((o) => <li key={o.id}><button type="button" onClick={() => setOpen(o.id, "push")}><span>{o.label}</span><span className={o.now === undefined ? "opt-usual" : undefined}>{stands(o)}{fixed?.includes(o.id) && <small>The same for every agent</small>}</span></button></li>)}</ul></section>)}</div>}
    <One o={one} close={() => setOpen(undefined)} /></>;
}

function One({ o, close }: { o: Shown | null; close: () => void }) {
  const [last, keep] = useState(o); useEffect(() => { if (o) keep(o); }, [o]); const x = o ?? last; if (!x) return null; return <Edit key={x.id} o={x} open={!!o} close={close} />;
}
function Edit({ o, open, close }: { o: Shown; open: boolean; close: () => void }) {
  const at = house.use((s) => s.at!.house), start = ready(o.value, o.now ?? o.usual ?? blank(o.value)), [v, set] = useState<unknown>(start), [hold, setHold] = useState(at.fixed?.includes(o.id) ?? false), [bad, setBad] = useState(""), [no, setNo] = useState(""), [busy, setBusy] = useState(false), id = `set-${o.id.replace(/\W/g, "-")}`, first = useRef(true);
  // Opened again: it starts from what holds by now.
  useEffect(() => { if (first.current) { first.current = false; return; } if (open) { set(start); setHold(at.fixed?.includes(o.id) ?? false); setBad(""); setNo(""); } }, [open]);
  const put = async (value: unknown, fixed: boolean) => {
    const was = { set: { [o.id]: at.set[o.id] ?? null }, fixed: at.fixed ?? [] }, others = was.fixed.filter((f) => f !== o.id); setBusy(true); setNo("");
    try { await keepHouse({ set: { [o.id]: value }, fixed: fixed ? [...others, o.id] : others }); close(); notice(value === null ? `${o.label}: back to the usual` : `${o.label}: ${inFull(o, value)}`, { undo: () => { quiet(); void keepHouse(was).catch((e) => notice(`Not undone. ${words(e)}`, { bad: true })); } }); } catch (e) { setNo(`Not saved. ${words(e)}`); } finally { setBusy(false); }
  };
  const save = () => { const is = filled(o.value, v), w = is === null || is === "" ? "Nothing is given yet." : wrong(o.value, is); setBad(w ? cap(w) : ""); if (w) { document.getElementById(id)?.focus(); return; } void put(is, hold); };
  return <Sheet open={open} close={close} title={o.label} note={o.about} keep={!same(v, start)} foot={<>{o.now !== undefined && <button type="button" className="button button-2" onClick={() => void put(null, false)}>Back to the usual</button>}<button type="button" className="button" aria-busy={busy || undefined} onClick={save}>Save</button></>}>
    <div className="opt-one">{no && <p className="signin-bad" role="alert"><b>{no}</b></p>}<Value kind={o.value} value={v} onChange={(x) => { set(x); setBad(""); }} id={id} label={o.label} bad={bad || undefined} />
      {o.mind && <p>{o.mind}</p>}<Switch on={hold} set={setHold} label="The same for every agent" says="The same for every agent" note="No agent can have it otherwise. Off: this is only what a new one starts with." />
      <p className="note">{usually(o)}</p>{!!o.not?.length && <p className="note">{many(o.not.length, "place")} cannot do this: {o.not.map((n) => n.why).join(" ")}</p>}</div></Sheet>;
}
