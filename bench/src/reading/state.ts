// A reading as the page has it: what the server says, what a person decides at once and is saved behind, and what is picked.
import { data, live, notice } from "../data/state.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { chosen, met, mineStill, places, stands, without, type Met } from "./both.ts";
import { firstPlace, orderOf, type Shown } from "./links.ts";
import { server, words } from "./server.ts";
import type { Refused } from "../data/api.ts";
import type { Decide, Found, LearnEvent, Line, Reading, Stands } from "./shapes.ts";

type One = NonNullable<Decide["found"]>[string];
interface Part { part: string; state: "running" | "done" | "failed"; done?: number; of?: number; says?: string }
/** Asked of a person: the places where what stands is kept are given back. */
export interface Asked { all: Met[]; done: (theirs: ReadonlySet<string>) => void }
interface State {
  name: string; at: Reading | null; bad: { says: string; lost: boolean } | null;
  /** The lines of each file that was opened. */ texts: Record<string, Line[] | { bad: string } | undefined>;
  /** The file whose page stood there when another was picked. It stays until the other can be shown. */ before: string;
  file: string; pick: string; /** One line of the open file: only what came from it is listed. */ line: string; /** Go to a line. `n` tells one going from the next. */ seek: { at: string; n: number; soft: boolean } | null;
  /** As they stand on the page. What comes while somebody is at work waits to be let in. */ order: Shown[];
  /** Which of the three is on show where there is no room for all. */ tab: "files" | "page" | "found"; /** The files, laid over the page where they have no room beside it. */ files: boolean;
  part: Part | null; saving: number; /** What can be taken back. */ made: { back: Decide; what: Decide; says: string }[]; /** Somebody else decided the same thing first. */ both: Asked | null;
}
const none = (name: string): State => ({ name, at: null, bad: null, texts: {}, before: "", file: "", pick: "", line: "", seek: null, order: [], tab: "found", files: false, part: null, saving: 0, made: [], both: null });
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
  if (get().name === name && get().at && !again) return refresh(); if (!again || get().name !== name) { get().both?.done(new Set(get().both!.all.map((m) => m.place))); set(none(name)); queue = []; rev = undefined; first.clear(); } load?.abort(); const mine = load = new AbortController();
  try { const at = await server.reading(name, mine.signal); rev = at.revision; set({ at, bad: null, order: orderOf(at.found) }); const first = at.sources.find((s) => s.state !== "failed" && at.found.some((f) => f.written.some((p) => p.source === s.id))) ?? at.sources.find((s) => s.state !== "failed"); if (first && !get().file) show(first.id); }
  catch (e) { if (!mine.signal.aborted) set({ bad: { says: words(e), lost: (e as { status?: number }).status === 404 } }); }
}
async function refresh() { const { name } = get(), was = puts; try { const at = await server.reading(name); if (get().name !== name || get().saving || was !== puts) return; rev = at.revision; set((s) => ({ at: keepSame(s.at, at) })); calmly(); if (!get().file && at.sources[0]) show(at.sources[0].id); } catch { /* what is there stays; the bar says when the server is gone */ } }

/** Opens a file, at a line if one is given. */
/** Whether there is something to show for a file: its lines, what went wrong, or why it was not read. */
const ready = (s: State, file: string) => !!s.texts[file] || s.at?.sources.find((x) => x.id === file)?.state === "failed";
/** The file the page shows just now. */
export const onPage = (s: State): string => ready(s, s.file) || !s.before || !ready(s, s.before) ? s.file : s.before;
export function show(file: string, at = "", keep = false) {
  const s = get(), other = s.file !== file; set({ ...(other ? { before: onPage(s) } : {}), file, ...(keep ? {} : { line: "" }), seek: at || other ? { at, n: (s.seek?.n ?? 0) + 1, soft: !other } : s.seek }); const had = s.texts[file]; /* What could not be read has no lines to ask for: its page says why. */ if (s.at?.sources.find((x) => x.id === file)?.state === "failed") return;
  if (!had || "bad" in had) void server.source(s.name, file).then((o) => { if (get().name === s.name) set((x) => ({ texts: { ...x.texts, [file]: o.lines } })); }, (e) => { if (get().name === s.name) set((x) => ({ texts: { ...x.texts, [file]: { bad: words(e) } } })); });
}
/** Picks a finding and brings the page to a line it came from. */
export function pick(id: string, go = true) { const { at, file, line } = get(), f = at?.found.find((x) => x.id === id); set({ pick: f ? id : "" }); if (!f || !go) { if (!f) calmly(); return; } const p = firstPlace(f, file, line); if (p) show(p.source, p.at, true); }
/** Picks a line: what came from it is listed, and nothing else. */
export function pickLine(at: string) { const was = get().line, to = was === at ? "" : at; set({ line: to, pick: "" }); if (!to) calmly(); }

// ---- deciding
/** The version what is on show was read at, what is being saved just now, and how many saves were begun. */
let rev: string | undefined, flying: Decide | null = null, puts = 0;
let queue: Decide[] = [], going = false; const given = new Map<string, One>(), first = new Map<string, Found>();
export { chosen };
const now = (f: Found): One => f.decided ? given.get(`${get().name}/${f.id}`) ?? stands(f) : null;
const apply = (f: Found, d: One): Found => { if (!d) { const { decided: _, ...rest } = f, was = first.get(f.id); return was ? { ...rest, says: was.says, gives: was.gives } : rest; } if (!first.has(f.id) && !f.decided) first.set(f.id, f); const c = d.choice === undefined ? undefined : f.ask?.choices[d.choice]; return { ...f, ...(c ? { gives: c.gives, says: c.gives.rule?.says ?? f.says } : {}), ...(d.when && f.gives.rule ? { gives: { ...(c?.gives ?? f.gives), rule: { ...(c?.gives ?? f.gives).rule!, when: d.when } } } : {}), ...(d.says ? { says: d.says } : {}), decided: { by: "person", is: d.is, ...(d.why ? { why: d.why } : {}) } }; };
export function decide(what: Decide, says = "") {
  const { at, name } = get(); if (!at) return; const back: Decide = {};
  if (what.found) back.found = Object.fromEntries(Object.keys(what.found).flatMap((id) => { const f = at.found.find((x) => x.id === id); return f ? [[id, now(f)]] : []; }));
  if (what.sources) back.sources = Object.fromEntries(Object.keys(what.sources).flatMap((id) => { const s = at.sources.find((x) => x.id === id); return s ? [[id, { ...(what.sources![id]!.kind ? { kind: s.kind } : {}), ...("held" in what.sources![id]! ? { held: !!s.held } : {}), ...(what.sources![id]!.speakers ? { speakers: s.speakers } : {}) }]] : []; }));
  if (what.open) back.open = Object.fromEntries(Object.keys(what.open).map((id) => [id, at.open.find((o) => o.id === id)?.answer ?? null])); if (what.title) back.title = at.title;
  if (what.untaken) back.untaken = Object.fromEntries(Object.keys(what.untaken).map((id) => { const was = at.untaken?.find((u) => u.id === id)?.decided; return [id, was ? { is: was.is } : null]; }));
  set((s) => ({ made: [...s.made.slice(-99), { back, what, says }] })); put(what, name); if (says) notice(says, { undo });
}
export function undo() {
  const { made, name, at } = get(), last = made.at(-1); if (!last || !at) return; set({ made: made.slice(0, -1) }); data.set({ notice: null }); const own = mineStill(last.what, at), theirs = new Set(places(last.back).filter((p) => !own.has(p))), back = without(last.back, theirs);
  if (theirs.size) notice("Somebody else has decided this since, so it stays as it is."); if (places(back).length) put(back, name);
}
/** A reading with decisions laid over it. */
const laid = (at: Reading, what: Decide): Reading => ({ ...at, ...(what.title ? { title: what.title } : {}), found: what.found ? at.found.map((f) => f.id in what.found! ? apply(f, what.found![f.id]!) : f) : at.found, sources: what.sources ? at.sources.map((x) => what.sources![x.id] ? { ...x, ...what.sources![x.id] } as typeof x : x) : at.sources, open: what.open ? at.open.map((o) => { if (!(o.id in what.open!)) return o; const { answer: _, ...rest } = o, a = what.open![o.id]; return a === null || a === undefined ? rest : { ...rest, answer: a }; }) : at.open, ...(what.untaken && at.untaken ? { untaken: at.untaken.map((u) => { if (!u.id || !(u.id in what.untaken!)) return u; const { decided: _, ...rest } = u, d = what.untaken![u.id]; return d ? { ...rest, decided: { by: "person" as const, is: d.is } } : rest; }) } : {}) });
function put(what: Decide, name: string) {
  for (const [id, d] of Object.entries(what.found ?? {})) given.set(`${name}/${id}`, d);
  puts++; queue.push(what); set((s) => ({ ...(s.at ? { at: laid(s.at, what) } : {}), saving: s.saving + 1 })); if (!going) void send();
}
/** Saves from the version on show. Where somebody else saved since and touched other things, both are kept; where they decided the same thing, a person picks. Null: this reading was left meanwhile. */
async function settled(name: string, what: Decide): Promise<Stands | null> {
  for (let n = 0; ; n++) {
    try { flying = what; const got = await server.decide(name, what, rev); if (get().name !== name) return null; rev = got.revision ?? rev; return got; }
    catch (e) {
      const { status, clash } = e as Refused; if (get().name !== name) return null; if (status !== 409 || !clash || n > 9) throw e; if (!clash.both.length) { rev = clash.now; continue; }
      const at = await server.reading(name), all = met(what, at, clash.both); if (get().name !== name) return null;
      if (all.length) { const theirs = await new Promise<ReadonlySet<string>>((done) => set({ both: { all, done: (x) => { set({ both: null }); done(x); } } })); if (get().name !== name) return null; for (const p of theirs) if (p.startsWith("found.")) given.delete(`${name}/${p.slice(6)}`); what = without(what, theirs); }
      rev = at.revision ?? clash.now; set({ at: keepSame(get().at, [what, ...queue].reduce(laid, at)) }); if (!places(what).length) return at;
    }
  }
}
async function send() {
  going = true; while (queue.length) {
    const { name } = get(), what = queue.shift()!; let got: Stands | null = null; try { got = await settled(name, what); } catch (e) { if (get().name !== name) continue; queue = []; flying = null; set({ saving: 0, made: [] }); notice(`Not saved. ${words(e)} It is shown as it was last saved.`, { bad: true }); void refresh(); break; }
    flying = null; if (!got || get().name !== name) { set({ saving: queue.length }); continue; } const { found, sources, open, untaken } = got; set((s) => ({ saving: Math.max(0, s.saving - 1), ...(queue.length || !s.at ? {} : { at: keepSame(s.at, { ...s.at, found, sources, open, ...(untaken ? { untaken } : {}) }) }) }));
  } going = false;
}

// ---- while it is being read: whatever comes in one frame is one change
let came: LearnEvent[] = [], due = 0;
function take() {
  due = 0; const { at, name } = get(), some = came.filter((e) => e.reading === name); came = []; if (!at || !some.length) return; const next: Reading = { ...at, sources: [...at.sources], cases: [...at.cases], found: [...at.found] }; let part = get().part, done = false; /* What is being saved here is not written over by what comes. */ const saves = new Set([...(flying ? [flying] : []), ...queue].flatMap(places));
  const into = <T extends { id: string }>(list: T[], x: T, keep?: (was: T) => T) => { const i = list.findIndex((y) => y.id === x.id); if (i < 0) list.push(x); else list[i] = keep ? keep(list[i]!) : x; };
  for (const e of some) { if (e.type === "source") into(next.sources, e.source); else if (e.type === "case") into(next.cases, e.case); else if (e.type === "found") into(next.found, e.found, (was) => saves.has(`found.${e.found.id}`) ? was : was.decided && !e.found.decided ? { ...e.found, says: was.says, decided: was.decided } : e.found); else if (e.type === "learn") { const { type: _, reading: __, ...rest } = e; part = rest; if (e.state === "running") next.state = "running"; if (e.state === "failed") next.state = "failed"; if (e.part === "tests" && e.state === "done") { next.state = "done"; done = true; } } }
  set({ at: next, part: done ? null : part }); calmly(); if (!get().file) { const s = next.sources.find((x) => x.state === "read"); if (s) show(s.id); } if (done) void refresh();
}
/** Hears what is found while the page is open. */
export function hear() {
  const off = live((e) => { const x = e as unknown as LearnEvent; if (x.type === "decided") { /* Our own saves answer for themselves, and bring what others did with them. */ if (x.reading === get().name && !get().saving && x.revision !== rev) void refresh(); return; } if (!("reading" in (x as object))) return; came.push(x); due ||= requestAnimationFrame(take); }); let link = data.get().link;
  const stop = data.on(() => { const l = data.get().link; if (l === link) return; const back = link === "down" && l !== "down"; link = l; if (back && get().name) void refresh(); }); return () => { off(); stop(); cancelAnimationFrame(due); due = 0; came = []; };
}
