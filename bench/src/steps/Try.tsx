// Talking to the agent as people will meet it, with everything it does beside what it says. Its tests are the other tab.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { Blueprint, FrontId } from "../../../src/blueprint/types.ts";
import { startWords } from "../../../src/path/words.ts";
import type { TryFull, TryRow } from "../../../src/server/api.ts";
import { loadSigned, signed } from "../basic/joined.ts";
import { useSaid } from "../basic/known.ts";
import { plainCall } from "../data/calls.ts";
import { tried } from "../data/connect.ts";
import { change, data, nameOf, notice, platform } from "../data/state.ts";
import { answer, begin, forget, halt, loadTries, openTalk, pass, say, testOf, tries, type Now } from "../data/tries.ts";
import { at, useParam } from "../lib/route.ts";
import { calm } from "../lib/shown.ts";
import { coinsBy, type Coins } from "../lib/amounts.ts";
import { blocks, thread, type Block, type Item } from "../lib/thread.ts";
import { ago, cx, took } from "../lib/words.ts";
import { Choices, Failed, Icon, Label, Mark, Menu, Tabs, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { Breaks, BUBBLES, Face, Lines, own } from "./Preview.tsx";
import { HandedOver, Told } from "./TryHanded.tsx";
import { Tests } from "./TryTests.tsx";
import "./try.css";

const json = (v: unknown) => typeof v === "string" ? v : JSON.stringify(v, null, 2), WAY = { practice: "Practice", sandbox: "Sandbox", live: "Live" };
const STATE: Partial<Record<Extract<Item, { kind: "call" }>["state"], string>> = { running: "Going", refused: "Not allowed", failed: "Failed", asking: "Waits" };
const wasSaid = (r: TryRow) => r.kind === "start" ? `Begun by itself: ${r.says}` : r.says;
/** The apps it can look like here. The others are not a window somebody writes in. */
const LOOKS = new Set<string>(["teams", "slack", "google-chat", "webex", "zoom", "discord", "telegram", "whatsapp", "sms", "web", "widget"]);

/** One call: what it is, how it went, and on opening it what was sent and what came back. */
function CallRow({ c }: { c: Extract<Item, { kind: "call" }> }) {
  const [open, setOpen] = useState(false), p = platform(c.platform), name = nameOf(c.platform), how = STATE[c.state];
  return <li className="tr-call"><button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><Mark logo={p?.logo} name={name} size={18} beside /><span className="tr-what"><span className="sr">{name}: </span>{plainCall(c.call)}</span><span className={cx("tr-how", (c.state === "failed" || c.state === "refused") && "tr-bad")}>{how ?? (c.ms ? took(c.ms) : "")}</span><Icon name={open ? "up" : "down"} /></button>
    {open && <div className="tr-in come">{c.says && <p>{c.says}</p>}<h3>Sent</h3><pre tabIndex={0}>{json(c.send ?? {})}</pre>{c.state !== "running" && <><h3>Came back{c.status ? <small>{c.status}</small> : null}</h3><pre tabIndex={0}>{c.got === undefined ? "Nothing" : json(c.got)}</pre></>}</div>}</li>;
}
function Asked({ a, go, busy }: { a: Extract<Item, { kind: "ask" }>; go?: ((yes: boolean, form?: Record<string, unknown>) => void) | undefined; busy: boolean }) {
  const [form, setForm] = useState<Record<string, string>>({}), fields = Object.entries(a.waits?.form ?? {}), lack = fields.some(([k, f]) => f.required && !form[k]?.trim()), one = a.writes.length < 2, real = a.on !== "practice";
  const p = platform(a.platform), given = () => fields.length ? Object.fromEntries(fields.flatMap(([k, f]) => form[k]?.trim() ? [[k, f.type === "number" || f.type === "whole" ? Number(form[k]) : f.type === "yes/no" ? form[k] === "yes" : form[k]!.trim()]] : [])) : undefined;
  return <div className="pv-card tr-ask" role="group" aria-label={a.title}><p className="pv-in">{a.platform && <><Mark logo={p?.logo} name={nameOf(a.platform)} size={16} beside />{nameOf(a.platform)}</>}{real && <b className="tr-live">{WAY[a.on]}</b>}</p><p className="pv-about">{a.title.replace(/\.$/, "")}</p>
    {a.writes.map((w, i) => <div key={i} className={one ? undefined : "tr-each"}>{!one && <p className="tr-one"><Mark logo={platform(w.platform)?.logo} name={nameOf(w.platform)} size={14} beside />{plainCall(w.call)}</p>}{w.letter.facts.length > 0 && <dl>{w.letter.facts.map((f) => <div key={f.name}><dt>{f.name}</dt><dd><Breaks says={f.is} /></dd></div>)}</dl>}{w.letter.words && <blockquote className="pv-words"><Lines says={w.letter.words} /></blockquote>}</div>)}
    {a.waits && go ? <>{fields.map(([k, f]) => <Label key={k} says={f.about || k}>{(at) => f.type === "choice" || f.type === "yes/no" ? <Choices {...at} label={f.about || k} look="line" value={form[k] ?? null} onChange={(v) => setForm({ ...form, [k]: v })} options={(f.type === "yes/no" ? ["yes", "no"] : f.choices ?? []).map((c) => ({ id: c, says: c }))} /> : <input {...at} className="field" type={f.type === "date" ? "date" : "text"} inputMode={f.type === "number" || f.type === "whole" ? "decimal" : undefined} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />}</Label>)}
      <p className="pv-keys"><button type="button" className="pv-yes" disabled={busy || lack} onClick={() => go(true, given())}>Yes</button><button type="button" disabled={busy} onClick={() => go(false)}>No</button></p></>
      : <p className="tr-was">{a.answer === "yes" ? `${a.by ?? a.who} said yes` : a.answer === "no" ? `${a.by ?? a.who} said no` : a.answer === "too late" ? "Nobody answered in time" : `Waits for ${a.who}`}</p>}</div>;
}
/** What was said and done, as the app it is met in would show it, with the calls in between. */
export function Thread({ b, look, set, all, going, answers, head = true, children }: { b: Blueprint; look: string; set: Record<string, unknown>; all: Block[]; going?: boolean; answers?: (a: Extract<Item, { kind: "ask" }>, yes: boolean, form?: Record<string, unknown>) => void; head?: boolean; children?: ReactNode }) {
  const bubble = BUBBLES.has(look), faces = look !== "sms" && look !== "whatsapp" && look !== "telegram";
  const line = (id: string, me: boolean, body: ReactNode, name?: string) => <li key={id} data-item={id} className={cx("pv-line", me && "pv-me")}>{(!bubble || !me) && faces && <Face of={me ? name ?? "You" : b.title} me={me} />}<div className="pv-said">{(!bubble || (!me && (look === "teams" || look === "google-chat"))) && <p className="pv-name"><b>{me ? name ?? "You" : b.title}</b></p>}<div className="pv-body">{body}</div></div></li>;
  return <div className={cx("pv", `pv-${look}`, "tr-talk")} data-corners={typeof set.corners === "string" ? set.corners : undefined} style={own(set)}>{head && <p className="pv-head"><Face of={b.title} /><b>{b.title}</b></p>}
    {(all.length > 0 || going) && <ol className="pv-chat" aria-label="What was said and done">{all.map((x) => "calls" in x ? <li key={x.calls[0]!.id} className="tr-between"><ul aria-label="Calls">{x.calls.map((c) => <CallRow key={c.id} c={c} />)}</ul></li>
      : x.kind === "said" ? line(x.id, x.me, <Lines says={x.text} />, x.name) : x.kind === "ask" ? line(x.id, false, <Asked a={x} busy={!!going} go={answers && ((yes, form) => answers(x, yes, form))} />) : <li key={x.id} className={cx("tr-note", x.bad && "tr-bad")}>{x.text}</li>)}
      {going && !all.some((x) => "live" in x && x.live) && <li className="tr-note tr-going" aria-hidden><i /><i /><i /></li>}</ol>}
    {children}</div>;
}
/** The front end it is tried in, and what is set for it. */
export const looks = (b: Blueprint): { look: string; set: Record<string, unknown> } => { const f = b.fronts.find((x) => LOOKS.has(x.id)); return { look: f?.id ?? ("web" satisfies FrontId), set: f?.options ?? {} }; };

export default function Try({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const said = useSaid(), b = said?.b, name = data.use((s) => s.name), tests = b?.tests.length ?? 0, [tab, setTab] = useParam("tab"), s = tries.use((x) => x), had = s.name === name, coins = useMemo(() => said ? coinsBy(said.b, said.k) : undefined, [said]);
  useEffect(() => { if (name) { void loadTries(name); void loadSigned(name); } }, [name]);
  const h1 = <h1>Does it do the job?</h1>; if (!b || !coins) return <>{h1}<Waiting n={4} tall={58} /></>;
  const on = tab === "tests" ? "tests" : "talk";
  return <>{h1}<Tabs<"talk" | "tests"> label="Ways to try it" value={on} onChange={(t) => setTab(t === "talk" ? undefined : t, "replace")} tabs={[{ id: "talk", says: "Talk to it" }, { id: "tests", says: "Tests", ...(tests ? { n: tests } : {}) }]}>
    {had && s.bad && !s.rows ? <Failed says={s.bad} again={() => void loadTries(name)} /> : !had || !s.rows ? <Waiting n={4} tall={58} /> : on === "tests" ? <Tests b={b} name={name} coins={coins} /> : <Talk b={b} name={name} coins={coins} rows={s.rows} full={s.full} now={s.now} fault={s.fault} scroller={scroller} words={(x) => startWords(x, { platforms: Object.fromEntries(b.platforms.map((p) => [p.alias ?? p.id, nameOf(p.id)])) })} />}</Tabs></>;
}

function Talk({ b, name, coins, rows, full, now, fault, scroller, words }: { b: Blueprint; name: string; coins: Coins; rows: TryRow[]; full: Record<string, TryFull>; now: Now | null; fault: { conversation: string; says: string } | null; scroller: RefObject<HTMLDivElement | null>; words: (s: Blueprint["starts"][number]) => { title: string; says?: string } }) {
  const [talk, setTalk] = useParam("talk"), [text, setText] = useState(""), box = useRef<HTMLTextAreaElement>(null), { look, set } = looks(b);
  // One that has only just begun has no address yet.
  const mine = now && (now.conversation === talk || !talk) ? now : null, own_ = useMemo(() => talk ? rows.filter((r) => r.conversation === talk).toReversed() : [], [rows, talk]);
  useEffect(() => { if (talk) void openTalk(name, talk); }, [name, talk, rows]);
  const kept = own_.map((r) => full[r.id]).filter((f): f is TryFull => !!f), waits = kept.at(-1)?.waiting ?? [], handed = kept.at(-1)?.handed ?? [], told = kept.at(-1)?.told ?? [];
  const all = useMemo(() => {
    const seen = new Map<string, Parameters<typeof thread>[0][number]>(); for (const f of kept) for (const r of f.runs) seen.set(r.id, r); for (const r of mine?.runs ?? []) seen.set(r.id, r);
    const items = thread([...seen.values()], mine ? [] : waits, { coins, ...(mine?.saying ? { saying: mine.saying } : {}) });
    // Until the engine has written it down, what was said stands at the end.
    if (mine?.says && !mine.runs.some((r) => r.steps.some((x) => x.kind === "person"))) items.push({ kind: "said", id: "mine", me: true, text: mine.says });
    for (const p of mine?.parts ?? []) if (p.part.kind === "problem") items.push({ kind: "note", id: p.id, text: p.part.says, bad: true }); else if (p.part.kind === "signin") items.push({ kind: "note", id: p.id, text: p.part.about }); else if (p.part.kind === "file") items.push({ kind: "note", id: p.id, text: `Made ${p.part.name}` });
    return blocks(items);
  }, [kept.length, kept.at(-1), mine, waits, coins]);
  const loading = !!talk && !mine && own_.length > 0 && !kept.length, empty = !talk && !mine;
  // The end stays in view while it goes on, unless somebody has gone up to read.
  const low = useRef(true); useEffect(() => { const el = scroller.current; if (!el) return; const look_ = () => { low.current = el.scrollHeight - el.scrollTop - el.clientHeight < 140; }; el.addEventListener("scroll", look_, { passive: true }); return () => el.removeEventListener("scroll", look_); }, []);
  useLayoutEffect(() => { const el = scroller.current; if (el && low.current && !empty) el.scrollTo({ top: el.scrollHeight, behavior: calm() ? "auto" : "smooth" }); }, [all, empty]);
  const to = (c: string | undefined) => { if (c && c !== talk) setTalk(c, "replace"); };
  const send = async (t = text) => { const it = t.trim(); if (!it || now) return; setText(""); low.current = true; to(await say(name, talk, it)); if (tries.get().fault) setText((was) => was || it); };
  const keys = (e: KeyboardEvent) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } };
  useLayoutEffect(() => { const el = box.current; if (!el) return; el.style.height = "auto"; el.style.height = `${Math.min(160, el.scrollHeight + 2)}px`; }, [text]);
  const keep = async () => { const r = own_.at(-1); if (!r) return; try { const has = new Set(b.tests.map((t) => t.name)), first = own_[0]!.says.slice(0, 60); let as = first; for (let i = 2; has.has(as); i++) as = `${first}, ${i}`; const t = await testOf(name, r.id, as); change({ tests: { [t.name]: t } }, `Kept as the test “${t.name}”.`); } catch (x) { notice(`Not kept. ${x instanceof Error ? x.message : String(x)}`, { bad: true }); } };
  const drop = async () => { const c = talk; setTalk(undefined, "replace"); try { await forget(name, c); notice("Deleted."); } catch (x) { notice(`Not deleted. ${x instanceof Error ? x.message : String(x)}`, { bad: true }); } };
  const firsts = [...new Set(b.tests.flatMap((t) => { const s = t.say?.[0], x = typeof s === "string" ? s : s?.say; return x ? [x] : []; }))].slice(0, 4), alone = b.starts.map((s, i) => ({ s, i })).filter(({ s }) => s.on !== "message");
  const earlier = useMemo(() => { const by = new Map<string, TryRow[]>(); for (const r of rows) if (r.kind !== "test") by.set(r.conversation, [...by.get(r.conversation) ?? [], r]); return [...by].slice(0, 20); }, [rows]);
  return <div className="tr"><Where b={b} name={name} began={() => setTalk(undefined, "replace")} />
    {loading ? <Waiting n={4} tall={58} /> : <Thread b={b} look={look} set={set} all={all} going={!!mine} answers={(a, yes, form) => { low.current = true; void answer(name, { id: a.waits!.id, conversation: a.waits!.conversation ?? talk }, yes, form ? { form } : {}).then(to); }}>
      {empty && (firsts.length > 0 || alone.length > 0) && <ul className="tr-firsts">{firsts.map((f) => <li key={f}><button type="button" className="tr-first" onClick={() => void send(f)}>{f}</button></li>)}{alone.map(({ s, i }) => <li key={i}><button type="button" className="tr-first" onClick={() => void begin(name, i).then(to)}><Icon name="clock" />{words(s).title}</button></li>)}</ul>}
      {fault && fault.conversation === talk && <div role="alert" className="tr-fault"><p>{fault.says}</p></div>}
      <form className="tr-write" onSubmit={(e) => { e.preventDefault(); void send(); }}><label className="sr" htmlFor="tr-text">Message</label><textarea ref={box} id="tr-text" rows={1} value={text} placeholder="Write a message" onChange={(e) => setText(e.target.value)} onKeyDown={keys} />{mine ? <button type="button" className="quiet" aria-label="Stop" onClick={() => void halt(name)}><Icon name="stop" /></button> : <button type="submit" className="quiet" aria-label="Send" disabled={!text.trim() || !!now}><Icon name="send" /></button>}</form>
    </Thread>}
    {told.length > 0 && <ul className="tr-told" aria-label="Who was told">{told.map((t) => <Told key={t.id} t={t} />)}</ul>}{handed.map((h) => <HandedOver key={h.id} h={h} name={name} conversation={talk} busy={!!now} to={to} />)}
    <div className="tr-under">{!empty && <><button type="button" className="text" disabled={!!mine} onClick={() => { setTalk(undefined, "replace"); box.current?.focus(); }}>New conversation</button>{own_.length > 0 && <Menu label="More about this conversation" items={[{ says: "Keep as a test", act: () => void keep() }, { says: "Let a day pass", act: () => void pass(name, talk, "1 day").then(to), off: !!now }, { says: "Let a week pass", act: () => void pass(name, talk, "7 days").then(to), off: !!now }, "line", { says: "Delete", act: () => void drop() }]}><Icon name="more" /></Menu>}</>}</div>
    {empty && earlier.length > 0 && <section className="sec"><h2>Earlier</h2><ul className="rows">{earlier.map(([c, all]) => <li key={c}><button type="button" className="row" onClick={() => setTalk(c)}><span className="row-words"><b>{wasSaid(all.at(-1)!)}</b><span>{all[0]!.state === "waiting" ? "Waits for a yes" : all[0]!.state === "failed" ? "Failed" : all[0]!.state === "stopped" ? "Stopped" : all.reduce((n, r) => n + r.writes, 0) ? "Changed something" : "Changed nothing"}{all[0]!.on !== "practice" && `, ${WAY[all[0]!.on].toLowerCase()}`}</span></span><span className="row-end">{ago(all[0]!.at)}</span></button></li>)}</ul></section>}
  </div>;
}

/** What each platform is tried on. The choice is there once somebody is signed in to an account of it. */
function Where({ b, name, began }: { b: Blueprint; name: string; began: () => void }) {
  const got = signed.use((s) => s.name === name ? s.all : null), list = b.platforms.map((p) => ({ p, key: p.alias ?? p.id, t: tried(p, got) })), real = list.filter((x) => x.t.c?.state === "connected" && x.t.c.to && x.t.c.whose === x.p.as);
  if (!real.length) return <p className="tr-where">On practice records. <Link className="text" to={at(name, "connect")}>Connect an account</Link></p>;
  return <ul className="tr-ways">{real.map(({ p, key, t }) => { const to = t.c!.to as "sandbox" | "live"; return <li key={key}><Mark logo={platform(p.id)?.logo} name={nameOf(p.id)} size={20} beside /><span>{nameOf(p.id)}</span><Choices label={`${nameOf(p.id)} is tried on`} look="line" value={t.on === "practice" ? "practice" : to} onChange={(v) => { change({ platforms: { [key]: { on: v === "practice" ? null : v } } }, v === "practice" ? `${nameOf(p.id)} is on practice.` : `${nameOf(p.id)} is on ${v === "live" ? "the live account" : "the sandbox"}.`); began(); }} options={[{ id: "practice", says: "Practice" }, { id: to, says: WAY[to] }]} /></li>; })}</ul>;
}
