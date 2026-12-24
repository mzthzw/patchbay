import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent as RPointer, type ReactNode } from "react";
import type { Logo } from "../../../src/server/api.ts";
import { addPlatform, removeFront, removePlatform, usesOf } from "../data/edit.ts";
import { loadSigned, signed } from "../basic/joined.ts";
import { telling, useCalls } from "../data/calls.ts";
import { tried } from "../data/connect.ts";
import { guide, putPiece } from "../data/guide.ts";
import { data, live, nameOf, platform, useTalk } from "../data/state.ts";
import { drawerHeight, engine, ui, useSmall } from "../data/ui.ts";
import { stance, STANCE_SHORT } from "../lib/access.ts";
import { at, STEPS, where } from "../lib/route.ts";
import { face, fold, width } from "../lib/measure.ts";
import { cx, many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { fetchFirst, Mark } from "../ui/Mark.tsx";
import { SOCKET, TOP, plan, type Words } from "./plan.ts";
import type { Piece, Side } from "./engine.ts";
import { PathFoot, PathGround, PlatePath, useFace } from "../path/PlatePath.tsx";

interface Item { key: string; id: string; side: Side; name: string; logo: Logo | undefined; note: string; to: string; loose?: boolean; /** Tried on practice, so its cable is dashed. */ dashed?: boolean }
const PLAIN = "#6f6f6f";

/** Where the jack and the logo's middle sit in a piece. */
const inside = (side: Side, w: number, h: number, k: number, small: boolean) => side === "under" ? { jack: { x: w / 2, y: 9 * k }, pivot: { x: 14 * k, y: 43 * k } }
  : small ? { jack: { x: side === "left" ? w - 9 : 9, y: 17 }, pivot: { x: side === "left" ? 16 : w - 16, y: 17 } } : { jack: { x: side === "left" ? w - 9 * k : 9 * k, y: h / 2 }, pivot: { x: side === "left" ? 14 * k : 42 * k, y: h / 2 } };
/** Names stay whole: this wide on one line, then two. */
const ROOM = 132, SMALL = 11;

export function Board() {
  const agent = data.use((s) => s.agent), sketch = data.use((s) => s.sketch), planned = guide.use((s) => !!s.plan) && !!sketch, parts = data.use((s) => s.parts), platforms = data.use((s) => s.platforms), name = data.use((s) => s.name); const route = where.use((s) => s.route);
  const talk = useTalk(), small = useSmall(), drawer = ui.use((s) => s.drawer), tall = ui.use((s) => s.tall), tab = ui.use((s) => s.tab), [size, setSize] = useState({ w: 0, h: 0 }); const box = useRef<HTMLElement>(null), plate = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null);
  const b = sketch?.blueprint ?? agent?.blueprint; const ready = (id: string) => !!name && STEPS.some((s) => s.id === id);

  const real = sketch ? undefined : agent?.blueprint, told = useMemo(() => telling(real), [real?.tools, real?.platforms]), callOf = useCalls(real, told), joined = signed.use((s) => s.name === name ? s.all : null), works = real?.platforms.map((x) => x.id).join() ?? "";
  useEffect(() => { if (name && works) void loadSigned(name); }, [name, works]);
  const items = useMemo<Item[]>(() => {
    if (!b) return []; const asks = new Set(talk.calls.filter((c) => c.state === "asking").map((c) => c.platform));
    const host = parts?.hosts.find((h) => h.id === b.host?.id);
    const all: Item[] = [
      ...b.platforms.map((p): Item => { const known = platform(p.id), n = usesOf(b, p.id), is = stance(b, p, (c) => callOf(c)?.effect); return { key: p.id, id: p.id, side: "left", dashed: !sketch && (joined ? tried(p, joined).on : p.on ?? "practice") === "practice", name: nameOf(p.id), logo: known?.logo, note: asks.has(p.id) ? "Waiting for a yes" : !n && !b.reach?.some((r) => r.platform === (p.alias ?? p.id)) ? "No actions" : is ? STANCE_SHORT[is] : many(n, "action"), to: ready("actions") ? at(name, "actions" as never, { platform: p.id }) : name ? at(name, "platforms") : "" }; }),
      ...b.fronts.map((f): Item => { const c = parts?.fronts.find((x) => x.id === f.id); return { key: `front:${f.id}`, id: f.id, side: "right", name: c?.name ?? f.id, logo: c?.logo, note: "", to: ready("front") ? at(name, "front" as never, { show: f.id }) : "" }; }),
      ...(b.host?.id ? [{ key: `host:${b.host.id}`, id: b.host.id, side: "under" as const, name: host?.name ?? b.host.id, logo: host?.logo, note: b.host.region ?? "", to: ready("host") ? at(name, "host" as never) : "" }] : []),
    ];
    return sketch ? all.map((i) => ({ ...i, note: sketch.notes ? sketch.notes[i.key] ?? "" : "", loose: sketch.loose.includes(i.key) })) : all;
  }, [b, sketch, parts, platforms, name, talk.calls, callOf, joined]);

  const dark = ui.use((s) => s.ground) === "dark"; useEffect(() => fetchFirst(items.map((i) => dark && i.logo?.dark || i.logo?.file)), [items, dark]);

  // Pieces on their way out stay until they have gone.
  const [, again] = useReducer((n: number) => n + 1, 0); const before = useRef<Item[]>([]), leaving = useRef(new Map<string, Item>());
  for (const i of before.current) if (!items.some((x) => x.key === i.key)) leaving.current.set(i.key, i); for (const i of items) leaving.current.delete(i.key); before.current = items;
  const shown = [...items, ...leaving.current.values()];
  useEffect(() => { engine.gone = (key) => { if (leaving.current.delete(key)) again(); }; }, []);

  const hidden = small && tab !== "board";
  useLayoutEffect(() => {
    const el = box.current!; const look = () => { const r = el.getBoundingClientRect(); engine.origin(r.left, r.top); setSize((s) => s.w === r.width && s.h === r.height ? s : { w: r.width, h: r.height }); }; look();
    const seen = new ResizeObserver(look); seen.observe(el); addEventListener("resize", look); return () => { seen.disconnect(); removeEventListener("resize", look); };
  }, [hidden]);
  const room = Math.max(300, size.h - 36 - (drawer ? drawerHeight(tall) : 0)), left = items.filter((i) => i.side === "left"), right = items.filter((i) => i.side === "right"), under = items.filter((i) => i.side === "under");
  const faced = face.use((s) => s.n), narrow = size.w > 0 && size.w < 600;
  const words = useMemo<Words>(() => { const most = (all: Item[], add: string) => Math.max(40, ...all.map((i) => narrow ? Math.max(...fold(i.name, 60, SMALL).map((l) => width(l) * SMALL)) : Math.max(...fold(i.name, ROOM, 14).map((l) => width(l) * 14), width(i.note, 400) * 12)), narrow ? 0 : width(add, 500) * 14 - 24); return { left: Math.ceil(most(left, "Add platform")), right: Math.ceil(most(right, "Add front end")), under: Math.ceil(Math.max(60, ...under.map((i) => Math.max(width(i.name) * 14, width(i.note, 400) * 12)))), tall: !narrow && [...left, ...right].some((i) => width(i.name) * 14 > ROOM) }; }, [items, narrow, faced]);
  const p = useMemo(() => plan(size.w || 800, room, left.length, right.length, words), [size.w, room, left.length, right.length, words]); const k = p.k;
  const stood = useFace(p, items, b, inside), plugOf = (i: Item) => stood?.face.plugs.get(i.key);
  const socket = useCallback((side: Side, i: number) => side === "under" ? { x: p.agent.w / 2, y: p.agent.h - 15 * k } : { x: side === "left" ? SOCKET * k : p.agent.w - SOCKET * k, y: TOP * k + i * p.pitch }, [p]);
  useLayoutEffect(() => {
    if (!size.w || !b) return; engine.size(k); const pieces: Piece[] = [];
    for (const [list, spots, w] of [[left, p.left, p.strip.w], [right, p.right, p.front.w], [under, [p.host], p.host.w]] as const) list.forEach((i, n) => pieces.push({ id: i.key, ...spots[n]!, ...inside(i.side, w, i.side === "under" ? 62 * k : p.strip.h, k, p.small), side: i.side, colour: i.logo?.colour ?? PLAIN, slot: plugOf(i) ?? socket(i.side, n), seat: n, loose: !!i.loose, dashed: !!i.dashed }));
    engine.sync(p.agent, pieces);
  }, [items, p, size.w, b, socket, stood]);
  useEffect(() => { if (!hidden) engine.fit(); }, [hidden]);

  // Calls and messages run along the cables.
  useEffect(() => live((e) => {
    if (e.agent !== data.get().name) return; const front = `front:${data.get().agent?.blueprint.fronts[0]?.id}`;
    if (e.type === "call") engine.pulse(e.platform, e.id, e.state === "asking" ? "ask" : e.state === "running" ? "out" : e.state === "done" ? "back" : e.state === "refused" ? "no" : "fail");
    else if (e.type === "part" || (e.type === "say" && e.done)) engine.pulse(front, e.id, "away");
  }), []);
  useEffect(() => { for (const c of talk.calls) if (c.state === "asking") engine.pulse(c.platform, c.id, "ask"); }, [talk.calls, size.w]);

  // Plugs by hand.
  const hold = (e: RPointer) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-plug]"); if (!t || e.button || (sketch && !planned)) return; const key = t.dataset.plug!, end = t.dataset.end as "a" | "b", x0 = e.clientX, y0 = e.clientY; let out = false;
    const over = () => engine.overAgent(p.agent.w, p.agent.h), show = (on: boolean) => { if (plate.current) plate.current.toggleAttribute("data-open", on); };
    const move = (m: PointerEvent) => { if (!out) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 5) return; out = engine.grab(key, end, m.clientX, m.clientY); if (!out) return done(); document.documentElement.dataset.holding = ""; } engine.move(m.clientX, m.clientY); show(over()); };
    const done = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); delete document.documentElement.dataset.holding; show(false); };
    const up = (m: PointerEvent) => {
      done(); if (!out) return; eatClick();
      const far = Math.hypot(m.clientX - x0, m.clientY - y0) > 44, item = shown.find((i) => i.key === key); if (m.type === "pointercancel" || !far || (end === "b" && over()) || !item || item.side === "under") return engine.back(key); if (planned) engine.back(key); take(item);
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up); e.preventDefault();
  };
  const take = (i: Item) => { if (planned) putPiece(i.key, false); else if (i.side === "left") { home(i.id); removePlatform(i.id); } else if (i.side === "right") removeFront(i.id); };
  const keys = (i: Item) => (e: KeyboardEvent) => { if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); take(i); (layer.current?.querySelector<HTMLElement>(`[data-piece]:not([data-piece="${i.key}"]) .piece-face`) ?? box.current)?.focus(); } };

  const piece = (i: Item) => {
    const w = i.side === "left" ? p.strip.w : i.side === "right" ? p.front.w : p.host.w, face: ReactNode = <><Mark logo={i.logo} name={i.name} size="calc(28px * var(--k))" beside /><span className="piece-words"><b>{(i.side === "under" ? [i.name] : p.small ? fold(i.name, 60, SMALL) : fold(i.name, ROOM, 14)).map((l, n) => <span key={n}>{l}</span>)}</b>{i.note && <small>{i.note}</small>}</span></>;
    const about = `${i.name}${i.note ? `, ${i.note}` : ""}`, face_ = { className: "piece-face", "aria-label": about, ...(i.side === "under" ? {} : { onKeyDown: keys(i), "aria-keyshortcuts": "Delete" }) }; const piv = inside(i.side, w, i.side === "under" ? 62 * k : p.strip.h, k, p.small).pivot;
    return <li key={i.key} data-piece={i.key} className={cx("piece", `piece-${i.side}`, i.loose && "piece-loose", p.small && "piece-small")} style={{ width: w, height: i.side === "under" ? 62 * k : p.strip.h, transformOrigin: `${piv.x}px ${piv.y}px` }} ref={(el) => engine.el(i.key, el)} onPointerEnter={() => engine.light(i.key)} onPointerLeave={() => engine.light(null)}>
      <span className="jack" {...(i.loose ? {} : { "data-plug": i.key, "data-end": "a" })} />{planned ? <button type="button" {...face_} aria-pressed={!i.loose} onClick={() => putPiece(i.key)}>{face}</button> : i.to ? <Link to={i.to} {...face_}>{face}</Link> : <div tabIndex={i.side === "under" ? undefined : 0} role={i.side === "under" ? undefined : "group"} {...face_}>{face}</div>}
    </li>;
  };
  const add = (spot: { x: number; y: number }, side: "left" | "right", label: string, to: string) => <Link to={to} className={cx("add", `add-${side}`, p.small && "add-small")} style={{ transform: `translate(${spot.x}px,${spot.y}px)`, width: side === "left" ? p.strip.w : p.front.w, height: p.strip.h }}><span>{label}</span><span className="jack" /></Link>;
  const starts = b?.starts?.map((s) => s.on === "message" ? "When someone writes" : s.on === "schedule" ? times(s.cron) : s.on === "event" ? `On ${s.event} in ${platform(s.platform)?.name ?? s.platform}` : s.on === "email" ? "When mail arrives" : s.on === "file" ? "When a file arrives" : s.on === "agent" ? "When another agent passes work on" : s.on === "nothing" ? "When something has not happened" : s.on === "condition" ? `When ${s.figure || "a figure"} passes ${s.over ?? s.under ?? "a line"}` : "When called").join(", ");

  return <section className="board" id="board" ref={box} aria-label="Board" tabIndex={-1} hidden={hidden} onPointerDown={hold}>
    <div ref={layer} className={cx("board-layer", p.small && "board-small")} style={{ "--k": k } as CSSProperties}>
      {b && <>
        {stood && <PathGround agent={name} />}
        <div className="plate" ref={(el) => { plate.current = el; engine.agentAt(el); }} style={{ width: p.agent.w, height: p.agent.h }}>
          <div className="plate-ground" ref={(el) => engine.plateGround(el)} aria-hidden />
          {stood ? <><PlatePath stood={stood} plan={p} agent={name} />{[...left, null, ...right, ...under].map((i) => { const at = i ? plugOf(i) : stood.face.rows.at(-1); return at && <span key={i?.key ?? "free"} className="socket socket-hid" style={{ left: at.x, top: at.y }} {...(i && i.side !== "under" && !i.loose ? { "data-plug": i.key, "data-end": "b" } : {})} />; })}</> : <>
          {(["left", "right"] as const).map((side) => Array.from({ length: p.slots }, (_, i) => { const s = socket(side, i), held = (side === "left" ? left : right)[i]; return <span key={side + i} className={cx("socket", held && "socket-in")} style={{ left: s.x, top: s.y }} {...(held && !held.loose ? { "data-plug": held.key, "data-end": "b" } : {})} />; }))}
          <span className="socket socket-in" style={{ left: socket("under", 0).x, top: socket("under", 0).y }} />
          <div className="plate-words"><h2>{b.title}</h2><p>{b.job}</p>{!p.small && starts && <small>{starts}</small>}</div>
          </>}
        </div>
        <ul className="pieces">{shown.map(piece)}</ul>
        {stood && <PathFoot low={36 + (drawer ? drawerHeight(tall) : 0)} />}
        {route.view === "step" && <>{add(p.addLeft, "left", p.small ? "Add" : "Add platform", at(name, "platforms"))}{ready("front") && add(p.addRight, "right", p.small ? "Add" : "Add front end", at(name, "front" as never))}</>}
      </>}
    </div>
  </section>;
}

/** The click that follows a drag is not a click. */
function eatClick() { const eat = (c: Event) => { c.preventDefault(); c.stopPropagation(); }; addEventListener("click", eat, { capture: true, once: true }); setTimeout(() => removeEventListener("click", eat, { capture: true }), 0); }

/** Sends a platform's logo back to its place in the wall, if that is on show. */
export function home(id: string) { for (const el of document.querySelectorAll<HTMLElement>(`[data-tile="${CSS.escape(id)}"] .mark`)) { const r = el.getBoundingClientRect(); if (r.top > 60 && r.bottom < innerHeight - 40) return engine.bornAt(id, r); } }

/** Drags a cable out of a logo in the wall. Gives back whether a press turned into a drag. */
export function drawCable(e: RPointer, id: string, colour: string) {
  if (e.button || e.pointerType === "touch") return; const x0 = e.clientX, y0 = e.clientY, mark = (e.currentTarget as HTMLElement).querySelector(".mark"); if (!mark) return; let out = false; const plate = document.querySelector<HTMLElement>(".plate");
  const over = () => !!plate && engine.overAgent(plate.offsetWidth, plate.offsetHeight);
  const move = (m: PointerEvent) => { if (!out) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < 6) return; out = true; document.documentElement.dataset.holding = ""; const r = mark.getBoundingClientRect(); engine.start(id, colour, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, m.clientX, m.clientY); } engine.move(m.clientX, m.clientY); plate?.toggleAttribute("data-open", over()); };
  const up = (m: PointerEvent) => {
    removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); delete document.documentElement.dataset.holding; plate?.removeAttribute("data-open"); if (!out) return;
    eatClick();
    if (m.type === "pointerup" && over()) { const r = mark.getBoundingClientRect(), n = data.get().agent?.blueprint.platforms.length ?? 0, sockets = plate!.querySelectorAll<HTMLElement>(".socket"), s = sockets[n]; engine.bornAt(id, r); if (s) engine.keep(id, { x: Number.parseFloat(s.style.left), y: Number.parseFloat(s.style.top) }); addPlatform(id); } else engine.back(id);
  };
  addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
}

function times(cron: string): string {
  const [m, h, day, , week] = cron.split(/\s+/); if (!/^\d+$/.test(m ?? "") || !/^\d+$/.test(h ?? "")) return "On a schedule"; const time = `${h!.padStart(2, "0")}:${m!.padStart(2, "0")}`; const names = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
  return week === "1-5" ? `Weekdays at ${time}` : week && /^\d$/.test(week) ? `${names[Number(week)]} at ${time}` : day !== "*" ? `Monthly at ${time}` : `Daily at ${time}`;
}
