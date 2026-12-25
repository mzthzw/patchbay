// One knowledge base: what it reads and who may see it, a question asked of it, where its sources disagree, its tests, its settings.
import { useEffect, useState } from "react";
import type { Ask } from "../../../src/knowledge/types.ts";
import type { Settings } from "../../../src/server/api.ts";
import { ask as send } from "../data/api.ts";
import { bases, changeBase, kb, loadBases, readBase, type Agreed, type From, type Kb, type Piece } from "../data/knowledge.ts";
import { change, data, nameOf, notice } from "../data/state.ts";
import { useBits } from "../lib/bits.ts";
import { rulesOf, unseen } from "../lib/readers.ts";
import { at, go, useParam } from "../lib/route.ts";
import { ago, cx, many } from "../lib/words.ts";
import { Failed, FileDrop, Icon, Label, Menu, NumberField, Pick, SavedArea, SavedLine, SavedText, Sure, Switch, Tabs, Waiting, type Taken } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { attach, PlatformForm, READS, SiteForm } from "./Knowledge.tsx";

const words = (e: unknown) => e instanceof Error ? e.message : String(e);
const docOf = (id: string) => { const doc = id.split("#")[0]!; return doc.split("/").at(-1)!.replace(/\.[a-z\d]+$/i, ""); };
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
type Tab = "sources" | "ask" | "against" | "tests" | "settings";

/** The people and groups there are, asked for once. */
let known: Promise<Settings> | null = null;
function useCompany() { const [c, set] = useState<Company | null>(null); useEffect(() => { known ??= send<Settings>("GET", "/settings"); known.then(set, () => { known = null; }); }, []); return c; }
type Company = { people: Settings["people"]; groups: Settings["groups"] };

/** `home`: it stands by itself, outside any agent, and the way back goes there. */
export interface Home { to: string; says: string }
export function Base({ name, home }: { name: string; home?: Home }) {
  useEffect(() => { if (!bases.get().all) void loadBases(); }, []);
  const b = bases.use((s) => s.all?.find((x) => x.name === name)), all = bases.use((s) => s.all), bad = bases.use((s) => s.bad), busy = bases.use((s) => s.busy[name]), agent = data.use((s) => s.name), use = data.use((s) => home ? undefined : s.agent?.blueprint.knowledge?.find((u) => u.base === name)), [tab, setTab] = useParam("tab"), ready = useBits(1) > 0;
  const up = <p className="up"><Link className="text" to={home?.to ?? at(agent, "knowledge")}><Icon name="left" size={14} />{home?.says ?? "Knowledge"}</Link></p>;
  if (!all) return <>{up}{bad ? <Failed says={bad} again={() => void loadBases()} /> : <Waiting n={5} tall={50} />}</>; if (!b) return <>{up}<h1>There is no base called {name}</h1><p className="lead">It may have been renamed or removed.</p></>;
  const x = b.built, on = (["sources", "ask", "against", "tests", "settings"].includes(tab ?? "") ? tab : "sources") as Tab;
  const off = () => { change({ knowledge: { [name]: null } }, `It no longer uses ${b.title}.`); go(at(agent, "knowledge")); };
  return <>{up}<div className="kb-top"><h1>{b.title}</h1>{!home && <Menu label={`More for ${b.title}`} items={[use ? { says: "Take it off this agent", act: off } : { says: "Add it to this agent", act: () => attach(name, b.title) }]} />}</div>
    <div className="kb-state"><div aria-live="polite">{busy ? <><p>Reading {busy.says ?? "its sources"}</p><div className="kb-bar" role="progressbar" aria-label="Reading" aria-valuemin={0} aria-valuemax={busy.of} aria-valuenow={busy.done}><i style={{ transform: `scaleX(${Math.max(.02, busy.done / Math.max(1, busy.of))})` }} /></div></> : <p>{x?.documents ? `${many(x.pieces, "piece")} from ${many(x.documents, "document")}, read ${ago(x.at)}` : `Not read yet${x?.left[0] ? `. ${x.left[0].what}: ${x.left[0].why}` : ""}`}</p>}</div><button type="button" className="button button-2" disabled={!!busy || !b.sources.length} onClick={() => void readBase(name)}>{x?.documents ? "Read it again" : "Read it"}</button></div>
    {!ready ? null : <>{use ? <div className="form kb-when"><SavedText id={`knowledge.${name}.when`} says="When to look there" value={use.when ?? ""} placeholder={b.about || "Whenever it may help"} save={(v) => change({ knowledge: { [name]: { when: v.trim() || null } } }, "When to look there is changed.")} /></div> : home ? <div className="kb-when" /> : <p className="kb-when"><button type="button" className="button" onClick={() => attach(name, b.title)}>Add to this agent</button></p>}
    <Tabs<Tab> label={b.title} value={on} onChange={(t) => setTab(t === "sources" ? "" : t)} tabs={[{ id: "sources", says: "Sources" }, { id: "ask", says: "Ask it" }, { id: "against", says: "Disagreements", ...(x?.against.length ? { n: x.against.length } : {}) }, { id: "tests", says: "Tests", ...(b.tests.length ? { n: b.tests.length } : {}) }, { id: "settings", says: "Settings" }]}>
      {on === "sources" ? <Sources b={b} {...(home ? { home } : {})} /> : on === "ask" ? <Asking b={b} /> : on === "against" ? <Against b={b} /> : on === "tests" ? <Tests b={b} /> : <Setting b={b} {...(home ? { home } : {})} />}
    </Tabs></>}</>;
}

// ---- Sources

const KIND: Record<From["from"], string> = { folder: "Files", site: "Website", platform: "Platform", answers: "Agreed answers", table: "List, looked up exactly" };
const titleOf = (s: From) => s.from === "platform" ? `${nameOf(s.call.split(".")[0]!)}, ${s.call.split(".").slice(1).join(" ")}` : s.from === "site" ? s.start.replace(/^https?:\/\//, "") : s.from === "table" ? s.title ?? s.path : s.from === "answers" ? "Agreed answers" : s.path;
/** An id no other source here has. */
const fresh = (b: Kb, want: string) => { let id = want, n = 2; while (b.sources.some((s) => s.id === id)) id = `${want}-${n++}`; return id; };
type Files = { path: string; bytes: number }[];

function Sources({ b, home }: { b: Kb; home?: Home }) {
  const [files, setFiles] = useState<Files | null>(null), [way, setWay] = useState<"" | "site" | "platform" | "list">(""), platforms = data.use((s) => home ? s.platforms : s.agent?.blueprint.platforms), company = useCompany(), again = () => kb.files(b.name).then(setFiles, () => setFiles([])), drawn = useBits(b.sources.length + 1);
  useEffect(() => { void again(); }, [b.name, b.built?.at]);
  const add = async (s: From, says: string) => { setWay(""); await changeBase(b.name, { sources: { [s.id]: s } }, { says, read: true }); }, x = b.built, folder = b.sources.some((s) => s.from === "folder");
  // A list has its columns read here, so that the ones that pick out a row can be chosen from them.
  const addList = async (t: Taken) => { const head = (await t.file.slice(0, 20000).text()).replace(/^\uFEFF/, "").split(/\r?\n/)[0]!.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").trim()).filter(Boolean) ?? []; if (!head.length) return notice("The first line of the list has no column names.", { bad: true }); const id = fresh(b, t.path.replace(/\.\w+$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")); try { await kb.put(b.name, t.path, t.file); await add({ id, from: "table", path: t.path, key: [head[0]!], title: t.path.replace(/\.\w+$/, "") }, `${t.path} is added.`); } catch (e) { notice(`Not added. ${words(e)}`, { bad: true }); } };
  return <>
    {b.sources.slice(0, drawn).map((s) => <Source key={s.id} b={b} s={s} files={files} again={again} company={company} alone={!!home} />)}
    {!b.sources.length && <p className="none">It reads nothing yet.</p>}
    {drawn > b.sources.length && <section className="sec come"><h2>Add a source</h2><div className="kb-ways">
      {!folder && <button type="button" className="button button-2" onClick={() => void changeBase(b.name, { sources: { [fresh(b, "papers")]: { id: fresh(b, "papers"), from: "folder", path: "papers" } } })}>Files</button>}
      <button type="button" className="button button-2" aria-expanded={way === "site"} onClick={() => setWay(way === "site" ? "" : "site")}>Website</button>
      {!b.sources.some((s) => s.from === "answers") && <button type="button" className="button button-2" onClick={() => void changeBase(b.name, { sources: { [fresh(b, "answers")]: { id: fresh(b, "answers"), from: "answers", path: "answers.yaml" } } })}>Agreed answers</button>}
      <button type="button" className="button button-2" aria-expanded={way === "list"} onClick={() => setWay(way === "list" ? "" : "list")}>List</button>
      <button type="button" className="button button-2" aria-expanded={way === "platform"} disabled={!platforms?.length} onClick={() => setWay(way === "platform" ? "" : "platform")}>Platform</button></div>
      {way === "site" && <SiteForm add={(s) => void add({ ...s, id: fresh(b, s.id) }, "The site is added.")} />}
      {way === "platform" && platforms && <PlatformForm platforms={platforms.map((p) => p.id)} add={(s, title) => void add({ ...s, id: fresh(b, s.id) }, `${title} is added.`)} />}
      {way === "list" && <div className="kb-form"><FileDrop label="List" says="Drop a CSV file" note="Rates, codes, sites. Rows are looked up exactly, never by likeness." kinds={[".csv"]} many={false} take={(t) => void addList(t[0]!)} /></div>}
    </section>}
    {!!x?.left.length && <section className="sec"><h2>Not read</h2><ul className="rows">{x.left.map((l, i) => <li key={i} className="item"><span className="row-words"><b>{l.what}</b><span>{l.why}</span></span></li>)}</ul></section>}
    {!!x?.odd.length && <section className="sec"><h2>Reads like an order to the agent</h2><p className="note">It is given as text and not followed.</p><ul className="rows">{x.odd.map((o) => <li key={o.piece} className="item"><span className="row-words"><b>{docOf(o.piece)}</b><span>{o.says}</span></span></li>)}</ul></section>}
  </>;
}

function Source({ b, s, files, again, company, alone }: { alone: boolean; b: Kb; s: From; files: Files | null; again: () => Promise<void>; company: Company | null }) {
  const got = b.built?.sources.find((x) => x.id === s.id), [adding, setAdding] = useState(""), [every, setEvery] = useState(false), [platform] = s.from === "platform" ? s.call.split(".") : [""], patch = (p: Record<string, unknown>, says?: string) => changeBase(b.name, { sources: { [s.id]: p } }, { ...(says ? { says } : {}), read: true });
  const mine = s.from === "folder" ? (files ?? []).filter((f) => f.path.startsWith(`${s.path}/`)) : [], left = b.built?.left ?? [], few = every ? mine : mine.slice(0, 8);
  const take = async (t: Taken[]) => { let n = 0; try { for (const f of t) { setAdding(`Adding ${++n} of ${t.length}`); await kb.put(b.name, `${(s as { path: string }).path}/${f.path}`, f.file); } await again(); await readBase(b.name); } catch (e) { notice(`Not all added. ${words(e)}`, { bad: true }); void again(); } setAdding(""); };
  const drop = async (path: string) => { try { await kb.drop(b.name, path); await again(); await readBase(b.name); } catch (e) { notice(`Not removed. ${words(e)}`, { bad: true }); } };
  return <section className="sec kb-src come" id={`knowledge.${b.name}.${s.id}`}><div className="kb-src-top"><h2>{titleOf(s)}</h2><Menu label={`More for ${titleOf(s)}`} items={[{ says: "Remove", act: () => void changeBase(b.name, { sources: { [s.id]: null } }, { says: `${titleOf(s)} is removed.`, read: true }) }]} /></div>
    <p className="note">{KIND[s.from]}{got ? `, ${s.from === "table" ? many(got.pieces, "row") : s.from === "answers" ? many(got.pieces, "answer") : `${many(got.pieces, "piece")} from ${many(got.documents, "document")}`}` : ""}{got?.newest ? `, newest ${day(got.newest)}` : ""}{got?.kept && <strong className="kb-kept"> {got.kept}</strong>}</p>
    {s.from === "folder" && <><FileDrop label={titleOf(s)} says={adding || "Drop files or a folder"} kinds={READS} off={!!adding} take={(t) => void take(t)} remove={(id) => void drop(id)} files={few.map((f) => { const short = f.path.slice(s.path.length + 1), why = left.find((l) => l.what === short)?.why; return { id: f.path, name: short, size: f.bytes, ...(why ? { bad: `Not read: ${why}` } : {}) }; })} />{mine.length > 8 && <button type="button" className="text" onClick={() => setEvery(!every)}>{every ? "Show fewer" : `Show all ${mine.length}`}</button>}</>}
    {s.from === "site" && <div className="form"><SavedText says="Where to start" value={s.start} save={(v) => { try { void patch({ start: new URL(v.trim()).href }, "The address is changed."); } catch { notice("That is not a web address.", { bad: true }); } }} /><Label says="Most pages">{(p) => <NumberField {...p} label="Most pages" value={s.most ?? null} least={1} most={20000} clear placeholder="2,000" onChange={(n) => void patch({ most: n })} />}</Label></div>}
    {s.from === "platform" && <p className="kb-fields">Title from <code>{s.title}</code>, words from {s.text.map((t, i) => <span key={t}>{i > 0 && ", "}<code>{t}</code></span>)}. <Link className="text" to={alone ? `/connections/${platform}` : at(data.get().name, "connect", { platform })}>{nameOf(platform!)} sign-in</Link></p>}
    {s.from === "answers" && <Answers b={b} source={s.id} />}
    {s.from === "table" && <div className="form"><SavedText says="Columns that pick out a row" value={s.key.join(", ")} note="With commas between." save={(v) => { const key = v.split(",").map((k) => k.trim()).filter(Boolean); if (key.length) void patch({ key }, "The columns are changed."); }} /></div>}
    <Readers b={b} s={s} files={mine.map((f) => f.path)} company={company} />
  </section>;
}

/** Who may see what comes from a source, and parts of it kept to fewer people. The nearer of two rules wins. */
function Readers({ b, s, files, company }: { b: Kb; s: From; files: string[]; company: Company | null }) {
  const list = rulesOf(b), none = unseen(b, s), as = b.readers === "source", groupsOf = (what: string) => list.filter((r) => r.sources.includes(what)).map((r) => r.group), parts = [...new Set(list.flatMap((r) => r.sources))].filter((p) => p.startsWith(`${s.id}/`)), [part, setPart] = useState("");
  const set = (what: string, groups: string[]) => { const rest = list.map((r) => ({ group: r.group, sources: r.sources.filter((x) => x !== what) })), next = [...rest]; for (const g of groups) { const r = next.find((x) => x.group === g); if (r) r.sources.push(what); else next.push({ group: g, sources: [what] }); } void changeBase(b.name, { readers: next.filter((r) => r.sources.length) }, { says: "Who may see it is changed.", read: true }); };
  const one = (was: string[], now: string[]) => now.length > 1 && now.includes("everyone") ? was.includes("everyone") ? now.filter((x) => x !== "everyone") : ["everyone"] : now, options = [{ id: "everyone", says: "Everyone" }, ...(company?.groups ?? []).filter((g) => g.id !== "everyone").map((g) => ({ id: g.id, says: g.id.charAt(0).toUpperCase() + g.id.slice(1), note: many(g.people, "person", "people") }))];
  const folders = s.from === "folder" ? [...new Set(files.flatMap((f) => { const at = f.slice(s.path.length + 1).split("/"); return at.length > 1 ? at.slice(0, -1).map((_, i) => at.slice(0, i + 1).join("/")) : []; }))] : [], can = [...folders, ...files.map((f) => f.slice((s.from === "folder" ? s.path.length : 0) + 1))].filter((x) => !parts.includes(`${s.id}/${x}`));
  if (as) return <p className="note">{none ? <>Nobody can read this yet: write who may under <code>readers</code> in <code>knowledge/{b.name}/base.yaml</code>.</> : s.from === "platform" ? "Read by those who may open it in the place it came from." : "Everyone may see it."}</p>;
  return <div className="kb-may"><Label says="Who may see it">{(p) => <Pick {...p} many value={groupsOf(s.id)} options={options} placeholder="Nobody" onChange={(v) => set(s.id, one(groupsOf(s.id), v))} />}</Label>{none && <p className="note">Nobody can read this yet: choose who.</p>}
    {parts.map((x) => <div key={x} className="kb-part"><span>{x.slice(s.id.length + 1)}</span><Pick many label={`Who may see ${x.slice(s.id.length + 1)}`} value={groupsOf(x)} options={options} placeholder="Nobody" onChange={(v) => set(x, one(groupsOf(x), v))} /><button type="button" className="quiet" aria-label={`Treat ${x.slice(s.id.length + 1)} like the rest`} onClick={() => set(x, [])}><Icon name="close" size={14} /></button></div>)}
    {can.length > 0 && <Pick label="Keep part of it to fewer people" look="plain" value={null as string | null} placeholder="Keep part of it to fewer people" options={can.map((x) => ({ id: x, says: x }))} onChange={(x) => { setPart(x); set(`${s.id}/${x}`, [company?.groups[0]?.id ?? "directors"]); }} />}{part && <span className="sr" aria-live="polite">{part} has its own readers now.</span>}</div>;
}

type Pair = { question: string; answer: string; also: string[] };
function Answers({ b, source }: { b: Kb; source: string }) {
  const [list, setList] = useState<Pair[] | null>(null), [open, setOpen] = useState<number | null>(null), [bad, setBad] = useState("");
  const load = () => { setBad(""); kb.answers(b.name, source).then((all) => setList(all.map((a: Agreed) => ({ question: a.question, answer: a.answer, also: a.also }))), (e) => setBad(words(e))); }; useEffect(load, [b.name, source]);
  const put = async (next: Pair[]) => { const was = list; setList(next); setOpen(null); try { await kb.setAnswers(b.name, source, next); await readBase(b.name); } catch (e) { setList(was); notice(`Not saved. ${words(e)}`, { bad: true }); } };
  if (bad) return <Failed says={bad} again={load} />; if (!list) return <Waiting n={2} tall={50} />;
  return <><ul className="rows kb-answers">{list.map((a, i) => <li key={`${i}${a.question}`}>{open === i ? <Pairing a={a} save={(n) => void put(list.map((x, j) => j === i ? n : x))} shut={() => setOpen(null)} drop={() => void put(list.filter((_, j) => j !== i))} /> : <button type="button" className="row" onClick={() => setOpen(i)}><span className="row-words"><b>{a.question}</b><span>{a.answer}</span></span></button>}</li>)}{open === list.length && <li><Pairing save={(n) => void put([...list, n])} shut={() => setOpen(null)} /></li>}</ul>
    {open !== list.length && <button type="button" className="button button-2 kb-add" onClick={() => setOpen(list.length)}>Add an answer</button>}</>;
}
function Pairing({ a, save, shut, drop }: { a?: Pair; save: (p: Pair) => void; shut: () => void; drop?: () => void }) {
  const [q, setQ] = useState(a?.question ?? ""), [t, setT] = useState(a?.answer ?? ""), [also, setAlso] = useState(a?.also.join("\n") ?? ""), [tried, setTried] = useState(false);
  return <form className="form kb-pair" onSubmit={(e) => { e.preventDefault(); if (!q.trim() || !t.trim()) return setTried(true); save({ question: q.trim(), answer: t.trim(), also: also.split("\n").map((x) => x.trim()).filter(Boolean) }); }}>
    <Label says="Question" bad={tried && !q.trim() && "Write the question."}>{(p) => <input {...p} className="field" autoFocus value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} />}</Label>
    <Label says="Answer" bad={tried && !t.trim() && "Write the answer."} note="Given word for word.">{(p) => <textarea {...p} className="field grow" rows={3} value={t} onChange={(e) => setT(e.target.value)} />}</Label>
    <Label says="Other ways it is asked" note="One to a line.">{(p) => <textarea {...p} className="field grow" rows={2} value={also} onChange={(e) => setAlso(e.target.value)} />}</Label>
    <div className="kb-do"><button type="submit" className="button">Save</button><button type="button" className="button button-2" onClick={shut}>Cancel</button>{drop && <button type="button" className="text" onClick={drop}>Remove</button>}</div></form>;
}

// ---- Ask it

const place = (p: Piece) => [p.kind === "answer" ? "agreed answer" : p.kind === "row" ? "row of a list" : "", p.at.page ? `page ${p.at.page}` : p.at.line ? `line ${p.at.line}` : "", p.changed ? day(p.changed) : ""].filter(Boolean).join(", ");
function useAsPeople() { const c = useCompany(); return [{ id: "", says: "Anybody" }, ...(c?.people ?? []).map((p) => ({ id: p.id, says: p.name, note: p.groups.join(", "), group: "People" })), ...(c?.groups ?? []).map((g) => ({ id: g.id, says: g.id.charAt(0).toUpperCase() + g.id.slice(1), group: "Groups" }))]; }
function Asking({ b }: { b: Kb }) {
  const [text, setText] = useState(""), [as, setAs] = useState(""), [got, setGot] = useState<{ ask: string; as: string; pieces: Piece[]; says?: string } | null>(null), [busy, setBusy] = useState(false), [bad, setBad] = useState(""), people = useAsPeople();
  if (!b.built) return <p className="none">Have it read first. Then a question can be asked of it.</p>;
  const go = async (who = as) => { if (!text.trim() || busy) return; setBusy(true); setBad(""); try { setGot({ ask: text.trim(), as: who, ...await kb.ask(b.name, { ask: text.trim(), ...(who ? { as: who } : {}) }) }); } catch (e) { setBad(words(e)); } setBusy(false); };
  const keep = (finds: string[]) => { const t: Ask = { ask: got!.ask, finds, ...(got!.as ? { as: got!.as } : {}) }; void changeBase(b.name, { tests: [...b.tests, t] }, { says: "Kept as a test.", read: true }); }, has = got && b.tests.some((t) => t.ask === got.ask && String(t.as ?? "") === got.as);
  return <><form className="kb-ask" onSubmit={(e) => { e.preventDefault(); void go(); }}><Label says="Question">{(p) => <input {...p} className="field" value={text} autoComplete="off" placeholder={b.tests[0]?.ask ?? ""} onChange={(e) => setText(e.target.value)} />}</Label><Label says="Asked by">{(p) => <Pick {...p} value={as} options={people} onChange={(v) => { setAs(v); if (got) void go(v); }} />}</Label><button type="submit" className="button" disabled={busy}>Ask</button></form>
    {bad && <Failed says={bad} again={() => void go()} />}
    {got && <section className={cx("sec", busy && "kb-old")} aria-live="polite"><h2>{got.pieces.length ? `${many(got.pieces.length, "piece")} found` : "Nothing found"}</h2>{got.says && <p className="note">{got.says}</p>}
      <ol className="kb-pieces">{got.pieces.map((p) => <li key={p.id}><p className="kb-where"><b>{[p.title, ...p.heads.filter((h) => h !== p.title)].filter(Boolean).join(" › ")}</b><span>{place(p)}</span></p><p className="kb-text">{p.text}</p><p className="kb-under">{p.at.link && <a className="text" href={p.at.link} target="_blank" rel="noreferrer">Open</a>}{!has && <button type="button" className="text" onClick={() => keep([p.heads.at(-1) ?? p.title])}>This is the right one</button>}</p></li>)}</ol>
      {!got.pieces.length && !has && <button type="button" className="button button-2 kb-add" onClick={() => keep([])}>Nothing is right here</button>}{has && <p className="note">This question is one of its tests.</p>}</section>}</>;
}

// ---- Disagreements

function Against({ b }: { b: Kb }) {
  const x = b.built, settled = b.settled ?? [], put = (next: typeof settled, says?: string) => void changeBase(b.name, { settled: next }, { ...(says ? { says } : {}), read: true });
  if (!x) return <p className="none">Have it read first. Sources that say different things are listed here.</p>;
  if (!x.against.length && !x.same.length && !settled.length) return <p className="none">Its sources agree with each other.</p>;
  return <>{x.against.map((a) => <section key={`${a.a} ${a.b}`} className="sec kb-two"><h2>{a.about}</h2><div>{([[a.a, a.b, a.says[0], "a"], [a.b, a.a, a.says[1], "b"]] as const).map(([keep, drop, says, side]) => <div key={side}><p className="kb-where"><b>{docOf(keep)}</b><span>{a.newer === side ? "changed last" : ""}</span></p><p className="kb-text">{says}</p><button type="button" className="button button-2" aria-label={`${docOf(keep)} is right`} onClick={() => put([...settled, { keep, drop, because: a.newer === side ? "It was changed last." : "" }], `${docOf(keep)} counts.`)}>This is right</button></div>)}</div></section>)}
    {settled.length > 0 && <section className="sec"><h2>Settled</h2><ul className="rows">{settled.map((s, i) => <li key={`${s.keep} ${s.drop}`} className="kb-settled"><p><b>{docOf(s.keep)}</b> counts, not {docOf(s.drop)}{s.drop.includes("#") ? ` on ${s.drop.split("#")[1]!.replace(/\.\d+$/, "").replaceAll("-", " ")}` : ""}</p><SavedLine label="Why" placeholder="Why" value={s.because} save={(because) => void changeBase(b.name, { settled: settled.map((y, j) => j === i ? { ...y, because } : y) })} /><button type="button" className="text" onClick={() => put(settled.filter((_, j) => j !== i), "Open again.")}>Open it again</button></li>)}</ul></section>}
    {x.same.length > 0 && <section className="sec"><h2>Near copies</h2><p className="note">Only the newest is given to the agent.</p><ul className="rows">{x.same.map((s) => <li key={`${s.a} ${s.b}`} className="item"><span className="row-words"><b>{(s.a.split("#")[1] ?? docOf(s.a)).replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase())}</b><span>{docOf(s.a)} and {docOf(s.b)}</span></span></li>)}</ul></section>}</>;
}

// ---- Tests

function Tests({ b }: { b: Kb }) {
  const [open, setOpen] = useState<number | null>(null), people = useAsPeople(), score = b.built?.score, results = b.built?.tests ?? [], put = (tests: Ask[], says: string) => { setOpen(null); void changeBase(b.name, { tests }, { says, read: true }); }, passed = results.filter((t) => t.passed).length;
  const as = (t: Ask) => t.as ? `Asked by ${[t.as].flat().map((a) => people.find((p) => p.id === a)?.says ?? a).join(", ")}. ` : "";
  return <>{results.length > 0 && <p className="kb-score"><b>{passed} of {results.length} pass.</b>{score && ` The right piece came first ${score.first} of ${score.of} times, and in the first five ${score.first5} of ${score.of}.`}</p>}
    {b.tests.length ? <ul className="rows">{b.tests.map((t, i) => { const r = results.find((x) => x.ask === t.ask); return <li key={`${i}${t.ask}`}>{open === i ? <Testing t={t} people={people} save={(n) => put(b.tests.map((x, j) => j === i ? n : x), "The test is changed.")} shut={() => setOpen(null)} drop={() => put(b.tests.filter((_, j) => j !== i), "The test is removed.")} /> : <button type="button" className="row" onClick={() => setOpen(i)}><span className="row-words"><b>{t.ask}</b><span>{as(t)}{t.finds.length ? `Finds ${t.finds.map((f) => `“${f}”`).join(" and ")}` : "Finds nothing"}</span>{r && !r.passed && <span className="strong">{r.why}</span>}</span><span className={cx("row-end", r && !r.passed && "strong")}>{!r ? "Not run" : r.passed ? <><Icon name="check" size={14} />Passes</> : "Fails"}</span></button>}</li>; })}</ul> : <p className="none">No tests yet. Each is a question and the words the right piece holds.</p>}
    {open === b.tests.length ? <Testing people={people} save={(n) => put([...b.tests, n], "The test is added.")} shut={() => setOpen(null)} /> : <button type="button" className="button button-2 kb-add" onClick={() => setOpen(b.tests.length)}>Add a test</button>}</>;
}
function Testing({ t, people, save, shut, drop }: { t?: Ask; people: { id: string; says: string }[]; save: (t: Ask) => void; shut: () => void; drop?: () => void }) {
  const [q, setQ] = useState(t?.ask ?? ""), [as, setAs] = useState([t?.as ?? ""].flat()[0]!), [finds, setFinds] = useState(t?.finds.join("\n") ?? ""), [never, setNever] = useState(t?.never?.join("\n") ?? ""), [tried, setTried] = useState(false), lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  return <form className="form kb-pair" onSubmit={(e) => { e.preventDefault(); if (!q.trim()) return setTried(true); const { never: _n, as: _a, ...rest } = t ?? { ask: "", finds: [] }; save({ ...rest, ask: q.trim(), finds: lines(finds), ...(lines(never).length ? { never: lines(never) } : {}), ...(as ? { as } : {}) }); }}>
    <Label says="Question" bad={tried && !q.trim() && "Write the question."}>{(p) => <input {...p} className="field" autoFocus value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} />}</Label>
    <Label says="Asked by">{(p) => <Pick {...p} value={as} options={people} onChange={setAs} />}</Label>
    <Label says="The right piece holds" note="One to a line. Empty: it must find nothing.">{(p) => <textarea {...p} className="field grow" rows={2} value={finds} onChange={(e) => setFinds(e.target.value)} />}</Label>
    <Label says="No piece may hold" note="One to a line.">{(p) => <textarea {...p} className="field grow" rows={2} value={never} onChange={(e) => setNever(e.target.value)} />}</Label>
    <div className="kb-do"><button type="submit" className="button">Save</button><button type="button" className="button button-2" onClick={shut}>Cancel</button>{drop && <button type="button" className="text" onClick={drop}>Remove</button>}</div></form>;
}

// ---- Settings

const EVERY = ["1 hour", "6 hours", "1 day", "1 week"].map((id) => ({ id, says: `Every ${id.replace(/^1 /, "")}` }));
function Setting({ b, home }: { b: Kb; home?: Home }) {
  const p = (patch: Record<string, unknown>, read = false) => void changeBase(b.name, patch, { read }), a = b.answers ?? {}, old = a.old, refresh = b.refresh?.every;
  const gone = async () => { try { await send("DELETE", `/knowledge/${encodeURIComponent(b.name)}`); if (!home && data.get().agent?.blueprint.knowledge?.some((u) => u.base === b.name)) change({ knowledge: { [b.name]: null } }); go(home?.to ?? at(data.get().name, "knowledge")); void loadBases(); notice(`${b.title} is deleted.`); } catch (e) { notice(`Not deleted. ${words(e)}`, { bad: true }); } };
  return <><div className="form kb-set">
    <SavedText says="Name" value={b.title} save={(v) => v.trim() && p({ title: v.trim() })} />
    <SavedArea says="What is in it" value={b.about} rows={2} note="An agent with several bases chooses by this." save={(v) => p({ about: v.trim() })} />
    <Label says="Read it again">{(f) => <Pick {...f} value={refresh ?? ""} options={[{ id: "", says: "Only when asked" }, ...EVERY, ...(refresh && !EVERY.some((x) => x.id === refresh) ? [{ id: refresh, says: `Every ${refresh}` }] : [])]} onChange={(v) => p({ refresh: v ? { every: v, cron: null } : null })} />}</Label>
    <Label says="Say where an answer came from">{(f) => <Pick {...f} value={a.cite ?? "always"} options={[{ id: "always", says: "Always" }, { id: "when asked", says: "When asked" }]} onChange={(v) => p({ answers: { cite: v } })} />}</Label>
    <Switch label="Answer only from this base" says="Answer only from this base" note="Where it is not there, the agent says so." on={!!a.only} set={(only) => p({ answers: { only } })} />
    <Label says="Warn when a source is older than">{(f) => <NumberField {...f} label="Days" value={old?.days ?? null} unit="days" least={1} clear placeholder="Never" onChange={(days) => p({ answers: { old: days === null ? null : { days, tell: old?.tell ?? "This may be out of date." } } })} />}</Label>
    {old && <SavedText says="What to say then" value={old.tell} save={(tell) => p({ answers: { old: { tell } } })} />}
    <Label says="Pieces for each answer">{(f) => <NumberField {...f} label="Pieces" value={b.search?.give ?? null} least={1} most={20} clear placeholder="5" onChange={(give) => p({ search: { give } })} />}</Label>
    <Label says="How documents are cut">{(f) => <Pick {...f} value={b.cut?.by ?? "heading"} options={[{ id: "heading", says: "By heading" }, { id: "page", says: "By page" }, { id: "record", says: "By record" }, { id: "size", says: "By length" }]} onChange={(by) => p({ cut: { by } }, true)} />}</Label>
    <SavedArea says="Words that mean the same" value={(b.words ?? []).map((w) => w.join(", ")).join("\n")} placeholder="statement of work, sow" note="One set to a line, with commas between." save={(v) => { const w = v.split("\n").map((l) => l.split(",").map((x) => x.trim()).filter(Boolean)).filter((l) => l.length > 1); p({ words: w.length ? w : null }, true); }} />
  </div><p className="end"><Sure says="Delete this base" ask="Delete it for every agent, with its files?" yes="Delete" act={() => void gone()} /></p></>;
}
