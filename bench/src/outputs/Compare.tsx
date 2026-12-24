import { useEffect, useMemo, useState } from "react";
import { data, nameOf } from "../data/state.ts";
import { cx } from "../lib/words.ts";
import { Failed } from "../ui/Parts.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Switch } from "../ui/Choice.tsx";
import { Waiting } from "../ui/Table.tsx";
import type { Carry, OutId, OutRow } from "./shapes.ts";
import { outs, want } from "./state.ts";
import { groupsOf, howName, pairs, PROVED, signs } from "./ways.ts";

const Cell = ({ c, best }: { c: Carry | undefined; best: boolean }) => <span className={cx("cp-cell", !c && "cp-none", c?.how === "not" && "cp-not", best && "cp-best")}><i data-how={c?.how ?? "none"} aria-hidden /><span>{c ? <><b>{howName(c.how)}</b>{c.part && <span>{c.part}</span>}{c.so && <small>{c.so}</small>}</> : "Not in it"}</span></span>;
/** Two places the agent could go, part by part. */
export function Compare({ a, b }: { a: OutRow; b: OutRow }) {
  const plans = outs.use((s) => s.plans), bads = outs.use((s) => s.bads), blueprint = data.use((s) => s.agent?.blueprint), [only, setOnly] = useState(true), x = plans[a.id]?.carries, y = plans[b.id]?.carries; useEffect(() => { void want(a.id); void want(b.id); }, [a.id, b.id]);
  const rows = useMemo(() => { if (!x || !y) return null; const by = new Map(pairs(x, y).map((p) => [p.at, p])), had = new Set(x.map((c) => c.at)); return groupsOf([...x, ...y.filter((c) => !had.has(c.at))], blueprint, nameOf).map((g) => ({ ...g, rows: g.rows.flatMap((r) => [{ r, over: "" }, ...r.kids.map((k) => ({ r: k, over: r.name }))]).flatMap(({ r, over }) => { const p = by.get(r.at); return p ? [{ p, name: r.name, over }] : []; }) })); }, [x, y, blueprint]);
  const bad = bads[a.id] || bads[b.id]; if (bad) return <Failed says={bad} again={() => { void want(a.id, true); void want(b.id, true); }} />; if (!rows) return <Waiting n={8} />;
  const shown = rows.map((g) => ({ ...g, rows: only ? g.rows.filter((r) => !r.p.same) : g.rows })).filter((g) => g.rows.length), same = rows.reduce((n, g) => n + g.rows.filter((r) => r.p.same).length, 0), fact = (says: string, p: string, q: string) => <div className="cp-row"><span>{says}</span><span>{p}</span><span>{q}</span></div>;
  return <div className="cp"><div className="cp-row cp-head"><Switch on={only} set={setOnly} says="Only what differs" label="Only what differs" />{[a, b].map((o: OutRow) => <span key={o.id as OutId}><Mark logo={o.logo} name={o.name} size={22} beside /><b>{o.name}</b></span>)}</div>
    <section>{fact("Signing in", signs(a), signs(b))}{fact("How far it is proved", PROVED[a.proved.level], PROVED[b.proved.level])}</section>
    {shown.map((g) => <section key={g.id}><h3>{g.says}</h3>{g.rows.map(({ p, name, over }) => <div className="cp-row" key={p.at}><span>{over && <small>{over}</small>}{name}</span><Cell c={p.a} best={p.better === "a"} /><Cell c={p.b} best={p.better === "b"} /></div>)}</section>)}
    {only && same > 0 && <p className="cp-same">{shown.length ? `The other ${same} parts go the same way in both.` : `All ${same} parts go the same way in both.`}</p>}</div>;
}
