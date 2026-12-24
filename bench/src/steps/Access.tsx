// One platform, down to the call: a row for each kind of record, a column for each effect, and the calls inside a row.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import type { Access as Settings, Allow, Blueprint, PlatformUse } from "../../../src/blueprint/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import { api, type AccessRecord, type AccessTree, type OneCall } from "../data/api.ts";
import { useCalls } from "../data/calls.ts";
import { change, data, platform, undo } from "../data/state.ts";
import { useSmall } from "../data/ui.ts";
import { after, alike, guess, guessCall, isOf, patchTo, put, setOn, whole, type Cell, type Count, type Done, type Is, type Own } from "../lib/access.ts";
import { keepSame } from "../lib/patch.ts";
import { at, useParam } from "../lib/route.ts";
import { store } from "../lib/store.ts";
import { useWindow } from "../lib/window.ts";
import { cx, EFFECTS, many } from "../lib/words.ts";
import { Check, Choices, Failed, Icon, Mark, Menu, Search, Sheet, Switch, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";

const HEAD = Object.fromEntries(EFFECTS.map((e) => [e.id, e.head])) as Record<Effect, string>, NONE: never[] = [];
export const SAYS: Record<Allow, string> = { yes: "goes ahead", ask: "asks first", no: "off" };
export const THREE: { id: Allow; says: string }[] = [{ id: "yes", says: "Allowed" }, { id: "ask", says: "Ask first" }, { id: "no", says: "Off" }];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// What was read is kept, so coming back to a platform shows it at once.
const trees = new Map<string, AccessTree>(), kept = new Map<string, Record<string, OneCall[]>>(), opened = new Map<string, Set<string>>();

/** A platform's settings in this agent, and everything needed to change them. */
export function useAccess(id: string) {
  const name = data.use((s) => s.name), agent = data.use((s) => s.agent), still = data.use((s) => s.saving === 0), key = `${name}/${id}`, b = agent?.blueprint, use = b?.platforms.find((p) => (p.alias ?? p.id) === id), access = use?.access;
  const [, draw] = useState(0), [bad, setBad] = useState(""), [done, setDone] = useState<Done[]>(NONE), [tries, again] = useState(0), tree = trees.get(key);
  useEffect(() => { if (!still || !use) return; const c = new AbortController(); api.access(name, id, c.signal).then((t) => { trees.set(key, keepSame(trees.get(key), t)); setDone(NONE); setBad(""); draw((n) => n + 1); }, (e: Error) => { if (!c.signal.aborted) setBad(e.message); }); return () => c.abort(); }, [key, agent?.revision, still, !!use, tries]);
  const keys = useMemo(() => Object.keys(access?.calls ?? {}), [access?.calls]), callOf = useCalls(b, keys), own: Own[] = keys.flatMap((k) => { const c = callOf(k); return c ? [{ key: k, record: c.record, effect: c.effect }] : []; });
  const now = useRef({ own, tree, id }); now.current = { own, tree, id };
  const act = useMemo(() => {
    const settings = () => data.get().agent?.blueprint.platforms.find((p) => (p.alias ?? p.id) === now.current.id)?.access;
    const save = (next: Settings, says: string, tell = false) => { const was = settings(); if (JSON.stringify(was ?? {}) === JSON.stringify(next)) return; change(patchTo(now.current.id, was, next), tell ? says : undefined, says); };
    return { save, settings, set(cells: Cell[], to: Allow | null, says: string, all = false) { if (!cells.length) return; const effects = (r: string) => (Object.keys(now.current.tree?.records.find((x) => alike(x.record, r))?.effects ?? {}) as Effect[]); setDone((d) => [...d, { cells, to }]); save(put(settings(), cells, to, now.current.own, effects, all), says, all); } };
  }, []);
  return { name, key, b, use, access, tree, bad, again: () => again((n) => n + 1), done, own, still, ...act };
}
type Held = ReturnType<typeof useAccess>;

interface Row { k: "all" | "rec" | "call" | "wait" | "says"; id: string; h: number; rec?: AccessRecord; call?: OneCall; says?: string }
interface Shown { is: Is; own: boolean; n?: Count | undefined; in?: boolean }
/** What the cell in hand is, told in the foot. */
const inHand = store({ says: "" });

export function Access({ id, scroller }: { id: string; scroller: RefObject<HTMLDivElement | null> }) {
  const h = useAccess(id), { b, use, tree } = h, name = tree?.name ?? platform(use?.id ?? id)?.name ?? id, small = useSmall(), [record] = useParam("record");
  if (b && !use) return <><h1>{name} is not one of its platforms</h1><p className="lead"><Link className="text" to={at(h.name, "platforms", { q: name })}>Add {name}</Link></p></>;
  if (small && record && tree && b) return <RecordPage h={h} record={record} name={name} />;
  return <><h1 className="acc-h1"><Mark logo={platform(use?.id ?? id)?.logo} name={name} size={30} beside />What may it do in {name}?</h1>
    {h.bad && !tree ? <Failed says={h.bad} again={h.again} /> : !tree || !b || !use ? <Waiting n={9} tall={38} /> : <><Whole h={h} name={name} b={b} use={use} tree={tree} /><Grid h={h} name={name} tree={tree} scroller={scroller} small={small} /><Foot tree={tree} name={name} small={small} /></>}
  </>;
}

/** The platform as one: how far it goes, and whether it may make calls by itself. */
function Whole({ h, name, b, use, tree }: { h: Held; name: string; b: Blueprint; use: PlatformUse; tree: AccessTree }) {
  const here = use.alias ?? use.id, is = h.access?.all ?? "write", over = tree.records.reduce((n, r) => { for (const [e, c] of Object.entries(r.effects)) if (is === "none" || e !== "read") n += c.yes + c.ask; return n; }, 0), reach = b.reach?.find((r) => r.platform === here || r.platform === use.id), uses = tree.records.reduce((n, r) => n + r.used, 0);
  const note = is === "write" ? "" : over ? `${cap(many(over, "call"))} below ${over === 1 ? "is" : "are"} turned on as well.` : is === "read" ? "Everything that writes is off." : "Nothing is on yet.";
  return <section className="acc-whole">
    <Choices id={`platforms.${here}.access.all`} look="line" label={`The whole of ${name}`} value={is} options={[{ id: "read", says: "Read only" }, { id: "write", says: "Read and write" }, { id: "none", says: "Only what I turn on" }]} onChange={(to) => h.save(whole(h.settings(), to, h.own), to === "read" ? `${name} is read only.` : to === "write" ? `${name} can be written to.` : `${name} is off but for what is turned on.`, true)} />
    {note && <p className="note">{note}</p>}
    <div className="acc-reach"><Switch id={`reach.${here}`} label="Make other calls too" says="Make other calls too" note={reach ? "It looks for a call when none of its actions fit." : `Off: it makes the ${many(uses, "call")} its actions use and no others.`} on={!!reach} set={(on) => { const effects = EFFECTS.map((e) => e.id); change(on ? { reach: b.reach ? { [here]: { platform: here, effects } } : [{ platform: here, effects }] } : { reach: { [reach!.platform]: null } }, undefined, on ? `Other calls in ${name}` : `Only its actions in ${name}`); }} /></div>
  </section>;
}

const GRID = { all: 40, rec: 38, call: 48, wait: 44, says: 40 };
const UNREAD: Record<string, OneCall[]> = {};
function Grid({ h, name, tree, scroller, small }: { h: Held; name: string; tree: AccessTree; scroller: RefObject<HTMLDivElement | null>; small: boolean }) {
  const [q, setQ] = useParam("q"), [on, setOn_] = useParam("on"), [used, setUsed] = useParam("used"), [, openCall] = useParam("call"), [, openRecord] = useParam("record"), access = h.access, made = data.use((s) => s.made.at(-1));
  const [open, setOpen] = useState(() => opened.get(h.key) ?? new Set<string>()), [paint, setPaint] = useState<Done | null>(null), done = useMemo(() => paint ? [...h.done, paint] : h.done, [h.done, paint]), view = useMemo(() => guess(tree, access, done), [tree, access, done]);
  const [, draw] = useState(0), [hits, setHits] = useState<{ q: string; list: OneCall[] } | null>(null), words = q.trim().toLowerCase(), calls = kept.get(h.key) ?? UNREAD, rev = data.use((s) => s.agent?.revision);
  const flip = (record: string) => setOpen((o) => { const n = new Set(o); if (!n.delete(record)) n.add(record); opened.set(h.key, n); return n; });
  // The calls of every row that is open, again after each change.
  useEffect(() => { if (!h.still) return; const c = new AbortController(); for (const record of open) api.accessCalls(h.name, tree.platform, { record }, c.signal).then((list) => { kept.set(h.key, { ...kept.get(h.key), [record]: keepSame(kept.get(h.key)?.[record], list) }); draw((n) => n + 1); }, () => {}); return () => c.abort(); }, [open, rev, h.still, h.key]);
  useEffect(() => { if (!words) { setHits(null); return; } if (!h.still) return; const c = new AbortController(), t = setTimeout(() => api.accessCalls(h.name, tree.platform, { q: words }, c.signal).then((list) => setHits({ q: words, list }), () => {}), 140); return () => { clearTimeout(t); c.abort(); }; }, [words, rev, h.still, h.key]);

  const cols = useMemo(() => EFFECTS.map((e) => e.id).filter((e) => tree.effects[e]), [tree]);
  const rows = useMemo(() => {
    const out: Row[] = [], fits = (c: OneCall) => (!on || c.may.go !== "no") && (!used || c.tools.length > 0), say = (id: string, says: string) => out.push({ k: "says", id, h: GRID.says, says }); if (!words) out.push({ k: "all", id: "*", h: small ? 58 : GRID.all });
    for (const rec of view.records) {
      if (words && !rec.record.toLowerCase().includes(words)) continue; if (used && !rec.used) continue; if (on && !Object.values(rec.effects).some((c) => c.yes || c.ask)) continue; out.push({ k: "rec", id: rec.record, h: small ? 58 : GRID.rec, rec }); if (small || !open.has(rec.record)) continue;
      const list = calls[rec.record]; if (!list) { out.push({ k: "wait", id: `${rec.record}…`, h: GRID.wait }); continue; } const some = list.filter(fits), all = Object.values(rec.effects).reduce((n, c) => n + c.calls, 0); for (const call of some) out.push({ k: "call", id: call.id, h: GRID.call, call, rec }); if (all > list.length) say(`${rec.record}+`, `${many(all - list.length, "more call")}. Search for the one you want.`);
    }
    if (words && hits) { const got = hits.list.filter((c) => fits(c) && !out.some((r) => r.k === "call" && r.id === c.id)); if (got.length) { if (out.length) say("+calls", "Calls"); for (const call of got) out.push({ k: "call", id: call.id, h: GRID.call, call }); } } return out;
  }, [view, open, calls, words, hits, on, used, small]);
  const holder = useRef<HTMLDivElement>(null), size = useMemo(() => (i: number) => rows[i]!.h, [rows]), seen = useWindow(scroller, holder, rows.length, size, rows.length > 40);

  const shown = (r: Row, e: Effect): Shown | null => {
    if (r.k === "all") { const c = view.effects[e]; return c ? { is: c.may, own: access?.usual?.[e] !== undefined } : null; }
    if (r.k === "rec") { const n = r.rec!.effects[e]; return n?.calls ? { is: isOf(n), n, own: setOn(access, r.id, e) !== undefined } : null; }
    if (r.k === "call" && r.call!.effect === e) { const own = access?.calls?.[r.id]; return { is: guessCall(r.call!, r.call!.record ?? r.rec?.record ?? "", access, done), own: typeof own === "string" || !!own?.allow }; } return null;
  };
  const cellAt = (i: number, c: number): Cell | null => { const r = rows[i], effect = cols[c]; return !r || !effect || !shown(r, effect) ? null : r.k === "all" ? { effect } : r.k === "rec" ? { effect, record: r.id } : { effect, call: r.id }; };
  const tell = (i: number, c: number) => {
    const r = rows[i], e = cols[c], s = r && e ? shown(r, e) : null; if (!r || !e || !s) return ""; const all = access?.all ?? "write", from = view.effects[e]!, above = access?.usual?.[e] ? "Set for every kind of record." : all !== "write" && s.is === "no" ? `Because ${name} is ${all === "read" ? "read only" : "off but for what is turned on"}.` : from.from.startsWith("rules") || !from.from ? "As the rules say." : "";
    if (r.k === "all") { const own = tree.records.filter((x) => setOn(access, x.record, e)).length; return `${HEAD[e]}, every kind of record: ${SAYS[from.may]}. ${s.own ? "Set here." : above}${own ? ` ${cap(many(own, "kind"))} of record ${own === 1 ? "is" : "are"} set by ${own === 1 ? "itself" : "themselves"}.` : ""}`; }
    if (r.k === "rec") { const n = s.n!, parts = [n.yes && `${n.yes} go ahead`, n.ask && `${n.ask} ask first`, n.no && `${n.no} off`].filter(Boolean).join(", "); return `${HEAD[e]}, ${r.id}: ${s.is === "mixed" ? parts : `${many(n.calls, "call")}, ${SAYS[s.is as Allow]}`}. ${s.own ? "Set here." : s.is === "mixed" ? "" : above}`; }
    return `${r.call!.title}: ${cap(r.call!.may.says)}.`;
  };
  const label = (cells: Cell[], to: Allow | null) => { const c = cells[0]!, what = cells.length > 1 ? many(cells.length, "setting") : c.call ? rows.find((r) => r.id === c.call)?.call?.title ?? c.call : `${HEAD[c.effect]}, ${c.record ?? "every kind of record"}`; return `${what}: ${to ? SAYS[to] : "as above it"}`; };
  const set = (cells: Cell[], to: Allow | null) => h.set(cells, to, label(cells, to));

  // One cell takes the keys; the arrows move it, with Shift a block is taken in.
  const [hold, setHold] = useState({ i: 0, c: 0, ai: 0, ac: 0 }), want = useRef(false), cells = (all = hold) => { const out: Cell[] = []; for (let i = Math.min(all.i, all.ai); i <= Math.max(all.i, all.ai); i++) for (let c = Math.min(all.c, all.ac); c <= Math.max(all.c, all.ac); c++) { const x = c < 0 ? null : cellAt(i, c); if (x) out.push(x); } return out; }, block = hold.i !== hold.ai || hold.c !== hold.ac;
  const take = (i: number, c: number, wide = false) => { setHold((x) => wide ? { ...x, i, c } : { i, c, ai: i, ac: c }); inHand.set({ says: tell(i, c) }); };
  const focusOn = (i: number, c: number) => holder.current?.querySelector<HTMLElement>(`[data-i="${i}"] [data-c="${c}"]`);
  useLayoutEffect(() => { if (!want.current) return; const el = focusOn(hold.i, hold.c); if (el) { want.current = false; el.focus({ preventScroll: true }); } });
  const top = () => (holder.current?.previousElementSibling as HTMLElement | null)?.offsetHeight ?? 0;
  const move = (i: number, c: number, wide = false) => { want.current = true; take(i, c, wide); seen.show(i); const s = scroller.current, el = focusOn(i, c); if (s && el) { const r = el.getBoundingClientRect(), box = s.getBoundingClientRect(), up = box.top + 96 + top(), down = box.bottom - 96; if (r.top < up) s.scrollTop -= up - r.top; else if (r.bottom > down) s.scrollTop += r.bottom - down; } };
  const has = (i: number, c: number) => { const r = rows[i]; return !!r && (c < 0 ? r.k === "rec" || r.k === "call" : !!cellAt(i, c)); };
  const go = (di: number, dc: number, wide: boolean) => { let { i, c } = hold; if (dc) { for (c += dc; c >= -1 && c < cols.length; c += dc) if (has(i, c)) return move(i, c, wide); return; } for (i += di; i >= 0 && i < rows.length; i += di) if (has(i, c)) return move(i, c, wide); };
  const spot = (t: EventTarget): [number, number] | null => { const el = (t as HTMLElement).closest?.<HTMLElement>("[data-c]"), row = el?.closest<HTMLElement>("[data-i]"); return el && row ? [Number(row.dataset.i), Number(el.dataset.c)] : null; };
  const enter = (i: number) => { const r = rows[i]!; if (r.k === "call") openCall(r.id, "push"); else if (small) openRecord(r.id, "push"); else if (r.k === "rec") flip(r.id); };
  const keys = (e: KeyboardEvent) => {
    const s = spot(e.target); if (!s || e.metaKey || e.ctrlKey || e.altKey) return; const [i, c] = s, r = rows[i]!, stop = () => e.preventDefault(); if (i !== hold.i || c !== hold.c) { hold.i = i; hold.c = c; hold.ai = i; hold.ac = c; }
    if (e.key === "ArrowRight" && c === -1 && r.k === "rec" && !open.has(r.id)) { stop(); return flip(r.id); } if (e.key === "ArrowLeft" && c === -1) { stop(); if (r.k === "rec" && open.has(r.id)) return flip(r.id); if (r.k === "call") { const up = rows.findLastIndex((x, n) => n < i && x.k === "rec"); if (up >= 0) move(up, -1); } return; }
    if (e.key === "ArrowDown") { stop(); go(1, 0, e.shiftKey); } else if (e.key === "ArrowUp") { stop(); go(-1, 0, e.shiftKey); } else if (e.key === "ArrowRight") { stop(); go(0, 1, e.shiftKey); } else if (e.key === "ArrowLeft") { stop(); go(0, -1, e.shiftKey); }
    else if (e.key === "Home") { stop(); const n = rows.findIndex((_, x) => has(x, c)); if (n >= 0) move(n, c); } else if (e.key === "End") { stop(); const n = rows.findLastIndex((_, x) => has(x, c)); if (n >= 0) move(n, c); }
    else if (e.key === "PageDown" || e.key === "PageUp") { stop(); const by = Math.max(1, Math.floor((scroller.current?.clientHeight ?? 600) / 38) - 5) * (e.key === "PageDown" ? 1 : -1); let n = Math.max(0, Math.min(rows.length - 1, i + by)); while (n > 0 && n < rows.length - 1 && !has(n, c)) n += Math.sign(by); if (has(n, c)) move(n, c); }
    else if (c >= 0 && "123".includes(e.key)) { stop(); set(cells(), (["yes", "ask", "no"] as const)[Number(e.key) - 1]!); } else if (c >= 0 && (e.key === "0" || e.key === "Backspace" || e.key === "Delete")) { stop(); set(cells(), null); } else if (e.key === "Escape" && block) { stop(); e.stopPropagation(); take(i, c); }
  };
  // Held down and drawn across, the first cell's next setting goes to each one passed.
  const brush = useRef<{ to: Allow; cells: Map<string, Cell> } | null>(null), byMouse = useRef(false), name_ = (c: Cell) => `${c.call ?? ""}|${c.record ?? ""}|${c.effect}`;
  const down = (e: PointerEvent) => {
    byMouse.current = e.pointerType === "mouse"; const s = spot(e.target); if (!s || s[1] < 0 || e.button || !byMouse.current) return; e.preventDefault(); const [i, c] = s, cell = cellAt(i, c)!; focusOn(i, c)?.focus({ preventScroll: true }); if (e.shiftKey) return take(i, c, true); take(i, c);
    const it = brush.current = { to: after(shown(rows[i]!, cell.effect)!.is), cells: new Map([[name_(cell), cell]]) }; setPaint({ cells: [cell], to: it.to });
    const end = (ok: boolean) => { removeEventListener("pointerup", up); removeEventListener("blur", off); removeEventListener("keydown", esc, true); brush.current = null; setPaint(null); if (ok) set([...it.cells.values()], it.to); }, up = () => end(true), off = () => end(false), esc = (k: globalThis.KeyboardEvent) => { if (k.key === "Escape") { k.preventDefault(); k.stopPropagation(); end(false); } };
    addEventListener("pointerup", up); addEventListener("blur", off); addEventListener("keydown", esc, true);
  };
  const over = (e: PointerEvent) => { const s = spot(e.target), it = brush.current; if (!s || s[1] < 0) { if (!it && e.pointerType === "mouse") inHand.set({ says: "" }); return; } if (!it) { if (e.pointerType === "mouse") inHand.set({ says: tell(...s) }); return; } const cell = cellAt(...s); if (!cell || it.cells.has(name_(cell))) return; it.cells.set(name_(cell), cell); setPaint({ cells: [...it.cells.values()], to: it.to }); };
  const click = (e: React.MouseEvent) => { const s = spot(e.target); if (!s) return; if (s[1] < 0) return enter(s[0]); if (byMouse.current && e.detail) return; const cell = cellAt(...s); if (cell) { take(...s); set([cell], after(shown(rows[s[0]]!, cell.effect)!.is)); } };
  useEffect(() => { const on = (e: globalThis.KeyboardEvent) => { if (e.key.toLowerCase() !== "z" || !(e.metaKey || e.ctrlKey) || e.shiftKey || (e.target as HTMLElement).closest?.("input,textarea,[contenteditable]")) return; if (data.get().made.length) { e.preventDefault(); undo(); } }; addEventListener("keydown", on); return () => { removeEventListener("keydown", on); inHand.set({ says: "" }); }; }, []);

  const menu = (e: Effect) => { const all = (to: Allow | null) => h.set([{ effect: e }], to, `${HEAD[e]} in ${name} ${to === "yes" ? "goes ahead" : to === "ask" ? "asks first" : to === "no" ? "is off" : "is as the rules say"}, for every kind of record.`, true); return [{ head: `${many(tree.effects[e]!.calls, "call")}, whatever is set below` }, { says: "Allow all", act: () => all("yes") }, { says: "Ask first for all", act: () => all("ask") }, { says: "Turn all off", act: () => all("no") }, "line" as const, { says: "Clear", note: "As the rules say", act: () => all(null) }]; };
  const back = rows.length && !(hold.i < rows.length && has(hold.i, hold.c)) ? { i: rows.findIndex((_, i) => has(i, small ? -1 : 0) || has(i, -1)), c: -1 } : hold;
  return <>
    <div className="wall-bar acc-bar"><Search value={q} onChange={(v) => setQ(v || undefined)} label={`Search ${tree.calls.toLocaleString("en-GB")} calls`} />
      <div className="acc-few"><Check on={!!on} set={(v) => setOn_(v ? "1" : undefined)} label="Only what is on" says="Only what is on" /><Check on={!!used} set={(v) => setUsed(v ? "1" : undefined)} label="Only what it uses" says="Only what it uses" /><button type="button" className="text acc-undo" disabled={!made} title={made?.says} onClick={() => undo()}>Undo</button></div>
    </div>
    <div role="grid" aria-label={`What it may do in ${name}`} aria-rowcount={rows.length + 1} aria-colcount={cols.length + 1} aria-multiselectable className={cx("acc", small && "acc-small")} style={{ ["--n" as string]: cols.length }} onKeyDown={keys} onPointerDown={down} onPointerOver={over} onPointerLeave={() => { if (!brush.current) inHand.set({ says: "" }); }} onClick={click}>
      {!small && <div role="row" aria-rowindex={1} className="acc-row acc-head"><span role="columnheader" className="acc-first">Record</span>{cols.map((e) => <span key={e} role="columnheader"><Menu label={`${HEAD[e]}, for every kind of record`} className="acc-col" items={menu(e)}>{HEAD[e]}</Menu></span>)}</div>}
      <div ref={holder} role="rowgroup">{rows.length ? <>{seen.before > 0 && <div style={{ height: seen.before }} />}{rows.slice(seen.from, seen.to).map((r, k) => {
        const i = seen.from + k, shows = r.k === "says" || r.k === "wait" ? NONE : cols.map((e, c): Shown | null => { const s = shown(r, e); return s && block && i >= Math.min(hold.i, hold.ai) && i <= Math.max(hold.i, hold.ai) && c >= Math.min(hold.c, hold.ac) && c <= Math.max(hold.c, hold.ac) ? { ...s, in: true } : s; }), stop = back.i === i ? back.c : -2, opens = r.k === "rec" && open.has(r.id);
        return <Line key={r.id} r={r} i={i} shows={shows} cols={cols} stop={stop} opens={opens} small={small} sig={`${i}|${stop}|${opens}|${small}|${r.h}|${r.says ?? ""}|${r.rec?.used ?? ""}|${shows.map((s) => s ? `${s.is[0]}${s.own ? 1 : 0}${s.in ? 1 : 0}${s.is === "mixed" ? `${s.n!.yes}.${s.n!.ask}` : ""}` : "").join()}`} />;
      })}{seen.after > 0 && <div style={{ height: seen.after }} />}</> : <p className="none">{words && !hits ? "Looking" : words ? `Nothing in ${name} is called “${q}”${on || used ? " among these" : ""}.` : on ? "Nothing is on." : "Its actions use nothing here yet."}</p>}</div>
    </div>
  </>;
}
const Line = memo(function Line({ r, i, shows, cols, stop, opens, small }: { r: Row; i: number; shows: (Shown | null)[]; cols: Effect[]; stop: number; opens: boolean; small: boolean; sig: string }) {
  if (r.k === "wait") return <div className="acc-row acc-wait" style={{ height: r.h }}><Waiting n={1} tall={r.h - 1} /></div>; if (r.k === "says") return <div className="acc-row acc-says" style={{ height: r.h }}>{r.says}</div>;
  const name = r.k === "all" ? "Every kind of record" : r.k === "rec" ? r.id : r.call!.title, act = r.k !== "all" || small;
  const inside = r.k === "call" ? <span className="acc-two"><span>{name}{r.call!.deprecated && <small> Going away</small>}</span><code>{r.call!.path ? `${r.call!.method} ${r.call!.path}` : r.id.split(".").slice(1).join(".")}</code></span> : small ? <span className="acc-two"><span>{name}</span><small>{sum(shows, cols)}</small></span> : <span className="acc-name-says">{name}</span>;
  return <div role="row" aria-rowindex={i + 2} data-i={i} className={cx("acc-row", `acc-${r.k}`, opens && "acc-open")} style={{ height: r.h }}>
    <span role="rowheader" className="acc-first">{act ? <button type="button" data-c={-1} tabIndex={stop === -1 ? 0 : -1} className="acc-name" aria-expanded={r.k === "rec" && !small ? opens : undefined}>{r.k === "rec" && !small && <Icon name="right" size={14} />}{inside}{r.k === "rec" && r.rec!.used > 0 && !small && <small className="acc-used" title={`Its actions use ${many(r.rec!.used, "call")} here`}>{r.rec!.used} used</small>}{(small || r.k === "call") && <Icon name="right" size={14} />}</button> : inside}</span>
    {!small && shows.map((s, c) => <span key={c} role="gridcell" aria-selected={s?.in || undefined}>{s && <button type="button" data-c={c} data-is={s.is} data-own={s.own || undefined} data-in={s.in || undefined} tabIndex={stop === c ? 0 : -1} className="cell" style={s.is === "mixed" ? { ["--y" as string]: `${s.n!.yes / s.n!.calls * 100}%`, ["--a" as string]: `${(s.n!.yes + s.n!.ask) / s.n!.calls * 100}%` } : undefined} aria-label={`${HEAD[cols[c]!]}, ${name}: ${s.is === "mixed" ? "mixed" : SAYS[s.is as Allow]}${s.own ? ", set here" : ""}`} />}</span>)}
  </div>;
}, (a, b) => a.sig === b.sig && a.r.id === b.r.id && a.r.call === b.r.call);
/** The row in words, for a phone. */
const sum = (shows: (Shown | null)[], cols: Effect[]) => { const of = (is: Is) => cols.filter((_, c) => shows[c]?.is === is).map((e) => HEAD[e].toLowerCase()).join(", "); return [["", of("yes")], ["Asks: ", of("ask")], ["Mixed: ", of("mixed")], ["Off: ", of("no")]].filter((x) => x[1]).map(([a, b]) => cap(a + b!)).join(". "); };

/** One kind of record on a phone, or every kind under "*". */
function RecordPage({ h, record, name }: { h: Held; record: string; name: string }) {
  const all = record === "*", view = guess(h.tree!, h.access, h.done), rec = view.records.find((r) => r.record === record), [, openCall] = useParam("call"), [list, setList] = useState<OneCall[] | null>(() => kept.get(h.key)?.[record] ?? null), rev = data.use((s) => s.agent?.revision), effects = EFFECTS.map((e) => e.id).filter((e) => all ? view.effects[e] : rec?.effects[e]?.calls);
  useEffect(() => { if (all || !h.still) return; const c = new AbortController(); api.accessCalls(h.name, h.tree!.platform, { record }, c.signal).then((l) => { kept.set(h.key, { ...kept.get(h.key), [record]: l }); setList(l); }, () => {}); return () => c.abort(); }, [record, rev, h.still]);
  return <><p className="up"><Link className="text" to={at(h.name, "actions", { platform: h.tree!.platform })}>{name}</Link></p><h1>{all ? "Every kind of record" : record}</h1>
    <ul className="rows acc-few-rows">{effects.map((e) => { const cell: Cell = all ? { effect: e } : { effect: e, record }, is = all ? view.effects[e]!.may : isOf(rec!.effects[e]), own = all ? h.access?.usual?.[e] : setOn(h.access, record, e); return <li key={e}><h2>{HEAD[e]}<small>{is === "mixed" ? "Mixed" : ""}{own && <button type="button" className="text" onClick={() => h.set([cell], null, `${HEAD[e]}, ${record}: as above it`)}>Clear</button>}</small></h2><Choices look="line" label={HEAD[e]} value={is === "mixed" || is === "none" ? null : is} options={THREE} onChange={(to) => h.set([cell], to, `${HEAD[e]}, ${all ? "every kind of record" : record}: ${SAYS[to]}`)} />
      {!all && list && <ul>{list.filter((c) => c.effect === e).map((c) => <li key={c.id}><button type="button" className="row" onClick={() => openCall(c.id, "push")}><span className="row-words"><b>{c.title}</b><span className="mono">{c.path ? `${c.method} ${c.path}` : c.id}</span></span><span className="row-note">{cap(SAYS[guessCall(c, record, h.access, h.done)])}</span></button></li>)}</ul>}</li>; })}</ul>
    {!all && !list && <Waiting n={4} tall={50} />}
  </>;
}

/** Always in view: what a sign-in asks for because of this, and what the cell in hand is. */
function Foot({ tree, name, small }: { tree: AccessTree; name: string; small: boolean }) {
  const { scopes, wide, apart } = tree.rights, [open, setOpen] = useState(false), says = inHand.use((s) => s.says), some = scopes.length > 0;
  return <div className="foot acc-foot"><p>{some ? <>Signing in asks for <button type="button" className="text" onClick={() => setOpen(true)}>{many(scopes.length, "right")}</button>{wide.length > 0 && <>, {wide.length === 1 ? "one of them" : `${wide.length} of them`} wider than what is set here</>}.</> : apart ? <button type="button" className="text" onClick={() => setOpen(true)}>The key {name} gives can do more than is set here.</button> : "Signing in asks for nothing yet."}</p>
    {!small && <p className="acc-hand">{says || <><i data-is="yes" className="cell" />Allowed<i data-is="ask" className="cell" />Asks first<i data-is="no" className="cell" />Off<i data-is="yes" data-own className="cell" />Set here<kbd>1 2 3 set, 0 clears</kbd></>}</p>}
    <Sheet open={open} close={() => setOpen(false)} title={`What signing in to ${name} asks for`}>
      {apart && <p className="rights-wide">{apart.says}{apart.from && <> <a className="text" href={apart.from} target="_blank" rel="noreferrer">{name} says so here</a></>}</p>}{wide.map((w) => <p key={w.scope} className="rights-wide">{w.says}</p>)}
      <ul className="rows rights">{scopes.map((s) => <li key={s.id}><div className="line"><code>{s.id}</code>{s.says && <p>{s.says}</p>}<small>{many(s.calls, "call")} {s.calls === 1 ? "needs" : "need"} it</small></div></li>)}</ul>
    </Sheet></div>;
}
