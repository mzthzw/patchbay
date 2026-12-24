// A reading as the page has it: what the server says, what a person decides at once and is saved behind, and what is picked.
import { data, live, notice } from "../data/state.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { firstPlace, orderOf, type Shown } from "./links.ts";
import { server, words } from "./server.ts";
import type { Decide, Found, LearnEvent, Line, Reading, Stands } from "./shapes.ts";

type One = NonNullable<Decide["found"]>[string];
interface Part { part: string; state: "running" | "done" | "failed"; done?: number; of?: number; says?: string }
interface State {
  name: string; at: Reading | null; bad: { says: string; lost: boolean } | null;
  /** The lines of each file that was opened. */ texts: Record<string, Line[] | { bad: string } | undefined>;
  file: string; pick: string; /** One line of the open file: only what came from it is listed. */ line: string; /** Go to a line. `n` tells one going from the next. */ seek: { at: string; n: number; soft: boolean } | null;
  /** As they stand on the page. What comes while somebody is at work waits to be let in. */ order: Shown[];
  /** Which of the three is on show where there is no room for all. */ tab: "files" | "page" | "found"; /** The files, laid over the page where they have no room beside it. */ files: boolean;
  part: Part | null; saving: number; /** What can be taken back. */ made: { back: Decide; says: string }[];
}
const none = (name: string): State => ({ name, at: null, bad: null, texts: {}, file: "", pick: "", line: "", seek: null, order: [], tab: "found", files: false, part: null, saving: 0, made: [] });
export const reading = store<State>(none(""));
/** Set while somebody points at or types in the list, or has gone down it. */
export const busy = { list: false, down: false };
const { get, set } = reading, same = (a: Shown[], b: Shown[]) => a.length === b.length && a.every((x, i) => x.id === b[i]!.id && x.group === b[i]!.group);
/** Everything found stands where it belongs. */
export const settle = () => { const r = get().at; if (r) { const next = orderOf(r.found); if (!same(next, get().order)) set({ order: next }); } };
/** Lets in what came meanwhile, once nobody is at work in the list. */
export const calmly = () => { if (!busy.list && !busy.down && !get().pick && !get().line) settle(); };

let load: AbortController | undefined;
export async function open(name: string, again = false) {
  if (get().name === name && get().at && !again) return refresh(); if (!again || get().name !== name) { set(none(name)); queue = []; first.clear(); } load?.abort(); const mine = load = new AbortController();
  try { const at = await server.reading(name, mine.signal); set({ at, bad: null, order: orderOf(at.found) }); const first = at.sources.find((s) => s.state !== "failed" && at.found.some((f) => f.written.some((p) => p.source === s.id))) ?? at.sources.find((s) => s.state !== "failed"); if (first && !get().file) show(first.id); }
  catch (e) { if (!mine.signal.aborted) set({ bad: { says: words(e), lost: (e as { status?: number }).status === 404 } }); }
}
async function refresh() { const { name } = get(); try { const at = await server.reading(name); if (get().name !== name || get().saving) return; set((s) => ({ at: keepSame(s.at, at) })); calmly(); if (!get().file && at.sources[0]) show(at.sources[0].id); } catch { /* what is there stays; the bar says when the server is gone */ } }

/** Opens a file, at a line if one is given. */
export function show(file: string, at = "", keep = false) {
  const s = get(), other = s.file !== file; set({ file, ...(keep ? {} : { line: "" }), seek: at || other ? { at, n: (s.seek?.n ?? 0) + 1, soft: !other } : s.seek }); const had = s.texts[file];
  if (!had || "bad" in had) void server.source(s.name, file).then((o) => { if (get().name === s.name) set((x) => ({ texts: { ...x.texts, [file]: o.lines } })); }, (e) => { if (get().name === s.name) set((x) => ({ texts: { ...x.texts, [file]: { bad: words(e) } } })); });
}
/** Picks a finding and brings the page to a line it came from. */
export function pick(id: string, go = true) { const { at, file, line } = get(), f = at?.found.find((x) => x.id === id); set({ pick: f ? id : "" }); if (!f || !go) { if (!f) calmly(); return; } const p = firstPlace(f, file, line); if (p) show(p.source, p.at, true); }
/** Picks a line: what came from it is listed, and nothing else. */
export function pickLine(at: string) { const was = get().line, to = was === at ? "" : at; set({ line: to, pick: "" }); if (!to) calmly(); }

// ---- deciding
let queue: Decide[] = [], going = false; const given = new Map<string, One>(), first = new Map<string, Found>();
/** Which choice stands, once one was made. */
export const chosen = (f: Found) => f.decided && f.decided.is !== "left out" && f.ask ? f.ask.choices.findIndex((c) => JSON.stringify(c.gives) === JSON.stringify(f.gives)) : -1;
const now = (f: Found): One => { const k = `${get().name}/${f.id}`; return f.decided ? given.get(k) ?? { is: f.decided.is, ...(f.decided.is === "changed" ? { says: f.says } : {}), ...(chosen(f) >= 0 ? { choice: chosen(f) } : {}) } : null; };
const apply = (f: Found, d: One): Found => { if (!d) { const { decided: _, ...rest } = f, was = first.get(f.id); return was ? { ...rest, says: was.says, gives: was.gives } : rest; } if (!first.has(f.id) && !f.decided) first.set(f.id, f); const c = d.choice === undefined ? undefined : f.ask?.choices[d.choice]; return { ...f, ...(c ? { gives: c.gives, says: c.gives.rule?.says ?? f.says } : {}), ...(d.when && f.gives.rule ? { gives: { ...(c?.gives ?? f.gives), rule: { ...(c?.gives ?? f.gives).rule!, when: d.when } } } : {}), ...(d.says ? { says: d.says } : {}), decided: { by: "person", is: d.is, ...(d.why ? { why: d.why } : {}) } }; };
export function decide(what: Decide, says = "") {
  const { at, name } = get(); if (!at) return; const back: Decide = {};
  if (what.found) back.found = Object.fromEntries(Object.keys(what.found).flatMap((id) => { const f = at.found.find((x) => x.id === id); return f ? [[id, now(f)]] : []; }));
  if (what.sources) back.sources = Object.fromEntries(Object.keys(what.sources).flatMap((id) => { const s = at.sources.find((x) => x.id === id); return s ? [[id, { ...(what.sources![id]!.kind ? { kind: s.kind } : {}), ...("held" in what.sources![id]! ? { held: !!s.held } : {}), ...(what.sources![id]!.speakers ? { speakers: s.speakers } : {}) }]] : []; }));
  if (what.open) back.open = Object.fromEntries(Object.keys(what.open).map((id) => [id, at.open.find((o) => o.id === id)?.answer ?? null])); if (what.title) back.title = at.title;
  set((s) => ({ made: [...s.made.slice(-99), { back, says }] })); put(what, name); if (says) notice(says, { undo });
}
export function undo() { const { made, name } = get(), last = made.at(-1); if (!last) return; set({ made: made.slice(0, -1) }); data.set({ notice: null }); put(last.back, name); }
function put(what: Decide, name: string) {
  for (const [id, d] of Object.entries(what.found ?? {})) given.set(`${name}/${id}`, d);
  set((s) => s.at ? { at: { ...s.at, ...(what.title ? { title: what.title } : {}), found: what.found ? s.at.found.map((f) => f.id in what.found! ? apply(f, what.found![f.id]!) : f) : s.at.found, sources: what.sources ? s.at.sources.map((x) => what.sources![x.id] ? { ...x, ...what.sources![x.id] } as typeof x : x) : s.at.sources, open: what.open ? s.at.open.map((o) => { if (!(o.id in what.open!)) return o; const { answer: _, ...rest } = o, a = what.open![o.id]; return a === null || a === undefined ? rest : { ...rest, answer: a }; }) : s.at.open } } : {});
  queue.push(what); set((s) => ({ saving: s.saving + 1 })); if (!going) void send();
}
async function send() {
  going = true; while (queue.length) {
    const { name } = get(), what = queue.shift()!; let got: Stands | null = null; try { got = await server.decide(name, what); } catch (e) { queue = []; set({ saving: 0, made: [] }); notice(`Not saved. ${words(e)} It is shown as it was last saved.`, { bad: true }); void refresh(); break; }
    if (get().name !== name) { set({ saving: queue.length }); continue; } set((s) => ({ saving: Math.max(0, s.saving - 1), ...(queue.length || !s.at ? {} : { at: keepSame(s.at, { ...s.at, ...got! }) }) }));
  } going = false;
}

// ---- while it is being read: whatever comes in one frame is one change
let came: LearnEvent[] = [], due = 0;
function take() {
  due = 0; const { at, name } = get(), some = came.filter((e) => e.reading === name); came = []; if (!at || !some.length) return; const next: Reading = { ...at, sources: [...at.sources], cases: [...at.cases], found: [...at.found] }; let part = get().part, done = false;
  const into = <T extends { id: string }>(list: T[], x: T, keep?: (was: T) => T) => { const i = list.findIndex((y) => y.id === x.id); if (i < 0) list.push(x); else list[i] = keep ? keep(list[i]!) : x; };
  for (const e of some) { if (e.type === "source") into(next.sources, e.source); else if (e.type === "case") into(next.cases, e.case); else if (e.type === "found") into(next.found, e.found, (was) => was.decided && !e.found.decided ? { ...e.found, says: was.says, decided: was.decided } : e.found); else { const { type: _, reading: __, ...rest } = e; part = rest; if (e.state === "running") next.state = "running"; if (e.state === "failed") next.state = "failed"; if (e.part === "tests" && e.state === "done") { next.state = "done"; done = true; } } }
  set({ at: next, part: done ? null : part }); calmly(); if (!get().file) { const s = next.sources.find((x) => x.state === "read"); if (s) show(s.id); } if (done) void refresh();
}
/** Hears what is found while the page is open. */
export function hear() {
  const off = live((e) => { const x = e as unknown as LearnEvent; if (!("reading" in (x as object))) return; came.push(x); due ||= requestAnimationFrame(take); }); let link = data.get().link;
  const stop = data.on(() => { const l = data.get().link; if (l === link) return; const back = link === "down" && l !== "down"; link = l; if (back && get().name) void refresh(); }); return () => { off(); stop(); cancelAnimationFrame(due); due = 0; came = []; };
}
