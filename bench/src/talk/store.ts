// The conversation, as this page knows it. The server has the list; the page has what it has heard of it, what is being typed,
// and what it has sent and not heard back about.
import type { About, Entry, EntryOf, Kind, Live, State as Who } from "../../../src/talk/types.ts";
import { secretsIn } from "../../../src/talk/secrets.ts";
import { turner, type Turn } from "../../../src/talk/view.ts";
import { chat, setSide } from "../app/side.ts";
import { data, platform } from "../data/state.ts";
import { expected, point } from "../lib/filled.ts";
import { at as stepAt, go, parse, STEPS, where } from "../lib/route.ts";
import { called } from "./who.ts";
import { store } from "../lib/store.ts";
import { follow } from "../lib/stream.ts";
import type { Step } from "../app/screens.ts";
import { same } from "./asked.ts";
import { marker, stepOf, type Filled } from "./marks.ts";
import { ours, plain } from "./markdown.ts";
import { reads } from "./reads.ts";

export interface Sent { id: string; text: string; about: About[]; at: number; bad?: string }
interface State {
  turns: Turn[]; /** The first entry held here. Those before it are fetched when somebody goes up to them. */ first: number; ready: boolean; bad: string; link: "joining" | "up" | "down" | "shut";
  who: Who | null; live: { set: string; text: string; says: string; since: number } | null; sent: Sent[];
  /** What is being typed, and what it is about. Kept when the column closes. */ text: string; tags: About[];
  secret: { what: string; open: string; name: string } | null;
  /** For a screen reader, once for each answer. */ aloud: string;
  /** What had come of an answer that was stopped, by message. */ cut: Record<string, string>;
  /** Fields of the agent on show that the chat filled in. */ filled: Record<string, Filled>; busy: string;
}
export const talk = store<State>({ turns: [], first: 1, ready: false, bad: "", link: "joining", who: null, live: null, sent: [], text: "", tags: [], secret: null, aloud: "", cut: {}, filled: {}, busy: "" });

class Refused extends Error { status: number; constructor(says: string, status = 0) { super(says); this.status = status; } }
async function ask<T>(path: string, body?: unknown): Promise<T> {
  let r: Response; try { r = await fetch(`/api/talk${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); } catch { throw new Refused("The server on this machine is not answering."); }
  const got = await r.json().catch(() => undefined) as (T & { error?: string }) | undefined; if (!r.ok || !got) throw new Refused(got?.error ? got.error[0]!.toUpperCase() + got.error.slice(1).replace(/([^.!?])$/, "$1.") : "The server on this machine is not answering.", r.status); return got;
}
const words = (e: unknown) => e instanceof Error ? e.message : String(e);

// ---- the list
let made = turner(), all: Entry[] = [], last = 0, marks = marker(""), tries = 0;
const fresh = new Map<string, number>();
/** Whether something came just now, and so is to be seen coming. What came while the column was closed is there when it opens. */
export const isFresh = (id: string) => performance.now() - (fresh.get(id) ?? -1e9) < 1500;
const filledNow = () => Object.fromEntries(marks.on);
function mark(agent: string) { marks = marker(agent); for (const e of all) marks.add(e); talk.set({ filled: filledNow() }); show([...marks.on.values()].map((f) => f.id)); }
/** Whoever answers now, inside a sentence. */
export const nameNow = () => { const w = talk.get().who; if (!w || w.carrier === "none") return "the guide"; const n = called(w.carrier, w.name, w.sessions.length); return n === w.name ? n.replace(/ in the terminal$/, "") : n[0]!.toLowerCase() + n.slice(1); };
function show(ids: string[], back = false) { ids.forEach((id, i) => { const f = marks.on.get(id); expected(id, f && !back ? { who: f.by === "guide" ? "the guide" : "the chat", ...(f.why ? { why: f.why } : {}), seen: () => look(id) } : undefined, i); }); }

function take(list: Entry[], live: boolean): void {
  const news = list.filter((e) => e.n > last); if (!news.length) return; let moved = false; const before = talk.get();
  let { sent, live: now, aloud, cut } = before;
  for (const e of news) {
    last = e.n; all.push(e); if (live && (e.type === "changed" || e.type === "said" && e.by === "agent")) fresh.set(e.id, performance.now()); const gone = e.type === "seen" ? e.parts : e.type === "undone" ? [...marks.on.values()].filter((f) => f.set === e.set).map((f) => f.id) : [];
    made.add(e); if (marks.add(e)) { moved = true; if (live && e.type === "changed") show(e.rows.map((r) => r.at)); else if (live && e.type === "undone") show(gone.reverse(), true); else if (live && e.type === "seen") show(gone.filter((id) => !document.getElementById(id)?.closest("[data-by]")), true); }
    if (e.type === "said" && e.by === "person") sent = sent.filter((s) => s.id !== e.id);
    if (e.type === "said" && e.by === "agent" && now && now.set === e.set) now = { ...now, text: "" }; if (e.type === "looked" && now && now.set === e.set) now = { ...now, says: "" }; if (e.type === "ended" && now && now.set === e.set) { if (now.text) cut = { ...cut, [e.set]: now.text }; now = null; }
    if (!live) continue;
    if (e.type === "ended") aloud = closing(e); else if (e.type === "went") bring(e); else if (e.type === "changed") toFirst(e);
  }
  talk.set({ turns: [...made.turns], sent, live: now, aloud, cut, ...(moved ? { filled: filledNow() } : {}) });
}
function closing(e: EntryOf<"ended">): string { const t = made.turns.find((x) => x.id === e.set), said = t?.done.filter((d) => d.type === "said").map((d) => plain(d.text)).join(" ") ?? "", n = t?.done.reduce((k, d) => k + (d.type === "changed" ? d.rows.length : 0), 0) ?? 0; return [said, n ? `${n === 1 ? "One thing" : `${n} things`} changed.` : "", e.how === "stopped" ? "Stopped." : e.how !== "done" ? e.says ?? "It could not be answered." : ""].filter(Boolean).join(" "); }

/** Somebody typing on the page is not taken away from it. */
let typed = 0; const busy = () => document.visibilityState !== "visible" || performance.now() - typed < 2500;
const named = (id: string) => document.getElementById(id) ?? document.querySelector<HTMLElement>(`[data-part="${CSS.escape(id)}"]`);
function toFirst(e: EntryOf<"changed">) { if (e.agent !== data.get().name || busy()) return; const r = e.rows.find((x) => named(x.at) ?? named(x.part)); if (r) void point(named(r.at)?.id || r.part); }
function bring(e: EntryOf<"went">) { if (busy() || !ours(e.to)) return; if (parse(e.to.split(/[?#]/)[0]!).view === "lost") return; go(e.to); if (e.part) void point(e.part); }

async function load() {
  try { const got = await ask<{ entries: Entry[]; state: Who }>(""); if (!all.length && got.entries.length) last = got.entries[0]!.n - 1; const first = all.length ? talk.get().first : got.entries[0]?.n ?? 1; if (all.length && (got.entries[0]?.n ?? 0) > last + 1) { made = turner(); all = []; last = got.entries[0]!.n - 1; } take(got.entries, false); talk.set({ who: got.state, first, ready: true, bad: "" }); listen(); }
  catch (e) {
    const { status } = e as Refused; if (status === 401 || status === 403) { talk.set({ bad: words(e), ready: true, link: "shut" }); if (status === 401) keyed(); return; }
    talk.set({ bad: words(e), ready: true, link: "down" }); setTimeout(() => void load(), Math.min(8000, 600 * 2 ** tries++));
  }
}
/** Refused for want of the key, it is not asked again until the page has one. */
function keyed() { let was = data.get().link; const off = data.on(() => { const now = data.get().link; if (now === was) return; was = now; if (now === "up") { off(); void load(); } }); }
let listens = false, heard = 0;
function listen() {
  if (listens) return; listens = true; heard = last;
  follow({
    name: "patchbay-talk", url: (after) => `/api/talk/events?after=${after}`, numbered: ["entry"], loose: ["live"], after: () => heard,
    hear: (kind, text) => { if (kind === "live") { hear(JSON.parse(text) as Live); return; } const e = JSON.parse(text) as Entry; if (e.n <= heard) return; heard = e.n; waiting.push(e); due ||= setTimeout(flush, 16); },
    link: (up, refused) => talk.set(up ? { link: "up", bad: "" } : { link: refused ? "shut" : "down" }),
    now: () => { if (waiting.length) flush(); const { who, live } = talk.get(); return { who, live }; }, be: (now) => { if (waiting.length) flush(); talk.set(now as Pick<State, "who" | "live">); },
  });
}
let waiting: Entry[] = [], due: ReturnType<typeof setTimeout> | undefined;
function flush() { due = undefined; const some = waiting; waiting = []; take(some, true); }
function hear(l: Live) {
  if (l.type === "state") { const was = talk.get().live; talk.set({ who: l.state, live: l.state.working ? was?.set === l.state.working ? was : { set: l.state.working, text: "", says: "", since: Date.now() } : null }); return; }
  if (waiting.length) flush();
  talk.set((s) => { const now = s.live?.set === l.set ? s.live : { set: l.set, text: "", says: "", since: Date.now() }; return { live: l.type === "text" ? { ...now, text: now.text + l.text, says: "" } : { ...now, says: l.says } }; });
}
/** Those before the first one held. */
export async function earlier(): Promise<void> {
  const { first, busy } = talk.get(); if (first <= 1 || busy) return; talk.set({ busy: "earlier" });
  try { const from = Math.max(1, first - 600), got = await ask<{ entries: Entry[] }>(`?from=${from}`), old = got.entries.filter((e) => e.n < first); all = [...old, ...all]; made = turner(); for (const e of all) made.add(e); talk.set({ turns: [...made.turns], first: from, busy: "" }); } catch { talk.set({ busy: "" }); }
}

// ---- what a person does
/** The page they are on, and what is on it. The server keeps it for whoever asks. */
export function pageNow() { const r = where.get().route, on = document.activeElement?.closest<HTMLElement>("[data-page] [id], [data-page] [data-part]"); return { at: location.pathname + location.search, title: r.screen?.name ?? "", ...(r.agent ? { agent: r.agent } : {}), ...(on && (on.dataset.part || /^[a-z]+\./.test(on.id)) ? { part: on.dataset.part || on.id } : {}), reads: reads() }; }
const newId = () => `m_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
/** Where a secret belongs: the page for signing in that is built. */
function home(given?: string): string { const agent = where.get().route.agent, all = [agent && `/a/${encodeURIComponent(agent)}/connect`, given, "/connections"].filter((x): x is string => !!x); return all.find((p) => parse(p).view !== "lost") ?? "/connections"; }
function held(what: string, open: string, id?: string) { talk.set({ secret: { what, open, name: id ? platform(id)?.name ?? "" : "" } }); go(open); }

export async function send(text: string, about: About[] = []): Promise<void> {
  const bad = [text, ...about.flatMap((a) => [a.says, a.words ?? ""])].flatMap(secretsIn)[0];
  if (bad) { held(bad.what, home(bad.platform && `/connections/${bad.platform}`), bad.platform); return; }
  const m: Sent = { id: newId(), text, about, at: Date.now() }; talk.set((s) => ({ sent: [...s.sent, m], secret: null })); await post(m);
}
async function post(m: Sent) { try { const got = await ask<{ id: string } | { secret: string; open: string }>("/say", { id: m.id, text: m.text, about: m.about, page: pageNow() }); if ("secret" in got) { talk.set((s) => ({ sent: s.sent.filter((x) => x.id !== m.id) })); held(got.secret, home(got.open)); } } catch (e) { talk.set((s) => ({ sent: s.sent.map((x) => x.id === m.id ? { ...x, bad: words(e) } : x) })); } }
export const again = (id: string) => { const m = talk.get().sent.find((x) => x.id === id); if (!m) return; const { bad: _bad, ...rest } = m; talk.set((s) => ({ sent: s.sent.map((x) => x.id === id ? rest : x) })); void post(rest); };
/** Takes a message that was not sent back into the field. */
export const reword = (id: string) => { const m = talk.get().sent.find((x) => x.id === id); if (m) talk.set((s) => ({ sent: s.sent.filter((x) => x.id !== id), text: s.text ? `${m.text}\n${s.text}` : m.text, tags: [...m.about, ...s.tags] })); };
/** Sends what is in the field. */
export function sendTyped(): boolean { const { text, tags } = talk.get(); if (!text.trim() && !tags.length) return false; talk.set({ text: "", tags: [] }); void send(text.trim(), tags); return true; }

const tried = (p: Promise<unknown>) => p.then(() => "", words);
export const stop = (set?: string) => tried(ask("/stop", set ? { set } : {}));
/** Everything done for one message, back as it was. Gives why not, where it could not be. */
export const undo = (set: string) => tried(ask("/undo", { set }));
export const pass = (set: string, to: Kind) => tried(ask("/pass", { set, to }));
export const choose = (carrier: Kind) => tried(ask("/settings", { carrier }));
let looked = new Set<string>(), telling: ReturnType<typeof setTimeout> | undefined;
/** A person has looked at a field that was filled in. */
export function look(id: string) { if (!marks.on.has(id)) return; looked.add(id); clearTimeout(telling); telling = setTimeout(() => { const parts = [...looked]; looked = new Set(); void tried(ask("/seen", { agent: data.get().name, parts })); }, 400); }

export const tag = (a: About) => talk.set((s) => s.tags.some((t) => same(t, a)) ? {} : { tags: [...s.tags, a].slice(-12) });
export const untag = (i: number) => talk.set((s) => ({ tags: s.tags.filter((_, k) => k !== i) }));
export type Why = "ask" | "fill" | "mend" | "why";
/** From a part of the page to the chat. To ask, the part stands in the field and the person says the rest. The others are whole as they are, so they are sent. */
export function about(o: { part?: string; says: string; kind?: Why }) {
  const kind = o.kind ?? "ask", agent = where.get().route.agent, a: About = { kind: kind === "mend" ? "fault" : kind === "why" ? "run" : "part", says: o.says, ...(agent ? { agent } : {}), ...(o.part ? { at: o.part } : {}) };
  setSide(true); if (kind === "ask") tag(a); else void send(kind === "fill" ? "Fill this in" : kind === "mend" ? "Mend this" : "Why?", [a]);
}
/** The address of a part of an agent, where its page is built. */
export function pageOf(agent: string, part: string): string | undefined { const step = stepOf(part); return step && STEPS.some((s) => s.id === step) ? `${stepAt(agent, step as Step)}#${encodeURIComponent(part)}` : undefined; }

// ---- how wide the column is, where a person has set it
export const LEAST = 300, MOST = 720, room = () => Math.max(LEAST, Math.min(MOST, innerWidth * .6));
const kept = () => { try { return Number(localStorage.getItem("patchbay.column")) || 0; } catch { return 0; } };
/** 0 is as it comes. */
export function width(n: number): number { const w = n ? Math.round(Math.max(LEAST, Math.min(room(), n))) : 0; if (w) document.documentElement.style.setProperty("--column", `${w}px`); else document.documentElement.style.removeProperty("--column"); return w; }

let on = false;
/** Joins the conversation, whether or not the column is open: a field filled in from the terminal is seen on the page. */
export function begin() {
  if (on || typeof window === "undefined") return; on = true; chat.load = () => import("./Chat.tsx"); width(kept()); void load();
  addEventListener("input", (e) => { if (!(e.target as HTMLElement).closest?.(".side")) typed = performance.now(); }, true);
  addEventListener("resize", () => width(kept()));
  let name = "", path = "", telling: ReturnType<typeof setTimeout> | undefined; const follow = () => { const s = data.get(); if (s.name !== name) mark(name = s.name); }; data.on(follow); follow();
  const page = () => { const now = location.pathname + location.search; if (now === path) return; path = now; clearTimeout(telling); telling = setTimeout(() => void tried(ask("/page", pageNow())), 700); }; where.on(page); page();
}
