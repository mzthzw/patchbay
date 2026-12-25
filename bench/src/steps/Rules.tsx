// What the agent does by itself and what it asks about first, who says yes, what it may never do, and the rule books it is held to.
import { lazy, memo, Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { Allow, Blueprint, PlatformUse } from "../../../src/blueprint/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import { api, type Suggestion } from "../data/api.ts";
import { telling, useCalls } from "../data/calls.ts";
import { books, keyOf, loadBooks, makeBook } from "../data/rules.ts";
import { change, data, nameOf, notice, platform } from "../data/state.ts";
import { useSmall } from "../data/ui.ts";
import { after, general, patchTo, put, ruled, type But } from "../lib/access.ts";
import { useBits } from "../lib/bits.ts";
import { exceptions, nameBut } from "../lib/ruled.ts";
import { at, go, useParam } from "../lib/route.ts";
import { fieldsOf, sendsOf } from "../lib/shape.ts";
import { useTravel } from "../lib/travel.ts";
import { cx, EFFECTS, many } from "../lib/words.ts";
import { Choices, Combo, Icon, Label, Mark, NumberField, Pick, SavedLine, SavedText, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { SAYS } from "./Access.tsx";
import { CallPick, saysCall } from "./CallPick.tsx";

const Rulebook = lazy(() => import("./Rulebook.tsx")), NONE: never[] = [];
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
type Change = (more: Record<string, unknown>, says?: string, keeps?: string) => void;
const set: Change = (more, says, keeps) => change({ rules: more }, says, keeps);

export default function Rules({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const [book] = useParam("book"), [rule] = useParam("rule"), [table] = useParam("table"), here = `${book}/${rule}/${table}`; useEffect(() => { if (!books.get().rows) void loadBooks(); }, []); useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [here]);
  return book ? <Suspense fallback={<Frame book={book} />}><Rulebook key={book} name={book} /></Suspense> : <All />;
}

/** A book's page, a rule's or a table's, before what is on it has come. */
export function Frame({ book }: { book: string }) {
  const agent = data.use((s) => s.name), [rule] = useParam("rule"), [table] = useParam("table"), title = books.use((s) => s.full[book]?.title ?? s.rows?.find((r) => r.name === book)?.title), said = books.use((s) => rule ? s.full[book]?.rules.find((x) => keyOf(x) === rule || x.id === rule)?.says : undefined), one = rule || table; const name = (s: string) => { const x = s.replace(/[-_]/g, " "); return x.charAt(0).toUpperCase() + x.slice(1); };
  return <><p className="up"><Link className="text" to={at(agent, "rules", one ? { book, ...(table ? { tab: "tables" } : {}) } : {})}><Icon name="left" size={14} />{one ? title ?? name(book) : "Rules"}</Link></p><div className="kb-top"><h1>{rule ? said ?? rule.split(" ")[0] : table ? name(table) : title ?? name(book)}</h1></div>{!one && <p className="rl-state">Checking the rules</p>}<div className="rl-frame"><Waiting n={one ? 6 : 8} tall={52} /></div></>;
}

function All() {
  const b = data.use((s) => s.agent?.blueprint), n = useBits(5), h1 = <h1>When must it ask first?</h1>; if (!b) return h1;
  return <>{h1}<Grid b={b} />{n > 0 && <Asks b={b} />}{n > 1 && <Never b={b} />}{n > 2 && <Hidden b={b} />}{n > 3 && <Books b={b} />}</>;
}

// ---- what goes ahead and what asks

interface Shown { is: Allow; own: boolean }
const says = (b: Blueprint, e: Effect): Allow => (b.rules.ask[e] ?? (e === "read" ? "never" : "always")) === "never" ? "yes" : "ask";
const inOne = (b: Blueprint, p: PlatformUse, e: Effect): Shown => { const own = p.access?.usual?.[e]; return own ? { is: own, own: true } : { is: general(b, p, e), own: false }; };
function Grid({ b }: { b: Blueprint }) {
  const small = useSmall(), known = data.use((s) => s.platforms), told = useMemo(() => telling(b), [b.tools, b.platforms]), callOf = useCalls(b, told), buts = useMemo(() => b.platforms.map((p) => ruled(b, p, callOf, (e) => (platform(p.id)?.calls[e] ?? 1) > 0)?.buts ?? NONE), [b, callOf, known]), name = data.use((s) => s.name), cols = useMemo(() => EFFECTS.filter((e) => e.id === "read" || !known || b.platforms.some((p) => (platform(p.id)?.calls[e.id] ?? 1) > 0)), [b.platforms, known]), [hold, setHold] = useState({ i: 0, c: 0 }), grid = useRef<HTMLDivElement>(null);
  const rows: (PlatformUse | null)[] = [null, ...b.platforms], can = (i: number, c: number) => { const p = rows[i], e = cols[c]; return p !== undefined && !!e && (!p || (platform(p.id)?.calls[e.id] ?? 1) > 0); }, shown = (i: number, c: number): Shown => { const p = rows[i], e = cols[c]!.id; return p ? inOne(b, p, e) : { is: says(b, e), own: false }; };
  const give = (i: number, c: number, to: Allow | null) => { const p = rows[i], e = cols[c]!; if (!p) { if (to === "no") return; const next = to ?? (e.id === "read" ? "yes" : "ask"); if (next !== says(b, e.id)) set({ ask: { [e.id]: next === "yes" ? "never" : "always" } }, undefined, `${e.head}: ${SAYS[next]}`); return; } const id = p.alias ?? p.id, next = put(p.access, [{ effect: e.id }], to, [], () => []); if (JSON.stringify(next) !== JSON.stringify(p.access ?? {})) change(patchTo(id, p.access, next), undefined, `${e.head} in ${nameOf(p.id)}: ${to ? SAYS[to] : "as the rules say"}`); };
  const turn = (i: number, c: number) => { const is = shown(i, c).is; give(i, c, rows[i] ? after(is) : is === "yes" ? "ask" : "yes"); };
  const keys = (e: KeyboardEvent) => { const el = (e.target as HTMLElement).closest<HTMLElement>("[data-cell]"); if (!el || e.metaKey || e.ctrlKey || e.altKey) return; const [i, c] = el.dataset.cell!.split(".").map(Number) as [number, number]; if ("123".includes(e.key)) { e.preventDefault(); return give(i, c, (["yes", "ask", "no"] as const)[Number(e.key) - 1]!); } if (e.key === "0" || e.key === "Backspace" || e.key === "Delete") { e.preventDefault(); return give(i, c, null); }
    const [di, dc] = { ArrowDown: [1, 0], ArrowUp: [-1, 0], ArrowRight: [0, 1], ArrowLeft: [0, -1] }[e.key] as [number, number] | undefined ?? [0, 0]; if (!di && !dc) return; e.preventDefault(); for (let y = i + di, x = c + dc; y >= 0 && y < rows.length && x >= 0 && x < cols.length; y += di, x += dc) if (can(y, x)) { setHold({ i: y, c: x }); grid.current?.querySelector<HTMLElement>(`[data-cell="${y}.${x}"]`)?.focus(); return; } };
  const back = can(hold.i, hold.c) ? hold : { i: 0, c: 0 };
  return <section className="rl-grid"><div ref={grid} role="grid" aria-label="What goes ahead and what asks first" className={cx("acc", small && "rl-small")} style={{ ["--n" as string]: cols.length }} onKeyDown={keys}>
    <div role="row" className="acc-row acc-head"><span role="columnheader" className="acc-first">Platform</span>{cols.map((c) => <span key={c.id} role="columnheader">{c.head}</span>)}</div>
    {rows.map((p, i) => <GridRow key={p ? p.alias ?? p.id : "*"} name={p ? nameOf(p.id) : "Every platform"} use={p} buts={i ? buts[i - 1]! : NONE} i={i} stop={back.i === i ? back.c : -1} agent={name} turn={turn} hold={setHold} cells={cols.map((_, c) => can(i, c) ? shown(i, c) : null)} heads={cols} />)}
  </div><p className="acc-hand rl-key" aria-hidden><span className="cell" data-is="yes" />Goes ahead<span className="cell" data-is="ask" />Asks first<span className="cell" data-is="no" />Off</p></section>;
}
const GridRow = memo(function GridRow({ name, use, buts, i, stop, agent, cells, heads, turn, hold }: { name: string; use: PlatformUse | null; buts: But[]; i: number; stop: number; agent: string; cells: (Shown | null)[]; heads: typeof EFFECTS; turn: (i: number, c: number) => void; hold: (x: { i: number; c: number }) => void }) {
  const here = use ? use.alias ?? use.id : "", to = (x: But) => at(agent, "actions", x.by === "action" ? { action: x.name } : { platform: here }), apart = (e: Effect) => buts.filter((x) => x.effect === e).map((x) => `, except ${nameBut(x)}: ${SAYS[x.is]}`).join("");
  return <div role="row" className={cx("acc-row", !use && "acc-all")}>
    <span role="rowheader" className="acc-first">{use && <Mark logo={platform(use.id)?.logo} name={name} size={20} beside />}<span className="acc-name-says">{name}</span></span>
    {cells.map((s, c) => <span key={c} role="gridcell">{s && <button type="button" id={use ? undefined : `rules.ask.${heads[c]!.id}`} data-share={use ? undefined : `part:rules.ask.${heads[c]!.id}`} data-cell={`${i}.${c}`} data-is={s.is} data-own={s.own || undefined} tabIndex={stop === c ? 0 : -1} className="cell" aria-label={`${heads[c]!.head}, ${name}: ${SAYS[s.is]}${s.own ? ", set here" : ""}${apart(heads[c]!.id)}`} onClick={() => { hold({ i, c }); turn(i, c); }} />}</span>)}
    {buts.length > 0 && <span role="gridcell" className="rl-apart">{exceptions(buts).map((x) => <span key={x.says}>{x.says} {x.of.slice(0, 3).map((o, n) => <span key={o.by + o.name}>{n ? ", " : ""}<Link className="text" to={to(o)}>{nameBut(o)}</Link></span>)}{x.of.length > 3 && <> and <Link className="text" to={at(agent, "actions", { platform: here })}>{x.of.length - 3} more</Link></>}</span>)}</span>}
  </div>;
}, (a, b) => a.name === b.name && a.stop === b.stop && a.i === b.i && a.use === b.use && a.agent === b.agent && (a.buts === b.buts || JSON.stringify(a.buts) === JSON.stringify(b.buts)) && a.heads === b.heads && a.cells.every((x, n) => x?.is === b.cells[n]?.is && x?.own === b.cells[n]?.own));

// ---- who says yes, and how much in a day

type Found = Exclude<NonNullable<Blueprint["rules"]["approver"]>, "person">;
function Asks({ b }: { b: Blueprint }) {
  const r = b.rules, who = r.approver ?? "person", [open, setOpen] = useState(false), one = who !== "person" ? who : open ? { platform: "", call: "", field: "" } : null, spend = r.spend;
  return <section className="sec"><h2>When it asks</h2><div className="form rl-form">
    <Label id="rules.approver" says="Who says yes">{() => <Choices<"person" | "found"> id="rules.approver" label="Who says yes" value={one ? "found" : "person"} options={[{ id: "person", says: "Whoever is asking" }, { id: "found", says: "Somebody a platform names", note: "The buyer on an order, the manager on a worker's record" }]} onChange={(v) => { setOpen(v === "found"); if (v === "person" && who !== "person") set({ approver: "person", runs: null }, "Whoever is asking says yes."); }} />}</Label>
    {one && <Named b={b} is={one} save={(next) => set({ approver: next }, undefined, "Who says yes")} />}
    {who !== "person" && <Label id="rules.runs" says="Whose sign-in the call is then made with">{() => <Choices<"asker" | "approver"> id="rules.runs" look="line" label="Whose sign-in" value={r.runs ?? "asker"} options={[{ id: "asker", says: "The one who asked" }, { id: "approver", says: "The one who said yes" }]} onChange={(v) => set({ runs: v })} />}</Label>}
    <Label id="rules.spend" says="Most it may pay in a day" note={spend ? undefined : "No limit of its own. Each payment still asks, unless Pay goes ahead above."}>{(p) => <span className="rl-spend"><NumberField {...p} label="Most it may pay in a day" value={spend?.perDay ?? null} least={0} step={10} clear placeholder="No limit" onChange={(n) => set({ spend: n === null ? null : { perDay: n, currency: spend?.currency ?? "GBP" } })} /><Pick label="Currency" value={spend?.currency ?? "GBP"} off={!spend} options={["GBP", "EUR", "USD", "AUD", "CAD", "CHF", "SEK", "NOK", "DKK", "JPY"].map((c) => ({ id: c, says: c }))} onChange={(c) => spend && set({ spend: { currency: c } })} /></span>}</Label>
  </div></section>;
}
/** The call that finds who must say yes, and where in its answer they are. */
export function Named({ b, is, save: keep }: { b: Blueprint; is: Found; save: (next: Found) => void }) {
  const [draft, setDraft] = useState(is), d = is.call && is.call === draft.call ? { ...draft, ...is } : draft, call = useCalls(b, d.call ? [d.call] : NONE)(d.call), gives = useMemo(() => call ? fieldsOf(call.result, false).filter((f) => !f.inside).map((f) => ({ id: f.path, says: f.path, ...(f.note ? { note: f.note } : {}), end: f.type })) : [], [call]), asks = useMemo(() => call ? sendsOf(call).filter((f) => f.must) : [], [call]);
  const save = (next: Found) => { setDraft(next); if (next.call && next.field) keep(next); };
  return <div className="rl-named">
    <Label says="Looked up with">{() => <CallPick label="The call that finds them" value={d.call ? saysCall(b, d.call) : ""} platforms={b.platforms.map((p) => p.id)} effects="read" any on={(id) => { if (id.split(".").length < 3) return; const use = b.platforms.find((p) => p.id === id.split(".")[0]); save({ platform: use?.alias ?? use?.id ?? id.split(".")[0]!, call: id, field: "" }); }} />}</Label>
    {asks.map((f) => <Label key={f.path} says={f.name} note={f.note}>{() => <SavedLine className="mono" label={f.name} value={String(d.with?.[f.path] ?? "")} placeholder="= subject" save={(v) => save({ ...d, with: { ...d.with, [f.path]: v } })} />}</Label>)}
    {d.call && <Label says="Where their email address is in the answer">{() => call === undefined ? <Waiting n={1} tall={38} /> : <Combo mono label="Field" value={d.field} options={gives} placeholder="Choose a field" onChange={(v) => save({ ...d, field: v })} />}</Label>}
  </div>;
}

// ---- what it may never do

function Never({ b }: { b: Blueprint }) {
  const all = b.rules.never ?? NONE, name = data.use((s) => s.name), [fit, setFit] = useState<Suggestion[]>([]), ref = useRef<HTMLUListElement>(null); useTravel(ref, all.join()); useEffect(() => { api.suggest(name, "rules").then(setFit, () => {}); }, [name, all.length, !!b.rules.spend]);
  const add = (v: string) => { const it = v.trim(); if (it && !all.includes(it)) set({ never: [...all, it] }, undefined, "Never"); };
  return <section className="sec"><h2>Never</h2>
    {all.length > 0 && <ul ref={ref} className="rows">{all.map((n) => { const call = !/\s/.test(n) && n.includes("."); return <li key={n} data-key={n} id={`rules.never.${key(n)}`} data-share={`part:rules.never.${key(n)}`} className="item"><span className="row-words"><b>{call ? saysCall(b, n) : n}</b><span>{call ? "Stopped by code" : "Told to the model, which holds to it"}</span></span><button type="button" className="quiet" aria-label={`Allow again: ${call ? saysCall(b, n) : n}`} onClick={() => set({ never: all.length > 1 ? all.filter((x) => x !== n) : null }, `${call ? saysCall(b, n) : "That"} is no longer ruled out.`)}><Icon name="close" /></button></li>; })}</ul>}
    <div className="rl-add"><CallPick key={all.length} label="Something it may never do" value="" any platforms={b.platforms.map((p) => p.id)} on={add} placeholder="Find a call, or write a sentence" /></div>
    {fit.length > 0 && <ul className="rows rl-fit">{fit.map((s) => <li key={s.id} className="item"><span className="row-words"><b>{s.label}</b><span>{s.why}</span></span><button type="button" className="button button-2 found-add" onClick={() => change(s.patch as Record<string, unknown>, undefined, s.label)}>Add</button></li>)}</ul>}
  </section>;
}
function Hidden({ b }: { b: Blueprint }) {
  const all = b.rules.hide ?? NONE; return <section className="sec"><h2>Kept out of the log</h2><div className="form rl-form"><SavedText id="rules.hide" says="Fields, besides names, addresses, bank details and passwords" value={all.join(", ")} placeholder="date_of_birth, medical_note" note="By name, with a comma between them" save={(v) => { const next = [...new Set(v.split(",").map((x) => x.trim()).filter(Boolean))]; set({ hide: next.length ? next : null }); }} /></div></section>;
}

// ---- rule books

function Books({ b }: { b: Blueprint }) {
  const rows = books.use((s) => s.rows), bad = books.use((s) => s.bad), name = data.use((s) => s.name), used = b.rules.books ?? NONE, others = rows?.filter((r) => !used.includes(r.name)) ?? [], ref = useRef<HTMLUListElement>(null), [making, setMaking] = useState(false), [title, setTitle] = useState(""), [busy, setBusy] = useState(false); useTravel(ref, used.join());
  const make = async () => { if (!title.trim() || busy) return; setBusy(true); try { const x = await makeBook(title.trim()); hold(x.name, x.title); go(at(name, "rules", { book: x.name })); } catch (e) { notice(`Not made. ${e instanceof Error ? e.message : e}`, { bad: true }); } setBusy(false); };
  return <section className="sec"><h2>Rule books</h2>
    {used.length > 0 && <ul ref={ref} className="rows">{used.map((u) => { const x = rows?.find((r) => r.name === u); return <li key={u} data-key={u} id={`rules.books.${u}`} data-share={`part:rules.books.${u}`}><Link className="row kb-row" to={at(name, "rules", { book: u })}><Icon name="file" size={18} /><span className="row-words"><b>{x?.title ?? u}</b><span>{x ? x.about : rows ? "There is no rule book of this name." : ""}</span></span>{x && <span className="row-note">{many(x.rules, "rule")}</span>}<Icon name="right" size={14} /></Link></li>; })}</ul>}
    {bad && !rows ? <p className="note">{bad} <button type="button" className="text" onClick={() => void loadBooks()}>Try again</button></p> : null}
    {others.length > 0 && <ul className="rows" aria-label="Others you have">{others.map((x) => <li key={x.name} className="item kb-row"><Icon name="file" size={18} /><span className="row-words"><Link className="found-name" to={at(name, "rules", { book: x.name })}>{x.title}</Link><span>{x.about || many(x.rules, "rule")}</span></span><button type="button" className="button button-2 found-add" aria-label={`Hold it to ${x.title}`} onClick={() => hold(x.name, x.title)}>Add</button></li>)}</ul>}
    {making ? <form className="kb-form" onSubmit={(e) => { e.preventDefault(); void make(); }}><Label says="Name">{(p) => <input {...p} className="field" autoFocus value={title} placeholder="Paying suppliers" autoComplete="off" onChange={(e) => setTitle(e.target.value)} />}</Label><button type="submit" className="button" disabled={busy}>Make it</button></form> : <p className="end rl-make"><button type="button" className="button button-2" onClick={() => setMaking(true)}>Write a rule book</button></p>}
  </section>;
}
export const hold = (book: string, title: string) => { const has = data.get().agent?.blueprint.rules.books ?? []; if (!has.includes(book)) set({ books: [...has, book] }, `It is held to ${title}.`); };
export const letGo = (book: string, title: string) => { const rest = (data.get().agent?.blueprint.rules.books ?? []).filter((x) => x !== book); set({ books: rest.length ? rest : null }, `It is no longer held to ${title}.`); };
