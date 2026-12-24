// What can be called on one platform, with no agent open: its kinds of record, the calls on one of them, and one call.
import { useEffect, useMemo, useState } from "react";
import type { Effect } from "../../../src/catalogue/types.ts";
import { api, Refused } from "../data/api.ts";
import { fieldsOf, sendsOf, type FieldRow } from "../lib/shape.ts";
import { useParam } from "../lib/route.ts";
import { cx, does, EFFECTS, many } from "../lib/words.ts";
import { Copy } from "../ui/Copy.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Failed, Search } from "../ui/Parts.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { from, type CallRow, type CallsOf } from "./api.ts";
import { Slow } from "./Pages.tsx";

const e = encodeURIComponent, cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), sum = (c: CallsOf["calls"]) => Object.values(c).reduce((a, b) => a + b, 0);
/** What is done to it, most often first: "82 read, 4 pay". */
const mix = (c: CallsOf["calls"]) => EFFECTS.filter((x) => c[x.id as Effect]).map((x) => `${c[x.id as Effect]} ${x.head.toLowerCase()}`).join(", ");
/** Asked for again whenever `key` is another one; what came for an older one is let go. */
function useAsked<T>(key: string, ask: () => Promise<T>) {
  const [got, set] = useState<{ key: string; at: T } | null>(null), [bad, setBad] = useState<{ key: string; e: Error } | null>(null), [n, again] = useState(0);
  useEffect(() => { if (!key) return; let on = true; ask().then((at) => on && set({ key, at }), (x: Error) => on && setBad({ key, e: x })); return () => { on = false; }; }, [key, n]);
  return { at: got?.key === key ? got.at : null, bad: bad?.key === key && got?.key !== key ? bad.e : null, last: got?.at ?? null, again: () => { setBad(null); again(n + 1); } };
}

const COLUMNS: Column<CallRow>[] = [
  { id: "title", head: "What it does", width: "minmax(240px, 1.5fr)", cell: (c) => <b className={cx(c.deprecated && "call-old")}>{c.title}</b>, by: (c) => c.title },
  { id: "effect", head: "Kind", width: "130px", cell: (c) => cap(does(c.effect)), by: (c) => EFFECTS.findIndex((x) => x.id === c.effect) },
  { id: "record", head: "Record", width: "minmax(110px, .6fr)", cell: (c) => c.record, by: (c) => c.record },
  { id: "path", head: "Address", width: "minmax(0, 1.2fr)", mono: true, cell: (c) => `${c.method} ${c.path}`, by: (c) => c.path },
];

export function Calls({ id, name }: { id: string; name: string }) {
  const [record] = useParam("record"), [q, setQ] = useState(""), [typed, setTyped] = useState(""); useEffect(() => { setQ(""); setTyped(""); }, [id, record]); useEffect(() => { const t = setTimeout(() => setTyped(q.trim()), q ? 140 : 0); return () => clearTimeout(t); }, [q]);
  const all = useAsked(id, () => from.records(id)), key = typed ? `q=${e(typed)}` : record ? `record=${e(record)}` : "", some = useAsked(key && `${id}?${key}`, () => from.calls(id, key)), [, setCall] = useParam("call"), here = `/library/${e(id)}`;
  // While other words are on their way the rows that are there stay.
  const rows = some.at ?? (typed ? some.last : null);
  return <section aria-labelledby="calls"><div className="calls-top"><div><h2 id="calls">{record && !typed ? record : "What can be called"}</h2>{record && <Link className="text" to={here}>All kinds of record</Link>}</div><Search value={q} onChange={setQ} label={`Find a call of ${name}`} /></div>
    {key ? some.bad ? <Failed says={some.bad.message} again={some.again} /> : <Table label={typed ? `Calls that have “${typed}”` : `Calls on ${record}`} rows={rows ?? []} busy={!rows} columns={record && !typed ? COLUMNS.filter((c) => c.id !== "record") : COLUMNS} id={(c) => c.id} open={(c) => setCall(c.id, "push")} opens={(c) => `Open ${c.title}`} phone={(c) => <><b>{c.title}</b><small>{cap(does(c.effect))}, {c.record}</small></>} empty={typed ? `No call of ${name} has those words.` : "Nothing is called on this."} />
      : all.bad ? <Failed says={all.bad.message} again={all.again} /> : !all.at ? <Slow /> : !all.at.length ? <p className="lead">Its calls are not described here yet.</p> : <ul className="shelf-areas calls-of">{all.at.map((r) => <li key={r.record}><Link to={`${here}?record=${e(r.record)}`}><b>{r.record || "Other"}</b><span title={mix(r.calls)}>{many(sum(r.calls), "call")}</span></Link></li>)}</ul>}</section>;
}

/** One call: where it is, what it takes and what it gives back. */
export function OneCall({ id, call, name }: { id: string; call: string; name: string }) {
  const [record] = useParam("record"), back = `/library/${e(id)}${record ? `?record=${e(record)}` : ""}`;
  const { at: op, bad, again } = useAsked(call, () => api.call(call)), [sends, gets] = useMemo(() => op ? [sendsOf(op), fieldsOf(op.result, false)] : [[], []], [op]), up = <p className="up"><Link className="text" to={back}><Icon name="left" size={14} />Calls of {name}</Link></p>;
  if (bad) return <section>{up}{bad instanceof Refused && bad.status === 404 ? <h1>{name} has no call named {call}</h1> : <><h1>{name}</h1> <Failed says={bad.message} again={again} /></>}</section>; if (!op) return <section>{up}<h1>{name}</h1><Slow /></section>;
  const where = `${op.call.method} ${op.call.path}`;
  return <section className="calls-one" aria-labelledby="call">{up}<h1 id="call">{op.title}</h1><p className="calls-line"><code>{where}</code><Copy text={where} what="Address" className="quiet" /><span>{cap(does(op.effect))}, {op.record}</span>{op.docs && <a className="text out" href={op.docs} target="_blank" rel="noreferrer">In {name}’s own pages<Icon name="out" size={13} /></a>}</p>
    {op.deprecated && <p><b>{name} is going to take this call away.</b></p>}{op.note && op.note !== op.title && <p className="calls-note">{op.note}</p>}
    <div className="calls-two"><Fields title="What it sends" rows={sends} none="Nothing." /><Fields title="What comes back" rows={gets} none={`${name} does not say.`} /></div>
    {!!op.scopes?.length && <div className="calls-rights"><h2>The right it needs</h2><p><code>{op.scopes.join(", ")}</code></p></div>}</section>;
}
const MOST = 16;
function Fields({ title, rows, none }: { title: string; rows: FieldRow[]; none: string }) {
  const [all, setAll] = useState(false), some = all ? rows : rows.slice(0, MOST);
  return <div><h2>{title}</h2>{rows.length ? <ul className="calls-fields">{some.map((r) => <li key={r.path} style={{ paddingLeft: r.depth * 18 }}><div><code>{r.name}</code><small>{r.type}{r.must && ", needed"}</small></div>{r.note && <p>{r.note}</p>}{!!r.choices?.length && <p>One of: {r.choices.slice(0, 12).join(", ")}{r.choices.length > 12 && ` and ${r.choices.length - 12} more`}</p>}</li>)}</ul> : <p className="place-says">{none}</p>}{rows.length > MOST && <button type="button" className="text" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fewer" : `All ${rows.length} fields`}</button>}</div>;
}
