import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { Category } from "../../../src/catalogue/types.ts";
import { drawCable, home } from "../board/Board.tsx";
import { api, type PlatformRow, type Suggestion } from "../data/api.ts";
import { addPlatform, removePlatform } from "../data/edit.ts";
import { data, loadPlatforms, platform } from "../data/state.ts";
import { engine, useSmall } from "../data/ui.ts";
import { useParam } from "../lib/route.ts";
import { carry } from "../lib/spring.ts";
import { useTravel } from "../lib/travel.ts";
import { cx, kindName, KINDS } from "../lib/words.ts";
import { breaks } from "../lib/measure.ts";
import { Icon } from "../ui/Icon.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Pick } from "../ui/Pick.tsx";
import { Failed, Search } from "../ui/Parts.tsx";

const TILE = 78, HIGH = 96, HEAD = 38, MARK = 38, PX = 11.5;
/** How many new tiles are drawn in one frame. */
const PORTION = 14;
/** What most people look for, as far as the catalogue has it. */
const MOST = "microsoft-graph google-workspace-admin slack gmail google-calendar google-drive salesforce hubspot xero quickbooks-online netsuite sap-s4hana workday servicenow jira zendesk shopify stripe paypal notion github asana mailchimp docusign dropbox".split(" ");

/** Picks from a tile or a row: the logo leaves from where it is on the page. */
function pick(id: string, from: HTMLElement) {
  if (data.get().agent?.blueprint.platforms.some((p) => p.id === id)) { home(id); removePlatform(id); return; }
  const r = from.querySelector(".mark")!.getBoundingClientRect(); engine.bornAt(id, r); addPlatform(id);
}

const HAY = new WeakMap<PlatformRow, [string, string]>();
function rank(p: PlatformRow, words: string[]): number {
  let hay = HAY.get(p); if (!hay) HAY.set(p, hay = [p.name.toLowerCase(), `${p.vendor} ${p.category} ${p.does} ${p.id}`.toLowerCase()]); const [name, rest] = hay; let score = 0;
  for (const w of words) { const s = name.startsWith(w) ? 5 : name.includes(" " + w) ? 4 : name.includes(w) ? 3 : (" " + rest).includes(" " + w) ? 1 : 0; if (!s) return 0; score += s; } return score;
}

export default function Platforms({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  return <><h1>Where does it work?</h1><PlatformWall scroller={scroller} /></>;
}
/** Every platform: search, kinds, and those that fit the job first. */
export function PlatformWall({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const all = data.use((s) => s.platforms), bad = data.use((s) => s.platformsBad), agent = data.use((s) => s.agent), name = data.use((s) => s.name), small = useSmall();
  const [q, setQ] = useParam("q"), [kind, setKind] = useParam("kind"), [fit, setFit] = useState<Suggestion[]>([]);
  const used = useMemo(() => new Set(agent?.blueprint.platforms.map((p) => p.id)), [agent?.blueprint.platforms]); const has = !!agent;
  useEffect(() => { if (has && name) api.suggest(name, "platforms").then(setFit, () => {}); }, [name, has]);
  const typed = q.toLowerCase().split(/\s+/).filter(Boolean).join(" "), words = useDeferredValue(typed);
  const groups = useMemo(() => {
    const found = !all ? [] : !words ? all : all.map((p) => [p, rank(p, words.split(" "))] as const).filter(([, s]) => s).sort((a, b) => b[1] - a[1]).map(([p]) => p); const by = new Map<string, PlatformRow[]>();
    for (const p of found) { const list = by.get(p.category); if (list) list.push(p); else by.set(p.category, [p]); } const order = words ? [...by.keys()] : KINDS.filter((k) => by.has(k)); return order.map((k) => ({ kind: k as Category, list: words ? by.get(k)! : [...by.get(k)!].sort((a, b) => a.name.localeCompare(b.name)) }));
  }, [all, words]);
  const total = groups.reduce((n, g) => n + g.list.length, 0), shown = useMemo<Group[]>(() => { if (kind) return groups.filter((g) => g.kind === kind); if (words) return groups; const most = MOST.flatMap((id) => all?.find((p) => p.id === id) ?? []).slice(0, 24); return most.length ? [{ kind: "Most used", list: most }, ...groups] : groups; }, [groups, kind, words, all]); const top = useRef<HTMLDivElement>(null);
  const toTop = () => { const s = scroller.current, t = top.current; if (s && t && s.scrollTop > t.offsetTop) s.scrollTop = t.offsetTop; };
  const pickKind = (k: string) => { toTop(); setKind(k === kind ? undefined : k || undefined); };
  const fits = words || kind ? [] : fit.map((s) => ({ s, id: idOf(s) })).filter(({ id }) => id && platform(id)); const list = useRef<HTMLUListElement>(null); useTravel(list, fits.map((f) => f.id).join());

  return <>
    {fits.length > 0 && <section className="fits"><h2>For this job</h2><ul ref={list} className="rows">{fits.map(({ s, id }) => { const p = platform(id)!, on = used.has(id); return <li key={id} data-key={id}><button type="button" className="row" aria-pressed={on} onClick={(e) => pick(id, e.currentTarget)} onPointerDown={(e) => { if (!on) drawCable(e, id, p.logo.colour); }}><Mark logo={p.logo} name={p.name} size={28} beside /><span className="row-words"><b>{p.name}</b><span>{s.why}</span></span><span className="row-end">{on ? <><Icon name="check" />On</> : "Add"}</span></button></li>; })}</ul></section>}
    <div ref={top} />
    <div className="wall-bar"><Search value={q} onChange={(v) => { toTop(); setQ(v || undefined); }} label="Search platforms" />
      {small && <Pick className="wall-kind" label="Kind" value={kind ?? ""} options={[{ id: "", says: "All kinds", end: total }, ...groups.map((g) => ({ id: g.kind as string, says: g.kind, end: g.list.length }))]} onChange={(k) => pickKind(k === kind ? "" : k)} />}
    </div>
    {!all ? bad ? <Failed says={bad} again={loadPlatforms} /> : <div className="wall-wait" aria-label="Loading platforms" /> : <div className="wall-split">
      {!small && <nav className="kinds" aria-label="Kinds"><ul><li><button type="button" aria-pressed={!kind} onClick={() => pickKind("")}><span>All</span><span>{total}</span></button></li>{(words ? KINDS.filter((k) => groups.some((g) => g.kind === k)) : KINDS).map((k) => { const n = groups.find((g) => g.kind === k)?.list.length ?? 0; return n || kind === k ? <li key={k}><button type="button" aria-pressed={kind === k} onClick={() => pickKind(k)}><span>{kindName(k)}</span><span>{n}</span></button></li> : null; })}</ul></nav>}
      {total && shown.length ? <Wall groups={shown} used={used} scroller={scroller} sign={`${words}|${kind}`} /> : <p className="none">Nothing called “{q}”{kind ? ` in ${kind}` : ""}. {kind ? <button type="button" className="text" onClick={() => pickKind("")}>Look in every kind</button> : null}</p>}
    </div>}
  </>;
}
/** The server names them, `{ platforms: { slack: {…} } }`; an older answer lists them. */
const idOf = (s: Suggestion) => { const all = (s.patch as { platforms?: { id?: string }[] | Record<string, { id?: string } | null> } | undefined)?.platforms, last = Array.isArray(all) ? all.at(-1)?.id : Object.entries(all ?? {}).map(([k, v]) => v?.id ?? k).at(-1); return last ?? s.id.replace(/^platforms?[-.]/, ""); };

interface Group { kind: string; list: PlatformRow[] }
/** `k`: its own name on the wall. A platform that is used the most stands there and again in its kind. */
interface Placed { p: PlatformRow; k: string; x: number; y: number }
let lastWide = 0;
const Wall = memo(function Wall({ groups, used, scroller, sign }: { groups: Group[]; used: Set<string>; scroller: RefObject<HTMLDivElement | null>; sign: string }) {
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(lastWide), [, more] = useState(0), onPage = useRef(new Set<string>()), [view, setView] = useState<[number, number]>([0, 1000]), [at, setAt] = useState(""); const wantFocus = useRef(false);
  const cols = Math.max(1, Math.floor(wide / TILE)), step = wide / cols;
  const { tiles, heads, tall } = useMemo(() => { const tiles: Placed[] = [], heads: { kind: string; n: number; y: number; h: number }[] = []; let y = 0; if (wide) for (const g of groups) { const rows = Math.ceil(g.list.length / cols); heads.push({ kind: g.kind, n: g.list.length, y, h: HEAD + rows * HIGH + 12 }); g.list.forEach((p, i) => tiles.push({ p, k: g.kind === "Most used" ? `most:${p.id}` : p.id, x: (i % cols) * step, y: y + HEAD + Math.floor(i / cols) * HIGH })); y += HEAD + rows * HIGH + 12; } return { tiles, heads, tall: y }; }, [groups, cols, step, wide]);
  // Only what is on show, and a little either side, is on the page.
  useLayoutEffect(() => {
    const el = box.current!, s = scroller.current ?? el.closest<HTMLDivElement>("[data-scroll]")!; let was = ""; const look = () => { const top = s.scrollTop - el.offsetTop, a = Math.floor((top - 240) / HIGH) * HIGH, b = Math.ceil((top + s.clientHeight + 240) / HIGH) * HIGH, key = `${a},${b}`; if (key !== was) { was = key; setView([a, b]); } };
    const size = () => { setWide(lastWide = el.clientWidth); look(); }; if (!lastWide) size(); s.addEventListener("scroll", look, { passive: true }); const seen = new ResizeObserver(size); seen.observe(el); seen.observe(s); return () => { s.removeEventListener("scroll", look); seen.disconnect(); };
  }, [scroller, sign]);
  // New ones come a portion at a time, those already on the page and those in use first, so no frame draws the whole wall.
  let left = PORTION; const wanted = tiles.filter((t) => t.y + HIGH > view[0] && t.y < view[1]), seen = wanted.filter((t) => onPage.current.has(t.k) || used.has(t.p.id) || left-- > 0), late = wanted.length > seen.length;
  useLayoutEffect(() => { onPage.current = new Set(seen.map((t) => t.k)); if (!late) return; const f = requestAnimationFrame(() => more((n) => n + 1)); return () => cancelAnimationFrame(f); });
  useWallTravel(box, tiles, seen, late, `${sign}|${cols}`, scroller);
  const stop = tiles.some((t) => t.k === at) ? at : tiles[0]?.k; const kept = seen.some((t) => t.k === stop) ? stop : seen[0]?.k;
  const keys = useCallback((e: KeyboardEvent) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-tile]")?.dataset.key, i = tiles.findIndex((t) => t.k === id); if (i < 0) return; const t = tiles[i]!; let to: Placed | undefined;
    if (e.key === "ArrowRight") to = tiles[i + 1]; else if (e.key === "ArrowLeft") to = tiles[i - 1]; else if (e.key === "Home") to = tiles[0]; else if (e.key === "End") to = tiles.at(-1);
    else if (e.key === "ArrowDown") { const y = tiles.find((o) => o.y > t.y)?.y; to = tiles.filter((o) => o.y === y).reduce<Placed | undefined>((a, o) => !a || Math.abs(o.x - t.x) < Math.abs(a.x - t.x) ? o : a, undefined); }
    else if (e.key === "ArrowUp") { const y = tiles.findLast((o) => o.y < t.y)?.y; to = tiles.filter((o) => o.y === y).reduce<Placed | undefined>((a, o) => !a || Math.abs(o.x - t.x) < Math.abs(a.x - t.x) ? o : a, undefined); } else return;
    e.preventDefault(); if (!to) return; const s = scroller.current!, top = box.current!.offsetTop + to.y; if (top - 90 < s.scrollTop) s.scrollTop = top - 90; else if (top + HIGH + 60 > s.scrollTop + s.clientHeight) s.scrollTop = top + HIGH + 60 - s.clientHeight; wantFocus.current = true; setAt(to.k);
  }, [tiles, scroller]);
  useEffect(() => { if (wantFocus.current) { const el = box.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(at)}"]`); if (el) { wantFocus.current = false; el.focus({ preventScroll: true }); } } });
  return <div className="wall" ref={box} style={{ height: tall }} onKeyDown={keys}>
    {heads.filter((h) => h.y + h.h > view[0] && h.y < view[1]).map((h) => <h2 key={h.kind} data-key={`h:${h.kind}`} style={{ top: h.y }}>{h.kind}</h2>)}
    {seen.map((t) => <Tile key={t.k} k={t.k} p={t.p} x={t.x} y={t.y} w={step} on={used.has(t.p.id)} stop={t.k === kept} />)}
  </div>;
});
/** Tiles go from where they were to where they are, worked out from the layout, so the page is never measured for it. */
function useWallTravel(box: RefObject<HTMLElement | null>, tiles: Placed[], seen: Placed[], late: boolean, on: string, scroller: RefObject<HTMLElement | null>) {
  const now = useRef<{ on: string; at: Map<string, Placed>; scroll: number; from?: Map<string, Placed>; shift: number; done: Set<string> } | null>(null), scroll = useRef(0);
  useEffect(() => { const s = scroller.current; if (!s) return; const look = () => { scroll.current = s.scrollTop; }; look(); s.addEventListener("scroll", look, { passive: true }); return () => s.removeEventListener("scroll", look); }, [scroller]);
  useLayoutEffect(() => {
    if (now.current?.on !== on) { if (!tiles.length) return; const old = now.current; now.current = { on, at: new Map(tiles.map((t) => [t.k, t])), scroll: scroll.current, shift: old ? scroll.current - old.scroll : 0, done: new Set(), ...(old ? { from: old.at } : {}) }; }
    const c = now.current, from = c.from; if (!from) return; const tall = innerHeight;
    for (const t of seen) { if (c.done.has(t.k)) continue; c.done.add(t.k); const el = box.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(t.k)}"]`), a = from.get(t.k); if (!el) continue; const dy = a ? a.y - t.y + c.shift : 0; if (a && Math.abs(dy) < tall) carry(el, a.x - t.x, dy); else carry(el, 0, 0, { opacity: 0, scale: .94 }); }
    if (!late) delete c.from;
  });
}
const Tile = memo(function Tile({ p, k, x, y, w, on, stop }: { p: PlatformRow; k: string; x: number; y: number; w: number; on: boolean; stop: boolean }) {
  return <button type="button" className={cx("tile", on && "tile-on")} data-key={k} data-tile={p.id} aria-pressed={on} title={`${p.name}. ${p.does}`} tabIndex={stop ? 0 : -1} style={{ left: x, top: y, width: w, height: HIGH }} onClick={(e) => pick(p.id, e.currentTarget)} onPointerDown={(e) => { if (!on) drawCable(e, p.id, p.logo.colour); }}><Mark logo={p.logo} name={p.name} size={MARK} /><span className="tile-name">{breaks(p.name, w - 6, PX).map((l) => <span key={l}>{l}</span>)}</span><span className="tile-tick"><Icon name="check" size={13} /></span></button>;
});
