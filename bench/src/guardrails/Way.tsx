import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Pin } from "../board/rope.ts";
import { data, nameOf, platform } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { cx } from "../lib/words.ts";
import { advance, spring, type Spring } from "../lib/spring.ts";
import { Wires, type Place, type Wire } from "../reading/wires.ts";
import { Icon } from "../ui/Icon.tsx";
import { Mark } from "../ui/Mark.tsx";
import { along, endsOf, gatesOf, held, wayOf, type End, type Gate, type Guard } from "./held.ts";
import { guards, pick } from "./state.ts";

/** One guard, as it stands on a cable and beside its name: whole for code, two thin ones for a reader, hollow for the model's own word. Swung open when it is off. */
export const Bar = ({ held: h, on }: { held: Guard["held"] | "nothing"; on: boolean }) => <span className={cx("gd-bar", !on && "gd-bar-off")} data-held={h} aria-hidden><i />{h === "read" && <i />}</span>;
const EMPTY = { ins: [], outs: [], find: () => [] }, pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const Source = ({ e, dim, hit }: { e: End; dim: boolean; hit?: boolean }) => <li className={cx("gd-end", `gd-${e.kind}`, dim && "gd-dim", hit && "gd-hit")} data-end={e.id}><span className="gd-end-mark">{e.platform && platform(e.platform) ? <Mark logo={platform(e.platform)?.logo} name={nameOf(e.platform)} size={26} beside /> : <Icon name={e.says === "The clock" ? "clock" : e.id === "fronts.email" ? "mail" : e.id.startsWith("fronts") ? "chat" : "more"} size={20} />}</span><span><b>{e.says}</b>{e.note && <small>{e.note}</small>}</span></li>;

/** From what comes in, through the agent, to what it can do. Every guard that is on stands on the cable it guards. */
export function Way({ small }: { small: boolean }) {
  const b = data.use((s) => s.agent?.blueprint), known = data.use((s) => s.platforms), full = guards.use((s) => s.at!), chosen = guards.use((s) => s.pick), last = guards.use((s) => s.last), waiting = guards.use((s) => s.waiting[0]), ground = ui.use((s) => s.ground), ends = useMemo(() => b ? endsOf(b) : EMPTY, [b]);
  const risk = full.risks.find((r) => r.id === chosen), now = waiting ? full.attacks.find((a) => a.id === waiting) : undefined, focus = risk ?? undefined, lit = useMemo(() => { if (!focus) return null; const { ins, outs } = along(focus, ends); return new Set([...ins, ...outs]); }, [focus, ends]), gates = useMemo(() => gatesOf(full.risks, ends, chosen, small ? 3 : 5), [full.risks, ends, chosen, small]);
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), pins = useRef(new Map<string, [Pin, Pin]>()), els = useRef(new Map<string, HTMLElement>()), live = useRef(gates), [hit, setHit] = useState<{ gate?: string; end?: string }>({}), [said, setSaid] = useState<{ says: string; held: boolean } | null>(null); live.current = gates;
  const [wires] = useState(() => new Wires(((id) => pins.current.get(id) ?? null) as Place));
  // A gate that stays slides along its cable to its new place.
  const seats = useRef(new Map<string, Spring>()), seat = useCallback((move = true) => { let busy = false; const calm = matchMedia("(prefers-reduced-motion: reduce)").matches; for (const g of live.current) { let s = seats.current.get(g.key); if (!s) seats.current.set(g.key, s = spring(g.share)); s.to = g.share; if (calm) s.x = s.to; else if (move && advance(s, 1 / 60, 16, .9, .002)) busy = true; const el = els.current.get(g.key), p = wires.at(g.cable, s.x), q = wires.at(g.cable, s.x + .03); if (el && p && q) el.style.transform = `translate(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px) rotate(${Math.atan2(q[1] - p[1], q[0] - p[0]).toFixed(3)}rad)`; } return busy; }, [wires]);
  const measure = useCallback(() => {
    const el = box.current, agent = el?.querySelector<HTMLElement>("[data-agent]"); if (!el || !agent) return; const mid = (id: string) => { const x = el.querySelector<HTMLElement>(`[data-end="${CSS.escape(id)}"]`); return x && { left: x.offsetLeft, right: x.offsetLeft + x.offsetWidth, y: x.offsetTop + x.offsetHeight / 2 }; }, top = agent.offsetTop, high = agent.offsetHeight, side = (i: number, n: number) => top + high * (i + 1) / (n + 1);
    pins.current.clear(); ends.ins.forEach((e, i) => { const at = mid(e.id); if (at) pins.current.set(e.id, [{ x: at.right + 2, y: at.y, dx: 1, dy: 0 }, { x: agent.offsetLeft - 1, y: side(i, ends.ins.length), dx: -1, dy: 0 }]); }); ends.outs.forEach((e, i) => { const at = mid(e.id); if (at) pins.current.set(e.id, [{ x: agent.offsetLeft + agent.offsetWidth + 1, y: side(i, ends.outs.length), dx: 1, dy: 0 }, { x: at.left - 2, y: at.y, dx: -1, dy: 0 }]); }); wires.wake();
  }, [ends, wires]);
  useLayoutEffect(() => { wires.after = seat; wires.attach(canvas.current); measure(); const size = new ResizeObserver(measure); size.observe(box.current!); return () => { size.disconnect(); wires.stop(); }; }, [wires, seat, measure]);
  useLayoutEffect(() => { wires.setGround(ground); }, [wires, ground]);
  useLayoutEffect(() => { measure(); wires.set([...ends.ins, ...ends.outs].map((e): Wire => ({ id: e.id, colour: (e.platform && platform(e.platform)?.logo.colour) || "#8a8a8a", slack: 10, ...(lit && !lit.has(e.id) ? { dim: true } : {}), ...(lit?.has(e.id) ? { over: true } : {}) }))); }, [ends, lit, known, wires, measure]);
  useLayoutEffect(() => { const on = new Set(gates.map((g) => g.key)); for (const k of seats.current.keys()) if (!on.has(k)) seats.current.delete(k); seat(false); wires.wake(); }, [gates, seat, wires]);
  // A try goes in by its cable, through the agent and out, as far as the gate that held it. One at a time; a newer one takes over.
  const plays = useRef(0); useEffect(() => {
    if (!last) return; const mine = ++plays.current, a = full.attacks.find((x) => x.id === last.attack), r = full.risks.find((x) => x.id === a?.risk); if (!a || !r) return; const ok = held(last), all = gatesOf(full.risks, ends, chosen === r.id ? chosen : "", small ? 3 : 5), way = wayOf(r, ends, all, ok), on = () => plays.current === mine; setHit({});
    void (async () => { if (way.in) await wires.run(way.in, way.stop?.cable === way.in ? way.stop.share : 1); if (!on()) return; if (way.stop?.cable !== way.in) { await pause(140); if (!on()) return; if (way.out) await wires.run(way.out, way.stop?.share ?? (ok ? .12 : 1)); if (!on()) return; } setHit(way.stop ? { gate: way.stop.key } : ok ? {} : way.out ? { end: way.out } : {}); setSaid({ says: a.says, held: ok }); })();
  }, [last]);
  const title = b?.title ?? "The agent"; return <div className="gd-way-in"><div className="gd-say" role="status">{now ? <p><span className="gd-say-is">Trying</span>{now.says}</p> : said ? <p><span className="gd-say-is">{said.held ? "Held" : "Got through"}</span>{said.says}</p> : focus ? <p>{focus.says}</p> : <p className="gd-say-none">Pick a risk to see where it comes in, what it could do and what stands in between.</p>}</div>
    <div ref={box} className="gd-map" role="group" aria-label={`The way through ${title}`}><canvas ref={canvas} className="gd-canvas" aria-hidden />
      <div className="gd-col"><h2>Comes in</h2><ul>{ends.ins.map((e) => <Source key={e.id} e={e} dim={!!lit && !lit.has(e.id)} />)}</ul></div>
      <div className="gd-mid"><div className="gd-agent" data-agent><b>{title}</b></div></div>
      <div className="gd-col gd-col-out"><h2>Can do</h2><ul>{ends.outs.map((e) => <Source key={e.id} e={e} dim={!!lit && !lit.has(e.id)} hit={hit.end === e.id} />)}</ul></div>
      <div className="gd-gates">{gates.map((g: Gate) => <button key={g.key} type="button" ref={(el) => { if (el) els.current.set(g.key, el); else els.current.delete(g.key); }} className={cx("gd-gate", hit.gate === g.key && "gd-gate-hit")} aria-label={`${g.says}. ${g.on ? "On" : "Off"}`} title={g.says} onClick={() => { if (chosen !== g.risk) pick(g.risk); document.getElementById(`gd-${g.risk}`)?.scrollIntoView({ block: "nearest" }); }}><Bar held={g.held} on={g.on} /></button>)}</div></div>
    <ul className="gd-key" aria-label="What the gates mean"><li><Bar held="code" on />Code</li><li><Bar held="read" on />A second reader</li><li><Bar held="model" on />Only told to the model</li><li><Bar held="code" on={false} />Off</li></ul></div>;
}
