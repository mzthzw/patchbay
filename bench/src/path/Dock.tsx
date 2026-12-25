// Along the lower edge of the open picture: a case is played from here, stopped, gone through step by step and changed in one
// thing. With nothing on it says what was tried and which ways no test has gone, and makes a test for one.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { mend, planned, testFor, type Beat, type Path, type Station, type WhatIf } from "../../../src/path/index.ts";
import { nameOf, platform } from "../data/state.ts";
import { cx } from "../lib/words.ts";
import { Dialog, Icon, Label, Mark, Menu, Sheet, Switch, Tip, type Item } from "../ui/index.ts";
import { paths } from "./data.ts";
import { answered, type Player, type Says, soon } from "./player.ts";
import { first, usePlaying, useTaken, type Playing } from "./playing.ts";
import { seconds, type Scene } from "./scene.ts";
import { came, carried, changeable, read, stateOf, told, typed, type Value } from "./values.ts";

/** Heights it takes of the panel: with nothing on, with a case on, and the same on a phone. */
export const DOCK = { rest: 56, on: 118, small: 162, asks: 182, ways: 116 };
const SIGN = { play: "M5 3.200v9.600L13 8Z", pause: "M4.500 3.500h2.300v9H4.500zM9.200 3.500h2.300v9H9.200z", next: "M4 3.500 9.500 8 4 12.500ZM11 3.500h1.500v9H11z", back: "M12 3.500 6.500 8l5.500 4.500ZM3.500 3.500H5v9H3.500z" } as const;
const Sign = ({ is }: { is: keyof typeof SIGN }) => <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden><path d={SIGN[is]} /></svg>;
const Press = ({ says, act, children, off, main }: { says: string; act: () => void; children: ReactNode; off?: boolean; main?: boolean }) => <Tip says={says}><button type="button" className={cx("dock-press", main && "dock-main")} aria-label={says} disabled={off} onClick={act}>{children}</button></Tip>;
const ANSWERS: { is: Says; says: string }[] = [{ is: "yes", says: "Yes" }, { is: "no", says: "No" }, { is: "nobody", says: "Nobody answers" }];

/** The whole case from its beginning to its end, with a mark for every place it comes to. */
function Way({ player, path }: { player: Player; path: Path }) {
  const { play, i, ticks } = player.shown.use((s) => s), full = useRef<HTMLSpanElement>(null), thumb = useRef<HTMLSpanElement>(null), line = useRef<HTMLDivElement>(null), held = useRef(false), beats = play?.beats ?? [], name = (n: number) => path.stations.find((s) => s.id === beats[n]?.station)?.title ?? "";
  useLayoutEffect(() => { const put = (v: number) => { if (full.current) full.current.style.transform = `scaleX(${v})`; if (thumb.current) thumb.current.style.transform = `translateX(${v * 100}%)`; }; player.moved = put; return () => { player.moved = () => {}; }; }, [player]);
  const to = (e: PointerEvent) => { const r = line.current!.getBoundingClientRect(); player.pull((e.clientX - r.left) / (r.width || 1)); };
  const keys = (e: KeyboardEvent) => { const by = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 } as Record<string, number>)[e.key]; if (by) player.by(by); else if (e.key === "Home") player.to(0); else if (e.key === "End") player.to(beats.length - 1); else if (e.key === " ") player.toggle(); else return; e.preventDefault(); };
  return <div className="dock-way" role="slider" tabIndex={0} aria-label="How far the case has got" aria-valuemin={1} aria-valuemax={Math.max(1, beats.length)} aria-valuenow={i + 1} aria-valuetext={`${i + 1} of ${beats.length}, ${name(i)}`} onKeyDown={keys}
    onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.focus({ preventScroll: true }); held.current = true; to(e); }} onPointerMove={(e) => { if (held.current) to(e); }} onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}>
    <div ref={line} className="dock-line"><span ref={full} className="dock-full" />{ticks.map((t, n) => { const b = beats[n], ask = path.stations.find((s) => s.id === b?.station)?.kind === "ask", bad = b?.state === "failed" || b?.state === "refused"; return beats.length > 60 && !ask && !bad ? null : <span key={n} className={cx("dock-tick", ask && "dock-asks", bad && "dock-bad")} style={{ left: `${t * 100}%` }} />; })}<span ref={thumb} className="dock-go"><span className="dock-thumb" /></span></div>
  </div>;
}

/** Another value for one thing in the case. */
function Change({ value, close, put }: { value: Value | null; close: () => void; put: (w: WhatIf) => void }) {
  const [text, setText] = useState(""), [bad, setBad] = useState(""), last = useRef(value); if (value) last.current = value; const v = value ?? last.current; useEffect(() => { if (value) { setText(typeof value.raw === "boolean" ? value.raw ? "yes" : "no" : String(value.raw)); setBad(""); } }, [value]);
  const done = () => { const is = v && typed(text, v.raw); if (is === undefined) return setBad(typeof v?.raw === "number" ? "Type a number" : typeof v?.raw === "boolean" ? "Type yes or no" : "Type something"); put({ value: v!.path, is }); close(); };
  return <Dialog open={!!value} close={close} title={`What if ${v?.name ?? "it"} is different?`} note="The same case goes its way again with this one thing changed." foot={<><button type="button" className="button button-2" onClick={close}>Leave it</button><button type="button" className="button" onClick={done}>Play it with this</button></>}>
    <Label says={v ? v.name.replace(/^./, (c) => c.toUpperCase()) : ""} bad={bad}>{(p) => <input {...p} data-first className="field" value={text} onChange={(e) => { setText(e.target.value); setBad(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); done(); } }} />}</Label>
  </Dialog>;
}

/** A case of one's own: what somebody writes to it, or what comes in where nobody does. */
function Type({ open, close, path, b, playing }: { open: boolean; close: () => void; path: Path; b: Blueprint; playing: Playing }) {
  const talks = path.stations.some((s) => s.kind === "start" && s.on === "message"), like = useMemo(() => b.tests.find((t) => t.event !== undefined), [b]), fields = useMemo(() => read(like?.event).filter((v) => typeof v.raw !== "object"), [like]), [text, setText] = useState(""), [set, setSet] = useState<Record<string, string>>({}), [bad, setBad] = useState<Record<string, string>>({}), [sad, setSad] = useState("");
  useEffect(() => { if (open) { setBad({}); setSad(""); } }, [open]);
  const go = async () => {
    if (talks && !text.trim()) return setBad({ say: "Type what somebody would write to it" }); const wrong: Record<string, string> = {}, event = structuredClone(like?.event ?? {}) as Record<string, unknown>;
    if (!talks) for (const f of fields) { const v = set[f.path]; if (v === undefined) continue; const is = typed(v, f.raw); if (is === undefined) { wrong[f.path] = typeof f.raw === "number" ? "Type a number" : typeof f.raw === "boolean" ? "Type yes or no" : "Type something"; continue; } const parts = f.path.split("."); let at: any = event; for (const p of parts.slice(0, -1)) at = at[p]; at[parts.at(-1)!] = is; }
    if (Object.keys(wrong).length) return setBad(wrong); setSad(""); const says = await playing.say(talks ? { say: text.trim() } : { event }); if (says) setSad(says); else close();
  };
  return <Dialog open={open} close={close} title={talks ? "What does somebody write to it?" : "What comes in?"} note="It is tried on practice records. Nothing leaves this machine." keep foot={<><button type="button" className="button button-2" onClick={close}>Leave it</button><button type="button" className="button" aria-disabled={playing.busy || undefined} onClick={() => { if (!playing.busy) void go(); }}>{playing.busy ? "Trying it" : "Try it"}</button></>}>
    {sad && <p role="alert" className="dock-sad">{sad}</p>}
    {talks ? <Label says="What they write" bad={bad.say}>{(p) => <textarea {...p} data-first className="field" rows={4} value={text} onChange={(e) => { setText(e.target.value); setBad({}); }} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (!playing.busy) void go(); } }} />}</Label>
      : fields.length ? <div className="dock-fields">{fields.map((f, n) => <Label key={f.path} says={f.name.replace(/^./, (c) => c.toUpperCase())} bad={bad[f.path]}>{(p) => <input {...p} {...(n ? {} : { "data-first": true })} className="field" value={set[f.path] ?? String(typeof f.raw === "boolean" ? f.raw ? "yes" : "no" : f.raw)} onChange={(e) => { setSet((s) => ({ ...s, [f.path]: e.target.value })); setBad({}); }} />}</Label>)}</div>
      : <p>It begins by itself, so there is nothing to type. Trying it sets it going once.</p>}
  </Dialog>;
}

function Values({ says, all, scene, press, can, name }: { says: string; all: Value[]; scene: Scene; press?: (v: Value) => void; /** Those that can be set in the case. */ can?: Set<string>; name: (id: string) => string }) {
  if (!all.length) return null; const light = (id: string | null) => { scene.hot = id; scene.touch(); }, most = 4;
  return <div className="dock-values"><span className="dock-soft">{says}</span>{all.slice(0, most).map((v) => { const words_ = <><span className="dock-soft">{v.name}</span> <b>{v.says}</b></>, hold = v.from ? { onPointerEnter: () => light(v.from!), onPointerLeave: () => light(null), onFocus: () => light(v.from!), onBlur: () => light(null) } : {}, from = v.from ? `From "${name(v.from)}"` : "";
    const it = press && can?.has(v.name) ? <button type="button" className="dock-value" {...hold} aria-label={`${v.name}: ${v.says}. ${from ? `${from}. ` : ""}Change it`} onClick={() => press(v)}>{words_}</button> : <span className="dock-value" {...hold}>{words_}</span>; return from ? <Tip key={v.path} says={from}>{it}</Tip> : <span key={v.path}>{it}</span>; })}{all.length > most && <span className="dock-soft">and {all.length - most} more</span>}</div>;
}

export interface DockProps { scene: Scene; path: Path; blueprint: Blueprint | null; on: boolean; small: boolean; /** Something is done at a place, or over: for the cables. */ reached?: (b: Beat, how: "in" | "out", s: Station | undefined) => void; /** A way that was pressed in the picture while ways are looked through. */ line?: string | null; /** Room to leave at its right end, for a cable that comes up into the panel there. */ jack?: number }
export function Dock({ scene, path, blueprint, on, small, reached, line, jack = 0 }: DockProps) {
  const b = blueprint, playing = usePlaying(scene, path, b, on), { player } = playing, s = player.shown.use((x) => x), known = paths.use((x) => x.of[path.agent]?.known), taken = useTaken(path.agent), [tried, setTried] = useState(false), [typing, setTyping] = useState(false), [value, setValue] = useState<Value | null>(null), by = useMemo(() => new Map(path.stations.map((x) => [x.id, x])), [path]), name = (id: string) => by.get(id)?.title ?? id;
  const beat = s.play?.beats[s.i], at = beat && by.get(beat.station), ask = at?.kind === "ask", { takes, gives } = useMemo(() => carried(beat), [beat]), can = useMemo(() => new Set(changeable(s.test).map((v) => v.name)), [s.test]), unmade = !!s.test && !playing.kept(s.test);
  const asks = !!s.play?.beats.some((x) => by.get(x.station)?.kind === "ask"), over = useMemo(() => s.play && s.i === s.play.beats.length - 1 ? came(path, s.play, s.test) : null, [path, s.play, s.i, s.test]);
  /* The answers go right across a phone, so they stand above the plug that comes up into the panel there. */ const plug = small && jack && asks ? 20 : 0, high = s.play ? small ? asks ? DOCK.asks + plug : DOCK.small : DOCK.on : small && tried ? DOCK.ways : DOCK.rest; useLayoutEffect(() => { scene.under_(on ? high : 0); return () => scene.under_(0); }, [scene, on, high]);
  useEffect(() => { player.reached = (x, how) => reached?.(x, how, by.get(x.station)); }, [player, reached, by]);
  useEffect(() => { scene.setTried(on && tried && !s.play ? taken : null); return () => scene.setTried(null); }, [scene, on, tried, taken, !s.play]);

  // Ways no test has gone, one after another.
  const never = useMemo(() => { const has = new Map(path.lines.map((l) => [l.id, l])); return (taken?.never ?? []).flatMap((id) => has.get(id) ?? []); }, [taken, path]), [nth, setNth] = useState(-1), way = tried && !s.play ? never[nth] : undefined, makes = useMemo(() => way && b ? testFor(path, way.id, b, known) : undefined, [way, b, path, known]);
  useEffect(() => { setNth((n) => Math.min(n, never.length - 1)); }, [never]); useEffect(() => { if (line) { const n = never.findIndex((l) => l.id === line); if (n >= 0) setNth(n); } }, [line]);
  useEffect(() => { if (!way) return; scene.reveal([way.from, way.to]); scene.held = way.id; let off = false; scene.ready(() => { if (!off) scene.show(way.from); }); scene.touch(); return () => { off = true; scene.held = null; scene.touch(); }; }, [way, scene]);
  const step = (by_: number) => { if (never.length) setNth((n) => n < 0 ? by_ > 0 ? 0 : never.length - 1 : (n + by_ + never.length) % never.length); };

  const say = (w: WhatIf | null) => playing.what(w), reply = (is: Says) => { if (!beat || !at) return; /* The answers go away, and whoever pressed one with a key stays in the row. */ if (box.current?.contains(document.activeElement)) box.current.querySelector<HTMLElement>(".dock-main")?.focus({ preventScroll: true }); if (answered(beat) === is) player.answer(); else soon(() => { if (player.shown.get().play === s.play) say({ station: at.id, answer: is }); }); };
  const usual = useMemo(() => b && !b.tests.length && on ? first(path, b, known ?? {}) : null, [b, path, known, on]), cases: Item[] = !b ? [] : [...(b.tests.length ? [{ head: "Tests" }, ...b.tests.map((t) => ({ says: t.name, act: () => playing.test(t), on: s.test?.name === t.name }))] : usual ? [{ says: "The usual way", note: "There is no test yet", act: () => playing.test(usual) }] : []), ...(b.tests.length || usual ? ["line" as const] : []), { says: "Type a case", act: () => setTyping(true) }];
  const what = useMemo<Item[]>(() => {
    const out: Item[] = [], beats = s.play?.beats ?? [], seen = new Set<string>(); if (!s.test) return out; if (s.what) out.push({ says: "As the test has it", act: () => say(null) }, "line");
    for (const x of beats) { const q = by.get(x.station); if (q?.kind !== "ask" || seen.has(q.id)) continue; seen.add(q.id); out.push({ head: q.who ? `${q.title}: ${q.who}` : q.title }, ...ANSWERS.filter((a) => a.is !== answered(x)).map((a): Item => ({ says: a.is === "yes" ? "They say yes" : a.is === "no" ? "They say no" : a.says, act: () => say({ station: q.id, answer: a.is }) }))); }
    for (const id of new Set(beats.flatMap((x) => by.get(x.station)?.platform ?? []))) { const reads = path.stations.some((x) => x.platform === id && x.effect === "read"), writes = path.stations.some((x) => x.platform === id && x.effect && x.effect !== "read"), n = nameOf(id); out.push({ head: n }, ...(["is down", "is slow", ...(reads ? ["finds nothing" as const] : []), ...(writes ? ["says no" as const] : [])] as const).filter((does) => !(s.what && "platform" in s.what && s.what.platform === id && s.what.does === does)).map((does): Item => ({ says: `${n} ${does}`, act: () => say({ platform: id, does }) }))); }
    const values = changeable(s.test).slice(0, 8); if (values.length) out.push({ head: "Values" }, ...values.map((v): Item => ({ says: v.name.replace(/^./, (c) => c.toUpperCase()), note: v.says, act: () => setValue(v) }))); return out;
  }, [s.play, s.test, s.what, by, path]);
  const lost = !s.play?.lost ? "" : `${s.play.lost === 1 ? "One step of it is" : `${s.play.lost} steps of it are`} not in the agent any more`, note = !s.play ? "" : s.play.version ? `This ran on an earlier version${lost && `. ${lost}`}` : lost ? lost : s.play.planned ? unmade ? "Not one of its tests" : s.what ? "Not run with this change" : "As the test has it, not run yet" : `As it went, in ${seconds(Math.max(0, ...s.play.beats.map((x) => x.at + x.ms)))}`;
  const [spoken, setSpoken] = useState(""); useEffect(() => { if (!s.play) return setSpoken(""); if (s.speed <= 1 || !s.on) setSpoken(told(path, s.play.beats, s.i) + (over ? `. ${over.says || "That was the end"}${over.what ? `. It did: ${over.what}` : ""}` : "")); }, [s.play, s.i, s.end, s.on]);
  const box = useRef<HTMLDivElement>(null), played = useRef(false); useEffect(() => { if (s.play && !played.current) box.current?.querySelector<HTMLElement>(".dock-main")?.focus({ preventScroll: true }); if (!s.play && played.current && on) box.current?.querySelector<HTMLElement>(".dock-cases")?.focus({ preventScroll: true }); played.current = !!s.play; }, [!!s.play]);

  const play_ = !!s.play?.planned, astray = path.astray ?? [], [mending, setMending] = useState(false);
  return <div ref={box} className="path-dock" data-on={on || undefined} data-play={!!s.play || undefined} inert={!on} role="group" aria-label="Play a case" style={{ height: high, ...(small ? {} : { paddingRight: jack }) }}>
    {s.play ? <>
      <div className="dock-row">
        <Menu label={`Another case. Now: ${s.test?.name ?? "what was typed"}`} items={cases} className="dock-cases" align="start"><span className="dock-name">{s.test?.name ?? s.play.says}</span><Icon name="down" /></Menu>
        <span className="dock-keys"><Press says="Back one place" act={() => player.by(-1)} off={s.i === 0}><Sign is="back" /></Press><Press main says={s.on ? "Stop here" : s.end ? "Play it again" : "Play"} act={() => player.toggle()}><Sign is={s.on ? "pause" : "play"} /></Press><Press says="On one place" act={() => player.by(1)} off={s.i >= s.play.beats.length - 1}><Sign is="next" /></Press></span>
        <Way player={player} path={path} />
        <Menu label={`Speed: ${s.speed}`} items={[.5, 1, 2, 4].map((n) => ({ says: `${n} times`.replace("1 times", "As it is").replace("0.5 times", "Half as fast"), on: s.speed === n, act: () => player.speed(n) }))} className="dock-text dock-speed">{s.speed}×</Menu>
        {what.length > 0 && <Menu label="What if" items={what} className="dock-text">What if<Icon name="down" /></Menu>}
        <Press says="Done with this case" act={() => player.stop()}><Icon name="close" /></Press>
      </div>
      <div className="dock-row dock-now">
        <div className="dock-at">{at?.platform && <Mark logo={platform(at.platform)?.logo} name={nameOf(at.platform)} size={22} beside />}<div><b>{over?.answer ? play_ ? "What it answers" : "What it answered" : at?.title ?? "Nothing was done"}</b><small>{over && !beat?.made ? over.says || (over.what ? "" : "Nothing was changed anywhere") : beat ? [beat.made ? `Changed: ${beat.made}` : stateOf(beat, ask), at?.who && ask ? `Asked: ${at.who}` : "", beat.says && beat.says !== at?.title ? beat.says : at?.says !== at?.title ? at?.says ?? "" : ""].filter(Boolean).join(". ") : "The case has no steps in this agent"}</small></div></div>
        {ask && s.waiting ? <div className="dock-asked" style={plug ? { marginBottom: plug } : undefined} role="group" aria-label={`Answer for ${at.who ?? "the person asked"}`}>{ANSWERS.map((a) => <button key={a.is} type="button" className="dock-answer" onClick={() => reply(a.is)}>{a.says}</button>)}</div>
          : over ? <div className="dock-both">{over.what && <div className="dock-values"><span className="dock-soft">Did</span><b>{over.what}</b></div>}</div> : small && !takes.length && !gives.length ? <div className="dock-both dock-soft">{note}</div>
          : <div className="dock-both"><Values says="In" all={takes} scene={scene} name={name} press={setValue} can={can} /><Values says="Out" all={gives} scene={scene} name={name} /></div>}
        <div className="dock-note"><small>{note}</small>{s.play.planned && !unmade && <button type="button" className="dock-answer" aria-disabled={playing.busy || undefined} onClick={() => { if (!playing.busy) playing.run(); }}>{playing.busy ? "Running it" : "Run it"}</button>}{unmade && b && <button type="button" className="dock-answer" onClick={() => playing.keep(s.test!)}>Keep it as a test</button>}</div>
      </div>
    </> : <div className="dock-row">
      <Menu label="Play a case" items={cases} className="dock-cases dock-first" align="start" off={!b}><Sign is="play" />{playing.busy ? "One moment" : "Play a case"}<Icon name="down" /></Menu>
      <Switch on={tried} set={(v) => { setTried(v); setNth(-1); }} label="What was tried" says={small ? "Tried" : "What was tried"} />
      {astray.length > 0 && <button type="button" className="dock-text dock-astray" aria-haspopup="dialog" onClick={() => setMending(true)}>{small ? `${astray.length} to mend` : <><span>{mend(astray.length)}</span>{!tried && <small>{astray[0]}</small>}</>}</button>}
      {tried && <div className="dock-never">
        <span className="dock-count">{way ? <><b>{nth + 1} of {never.length}</b> <span>{way.when ? `${name(way.from)}: ${way.when}` : `${name(way.from)}, then ${name(way.to)}`}</span></> : <span>{!taken ? "Nothing is known of its tests yet" : never.length ? `${taken.tries ? `${taken.tries} ${taken.tries === 1 ? "try" : "tries"}. ` : "Nothing was tried yet. "}${never.length === 1 ? "One way" : `${never.length} ways`} no test has gone` : "Every way was tried"}</span>}</span>
        {never.length > 0 && <span className="dock-keys"><Press says="The way before" act={() => step(-1)}><Icon name="left" /></Press><Press says="The next way" act={() => step(1)}><Icon name="right" /></Press></span>}
        {way && b && (makes ? <button type="button" className="dock-answer" onClick={() => { const t = playing.keep(makes); player.load(planned(path, t), { test: t }); }}>Make a test for it</button> : <small>No test can make this happen here</small>)}
      </div>}
    </div>}
    <p className="sr" role="status">{spoken}</p>
    <Sheet open={mending && astray.length > 0} close={() => setMending(false)} title={mend(astray.length)}><div className="path-near"><p>These have no step in the picture to stand at.</p><ul className="path-near-loose">{astray.map((x) => <li key={x}>{x.replace(/^[a-z]/, (c) => c.toUpperCase())}</li>)}</ul></div></Sheet>
    <Change value={value} close={() => setValue(null)} put={say} />{b && <Type open={typing} close={() => setTyping(false)} path={path} b={b} playing={playing} />}
  </div>;
}
