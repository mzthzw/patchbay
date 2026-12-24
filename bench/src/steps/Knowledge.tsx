// What the agent may look things up in: the bases it uses, others there are, and four ways to make one.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Operation } from "../../../src/catalogue/types.ts";
import type { From } from "../../../src/knowledge/types.ts";
import { api, type Hit } from "../data/api.ts";
import { bases, kb, loadBases, readBase, type Kb } from "../data/knowledge.ts";
import { change, data, nameOf, notice, platform } from "../data/state.ts";
import { at, go, useParam } from "../lib/route.ts";
import { fieldsOf } from "../lib/shape.ts";
import { useTravel } from "../lib/travel.ts";
import { ago, many } from "../lib/words.ts";
import { Combo, Failed, FileDrop, Icon, Label, Mark, Pick, Waiting, type Taken } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { Base } from "./Base.tsx";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** How a base stands, in a few words. */
export function stands(b: Kb): string { const x = b.built; if (!x) return "Not read yet"; const wrong = [x.against.length && many(x.against.length, "disagreement"), x.left.length && `${x.left.length} not read`].filter(Boolean).join(", "); return `${many(x.pieces, "piece")} from ${many(x.documents, "document")}${wrong ? `. ${wrong}` : ""}`; }

export default function Knowledge({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const [base] = useParam("base"), key = base || ""; useEffect(() => { if (!bases.get().all) void loadBases(); }, []); useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [key]);
  return base ? <Base key={base} name={base} /> : <All />;
}

function All() {
  const b = data.use((s) => s.agent?.blueprint), name = data.use((s) => s.name), all = bases.use((s) => s.all), bad = bases.use((s) => s.bad), busy = bases.use((s) => s.busy), list = useRef<HTMLUListElement>(null), uses = b?.knowledge ?? []; useTravel(list, uses.map((u) => u.base).join());
  const h1 = <h1>What may it look things up in?</h1>; if (!b) return h1; if (bad && !all) return <>{h1}<Failed says={bad} again={() => void loadBases()} /></>; if (!all) return <>{h1}<Waiting n={3} tall={58} /></>;
  const others = all.filter((x) => !uses.some((u) => u.base === x.name)), says = (x: Kb) => { const r = busy[x.name]; return r ? `Reading ${Math.min(r.done + 1, r.of)} of ${r.of}` : stands(x); };
  return <>{h1}
    <section className="sec"><h2>It uses</h2>{uses.length ? <ul ref={list} className="rows">{uses.map((u) => { const x = all.find((y) => y.name === u.base); return <li key={u.base} data-key={u.base} id={`knowledge.${u.base}`} data-share={`part:knowledge.${u.base}`}><Link className="row kb-row" to={at(name, "knowledge", { base: u.base })}><Icon name="file" size={18} /><span className="row-words"><b>{x?.title ?? u.base}</b><span>{x ? u.when || x.about : "There is no base of this name."}</span><span className={x?.built?.against.length || !x?.built ? "strong" : undefined}>{x && says(x)}</span></span><Icon name="right" size={14} /></Link></li>; })}</ul> : <p className="note">Nothing yet. It works without: it then answers from its platforms alone.</p>}</section>
    {others.length > 0 && <section className="sec"><h2>Others you have</h2><ul className="rows">{others.map((x) => <li key={x.name} className="item kb-row"><Icon name="file" size={18} /><span className="row-words"><Link className="found-name" to={at(name, "knowledge", { base: x.name })}>{x.title}</Link><span>{x.about}</span><span>{says(x)}</span></span><button type="button" className="button button-2 found-add" aria-label={`Add ${x.title}`} onClick={() => attach(x.name, x.title)}>Add</button></li>)}</ul></section>}
    <Make agent={name} platforms={b.platforms.map((p) => p.id)} />
  </>;
}
export const attach = (base: string, title: string) => { const has = data.get().agent?.blueprint.knowledge; change({ knowledge: has?.length ? { [base]: { base } } : [{ base }] }, `It may look things up in ${title}.`); };

type Way = "site" | "answers" | "platform";
const WAYS: { id: Way; says: string }[] = [{ id: "site", says: "From a website" }, { id: "answers", says: "From agreed answers" }, { id: "platform", says: "From a platform" }];
export const READS = [".pdf", ".docx", ".pptx", ".xlsx", ".csv", ".md", ".txt", ".html", ".htm", ".eml", ".msg"];
const named = (s: string) => cap(s.replace(/\.[a-z\d]+$/i, "").replace(/[-_]+/g, " ").trim());

function Make({ agent, platforms }: { agent: string; platforms: string[] }) {
  const [way, setWay] = useState<Way | null>(null), [busy, setBusy] = useState("");
  /** Makes the base, gives it to the agent, opens it and has it read. */
  const make = async (title: string, sources: From[], more?: (base: string) => Promise<void>) => {
    try { const b = await kb.make({ title, sources }); await more?.(b.name); await loadBases(); if (data.get().name === agent) { attach(b.name, b.title); go(at(agent, "knowledge", { base: b.name })); } if (sources[0]?.from !== "answers") void readBase(b.name); } catch (e) { notice(`Not made. ${e instanceof Error ? e.message : e}`, { bad: true }); } setBusy("");
  };
  const drop = (taken: Taken[]) => { const top = taken[0]!.path.split("/"), whole = top.length > 1 && taken.every((t) => t.path.startsWith(`${top[0]}/`)), title = named(whole ? top[0]! : taken.length === 1 ? top.at(-1)! : "Papers"); void make(title, [{ id: "papers", from: "folder", path: "papers" }], async (base) => { let n = 0; for (const t of taken) { setBusy(`Adding ${++n} of ${taken.length}`); await kb.put(base, `papers/${whole ? t.path.slice(top[0]!.length + 1) : t.path}`, t.file); } }); };
  return <section className="sec kb-make"><h2>Make one</h2><FileDrop label="Files" says={busy || "Drop files or a folder"} note="PDF, Word, PowerPoint, Excel, CSV, Markdown, web pages and email" kinds={READS} off={!!busy} take={drop} />
    <div className="kb-ways">{WAYS.map((w) => <button key={w.id} type="button" className="button button-2" aria-expanded={way === w.id} disabled={w.id === "platform" && !platforms.length} onClick={() => setWay(way === w.id ? null : w.id)}>{w.says}</button>)}</div>
    {way === "site" && <SiteForm add={(s) => void make(new URL(s.start).hostname.replace(/^www\./, ""), [s])} />}
    {way === "answers" && <Titled says="Name" placeholder="Agreed answers" yes="Start writing" done={(t) => void make(t || "Agreed answers", [{ id: "answers", from: "answers", path: "answers.yaml" }])} />}
    {way === "platform" && <PlatformForm platforms={platforms} add={(s, title) => void make(title, [s])} />}
  </section>;
}
function Titled({ says, placeholder, yes, done }: { says: string; placeholder: string; yes: string; done: (t: string) => void }) { const [t, set] = useState(""); return <form className="kb-form" onSubmit={(e) => { e.preventDefault(); done(t.trim()); }}><Label says={says}>{(p) => <input {...p} className="field" autoFocus value={t} placeholder={placeholder} autoComplete="off" onChange={(e) => set(e.target.value)} />}</Label><button type="submit" className="button">{yes}</button></form>; }

export function SiteForm({ add, yes = "Read it" }: { add: (s: Extract<From, { from: "site" }>) => void; yes?: string }) {
  const [text, set] = useState(""), [bad, setBad] = useState("");
  return <form className="kb-form" onSubmit={(e) => { e.preventDefault(); let u: URL | null = null; try { u = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`); } catch { /* said below */ } if (!u || !u.hostname.includes(".")) return setBad("That is not a web address."); add({ id: u.hostname.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-"), from: "site", start: u.href }); }}>
    <Label says="Where to start" bad={bad} note="It reads that page and every page under it.">{(p) => <input {...p} className="field" autoFocus value={text} inputMode="url" autoComplete="off" placeholder="help.example.com/orders" onChange={(e) => { set(e.target.value); setBad(""); }} />}</Label><button type="submit" className="button">{yes}</button></form>;
}

/** Lists stand before calls that give one thing. */
const lists = (h: Hit) => /\.(list|search|find|query)[^.]*$/.test(h.id) ? 1 : 0;
/** Any list a platform gives: help articles, files, past tickets. Which field is the title and which are the words is worked out, and can be put right. */
export function PlatformForm({ platforms, add, yes = "Read it" }: { platforms: string[]; add: (s: Extract<From, { from: "platform" }>, title: string) => void; yes?: string }) {
  const [id, setId] = useState(platforms[0] ?? ""), [q, setQ] = useState(""), [hits, setHits] = useState<Hit[] | null>(null), [call, setCall] = useState<string | null>(null), [op, setOp] = useState<Operation | null>(null), [title, setTitle] = useState(""), [text, setText] = useState<string[]>([]);
  useEffect(() => { const c = new AbortController(), t = setTimeout(() => api.find({ q: q.trim() || "list articles files documents", platforms: id, effects: "read", limit: 30 }, c.signal).then((all) => setHits(all.toSorted((a, b) => lists(b) - lists(a))), () => {}), 120); return () => { clearTimeout(t); c.abort(); }; }, [id, q]);
  useEffect(() => { setOp(null); if (!call) return; const c = new AbortController(); api.call(call, c.signal).then(setOp, () => {}); return () => c.abort(); }, [call]);
  const rows = useMemo(() => { const all = op ? fieldsOf(op.result, false) : [], lists = all.filter((r) => r.type.startsWith("list of group") && r.depth < 2), size = (r: { path: string }) => all.filter((x) => x.path.startsWith(`${r.path}.`)).length, list = lists.toSorted((x, y) => size(y) - size(x))[0], under = list ? `${list.path}.` : ""; return all.filter((r) => r.path.startsWith(under) && !r.inside && /text|number|date/.test(r.type)).map((r) => ({ path: r.path.slice(under.length), type: r.type })); }, [op]);
  useEffect(() => { const by = (r: RegExp) => rows.filter((x) => r.test(x.path.split(".").at(-1)!)).map((x) => x.path); setTitle(by(/^(title|name|subject|summary|displayname)$/i)[0] ?? rows[0]?.path ?? ""); setText(by(/(body|content|text|description|summary|preview|notes?|answer|message)$/i).slice(0, 3)); }, [rows]);
  const fields = rows.map((r) => ({ id: r.path, says: r.path, note: r.type }));
  return <form className="kb-form kb-from" onSubmit={(e) => { e.preventDefault(); if (op && title && text.length) add({ id: `${id}-${op.record.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, from: "platform", call: op.id, title, text }, `${op.record} in ${nameOf(id)}`); }}>
    <Label says="Platform">{(p) => <Pick {...p} value={id} options={platforms.map((x) => ({ id: x, says: nameOf(x), logo: <Mark logo={platform(x)?.logo} name={nameOf(x)} size={18} beside /> }))} onChange={(x) => { setId(x); setCall(null); setQ(""); }} />}</Label>
    <Label says="What to read">{(p) => <Combo {...p} strict busy={!hits} value={call ?? ""} placeholder="Search the lists it gives" empty="It gives no such list." options={(hits ?? []).map((h) => ({ id: h.id, says: h.title, note: h.record, words: q }))} onType={setQ} onChange={(v) => setCall(v || null)} />}</Label>
    {op && (rows.length ? <><Label says="Its title is in">{(p) => <Pick {...p} value={title} options={fields} onChange={setTitle} />}</Label><Label says="Its words are in">{(p) => <Pick {...p} many value={text} placeholder="Pick one or more" options={fields} onChange={setText} />}</Label></> : <p className="note">This call gives no text to read. Pick another.</p>)}
    <button type="submit" className="button" disabled={!op || !title || !text.length}>{yes}</button></form>;
}
export const when = (b: Kb) => b.built ? `Read ${ago(b.built.at)}` : "Not read yet";
