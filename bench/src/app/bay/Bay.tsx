// The company's own patch bay: every platform in use on the left, the agents between, the places people meet them on the
// right, wired as they are. Point at anything and what is not joined to it steps back. Press it to go there.
import { memo, type ComponentType, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Logo } from "../../../../src/server/api.ts";
import { ui } from "../../data/ui.ts";
import { face, width } from "../../lib/measure.ts";
import { cx, many } from "../../lib/words.ts";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { Link } from "../../ui/Link.tsx";
import { Mark } from "../../ui/Mark.tsx";
import { Lines, type Line, type Thing } from "./lines.ts";
import { order, plan, slots, type Stood } from "./order.ts";

export interface End { id: string; name: string; logo: Logo | undefined; /** For what is no company and has no mark. */ icon?: IconName; to: string; /** Said beside it when something is not as usual. */ note?: string; state?: "on" | "practice" | "loose" }
export interface Middle { id: string; title: string; to: string }
/** `says`: what goes along it, shown at the far end when one end is pointed at. */
export interface Wired { agent: string; end: string; says?: string }
/** Lets whoever shows a bay send work along its cables. */
export interface Hand { run(id: string, agent: string, end: string, how: "out" | "back" | "ask"): void }

const PLAIN = "#6f6f6f", NONE: End[] = [], HEAD = 30, COARSE = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
export const Bay = memo(function Bay({ platforms, agents, fronts = NONE, wires, room, hand, Doing }: { platforms: End[]; agents: Middle[]; fronts?: End[]; wires: Wired[]; /** The height there is. It grows when that is too little. */ room: number; hand?: (h: Hand) => void; /** Under an agent's name: what it is doing. It keeps itself up to date, so the bay need not. */ Doing?: ComponentType<{ id: string }> }) {
  const box = useRef<HTMLDivElement>(null), els = useRef(new Map<string, HTMLElement>()), sheets = useRef<HTMLCanvasElement[]>([]), lines = useRef<Lines | null>(null), stood = useRef<Stood | undefined>(undefined), [w, setW] = useState(0), ground = ui.use((s) => s.ground), n = face.use((s) => s.n);
  lines.current ??= new Lines(); const L = lines.current;
  const by = useMemo(() => new Map([...platforms, ...fronts].map((e) => [e.id, e])), [platforms, fronts]);
  const row = useMemo(() => stood.current = order(platforms.map((p) => p.id), agents.map((a) => a.id), fronts.map((f) => f.id), wires, stood.current), [platforms, agents, fronts, wires]);
  const p = useMemo(() => { const most = (all: End[], px: number) => Math.min(170, Math.max(0, ...all.map((e) => width(e.name) * px))); return plan(w || 900, room - HEAD, { left: platforms.length, agents: agents.length, right: fronts.length }, { left: most(platforms, 13.5) + (platforms.some((e) => e.note) ? 74 : 0), right: most(fronts, 13.5), agent: Math.max(0, ...agents.map((a) => width(a.title) * 14)) }, COARSE ? 30 : 20); }, [w, room, platforms, agents, fronts, n]);
  useLayoutEffect(() => { const el = box.current!, look = () => setW(el.clientWidth); look(); const seen = new ResizeObserver(look); seen.observe(el); return () => seen.disconnect(); }, []);
  useLayoutEffect(() => { L.attach(sheets.current); return () => L.let(); }, [L]);
  useLayoutEffect(() => L.tone(ground), [L, ground]);

  // Each agent's cables enter its side in the order of where they come from.
  const drawn = useMemo<Line[]>(() => {
    const at = new Map([...row.left, ...row.right].map((id, i) => [id, i])), out: Line[] = [], side = new Set(row.right);
    for (const a of agents) for (const right of [false, true]) { const own = wires.filter((x) => x.agent === a.id && at.has(x.end) && side.has(x.end) === right).sort((x, y) => at.get(x.end)! - at.get(y.end)!), ys = slots(own.length, p.agents.h); own.forEach((x, i) => { const e = by.get(x.end)!; out.push({ key: `${a.id}>${x.end}`, from: x.end, to: a.id, at: right ? { x: 7, y: p.right.h / 2 } : { x: p.left.w - 7, y: p.left.h / 2 }, end: { x: right ? p.agents.w : 0, y: ys[i]! }, colour: e.logo?.colour ?? PLAIN, kind: e.state ?? "on" }); }); }
    return out;
  }, [agents, wires, row, by, p]);
  const wide = useRef(0);
  useLayoutEffect(() => {
    if (!w) return; const things: Thing[] = [], add = (ids: string[], r: typeof p.left) => ids.forEach((id, i) => { const el = els.current.get(id); if (el) things.push({ key: id, el, x: r.x, y: r.ys[i]! + HEAD }); }); add(row.left, p.left); add(row.agents, p.agents); add(row.right, p.right);
    L.size(p.w, p.h + HEAD, p.cable); L.sync(things, drawn, wide.current !== w); wide.current = w;
  }, [L, w, row, p, drawn]);

  const point = useCallback((id: string | null) => {
    if (!id) { L.light(null); for (const el of els.current.values()) { delete el.dataset.back; const s = el.querySelector("[data-does]"); if (s) s.textContent = ""; } return; }
    const mine = wires.filter((x) => x.agent === id || x.end === id), with_ = new Map(mine.map((x) => [x.agent === id ? x.end : x.agent, x.says ?? ""])); L.light(new Set(mine.map((x) => `${x.agent}>${x.end}`)));
    for (const [k, el] of els.current) { el.toggleAttribute("data-back", k !== id && !with_.has(k)); const s = el.querySelector("[data-does]"); if (s) s.textContent = with_.get(k) ?? ""; }
  }, [L, wires]);
  const pointed = useRef<string | null>(null), aim = (t: EventTarget | null) => { const id = (t as HTMLElement | null)?.closest?.<HTMLElement>("[data-thing]")?.dataset.thing ?? null; if (id !== pointed.current) { pointed.current = id; point(id); } };
  useEffect(() => { hand?.({ run: (id, agent, end, how) => L.run(id, `${agent}>${end}`, how) }); }, [hand, L]);

  const keep = (id: string) => (el: HTMLElement | null) => { if (el) els.current.set(id, el); else els.current.delete(id); }, sorted = <T extends { id: string }>(all: T[], ids: string[]) => { const at = new Map(ids.map((x, i) => [x, i])); return all.toSorted((a, b) => at.get(a.id)! - at.get(b.id)!); };
  const ends = (all: End[], ids: string[], r: typeof p.left, right: boolean, says: string) => <ul aria-label={says} className={cx("bay-row", right && "bay-right")}>{sorted(all, ids).map((e) => <li key={e.id} ref={keep(e.id)} data-thing={e.id} className="bay-end" style={{ width: r.w, height: r.h }}>
    <Link to={e.to} aria-label={p.small || e.note ? [e.name, e.note].filter(Boolean).join(", ") : undefined} title={p.small ? e.name : undefined}><span data-share={e.id}>{e.icon ? <span className="mark" style={{ width: p.logo, height: p.logo }}><Icon name={e.icon} size={Math.round(p.logo * .86)} /></span> : <Mark logo={e.logo} name={e.name} size={p.logo} beside />}</span>{!p.small && <><b>{e.name}</b><small className={e.state === "loose" ? "bay-loud" : undefined}><span className="bay-note">{e.note}</span><span data-does aria-hidden /></small></>}</Link><i className={cx("bay-jack", e.state === "practice" && "bay-jack-off")} aria-hidden /></li>)}</ul>;
  return <div ref={box} className={cx("bay-box", p.small && "bay-small", p.agents.h < 40 && "bay-tight")} style={{ height: p.h + HEAD }} onPointerOver={(e) => { if (e.pointerType === "mouse") aim(e.target); }} onPointerLeave={() => aim(null)} onFocus={(e) => { if ((e.target as HTMLElement).matches(":focus-visible")) aim(e.target); }} onBlur={() => aim(null)}>
    {[0, 1, 2, 3].map((i) => <canvas key={i} ref={(el) => { if (el) sheets.current[i] = el; }} style={{ opacity: i % 3 ? 0 : 1 }} aria-hidden />)}
    <div className="bay-heads" aria-hidden><span>{p.small ? platforms.length : many(platforms.length, "platform")}</span><span style={{ left: p.agents.x, width: p.agents.w }}>{many(agents.length, "agent")}</span>{fronts.length > 0 && !p.small && <span style={{ left: p.right.x + 24 }}>Where people meet them</span>}</div>
    {ends(platforms, row.left, p.left, false, many(platforms.length, "platform"))}
    <ul aria-label={many(agents.length, "agent")} className="bay-row">{sorted(agents, row.agents).map((a) => <li key={a.id} ref={keep(a.id)} data-thing={a.id} className="bay-agent" style={{ width: p.agents.w, height: p.agents.h }}><Link to={a.to} data-share={`agent:${a.id}`} data-share-box=""><b>{a.title}</b>{Doing && <span className="bay-says"><Doing id={a.id} /><span data-does aria-hidden /></span>}</Link></li>)}</ul>
    {fronts.length > 0 && ends(fronts, row.right, p.right, true, "Where people meet them")}
  </div>;
});
