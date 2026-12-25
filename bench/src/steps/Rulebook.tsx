// One rule book: what has to be put right first, then its rules, its tables, a case to try, and the facts and words they speak of.
import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { acts } from "../app/Book.tsx";
import { books, changeBook, keyOf, loadBook, look, nextId, patchRule, type BookFull, type Finding, type Rule } from "../data/rules.ts";
import { data } from "../data/state.ts";
import { fits } from "../lib/find.ts";
import { at, go, useParam } from "../lib/route.ts";
import { saysOn, shown, told } from "../lib/ruled.ts";
import { plainName } from "../reading/plain.ts";
import { cx, many } from "../lib/words.ts";
import { Failed, Icon, Label, Menu, Pick, Search, Tabs, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { Frame, hold, letGo } from "./Rules.tsx";

const One = lazy(() => import("./Rule.tsx")), Decide = lazy(() => import("./Decide.tsx")), Case = lazy(() => import("./Case.tsx")), Speak = lazy(() => import("./Speak.tsx"));
type Tab = "rules" | "tables" | "try" | "words"; const TABS: Tab[] = ["rules", "tables", "try", "words"], NONE: never[] = [];
export type At = (q?: Record<string, string | undefined>) => string;

export default function Rulebook({ name }: { name: string }) {
  const b = books.use((s) => s.full[name]), none = books.use((s) => s.missing[name]), agent = data.use((s) => s.name), bp = data.use((s) => s.agent?.blueprint), got = books.use((s) => s.looked[name]), busy = books.use((s) => s.looking[name]), [rule] = useParam("rule"), [table] = useParam("table"), [tab, setTab] = useParam("tab");
  useEffect(() => { void loadBook(name).then(() => look(name)); }, [name]);
  /** The check is waited for, so that what is to be put right does not push the rules down. Where it takes long the rules come first and that goes under them. */
  const [late, setLate] = useState(false), done = !!got; useEffect(() => { if (done) return; const t = setTimeout(() => setLate(true), 1500); return () => clearTimeout(t); }, [done]);
  const here: At = (q) => at(agent, "rules", { book: name, ...q }), up = <p className="up"><Link className="text" to={rule || table ? here(table ? { tab: "tables" } : {}) : at(agent, "rules")}><Icon name="left" size={14} />{rule || table ? b?.title ?? name : "Rules"}</Link></p>;
  if (!b && !none) return <Frame book={name} />; if (!b) return <>{up}{none === "none" ? <h1>There is no rule book called {name}</h1> : <><h1>Not loaded</h1><Failed says={none ?? ""} again={() => void loadBook(name)} /></>}</>;
  const found = got?.got.findings ?? NONE, wait = <Waiting n={6} tall={52} />, frame = <Frame book={name} />;
  if (rule) return <Suspense fallback={frame}>{up}<One key={rule} b={b} id={rule} here={here} found={found} /></Suspense>;
  if (table) return <Suspense fallback={frame}>{up}<Decide key={table} b={b} id={table} here={here} /></Suspense>;
  const used = bp?.rules.books?.includes(name), on = TABS.includes(tab as Tab) ? tab as Tab : "rules", stops = found.filter((f) => f.level === "stop"), notes = found.filter((f) => f.level === "note" && f.kind !== "settled");
  const right = stops.length > 0 && <Right b={b} found={stops} here={here} bp={bp} />;
  return <>{up}<div className="kb-top"><h1>{b.title}</h1><Menu label={`More for ${b.title}`} items={[used ? { says: "Take it off this agent", act: () => { letGo(name, b.title); go(at(agent, "rules")); } } : { says: "Hold this agent to it", act: () => hold(name, b.title) }]} /></div>
    <p className="rl-state" aria-live="polite">{many(b.rules.length, "rule")}{b.tables?.length ? `, ${many(b.tables.length, "table")}` : ""}. {!got ? "Checking the rules" : stops.length ? <b>{many(stops.length, "thing")} to put right.</b> : "Nothing to put right."}{got && busy ? " Checking again" : ""}</p>
    {b.agents.length > 1 && <p className="note">{many(b.agents.length, "agent")} are held to it. A change here is a change for all of them.</p>}
    {!used && <p className="kb-when"><button type="button" className="button" onClick={() => hold(name, b.title)}>Hold this agent to it</button></p>}
    {b.faults.length > 0 && <ul className="rows rl-faults" role="alert">{b.faults.map((f, i) => <li key={i} className="item"><span className="row-words"><b>{f.says}</b><span>{f.line ? `rules/${name}.yaml, line ${f.line}` : f.at}</span></span></li>)}</ul>}
    <div className="rl-tabs"><Tabs<Tab> label={b.title} value={on} onChange={(t) => setTab(t === "rules" ? "" : t)} tabs={[{ id: "rules", says: "Rules", n: b.rules.length }, { id: "tables", says: "Tables", ...(b.tables?.length ? { n: b.tables.length } : {}) }, { id: "try", says: "Try a case" }, { id: "words", says: "Facts and words" }]}>
      {on === "rules" ? !done && !late && b.rules.length > 0 ? <section className="sec" aria-hidden><Waiting n={8} tall={62} /></section> : <>{!late && right}<Rules b={b} bp={bp} here={here} found={stops} />{late && right}{notes.length > 0 && <Notes b={b} bp={bp} found={notes} here={here} />}</> : on === "tables" ? <Tables b={b} here={here} found={stops} /> : <Suspense fallback={wait}>{on === "try" ? <Case b={b} here={here} /> : <Speak b={b} here={here} />}</Suspense>}
    </Tabs></div></>;
}

// ---- what has to be put right

/** A case the checker found, by fact. */
export const Example = ({ b, of }: { b: BookFull; of: Record<string, unknown> }) => <dl className="rl-example">{Object.entries(of).map(([k, v]) => <div key={k}><dt>{plainName(k.replaceAll(".", " "))}</dt><dd>{shown(v, b.facts?.[k], b.currency)}</dd></div>)}</dl>;
/** A case on its way from one page to the one where it is tried. */
export const carried: { book: string; on: string; given: Record<string, unknown> } = { book: "", on: "", given: {} };
const cased = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.?!]$/.test(s) ? "" : "."}`;

function Right({ b, bp, found, here }: { b: BookFull; bp: Blueprint | undefined; found: Finding[]; here: At }) {
  const all = found.toSorted((x, y) => Number(y.kind === "disagree") - Number(x.kind === "disagree"));
  return <section className="sec rl-right"><h2>To put right</h2><ul>{all.map((f, i) => <li key={`${f.kind} ${f.at.join()} ${i}`}>{f.kind === "disagree" && f.rules?.length === 2 ? <Against b={b} bp={bp} f={f} here={here} /> : <Fault b={b} f={f} here={here} />}</li>)}</ul></section>;
}
/** Two rules that say different things of the same case. One goes first, or both are asked. */
function Against({ b, bp, f, here }: { b: BookFull; bp: Blueprint | undefined; f: Finding; here: At }) {
  const two = f.rules!.map((id) => b.rules.find((r) => r.id === id)); if (!two[0] || !two[1]) return <Fault b={b} f={f} here={here} />; const [x, y] = two as [Rule, Rule], asks = x.then.do === "ask" && y.then.do === "ask", place = [x.on].flat().find((o) => [y.on].flat().includes(o)) ?? [x.on].flat()[0]!;
  const first = (r: Rule, over: Rule) => void changeBook(b.name, patchRule(b, keyOf(r), { ...r, beats: [...new Set([...(r.beats ?? []), over.id])] }), `${r.id} goes before ${over.id}.`);
  return <><h3>{x.id} and {y.id} say different things</h3><div className="rl-two">{[x, y].map((r) => <p key={keyOf(r)}><Link className="text mono" to={here({ rule: keyOf(r) })}>{r.id}</Link> {r.says} <small>{acts(r.then, b.groups)}.</small></p>)}</div>
    {f.example && Object.keys(f.example).length > 0 && <><p className="rl-such">Both apply to {saysOn(bp, place).replace(/^./, (c) => c.toLowerCase())} when</p><Example b={b} of={f.example} /></>}
    <div className="rl-do"><button type="button" className="button button-2" onClick={() => first(x, y)}>{x.id} goes first</button><button type="button" className="button button-2" onClick={() => first(y, x)}>{y.id} goes first</button>{asks && <button type="button" className="button button-2" onClick={() => void changeBook(b.name, patchRule(b, keyOf(x), { ...x, also: [...new Set([...(x.also ?? []), y.id])] }), `${x.id} and ${y.id} are both asked.`)}>Ask both</button>}{f.example && <Link className="text" to={here({ tab: "try" })} onClick={() => Object.assign(carried, { book: b.name, on: place, given: f.example })}>Try this case</Link>}</div></>;
}
/** Where a finding is, as somewhere to go. */
const placeOf = (b: BookFull, f: Finding, here: At): { to: string; says: string } | null => { const [part, id] = f.at; if (part === "rules" && id) { const r = b.rules.find((x) => x.id === id); return r ? { to: here({ rule: keyOf(r) }), says: `Open ${id}` } : null; } if (part === "tables" && id) return { to: here({ table: id }), says: "Open the table" }; return part === "facts" || part === "words" ? { to: here({ tab: "words" }), says: "Open facts and words" } : null; };
const HEAD: Partial<Record<Finding["kind"], string>> = { gap: "A case no row covers", overlap: "Two rows for one case", never: "A row that can never apply", unread: "Cannot be read", unknown: "Something it does not know", kind: "Two kinds that cannot be compared", test: "A test that comes out wrong", sentence: "The sentence and the condition differ", stuck: "Cannot be worked out", "cannot tell": "Cannot be told" };
export function Fault({ b, f, here }: { b: BookFull; f: Finding; here?: At }) {
  const bp = data.use((s) => s.agent?.blueprint);
  const to = here && placeOf(b, f, here), id = f.at[1], name = f.at[0] === "tables" ? b.tables?.find((t) => t.id === id)?.about : f.at[0] === "rules" ? id : ""; return <><h3>{HEAD[f.kind] ?? "To put right"}{here && name ? <small>{name}</small> : null}</h3><p>{cased(told(f.says, b, bp))}</p>{f.pointed && <pre className="rl-pointed">{f.pointed}</pre>}{to && <div className="rl-do"><Link className="button button-2" to={to.to}>{to.says}</Link></div>}</>;
}
function Notes({ b, bp, found, here }: { b: BookFull; bp: Blueprint | undefined; found: Finding[]; here: At }) {
  /** "on: [a, b]" is what the checker would write in its place. */
  const more = (f: Finding) => { const r = f.at[0] === "rules" ? b.rules.find((x) => x.id === f.at[1]) : undefined, on = f.kind === "way round" ? /^on: \[(.+)\]$/.exec(f.fixes?.[0] ?? "")?.[1]?.split(",").map((x) => x.trim()) : undefined; return r && on ? { r, on: [...new Set([...[r.on].flat(), ...on])], added: on.find((x) => ![r.on].flat().includes(x)) } : null; };
  return <section className="sec"><h2>Worth a look</h2><ul className="rows">{found.map((f, i) => { const m = more(f), to = placeOf(b, f, here); return <li key={i} className="item rl-note"><span className="row-words"><b>{m?.added ? `${saysOn(bp, m.added)} does the same as what ${m.r.id} watches` : cased(told(f.says, b, bp))}</b><span>{m?.added ? `No rule here watches it. ${m.r.says}` : f.at[1] ?? ""}</span></span>{m ? <button type="button" className="button button-2" onClick={() => void changeBook(b.name, patchRule(b, keyOf(m.r), { ...m.r, on: m.on }), `${m.r.id} watches it too.`)}>Watch it too</button> : to && <Link className="text" to={to.to}>{to.says}</Link>}</li>; })}</ul></section>;
}

// ---- the rules, read down

function Rules({ b, bp, here, found }: { b: BookFull; bp: Blueprint | undefined; here: At; found: Finding[] }) {
  const [q, setQ] = useState(""), [on, setOn] = useState("*all"), words = useDeferredValue(q.trim()), [adding, setAdding] = useState(false), [text, setText] = useState(""), bad = useMemo(() => new Set(found.flatMap((f) => f.rules ?? (f.at[0] === "rules" && f.at[1] ? [f.at[1]] : []))), [found]);
  const places = useMemo(() => { const n = new Map<string, number>(); for (const r of b.rules) for (const o of [r.on].flat()) n.set(o, (n.get(o) ?? 0) + 1); return [...n].map(([id, k]) => ({ id, says: saysOn(bp, id), end: k })); }, [b.rules, bp?.platforms]);
  const rows = useMemo(() => { const some = on === "*all" ? b.rules : b.rules.filter((r) => [r.on].flat().includes(on)); return words ? some.filter((r) => fits(words, r.says, `${r.id} ${r.from?.at ?? ""} ${r.owner ?? ""} ${r.when ?? ""} ${acts(r.then, b.groups)}`)) : some; }, [b, on, words]);
  const add = async () => { const says = text.trim(); if (!says) return; const id = nextId(b); if (await changeBook(b.name, { rules: { [id]: { id, says, on: places[0]?.id ?? "write", then: { do: "ask", who: "person" } } } })) go(here({ rule: id })); };
  return <section className="sec"><h2>What it says</h2>
    {b.rules.length > 6 && <div className="rl-find"><Search value={q} onChange={setQ} label="Find a rule" /><Pick label="What they watch" value={on} options={[{ id: "*all", says: "Everything they watch" }, ...places]} onChange={setOn} align="end" wide={300} /></div>}
    {rows.length > 0 ? <ul className="rows rl-list">{rows.map((r) => <li key={keyOf(r)}><Link className="rl-row" to={here({ rule: keyOf(r) })}><code>{r.id}</code><span className="rl-says"><b>{r.says}</b><span>{[r.on].flat().map((o) => saysOn(bp, o)).join(", ")}{r.from && <i>{r.from.at}</i>}{r.starts && <i>from {shown(r.starts)}</i>}{r.ends && <i>until {shown(r.ends)}</i>}</span></span><span className={cx("rl-does", bad.has(r.id) && "strong")}>{acts(r.then, b.groups)}{bad.has(r.id) && <small>To put right</small>}</span></Link></li>)}</ul> : b.rules.length ? <p className="none">No rule has those words.</p> : <p className="note">No rules yet.</p>}
    {adding ? <form className="kb-form" onSubmit={(e) => { e.preventDefault(); void add(); }}><Label says="The rule, in one sentence">{(p) => <input {...p} className="field" autoFocus value={text} autoComplete="off" placeholder="Nothing over £5,000 is paid without the director" onChange={(e) => setText(e.target.value)} />}</Label><button type="submit" className="button">Add and open it</button></form> : <p className="end rl-make"><button type="button" className="button button-2" onClick={() => setAdding(true)}>Add a rule</button></p>}
  </section>;
}
function Tables({ b, here, found }: { b: BookFull; here: At; found: Finding[] }) {
  const [adding, setAdding] = useState(false), [text, setText] = useState(""), all = b.tables ?? NONE;
  const add = async () => { const about = text.trim(); if (!about) return; const stem = about.toLowerCase().replace(/[^a-z\d]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32) || "table"; let id = stem; for (let n = 2; all.some((t) => t.id === id); n++) id = `${stem}-${n}`; const [name, f] = Object.entries(b.facts ?? {}).find(([, x]) => x.type !== "list" && x.type !== "moment") ?? ["amount", { type: "number" as const }];
    if (await changeBook(b.name, { tables: [...all, { id, about, in: [{ name, type: f.type, ...("choices" in f && f.choices ? { choices: f.choices } : {}), ...("currency" in f && f.currency ? { currency: f.currency } : {}), ...("range" in f && f.range ? { range: f.range } : {}) }], out: [{ name: "allow", type: "yes/no" }, { name: "ask", type: "who" }, { name: "stop", type: "text" }], pick: "only", rows: [{ if: {}, then: { ask: "person" } }] }] })) go(here({ table: id })); };
  return <section className="sec"><h2>Looked up by the rules</h2>
    {all.length > 0 ? <ul className="rows">{all.map((t, i) => { const n = found.filter((f) => f.at[0] === "tables" && f.at[1] === t.id).length, by = b.rules.filter((r) => r.then.do === "look" && r.then.table === t.id).map((r) => r.id); return <li key={`${t.id} ${i}`}><Link className="row kb-row" to={here({ table: t.id })}><span className="row-words"><b>{t.about}</b><span>{many(t.rows.length, "row")} by {t.in.map((c) => plainName(c.name.replaceAll(".", " "))).join(" and ")}. {by.length ? `Used by ${by.join(", ")}` : "No rule uses it yet"}</span>{n > 0 && <span className="strong">{many(n, "thing")} to put right</span>}</span><Icon name="right" size={14} /></Link></li>; })}</ul> : <p className="note">No tables yet. One is worth making where who is asked, or what is allowed, turns on two or three things at once.</p>}
    {adding ? <form className="kb-form" onSubmit={(e) => { e.preventDefault(); void add(); }}><Label says="What it decides">{(p) => <input {...p} className="field" autoFocus value={text} autoComplete="off" placeholder="Who agrees that a customer pays later" onChange={(e) => setText(e.target.value)} />}</Label><button type="submit" className="button">Make it</button></form> : <p className="end rl-make"><button type="button" className="button button-2" onClick={() => setAdding(true)}>Make a table</button></p>}
  </section>;
}
export const Block = ({ head, children }: { head: string; children: ReactNode }) => <section className="sec"><h2>{head}</h2>{children}</section>;
