// Try it: examples of its own work, played on made-up records and shown as what would have been sent. Right or wrong is one
// press; wrong becomes a change, and the same example is played again.
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Test } from "../../../src/blueprint/types.ts";
import { examples, inside, single } from "../../../src/basic/examples.ts";
import { begins, came, missed, print, seen, wrongs, type Letter, type Seen, type Wrong } from "../../../src/basic/tries.ts";
import { whenWords } from "../../../src/basic/when.ts";
import type { TryFull, TryRow } from "../../../src/server/api.ts";
import { change, data, notice, platform } from "../data/state.ts";
import { calm } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { Failed, Label, Mark, useSmall } from "../ui/index.ts";
import { AskAbout } from "../talk/index.ts";
import { Link } from "../ui/Link.tsx";
import { planned, play as follow } from "../../../src/path/play.ts";
import { usePath } from "../path/data.ts";
import { PathShort } from "../path/Short.tsx";
import type { Said } from "./known.ts";
import { answer, begin, exampleOf, loadTried, play, putRight, sayTo, tried } from "./trying.ts";

/** One thing in the list: an example of the agent's, or something typed in. */
interface Item { id: string; name: string; test?: Test; /** Made here from its job, and not kept with the agent yet. */ made?: true; /** Tries one action and no more. */ one?: true; row?: TryRow; full?: TryFull; all: Seen[]; /** Played as the agent is now. */ fresh: boolean; print: string }

/** What stands in where no model is signed in. It picks an action by the words and writes nothing worth reading. */
const PLAIN = "no model";
const low = (s: string) => s.replace(/^[A-Z]/, (c) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|January|February|March|April|May|June|July|August|September|October|November|December)/.test(s) ? c : c.toLowerCase());

function useItems(said: Said): Item[] {
  const s = tried.use((x) => x), revision = data.use((x) => x.agent?.revision ?? ""), { b, k } = said;
  return useMemo(() => {
    const of = (row: TryRow | undefined, test?: Test): Pick<Item, "row" | "full" | "all" | "print" | "fresh"> => { const full = row && s.full[row.id], all = full ? seen(b, k, full.runs, test).filter((x) => full.by !== PLAIN || x.kind !== "said") : []; return { ...(row ? { row } : {}), ...(full ? { full } : {}), all, fresh: !!full && String(row!.revision) === String(revision), print: all.length ? print(all) : "" }; };
    const rows = s.name === b.name ? s.rows ?? [] : [];
    const made = examples(b, k), has = new Set(b.tests.map((t) => t.name)), fresh_ = b.tests.some((t) => !single(t) && !made.some((m) => m.name === t.name)) ? [] : made.filter((t) => !has.has(t.name));
    const item = (test: Test): Item => ({ id: `tests.${test.name}`, name: test.name, test, ...(single(test) ? { one: true as const } : {}), ...of(rows.find((r) => r.kind === "test" && r.says === test.name), test) }), kept = b.tests.map(item);
    return [...kept.filter((i) => !i.one), ...fresh_.map((t): Item => ({ ...item(t), made: true })), ...kept.filter((i) => i.one), ...rows.filter((r) => r.kind !== "test").map((r): Item => ({ id: r.id, name: r.kind === "start" ? `Begun by itself, ${low(r.says)}` : `“${r.says}”`, ...of(r) }))];
  }, [b, k, s.rows, s.full, s.name, revision]);
}
type Right = Record<string, { print: string }>;
/** How it stands, in a few words. Never by colour alone. */
function standing(i: Item, busy: boolean, right: Right): { says: string; bad?: boolean } {
  if (busy) return { says: "Playing" }; if (!i.row) return { says: "Not played yet" }; if (!i.fresh) return { says: "The agent has changed since this was played" };
  if (i.test && i.row.ok === false) return { says: "Not what it was to do", bad: true };
  const r = i.test && right[i.test.name]; if (r) return r.print === i.print ? { says: "You said this is right" } : { says: "Something else came of it than what you said is right", bad: true };
  return { says: i.full?.waiting.length ? "It waits for your answer" : came(i.all) };
}

export function TryIt({ said }: { said: Said }) {
  const name = said.b.name, items = useItems(said), { rows, bad, now, right } = tried.use((s) => s), [at, setAt] = useState(""), [just, setJust] = useState(""), stage = useRef<HTMLElement>(null), small = useSmall(), again = useRef<{ tests: string[]; revision: string } | null>(null), [next, setNext] = useState<string[]>([]), revision = data.use((x) => x.agent?.revision ?? ""), saving = data.use((x) => x.saving);
  useEffect(() => { void loadTried(name); }, [name]);
  const own = items.filter((i) => !i.test), item = items.find((i) => i.id === at) ?? items[0], loading = !rows && !bad;
  const show = (id: string) => { setAt(id); setJust(""); if (small) requestAnimationFrame(() => stage.current?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" })); };
  const at_ = (t: string) => now.includes(t) || next.includes(t);
  // An example made here is kept with the agent when it is first played: what is played is what goes along with it.
  const run = async (tests: string[]) => { if (tests.some(at_)) return; const made = items.filter((i) => i.made && tests.includes(i.name)); if (made.length) { again.current = { tests, revision }; setNext(tests); change({ tests: Object.fromEntries(made.map((i) => [i.name, i.test])) }, made.length === 1 ? "The example is kept with the agent" : `${made.length} examples are kept with the agent`); return; } await play(name, tests); setJust(tests.length === 1 ? tests[0]! : ""); };
  // After a change the same example is played again, as soon as the change is kept.
  useEffect(() => { const a = again.current; if (!a || saving) return; again.current = null; setNext([]); if (a.revision === revision) return; const there = a.tests.filter((n) => said.b.tests.some((x) => x.name === n)); if (there.length) void play(name, there).then(() => setJust(there.length === 1 ? there[0]! : "")); }, [revision, saving]);
  const mend = (p: Record<string, unknown>, says: string) => { again.current = item?.test ? { tests: [item.test.name], revision } : null; if (item?.test) setNext([item.test.name]); change(p, says); };
  const keep = async (i: Item) => { if (!i.row) return; if (i.test) { putRight(name, i.test.name, i.print); return; } try { const t = await exampleOf(name, i.row.id); putRight(name, t.name, i.print); change({ tests: { [t.name]: t } }, "Kept as an example"); setAt(`tests.${t.name}`); again.current = { tests: [t.name], revision }; } catch (x) { notice(`Not kept. ${x instanceof Error ? x.message : x}`, { bad: true }); } };
  const line = (i: Item) => { const s = standing(i, !!i.test && at_(i.test.name), right); return <li key={i.id}><button type="button" id={i.id} data-part={i.id} className="try-one" aria-current={i === item ? "true" : undefined} onClick={() => show(i.id)}><span className="try-name">{i.name}</span><span className={cx("try-stands", s.bad && "try-bad")}>{loading ? "Reading" : s.says}</span></button></li>; };
  const examples_ = items.filter((i) => i.test && !i.one), ones = items.filter((i) => i.one), all = examples_.map((i) => i.name), busy = all.some(at_), typed = now.includes("");
  return <><h1>Try it</h1><p className="basic-lead">Examples of its own work, played on made-up people and records. Nothing is sent to anybody, and nothing changes in your systems.</p>
    {bad && !rows ? <Failed says={bad} again={() => void loadTried(name)} /> : <div className="try">
      <div className="try-list">
        <div className="basic-head"><h2>Examples</h2>{all.length > 0 && <button type="button" className="text" aria-disabled={busy || undefined} onClick={() => { if (!busy) void run(all); }}>{busy ? "Playing" : all.length === 1 ? "Play it" : `Play all ${all.length}`}</button>}</div>
        {all.length ? <ul>{examples_.map(line)}</ul> : <p className="note">There is no whole piece of its work here yet. Write a case from your own week below, and keep it as an example once it is right.</p>}
        {ones.length > 0 && <><div className="basic-head try-own"><h2>One thing at a time</h2><button type="button" className="text" aria-disabled={ones.some((i) => at_(i.name)) || undefined} onClick={() => void run(ones.map((i) => i.name))}>{ones.some((i) => at_(i.name)) ? "Playing" : ones.length === 1 ? "Play it" : `Play all ${ones.length}`}</button></div><ul>{ones.map(line)}</ul></>}
        {own.length > 0 && <><h2 className="try-own">What you tried</h2><ul>{own.map(line)}</ul></>}
        <Own said={said} busy={typed} done={(id) => { if (id) { show(id); setJust(id); } }} />
      </div>
      <section ref={stage} className="try-stage" aria-labelledby="try-h">{item ? <Stage key={item.id} said={said} i={item} busy={item.test ? at_(item.test.name) : false} answering={typed} fresh={just === (item.test?.name ?? item.id)} right={right} play={() => item.test && void run([item.test.name])} keep={() => void keep(item)} mend={mend} done={(id) => { if (id) { setAt(id); setJust(id); } }} /> : loading ? null : <><h2 id="try-h">Nothing to show yet</h2><p className="note">What comes of it stands here.</p></>}</section>
    </div>}
  </>;
}

/** Something of one's own to say to it, and its own beginning by the clock. */
function Own({ said, busy, done }: { said: Said; busy: boolean; done: (id?: string) => void }) {
  const [v, set] = useState(""), [bad, setBad] = useState(""), name = said.b.name, clocks = said.b.starts.flatMap((s, i) => s.on === "schedule" ? [{ i, says: whenWords(s.cron) }] : []);
  const send = async (e: FormEvent) => { e.preventDefault(); if (busy) return; if (!v.trim()) { setBad("Write what you would say to it."); document.getElementById("try-say")?.focus(); return; } const id = await sayTo(name, v.trim()); if (id) set(""); done(id); };
  return <div className="try-more"><form onSubmit={(e) => void send(e)} noValidate><Label id="try-say" says="Say something of your own to it" {...(bad ? { bad } : {})}>{(p) => <textarea {...p} className="field" rows={2} value={v} onChange={(e) => { set(e.target.value); setBad(""); }} />}</Label><button type="submit" className="button" aria-disabled={busy || undefined}>{busy ? "It is working" : "Try this"}</button></form>
    {clocks.map((c) => <button key={c.i} type="button" className="text" aria-disabled={busy || undefined} onClick={() => { if (!busy) void begin(name, c.i).then(done); }}>Let it begin as it would {low(c.says)}</button>)}</div>;
}

const STEP = 420;
/** How far the telling has come: one thing after another when it was just played, all at once otherwise. */
function useBeat(on: boolean, of: string, many: number): number {
  const [n, set] = useState(on && !calm() ? 0 : many);
  useEffect(() => { if (!on || calm()) { set(many); return; } set(0); let i = 0; const t = setInterval(() => { set(++i); if (i >= many) clearInterval(t); }, STEP); return () => clearInterval(t); }, [on, of, many]);
  return n;
}

/** The agent's own picture on one line, with the way this case takes through it. Before it is played, the way it should take. */
function Way({ i, told }: { i: Item; told: number }) {
  const { path } = usePath(), runs = i.full?.runs, run = useMemo(() => runs?.length ? runs.reduce((a, b) => b.steps.length > a.steps.length ? b : a) : undefined, [runs]);
  const way = useMemo(() => { if (!path) return undefined; try { return run ? follow(path, run) : i.test ? planned(path, i.test) : undefined; } catch { return undefined; } }, [path, run, i.test]);
  if (!path || !way?.beats.length) return null; const last = way.beats.length - 1;
  return <div className="try-way"><PathShort path={path} play={way} {...(told < 1 ? { at: Math.min(last, Math.floor(told * way.beats.length)) } : {})} /></div>;
}

function Stage({ said, i, busy, answering, fresh, right, play, keep, mend, done }: { said: Said; i: Item; busy: boolean; answering: boolean; fresh: boolean; right: Right; play: () => void; keep: () => void; mend: (p: Record<string, unknown>, says: string) => void; done: (id?: string) => void }) {
  const { b, k } = said, first = i.test ? begins(b, i.test) : [], not = missed(b, k, i.full?.tested?.met), n = useBeat(fresh && !busy, i.row?.id ?? "", i.all.length + 1), [more, setMore] = useState(false), [wrong, setWrong] = useState(false), did = i.test && right[i.test.name]?.print === i.print && !!i.print, waits = i.full?.waiting[0], all = more ? i.all : i.all.slice(0, 9), end = n > i.all.length;
  useEffect(() => { setWrong(false); setMore(false); }, [i.row?.id]);
  const plain = i.full?.by === PLAIN;
  return <>
    <div className="basic-head"><h2 id="try-h">{i.name}</h2>{i.test && i.row && <button type="button" className="text" aria-disabled={busy || undefined} onClick={play}>{busy ? "Playing" : "Play it again"}</button>}</div>
    {!i.row && <div className="try-go"><button type="button" className="button" aria-disabled={busy || undefined} onClick={play}>{busy ? "Playing it now" : "Play this example"}</button></div>}
    {(i.full || !i.row) && <Way i={i} told={i.full ? n / (i.all.length + 1) : 1} />}
    {first.map((f, x) => <div key={x} className="try-first"><p className="note">{f.by}{f.says ? ":" : "."}</p>{f.says && <p className="try-said">{f.says}</p>}</div>)}
    {!i.row ? i.test && <What said={said} t={i.test} />
      : !i.full ? <p className="note" role="status">Reading what came of it</p>
      : <div className={cx("try-went", (busy || !i.fresh) && "try-old")}>
        {!i.fresh && !busy && <p className="try-note" role="status">The agent has changed since this was played, so this is how it was before.</p>}
        <ol>{all.map((s, x) => <li key={s.id} className="beat" data-on={x < n || undefined}><Told s={s} /></li>)}</ol>
        {i.all.length > all.length && <button type="button" className="text" onClick={() => setMore(true)}>Show the other {i.all.length - all.length}</button>}
        {!i.all.length && <p>Nothing came of it.</p>}
        <div className="beat" data-on={end || undefined} inert={!end}>
          {i.test && not.length > 0 && <div className="try-not"><h3>This is not what the example was to show</h3><ul>{not.map((x) => <li key={x}>{x}</li>)}</ul></div>}
          {plain && <p className="note">No model is signed in yet, so it could not read its job. It took the one action whose words fit best and wrote no answer. <Link className="text" to="/connections">Sign in to a model</Link></p>}
          {waits ? <div className="try-asks"><h3>It asks before it goes on</h3><p>{waits.says}</p><div className="basic-do"><button type="button" className="button" aria-disabled={answering || undefined} onClick={() => { if (!answering) void answer(b.name, i.full!.conversation, waits.id, true).then(done); }}>{answering ? "One moment" : "Yes, do it"}</button><button type="button" className="button button-2" aria-disabled={answering || undefined} onClick={() => { if (!answering) void answer(b.name, i.full!.conversation, waits.id, false).then(done); }}>No, leave it</button></div></div>
            : i.fresh && !busy && !plain && <Judge did={!!did} own={!i.test} open={wrong} setOpen={setWrong} keep={keep} back={() => i.test && putRight(b.name, i.test.name, null)} all={wrongs(b, k, i.all)} mend={mend} part={i.id} name={i.name} />}
        </div>
      </div>}
    {i.row && i.test && <Within key={i.row.id} said={said} t={i.test} />}
    <p className="sr" role="status">{busy ? "Playing" : fresh && i.full ? `Played. ${not.join(" ") || came(i.all)}` : ""}</p>
  </>;
}

/** What an example has in it and what should come of it: said before it is played, so that one knows what to look for. */
function What({ said, t }: { said: Said; t: Test }) {
  const w = useMemo(() => inside(said.b, said.k, t), [said, t]), mark = (p?: string) => p ? <Mark logo={platform(p)?.logo} name={platform(p)?.name ?? p} size={18} beside /> : null;
  return <div className="try-what">
    <section aria-label="What is in it"><h3>What is in it</h3><p className="try-day">{w.day}</p>
      {w.has.map((g) => <div key={g.what} className="try-has"><div className="try-line">{mark(g.platform)}<p><b>{g.what}</b></p></div><ul>{g.rows.map((r, x) => <li key={x}><span>{r.name}</span><span className="note">{r.facts.join(" · ")}</span></li>)}</ul>{g.more > 0 && <p className="note">and {g.more} more</p>}</div>)}
      {!w.has.length && <p className="note">Everything else it finds is made up as it goes.</p>}</section>
    <section aria-label="What it should do"><h3>What it should do</h3><ol>{w.should.map((s, x) => <li key={x}><div className="try-line">{mark(s.platform)}<p>{s.says}{s.letter ? "" : "."}</p></div>{s.letter && <Paper l={s.letter} />}</li>)}
      {w.answer && <li><p>{w.answer}</p></li>}{w.ends && <li><p className="note">At the end it says something like:</p><p className="try-said">{w.ends}</p></li>}</ol></section>
  </div>;
}
function Within({ said, t }: { said: Said; t: Test }) { const [open, setOpen] = useState(false); return <div className="try-within"><button type="button" className="text" aria-expanded={open} onClick={() => setOpen(!open)}>What is in this example, and what it should do</button>{open && <What said={said} t={t} />}</div>; }
const Paper = ({ l }: { l: Letter }) => l.facts.length > 0 || l.words ? <div className="try-paper">{l.facts.length > 0 && <dl>{l.facts.map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{f.is}</dd></div>)}</dl>}{l.words && <p className="try-words">{l.words}</p>}</div> : null;

function Told({ s }: { s: Seen }): ReactNode {
  const mark = "platform" in s && s.platform ? <Mark logo={platform(s.platform)?.logo} name={platform(s.platform)?.name ?? s.platform} size={18} beside /> : null;
  if (s.kind === "looked") { const more = (s.found ?? 0) - s.names.length; return <div className="try-line">{mark}<p>{s.says}{s.names.length > 0 && <span className="note"> {s.names.join(", ")}{more > 0 && ` and ${more.toLocaleString("en-GB")} more`}</span>}</p></div>; }
  if (s.kind === "said") return <div className="try-answer"><p className="note">It says:</p><p className="try-said">{s.says}</p></div>;
  if (s.kind === "trouble") return <p>{s.says}</p>;
  return <div className={cx("try-letter", s.went !== "done" && "try-undone")}><div className="try-line">{mark}<p><b>{s.what}</b> {s.says}.</p></div>
    <Paper l={s.letter} /></div>;
}

function Judge({ did, own, open, setOpen, keep, back, all, mend, part, name }: { did: boolean; own: boolean; open: boolean; setOpen: (on: boolean) => void; keep: () => void; back: () => void; all: Wrong[]; mend: (p: Record<string, unknown>, says: string) => void; part: string; name: string }) {
  if (did) return <p className="try-judge" role="status">You said this is right. If something else comes of it after a change, it says so here. <button type="button" className="text" onClick={back}>Take that back</button></p>;
  return <div className="try-judge"><div className="basic-do"><button type="button" className="button" onClick={keep}>{own ? "That is right, keep it as an example" : "That is right"}</button><button type="button" className="button button-2" aria-expanded={open} aria-controls="try-wrong" onClick={() => setOpen(!open)}>Something is wrong</button></div>
    <div id="try-wrong">{open && <div className="try-wrong"><h3>What is wrong with it?</h3><ul>{all.map((w) => <li key={w.id}><One w={w} mend={mend} /></li>)}</ul><AskAbout part={part} says={`“${name.slice(0, 60)}”`} kind="mend" /></div>}</div></div>;
}
function One({ w, mend }: { w: Wrong; mend: (p: Record<string, unknown>, says: string) => void }) {
  const [open, setOpen] = useState(false), [v, set] = useState(""), [bad, setBad] = useState(""), id = `try-w-${w.id}`, box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) box.current?.querySelector("textarea")?.focus(); }, [open]);
  if ("patch" in w) return <button type="button" className="try-choice" onClick={() => mend(w.patch, "Changed")}><span>{w.says}</span>{w.note && <span className="note">{w.note}</span>}</button>;
  const add = (e: FormEvent) => { e.preventDefault(); const p = w.put(v); if (!p) { setBad("Write it in your own words."); document.getElementById(id)?.focus(); return; } mend(p, "Written into its job"); };
  return <><button type="button" className="try-choice" aria-expanded={open} onClick={() => setOpen(!open)}><span>{w.says}</span></button>{open && <div ref={box}><form className="basic-form try-form" onSubmit={add} noValidate><Label id={id} says={w.ask} note="It is told this from now on. The words in these examples were written beforehand, so here they stay as they are." {...(bad ? { bad } : {})}>{(p) => <textarea {...p} className="field" rows={3} value={v} onChange={(e) => { set(e.target.value); setBad(""); }} />}</Label><div className="basic-do"><button type="submit" className="button">Write it down</button></div></form></div>}</>;
}
