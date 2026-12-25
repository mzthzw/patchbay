// Try it: examples of its own work, played on made-up records and shown as what would have been sent. Right or wrong is one
// press; wrong becomes a change, and the same example is played again.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Test } from "../../../src/blueprint/types.ts";
import { allOf, bareName, holding, inside, single, type Inside } from "../../../src/basic/examples.ts";
import { why } from "../../../src/basic/faults.ts";
import { idle } from "../../../src/basic/missing.ts";
import { begins, came, deeds, follows, missed, print, seen, wrongs, type Letter, type Seen, type Wrong } from "../../../src/basic/tries.ts";
import { whenWords } from "../../../src/basic/when.ts";
import type { TryFull, TryRow } from "../../../src/server/api.ts";
import { change, data, loadParts, platform } from "../data/state.ts";
import { guide, look } from "../data/guide.ts";
import { through } from "../../../src/blueprint/abilities.ts";
import { house, loadHouse } from "../app/state.ts";
import { MODEL } from "../app/words.ts";
import { calm } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";
import { Failed, Label, Mark, useSmall } from "../ui/index.ts";
import { AskAbout, useTalk } from "../talk/index.ts";
import { Link } from "../ui/Link.tsx";
import { planned, play as follow } from "../../../src/path/play.ts";
import { usePath } from "../path/data.ts";
import { PathShort } from "../path/Short.tsx";
import type { Said } from "./known.ts";
import { bring as bringTo, follow as followTo, hold } from "./view.ts";
import { Missing, useMissing } from "./TheJob.tsx";
import { answer, begin, could, exampleOf, loadTried, play, putRight, sayTo, settle, tried, type Cannot } from "./trying.ts";

/** One thing in the list: an example of the agent's, or something typed in. */
interface Item { id: string; /** Stays the same when it is kept, played or its hour changes. */ key: string; name: string; test?: Test; /** Made here from its job, and not kept with the agent yet. */ made?: true; /** Tries one action and no more. */ one?: true; row?: TryRow; full?: TryFull; all: Seen[]; /** Played as the agent is now. */ fresh: boolean; print: string; /** Its own model played it. */ mine?: true; /** The same from its written words, to stand beside what the model did. */ beside?: { full: TryFull; all: Seen[] } }

/** What stands in where no model is signed in. It picks an action by the words and writes nothing worth reading. */
const PLAIN = "no model";
/** Played from the words written down with the example, with no model in it. */
const written = (i: Pick<Item, "full">) => i.full?.by === "script";
const low = (s: string) => s.replace(/^[A-Z]/, (c) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|January|February|March|April|May|June|July|August|September|October|November|December)/.test(s) ? c : c.toLowerCase());

function useItems(said: Said): Item[] {
  const order = useRef<{ name: string; keys: string[] }>({ name: "", keys: [] });
  const s = tried.use((x) => x), revision = data.use((x) => x.agent?.revision ?? ""), { b, k } = said;
  return useMemo(() => {
    const of = (row: TryRow | undefined, test?: Test): Pick<Item, "row" | "full" | "all" | "print" | "fresh"> => { const full = row && s.full[row.id], all = full ? seen(b, k, full.runs, test).filter((x) => full.by !== PLAIN || x.kind !== "said") : []; return { ...(row ? { row } : {}), ...(full ? { full } : {}), all, fresh: !!full && String(row!.revision) === String(revision), /* What the example says itself is not what somebody can say is right. */ print: print_(all, full?.by === "script", !!test) }; };
    const rows = s.name === b.name ? s.rows ?? [] : [];
    // What its model did comes first for as long as the agent is as it was then. After a change only the written words are played again: the model is asked when a person says so.
    const last = (t: Test, script: boolean) => rows.find((r) => r.kind === "test" && r.says === t.name && (r.by === "script") === script);
    const both = (t: Test) => { const own = of(last(t, true), t), its = of(last(t, false), t); return its.full && (its.fresh || !own.row) ? { ...its, mine: true as const, ...(own.full && own.fresh ? { beside: { full: own.full, all: own.all } } : {}) } : own; };
    const item = ({ key, test, made }: ReturnType<typeof allOf>[number]): Item => ({ id: `tests.${test.name}`, key, name: test.name, test, ...(made ? { made } : {}), ...(single(test) ? { one: true as const } : {}), ...both(test) }), there = allOf(b, k), had = order.current;
    // The list stands still: playing one, keeping one or changing the agent moves none of them.
    const keys = holding(had.name === b.name ? had.keys : [], there.map((t) => t.key)); /* What it does is still being read: the order is not settled yet. */ if (!said.busy) order.current = { name: b.name, keys }; const tests = there.map(item).sort((x, y) => keys.indexOf(x.key) - keys.indexOf(y.key));
    return [...tests.filter((i) => !i.one), ...tests.filter((i) => i.one), ...rows.filter((r) => r.kind !== "test").map((r): Item => ({ id: r.id, key: r.id, name: r.kind === "start" ? `Begun by itself, ${low(r.says)}` : `“${r.says}”`, ...of(r) }))];
  }, [b, k, said.busy, s.rows, s.full, s.name, revision]);
}
const print_ = (all: Seen[], script: boolean, test: boolean) => { const own = script ? all.filter((x) => x.kind !== "said") : test ? deeds(all) : all; return own.length ? print(own) : ""; };
/** Under which name it is kept that somebody called it right. */
const rightAs = (i: Item) => i.mine ? `${i.test!.name}, with its model` : i.test!.name;
/** The model it thinks with, once somebody is signed in to it here. */
function useModel(b: Said["b"]): { name: string; at: string } | null {
  const models = house.use((s) => s.at?.models), parts = data.use((s) => s.parts); useEffect(() => { if (!models) void loadHouse(); if (!parts) void loadParts(); }, []);
  const at = through(b); return models?.find((m) => m.through === at)?.state === "ready" ? { name: parts?.models.find((m) => m.id === b.model.id)?.name ?? b.model.id, at: MODEL[at] ?? at } : null;
}
const nameOfModel = (i: Item) => data.get().parts?.models.find((m) => m.id === i.full?.by)?.name ?? i.full?.by ?? "";
const TOLD = "patchbay.own-model", toldOnce = () => { try { return !!localStorage.getItem(TOLD); } catch { return false; } };
/** Which telling of it stands there: another one after every play. */
const toldOf = (i: Item | undefined) => i?.full ? `${i.full.id}|${i.full.at}` : "";
/** What was set going here: the one it belongs to, what stood there before, and from where it is told. */
interface Just { key: string; was: string; from?: number }
type Right = Record<string, { print: string }>;
/** How it stands, in a few words. Never by colour alone. */
function standing(i: Item, busy: boolean, right: Right): { says: string; bad?: boolean } {
  if (busy) return { says: "Playing" }; if (!i.row) return { says: "Not played yet" }; if (!i.fresh) return { says: "The agent has changed since this was played" };
  if (i.test && i.row.ok === false) return { says: "Not what it was to do", bad: true };
  const r = i.test && right[rightAs(i)]; if (r) return r.print === i.print ? { says: "You said this is right" } : { says: "Something else came of it than what you said is right", bad: true };
  return { says: i.full?.waiting.length ? "It waits for your answer" : came(i.all, written(i)) };
}

const LEAD = "Examples of its own work, played on made-up people and records. Nothing is sent to anybody, and nothing changes in your systems.";
export function TryIt({ said }: { said: Said }) {
  const none = idle(said.b), was = useRef(none);
  useEffect(() => { if (was.current && !none && document.activeElement === document.body) document.getElementById("try-examples")?.focus({ preventScroll: true }); was.current = none; }, [none]);
  return none ? <NoneYet said={said} /> : <Playing said={said} />;
}
/** It can do nothing yet, so what it works in is asked here too, and the examples come as soon as that is said. */
function NoneYet({ said }: { said: Said }) {
  const open = useMissing(said), asks = open?.asks ?? [], g = guide.use((s) => s), here = g.name === said.b.name, bad = here ? g.bad : "";
  return <><h1>Try it</h1><p className="basic-lead">Choose what it works in first. Then you can try it on examples.{!asks.length && here && g.where ? <> <Link className="text" to={`/a/${encodeURIComponent(said.b.name)}/basic/job`}>Go to the job</Link></> : null}</p>
    {asks.length ? <div className="basic-first"><Missing said={said} open={{ ...open!, blanks: [] }} /></div> : bad ? <Failed says={bad} again={() => void look(said.b.name)} /> : null}</>;
}

/** Whether the page is too narrow for two things side by side, which the chat beside it can make it too. */
function useNarrow() {
  const el = useRef<HTMLHeadingElement>(null), [on, set] = useState(false);
  useLayoutEffect(() => { const box = el.current?.closest(".basic"); if (!box) return; const look = () => set(box.clientWidth > 0 && box.clientWidth < 860); look(); const seen = new ResizeObserver(look); seen.observe(box); return () => seen.disconnect(); }, []);
  return [el, on] as const;
}
function Playing({ said }: { said: Said }) {
  const name = said.b.name, items = useItems(said), { rows, bad, now, right, cannot } = tried.use((s) => s), [at, setAt] = useState(""), [just, setJust] = useState<Just | null>(null), stage = useRef<HTMLElement>(null), stood = useRef<{ id: string; y: number } | null>(null), [box, narrow] = useNarrow(), again = useRef<{ tests: string[]; revision: string } | null>(null), [next, setNext] = useState<string[]>([]), /* The one being told on the right: what came of it is not said here before it is said there. */ [told, setTold] = useState(""), revision = data.use((x) => x.agent?.revision ?? ""), saving = data.use((x) => x.saving);
  useEffect(() => { void loadTried(name); }, [name]);
  const own = items.filter((i) => !i.test), /* Under its own row nothing is open until somebody opens it. */ item = items.find((i) => i.key === at) ?? (narrow ? undefined : items[0]), loading = !rows && !bad;
  // Where there is room the one that is open stands beside the list, elsewhere directly under its row.
  const bring = () => requestAnimationFrame(() => { const s = stage.current; if (s) bringTo(s.closest(".try-list li") ?? s); });
  const show = (key: string) => { setAt(key); if (key !== item?.key) setJust(null); if (narrow) bring(); };
  const press = (i: Item) => { if (!narrow) return show(i.key); const row = document.getElementById(i.id); if (row) stood.current = { id: i.id, y: row.getBoundingClientRect().top }; if (i === item) setAt(""); else show(i.key); };
  useLayoutEffect(() => { const s = stood.current, row = s && document.getElementById(s.id); stood.current = null; if (row) hold(row, s!.y); }, [item?.key]);
  const at_ = (t: string) => now.includes(t) || next.includes(t);
  // An example made here is kept with the agent when it is first played: what is played is what goes along with it.
  const run = async (tests: string[], model = false) => { if (tests.some(at_)) return; bring(); /* Whatever is on show stays on show, and is told there as it was played. */ const on = item ?? items.find((i) => i.test && tests.includes(i.test.name)); if (on) { setAt(on.key); setJust(on.test && tests.includes(on.test.name) ? { key: on.key, was: toldOf(on) } : null); } const made = items.filter((i) => i.made && tests.includes(i.name)); if (made.length) { again.current = { tests, revision }; setNext(tests); change({ tests: Object.fromEntries(made.map((i) => [i.name, i.test])) }, made.length === 1 ? "The example is kept with the agent" : `${made.length} examples are kept with the agent`); return; } await play(name, tests, model); };
  // After a change the same example is played again, as soon as the change is kept; and so is one that could not be played, whoever made the change.
  const here = useRef(false);
  useEffect(() => { if (saving) return; const first = !here.current, c = tried.get().cannot; here.current = true; if (!again.current && c && c.revision !== revision) { if (first || !c.tests.length) settle(); else again.current = { tests: c.tests, revision: c.revision }; } const a = again.current; if (!a) return; again.current = null; setNext([]); if (a.revision === revision) return; const there = a.tests.filter((n) => said.b.tests.some((x) => x.name === n)); if (there.length) void play(name, there); }, [revision, saving]);
  const mend = (p: Record<string, unknown>, says: string) => { bring(); again.current = item?.test ? { tests: [item.test.name], revision } : null; if (item?.test) { setNext([item.test.name]); setAt(item.key); setJust({ key: item.key, was: toldOf(item) }); } change(p, says); };
  const keep = async (i: Item) => { if (!i.row) return; if (i.test) { putRight(name, rightAs(i), i.print); return; } try { const t = await exampleOf(name, i.row.id); putRight(name, t.name, i.print); change({ tests: { [t.name]: t } }, "Kept as an example"); setAt(bareName(t.name)); again.current = { tests: [t.name], revision }; } catch (x) { could(x, { tests: [], try: i.key, keep: true }); } };
  const examples_ = items.filter((i) => i.test && !i.one), ones = items.filter((i) => i.one), all = examples_.map((i) => i.name), busy = all.some(at_), typed = now.includes("");
  const open = item && <section ref={stage} className="try-stage" aria-labelledby="try-h"><Stage key={item.key} said={said} i={item} {...(narrow ? { under: true } : {})} tells={setTold} busy={item.test ? at_(item.test.name) : false} answering={typed} cannot={cannot && (cannot.try ? cannot.try === item.key : item.test && cannot.tests.length) ? cannot : null} just={just?.key === item.key ? just : null} right={right} play={(model) => item.test && void run([item.test.name], model)} keep={() => void keep(item)} mend={mend} before={() => setJust({ key: item.key, was: toldOf(item), from: Math.max(0, item.all.findIndex((x) => x.kind === "did" && x.went === "waits")) })} done={(id) => { if (id) setAt(id); }} /></section>;
  const line = (i: Item) => { const s = standing(i, !!i.test && at_(i.test.name) || told === i.key, right); return <li key={i.key}><button type="button" id={i.id} data-part={i.id} className="try-one" {...(narrow ? { "aria-expanded": i === item } : {})} aria-current={i === item ? "true" : undefined} onClick={() => press(i)}><span className="try-name">{i.name}</span><span className={cx("try-stands", s.bad && "try-bad")}>{loading ? "Reading" : s.says}</span></button>{narrow && i === item && open}</li>; };
  return <><h1 ref={box}>Try it</h1><p className="basic-lead">{LEAD}</p>
    {bad && !rows ? <Failed says="What was played before could not be read." again={() => void loadTried(name)} /> : <div className="try">
      <div className="try-list">
        <div className="basic-head"><h2 id="try-examples" tabIndex={-1}>Examples</h2>{all.length > 0 && <button type="button" className="text" aria-disabled={busy || undefined} onClick={() => { if (!busy) void run(all); }}>{busy ? "Playing" : all.length === 1 ? "Play it" : `Play all ${all.length}`}</button>}</div>
        {all.length ? <ul>{examples_.map(line)}</ul> : <p className="note">There is no whole piece of its work here yet. Write a case from your own week below, and keep it as an example once it is right.</p>}
        {ones.length > 0 && <><div className="basic-head try-own"><h2>One thing at a time</h2><button type="button" className="text" aria-disabled={ones.some((i) => at_(i.name)) || undefined} onClick={() => void run(ones.map((i) => i.name))}>{ones.some((i) => at_(i.name)) ? "Playing" : ones.length === 1 ? "Play it" : `Play all ${ones.length}`}</button></div><ul>{ones.map(line)}</ul></>}
        {own.length > 0 && <><h2 className="try-own">What you tried</h2><ul>{own.map(line)}</ul></>}
        <Own said={said} busy={typed} cannot={cannot && !cannot.tests.length && !cannot.try ? cannot : null} done={(id) => { if (id) { show(id); setJust({ key: id, was: "" }); } }} />
      </div>
      {!narrow && (open ?? <section className="try-stage" aria-labelledby="try-h">{loading ? null : <><h2 id="try-h">Nothing to show yet</h2><p className="note">What comes of it stands here.</p></>}</section>)}
    </div>}
  </>;
}

/** Something of one's own to say to it, and its own beginning by the clock. */
function Own({ said, busy, cannot, done }: { said: Said; busy: boolean; cannot: Cannot | null; done: (id?: string) => void }) {
  const [v, set] = useState(""), [bad, setBad] = useState(""), name = said.b.name, clocks = said.b.starts.flatMap((s, i) => s.on === "schedule" ? [{ i, says: whenWords(s.cron) }] : []);
  const send = async (e: FormEvent) => { e.preventDefault(); if (busy) return; if (!v.trim()) { setBad("Write what you would say to it."); document.getElementById("try-say")?.focus(); return; } const id = await sayTo(name, v.trim()); if (id) set(""); done(id); };
  return <div className="try-more"><form onSubmit={(e) => void send(e)} noValidate><Label id="try-say" says="Say something of your own to it" {...(bad ? { bad } : {})}>{(p) => <textarea {...p} className="field" rows={2} value={v} onChange={(e) => { set(e.target.value); setBad(""); }} />}</Label><button type="submit" className="button" aria-disabled={busy || undefined}>{busy ? "It is working" : "Try this"}</button></form>
    {cannot && <Cannot_ said={said} c={cannot} busy={busy} mend={change} />}
    {clocks.map((c) => <button key={c.i} type="button" className="text" aria-disabled={busy || undefined} onClick={() => { if (!busy) void begin(name, c.i).then(done); }}>Let it begin as it would {low(c.says)}</button>)}</div>;
}

/** How long each thing stands alone before the next: a letter takes reading, and a question is there a moment before its answer. */
const LOOK = 800, LETTER = 1700, ASK = 1100, SAY = 900;
interface Beats { wait: number[]; /** The beat with which each thing comes, and the one with which its question is answered. */ of: { on: number; answered: number }[] }
function beatsOf(all: Seen[]): Beats {
  const wait: number[] = [], of = all.map((s) => { wait.push(wait.length ? s.kind === "did" ? LOOK : SAY : 300); const on = wait.length; if (s.kind === "did" && s.asked && s.went !== "waits") { wait.push(LETTER); return { on, answered: wait.length }; } return { on, answered: on }; });
  if (wait.length) wait.push(ASK); return { wait, of };
}
/** How far the telling has come: one thing after another when it was just played, all at once otherwise. */
function useBeat(on: boolean, of: string, wait: number[], from: number): number {
  const [s, set] = useState({ of: "", n: 0 }), run = on && !calm();
  useEffect(() => { if (!run) return; let i = from, t: ReturnType<typeof setTimeout> | undefined; set({ of, n: i }); const next = () => { if (i < wait.length) t = setTimeout(() => { set({ of, n: ++i }); next(); }, wait[i]); }; next(); return () => clearTimeout(t); }, [run, of]);
  return run ? s.of === of ? s.n : from : wait.length;
}

/** The agent's own picture on one line, with the way this case takes through it. Before it is played, the way it should take. */
function Way({ i, now, open }: { i: Item; /** Which thing is being told; none once all of it is. */ now: number | undefined; /** Its question stands there without an answer. */ open: boolean }) {
  const { path } = usePath(), runs = i.full?.runs, run = useMemo(() => runs?.length ? runs.reduce((a, b) => b.steps.length > a.steps.length ? b : a) : undefined, [runs]);
  const way = useMemo(() => { if (!path) return undefined; try { return run ? follows(follow(path, run), run, i.all) : i.test ? { play: planned(path, i.test), at: [] } : undefined; } catch { return undefined; } }, [path, run, i.all, i.test]);
  const at = now === undefined ? undefined : now < 0 ? 0 : (open ? way?.at[now]?.open : way?.at[now]?.done) ?? 0, play = useMemo(() => way && open && at !== undefined ? { ...way.play, beats: way.play.beats.map((x, j) => j === at ? { ...x, state: "running" as const } : x) } : way?.play, [way, open, at]);
  if (!path || !play?.beats.length) return null;
  return <div className="try-way" data-telling={now !== undefined || undefined}><PathShort path={path} play={play} {...(at === undefined ? {} : { at })} /></div>;
}

function Stage({ said, i, under, tells, busy, answering, cannot, just, right, play, keep, mend, before, done }: { said: Said; i: Item; /** It stands under its row, which has its name. */ under?: true; tells: (key: string) => void; busy: boolean; answering: boolean; cannot: Cannot | null; just: Just | null; right: Right; play: (model?: boolean) => void; keep: () => void; mend: (p: Record<string, unknown>, says: string) => void; before: () => void; done: (id?: string) => void }) {
  const { b, k } = said, first = i.test ? begins(b, i.test) : [], not = missed(b, k, i.full?.tested?.met), small = useSmall(), [more, setMore] = useState(false), [wrong, setWrong] = useState(false), [skip, setSkip] = useState(""), list = useRef<HTMLOListElement>(null), did = i.test && right[rightAs(i)]?.print === i.print && !!i.print, waits = i.full?.waiting[0], plain = i.full?.by === PLAIN, script = written(i), only = script && i.all.every((x) => x.kind === "said"), wrote = i.all.findIndex(hasWords), model = useModel(b), [once] = useState(toldOnce), tuck = small || !!i.beside;
  const told = toldOf(i), beats = useMemo(() => beatsOf(i.all), [i.all]), fresh = !!just && i.fresh && !!told && told !== just.was && skip !== told, n = useBeat(fresh, told, beats.wait, just?.from ? beats.of[just.from]?.on ?? 0 : 0), end = n >= beats.wait.length, telling = fresh && !end, all = more || fresh ? i.all : i.all.slice(0, 9);
  useLayoutEffect(() => { if (!telling) return; tells(i.key); return () => tells(""); }, [telling, i.key]);
  useEffect(() => { setWrong(false); setMore(false); }, [i.row?.id]);
  // The button that was pressed goes when the play or the fault takes its place; whoever goes by the keyboard is left at the name, not at the top of the page.
  const name = useRef<HTMLHeadingElement>(null), held = useRef(false); useEffect(() => { const box = name.current?.closest("section"); if (!box) return; const at = () => { held.current = box.contains(document.activeElement); }; box.addEventListener("focusin", at); const out = (e: Event) => { if (!box.contains(e.target as Node)) held.current = false; }; document.addEventListener("focusin", out); document.addEventListener("pointerdown", out); return () => { box.removeEventListener("focusin", at); document.removeEventListener("focusin", out); document.removeEventListener("pointerdown", out); }; }, []);
  useEffect(() => { if (held.current && (!document.activeElement || document.activeElement === document.body)) (under ? document.getElementById(i.id) : name.current)?.focus({ preventScroll: true }); });
  // What has just happened is brought into view, until somebody moves the page themselves.
  const hands = useRef(false); useEffect(() => { if (!telling) return; hands.current = false; const own = () => { hands.current = true; }; for (const e of ["wheel", "touchmove", "keydown", "pointerdown"]) addEventListener(e, own, { passive: true }); return () => { for (const e of ["wheel", "touchmove", "keydown", "pointerdown"]) removeEventListener(e, own); }; }, [telling]);
  useEffect(() => { const li = telling && !hands.current && list.current?.querySelector(":scope > li[data-now]"); if (li) followTo(li, li.closest(".try-stage")?.querySelector(".try-way[data-telling]") ?? null); }, [n, telling]);
  const now = beats.of.reduce((at, x, j) => x.on <= n ? j : at, -1), w = useMemo(() => i.test ? inside(b, k, i.test) : null, [b, k, i.test]), answered = (yes: boolean) => { if (answering || !waits) return; before(); void answer(b.name, i.full!.conversation, waits.id, yes, i.key).then(done); };
  return <>
    <div className="basic-head"><h2 id="try-h" ref={name} tabIndex={-1} className={under && "sr"}>{i.name}</h2>{telling ? <button type="button" className="text" onClick={() => setSkip(told)}>Show all of it</button> : i.test && i.row && !cannot && <span className="try-ways">{!i.mine && <button type="button" className="text" aria-disabled={busy || undefined} onClick={() => play()}>{busy ? "Playing" : "Play it again"}</button>}
      {model && (i.mine || !busy) && <button type="button" className="text" aria-disabled={busy || undefined} aria-describedby={once ? undefined : "try-own-account"} onClick={() => { if (busy) return; try { localStorage.setItem(TOLD, "1"); } catch { /* It is said again next time. */ } play(true); }}>{busy ? "Playing" : `Play it with ${model.name}${i.mine ? " again" : ""}`}</button>}</span>}</div>
    {model && !once && i.test && i.row && !cannot && !telling && !busy && !i.mine && <p id="try-own-account" className="note">{model.name} is asked on your own account with {model.at}, which counts what it uses. The records stay made up.</p>}
    {cannot ? <Cannot_ said={said} c={cannot} busy={busy} mend={mend} {...(i.test ? { again: () => play(cannot.model) } : {})} /> : !i.row && <div className="try-go"><button type="button" className="button" aria-disabled={busy || undefined} onClick={() => play()}>{busy ? "Playing it now" : "Play this example"}</button></div>}
    {(i.full || i.test) && <Way i={i} now={telling ? now : undefined} open={telling && now >= 0 && n < beats.of[now]!.answered} />}
    {first.map((f, x) => <div key={x} className="try-first"><p className="note">{f.by}{f.says ? ":" : "."}</p>{f.says && <p className="try-said">{f.says}</p>}</div>)}
    {i.row && i.full && !i.fresh && !busy && <p className="try-note" role="status">The agent has changed since this was played, so this is how it was before.</p>}
    <div className={cx(w && "try-what")}>
      {!i.full && w ? <Has key="has" w={w} />
        : !i.full ? <p key="wait" className="note" role="status">Reading what came of it</p>
        : <section key="did" aria-label="What it did" className={cx("try-went", (busy || !i.fresh) && "try-old")}>{w && <h3>{i.mine ? `What it did with ${nameOfModel(i)}` : "What it did"}</h3>}
          <ol ref={list}>{all.map((s, x) => { const at = beats.of[x]!, on = n >= at.on; return <li key={s.id} className="beat" data-on={on || undefined} data-now={x === now || undefined} inert={!on}><Told s={s} test={!!i.test} answered={n >= at.answered} {...(script && hasWords(s) ? { from: <Written b={b} first={x === wrote} /> } : {})} /></li>; })}</ol>
          {i.all.length > all.length && <button type="button" className="text" onClick={() => setMore(true)}>Show the other {i.all.length - all.length}</button>}
          {!i.all.length && <p>Nothing came of it.</p>}</section>}
      {i.beside ? <section key="beside" aria-label="As it is written" className="try-went"><h3>As it is written in the example</h3><ol>{i.beside.all.map((s) => <li key={s.id}><Told s={s} test answered {...(hasWords(s) ? { from: <Written b={b} first={false} /> } : {})} /></li>)}</ol></section>
        : w && !(small && i.full) && <Should key="should" w={w} />}
    </div>
    {i.full && <div className="beat try-end" data-on={end || undefined} inert={!end}>
      {i.test && not.length > 0 && <div className="try-not"><h3>This is not what the example was to show</h3><ul>{not.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      {plain && <p className="note">No model is signed in yet, so it could not read its job. It took the one action whose words fit best and wrote no answer. <Link className="text" to={MODELS}>Sign in to a model</Link></p>}
      {waits ? <div className="try-asks"><h3>It asks before it goes on</h3><p>{waits.says}</p><div className="basic-do"><button type="button" className="button" aria-disabled={answering || undefined} onClick={() => answered(true)}>{answering ? "One moment" : "Yes, do it"}</button><button type="button" className="button button-2" aria-disabled={answering || undefined} onClick={() => answered(false)}>No, leave it</button></div></div>
        : i.fresh && !busy && !plain && !only && <Judge did={!!did} own={!i.test} open={wrong} setOpen={setWrong} keep={keep} back={() => i.test && putRight(b.name, rightAs(i), null)} all={wrongs(b, k, i.all)} mend={mend} part={i.id} name={i.name} />}
    </div>}
    {i.row && w && <Within key={i.row.id} says={tuck ? "What is in this example, and what it should do" : "What is in this example"}><Has w={w} />{tuck && <Should w={w} />}</Within>}
    <p className="sr" role="status">{busy ? "Playing" : fresh && end ? `Played. ${not.join(" ") || came(i.all, script)}` : ""}</p>
  </>;
}

/** Why it was not played, where the play would have been, until it is. Whoever wants the checker's own lines opens them. */
function Cannot_({ said: { b, k }, c, busy, mend, again }: { said: Said; c: Cannot; busy: boolean; mend: (p: Record<string, unknown>, says: string) => void; again?: () => void }) {
  /* As it was when it could not be played: what is said, and its button, stay while it is being put right. */ const w = useMemo(() => why(b, k, c.raw, c.status, data.get().agent?.problems), [c]), { about } = useTalk(), [open, setOpen] = useState(false), can = w.faults.filter((f) => f.patch).length, left = w.faults.find((f) => !f.patch), head = c.keep ? "This could not be kept as an example" : w.head;
  return <section className="try-cannot" aria-labelledby="try-cannot"><h3 id="try-cannot">{head}</h3>{w.says && <p>{w.says}</p>}{w.faults.length > 0 && <ul>{w.faults.map((f) => <li key={f.says}>{f.says}</li>)}</ul>}
    <div className="basic-do">{w.kind === "again" ? again && <button type="button" className="button" aria-disabled={busy || undefined} onClick={() => { if (!busy) again(); }}>{busy ? "Trying again" : "Try again"}</button>
      : w.patch ? <button type="button" className="button" aria-disabled={busy || undefined} onClick={() => { if (!busy) mend(w.patch!, "Put right"); }}>{busy ? "Putting it right" : can === w.faults.length ? "Put it right" : can === 1 ? "Put the first right" : `Put the first ${can} right`}</button>
        : <button type="button" className="button" onClick={() => about({ ...(left ? { part: left.at } : {}), says: (left?.says ?? head).replace(/\.$/, "") })}>Ask in the chat</button>}
      <button type="button" className="text" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Less" : "More"}</button></div>
    {open && <div className="try-raw"><p className="note">As the checker puts it, for whoever looks after the files:</p><ul>{w.raw.map((l, x) => <li key={x}>{l}</li>)}</ul></div>}
    <p className="sr" role="alert">{busy ? "" : `${head}. ${w.says ?? ""} ${w.faults.map((f) => f.says).join(" ")}`}</p></section>;
}

/** What an example has in it and what should come of it: said before it is played, so that one knows what to look for. */
const markOf = (p?: string) => p ? <Mark logo={platform(p)?.logo} name={platform(p)?.name ?? p} size={18} beside /> : null;
const Has = ({ w }: { w: Inside }) => <section aria-label="What is in it"><h3>What is in it</h3><p className="try-day">{w.day}</p>
  {w.has.map((g) => <div key={g.what} className="try-has"><div className="try-line">{markOf(g.platform)}<p><b>{g.what}</b></p></div><ul>{g.rows.map((r, x) => <li key={x}><span>{r.name}</span><span className="note">{r.facts.join(" · ")}</span></li>)}</ul>{g.more > 0 && <p className="note">and {g.more} more</p>}</div>)}
  {!w.has.length && <p className="note">Everything else it finds is made up as it goes.</p>}</section>;
const Should = ({ w }: { w: Inside }) => <section aria-label="What it should do" className="try-should"><h3>What it should do</h3><ol>{w.should.map((s, x) => <li key={x}><div className="try-line">{markOf(s.platform)}<p>{s.says}{s.letter ? "" : "."}</p></div>{s.letter && <Paper l={s.letter} />}</li>)}
  {w.answer && <li><p>{w.answer}</p></li>}{w.ends && <li><p className="note">At the end it says something like:</p><p className="try-said">{w.ends}</p></li>}</ol></section>;
function Within({ says, children }: { says: string; children: ReactNode }) { const [open, setOpen] = useState(false); return <div className="try-within"><button type="button" className="text" aria-expanded={open} onClick={() => setOpen(!open)}>{says}</button>{open && <div className="try-what">{children}</div>}</div>; }
/** An address breaks after its @ or before a dot, never inside a name. */
const mail = (s: string): ReactNode => /^\S+@\S+$/.test(s) ? s.split(/(?<=@)|(?=\.)/).flatMap((x, j) => j ? [<wbr key={j} />, x] : [x]) : s;
const Paper = ({ l }: { l: Letter }) => l.facts.length > 0 || l.words ? <div className="try-paper">{l.facts.length > 0 && <dl>{l.facts.map((f) => <div key={f.name}><dt>{f.name}</dt><dd>{mail(f.is)}</dd></div>)}</dl>}{l.words && <p className="try-words">{l.words}</p>}</div> : null;

const MODELS = "/settings?part=models", hasWords = (s: Seen) => s.kind === "said" || s.kind === "did" && !!s.letter.words;
/** Words that stand in the example and that no model wrote. The way to its own words is said once. */
function Written({ b, first }: { b: Said["b"]; first: boolean }) {
  const models = house.use((s) => s.at?.models); useEffect(() => { if (!models) void loadHouse(); }, []); const none = !!models && models.find((m) => m.through === b.model.through)?.state !== "ready";
  return <p className="note try-from">Written for this example.{first && none && <> <Link className="text" to={MODELS}>Sign in to a model</Link> to hear its own words.</>}</p>;
}
/** `answered`: in the telling, its question has had its answer. `from`: said of words that are not its own. */
function Told({ s, test, answered, from }: { s: Seen; test: boolean; answered: boolean; from?: ReactNode }): ReactNode {
  const mark = "platform" in s && s.platform ? <Mark logo={platform(s.platform)?.logo} name={platform(s.platform)?.name ?? s.platform} size={18} beside /> : null;
  if (s.kind === "looked") { const more = (s.found ?? 0) - s.names.length; return <div className="try-line">{mark}<p>{s.says}{s.names.length > 0 && <span className="note"> {s.names.join(", ")}{more > 0 && ` and ${more.toLocaleString("en-GB")} more`}</span>}</p></div>; }
  if (s.kind === "said") return <div className="try-answer">{from ?? <p className="note">It says:</p>}<p className="try-said">{s.says}</p></div>;
  if (s.kind === "trouble") return <p>{s.says}</p>;
  // In an example the letter comes first, then the question, then what became of it.
  const asks = test && s.asked;
  return <div className={cx("try-letter", (s.went !== "done" || !answered) && "try-undone")}><div className="try-line">{mark}<p><b>{s.what}</b>{asks ? "" : ` ${answered ? s.says : "waits for a yes or a no"}.`}</p></div>
    <Paper l={s.letter} />{from}{asks && <><Asked s={s} answered={answered} /><p className="try-became" data-on={answered || undefined}>It {s.says}.</p></>}</div>;
}

/** The question as it was put, and which answer this example gives. Nothing here can be pressed: the answer is part of the example. */
function Asked({ s, answered }: { s: Extract<Seen, { kind: "did" }>; answered: boolean }) {
  const is = !answered ? undefined : s.went === "waits" || / nobody answered$/.test(s.says) ? "nobody" : s.went === "refused" ? "no" : "yes";
  return <div className="try-asked"><p>It asks: may it do this?</p><p aria-hidden><span data-is={is === "yes" || undefined}>Yes</span><span data-is={is === "no" || undefined}>No</span></p><p className="note try-gives" data-on={answered || undefined}>{is === "nobody" ? "Nobody answers in this example." : is ? `This example answers ${is}.` : "\u00a0"}</p></div>;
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
