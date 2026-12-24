// The top of every page: the main places, search, and, inside an agent, its steps strung on one cable.
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { data } from "../data/state.ts";
import { Strip } from "../basic/Strip.tsx";
import { guide } from "../data/guide.ts";
import { setGround, ui, useSmall } from "../data/ui.ts";
import { face } from "../lib/measure.ts";
import { at, guideAt, STEPS, type Route } from "../lib/route.ts";
import { advance, spring } from "../lib/spring.ts";
import { cx } from "../lib/words.ts";
import { Choices } from "../ui/Choice.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { finder, open } from "./finder.ts";
import { PLACES } from "./screens.ts";
import { chat, side, turnSide } from "./side.ts";
import { cross, homeOf, wayOf } from "./way.ts";

const MAC = typeof navigator !== "undefined" && /mac/i.test(navigator.platform);
const Sign = () => <svg width="22" height="22" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden><path d="M5.6 22.1C5.6 46.1 26.4 -14.1 26.4 9.9" /><circle cx="5.6" cy="18.4" r="3.7" fill="currentColor" /><circle cx="26.4" cy="13.6" r="3.7" /></svg>;

export function Bar({ route }: { route: Route }) {
  const ground = ui.use((s) => s.ground), small = useSmall(), talks = side.use((s) => s.open), place = route.screen?.place, title = data.use((s) => !route.agent ? "" : s.name === route.agent && s.agent ? s.agent.blueprint.title : s.agents?.find((a) => a.name === route.agent)?.title ?? ""), dark = ground === "dark";
  useEffect(() => { for (const m of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) m.content = dark ? "#0f0f0f" : "#ffffff"; }, [dark]);
  const main = PLACES.filter((p) => p.place !== "home"); const link = (p: typeof PLACES[number]) => <Link key={p.id} to={p.path} className="place" aria-current={place === p.place ? "page" : undefined}>{p.name}</Link>;
  return <header className="top">
    <Link to="/" className="brand" aria-label="Patchbay, home"><Sign />{!small && <span>Patchbay</span>}</Link>
    {small ? <button type="button" className="where" onClick={() => open("menu")} aria-haspopup="dialog"><b>{title || route.screen?.name || "Places"}</b><Icon name="down" /></button>
      : <nav className="places" aria-label="Places">{main.map(link)}<Dot at={place ?? ""} /></nav>}
    <button type="button" className={small ? "quiet" : "seek"} aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts={MAC ? "Meta+K" : "Control+K"} onClick={() => open("")}><Icon name="search" />{!small && <><span>Search</span><kbd>{MAC ? "⌘K" : "Ctrl K"}</kbd></>}</button>
    {chat.load && <button type="button" className="quiet" aria-label="Chat" title={`Chat, ${MAC ? "⌘J" : "Ctrl J"}`} aria-expanded={talks} aria-keyshortcuts={MAC ? "Meta+J" : "Control+J"} onClick={turnSide}><Icon name="chat" /></button>}
    <Link to="/new" className={small ? "quiet" : "button button-2 new"} aria-label="New agent" aria-current={route.view === "new" ? "page" : undefined}><Icon name="plus" />{!small && "New agent"}</Link>
    {!small && <button type="button" className="quiet" aria-label={dark ? "Light ground" : "Dark ground"} title={dark ? "Light ground" : "Dark ground"} onClick={() => setGround(dark ? "light" : "dark")}><Icon name={dark ? "sun" : "moon"} /></button>}
  </header>;
}

/** Under the name of the open part, in its colour. It slides to the next. */
function Dot({ at }: { at: string }) {
  const el = useRef<HTMLSpanElement>(null), x = useRef(spring(-1)), frame = useRef(0), n = face.use((s) => s.n);
  useLayoutEffect(() => {
    const me = el.current!, row = me.parentElement!, s = x.current, draw = () => { me.style.transform = `translateX(${s.x.toFixed(2)}px)`; };
    const look = (jump: boolean) => { const on = row.querySelector<HTMLElement>("[aria-current]"); if (!on) { s.x = -1; s.v = 0; return; } s.to = on.offsetLeft + on.offsetWidth / 2; if (jump || s.x < 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) { s.x = s.to; s.v = 0; draw(); return; } let last = 0; cancelAnimationFrame(frame.current); const go = (t: number) => { const dt = last ? Math.min(.034, (t - last) / 1000) : 1 / 60; last = t; const more = advance(s, dt, 24, .84); draw(); if (more) frame.current = requestAnimationFrame(go); }; frame.current = requestAnimationFrame(go); };
    look(false); let first = true; const seen = new ResizeObserver(() => { if (first) first = false; else look(true); }); seen.observe(row); return () => { seen.disconnect(); cancelAnimationFrame(frame.current); };
  }, [at, n]);
  return <span ref={el} className="place-dot" data-at={PLACES.some((p) => p.place !== "home" && p.place === at) ? at : ""} aria-hidden />;
}

/** Under the bar, inside an agent: which one, its steps or its basic pages, and the way over to the other of the two. */
export function Strand({ route }: { route: Route }) {
  const small = useSmall(), side = wayOf(route), other = side === "basic" ? "advanced" : "basic";
  return <AnimatePresence initial={false}>{route.agent && route.screen && <m.div key="strand" className="strand" initial={{ y: -56 }} animate={{ y: 0 }} exit={{ y: -56 }} transition={{ type: "spring", stiffness: 480, damping: 44 }}>{!small && <Which route={route} />}{side === "basic" ? <Strip route={route} /> : <Steps route={route} />}{small ? <button type="button" className="text strand-way" onClick={() => cross(other)}>{WAYS.find((w) => w.id === other)!.says}</button> : <Choices className="strand-way" look="line" label="How much is shown" value={side} onChange={cross} options={WAYS} />}</m.div>}</AnimatePresence>;
}
const WAYS = [{ id: "basic" as const, says: "Basic" }, { id: "advanced" as const, says: "Advanced" }];
/** Its name leads to the page about all of it; the arrow beside it opens the list of the others. */
function Which({ route: { agent: name, view } }: { route: Route }) {
  const title = data.use((s) => s.name === name && s.agent ? s.agent.blueprint.title : s.agents?.find((a) => a.name === name)?.title ?? name);
  return <div className="which"><Link to={homeOf(name, "advanced")} aria-current={view === "agent" ? "page" : undefined} title={title}><b>{title}</b></Link><button type="button" className="quiet" onClick={() => open("agents")} aria-haspopup="dialog" aria-label="Open another agent" title="Open another agent"><Icon name="down" /></button></div>;
}
/** The height the sockets are at, and how far from the middle of one its cable ends. */
const Y = 14, RIM = 6;
const sag = (gap: number) => Math.min(9, gap * .12);
/** Between two jacks a cable hangs as one curve, from the edge of one to the edge of the next. */
const curve = (xs: number[]) => xs.length < 2 ? "" : xs.slice(1).map((x, i) => `M${xs[i]! + RIM} ${Y}Q${(xs[i]! + x) / 2} ${Y + 2 * sag(x - xs[i]!)} ${x - RIM} ${Y}`).join("");
const hang = (xs: number[], x: number) => { const i = xs.findIndex((v) => v >= x); if (i <= 0) return Y; const a = xs[i - 1]! + RIM, b = xs[i]! - RIM, t = Math.min(1, Math.max(0, (x - a) / (b - a))); return Y + 4 * t * (1 - t) * sag(b - a + 2 * RIM); };

/** Each step has a jack: open while something is left to do there, filled when nothing is. */
function Steps({ route }: { route: Route }) {
  const name = route.agent, here = route.view === "step" ? route.step : route.view; const agent = data.use((s) => s.name === name ? s.agent : null), w = guide.use((s) => s.name === name ? s.where : null), asks = here === "guide" ? w?.next?.step : undefined;
  const small = useSmall(), list = useMemo(() => [...(small ? [{ id: "agent", name: "All of it", to: homeOf(name, "advanced") }] : []), { id: "guide", name: "Guide", to: guideAt(name, route.step || undefined) }, ...STEPS.map((s) => ({ id: s.id as string, name: s.name, to: at(name, s.id) }))], [name, route.step, small]);
  const row = useRef<HTMLUListElement>(null), plug = useRef<HTMLSpanElement>(null), x = useRef(spring(-1)), frame = useRef(0), n = face.use((s) => s.n), [xs, setXs] = useState<number[]>([]), on = list.findIndex((s) => s.id === here);
  useLayoutEffect(() => {
    const el = row.current!; const look = () => setXs((was) => { const now = [...el.children].filter((c) => c.tagName === "LI").map((c) => Math.round((c as HTMLElement).offsetLeft + (c as HTMLElement).offsetWidth / 2)); return now.length === was.length && now.every((v, i) => v === was[i]) ? was : now; }); look();
    const seen = new ResizeObserver(look); seen.observe(el); return () => seen.disconnect();
  }, [n, list.length]);
  // The plug runs along the cable to the step that is open.
  useLayoutEffect(() => {
    const me = plug.current, to = xs[on]; if (!me) return; if (to === undefined) { x.current.x = -1; return; } const s = x.current; const draw = () => { me.style.transform = `translate(${s.x.toFixed(2)}px,${hang(xs, s.x).toFixed(2)}px)`; };
    s.to = to; if (s.x < 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) { s.x = to; s.v = 0; draw(); } else { let last = 0; const go = (t: number) => { const dt = last ? Math.min(.034, (t - last) / 1000) : 1 / 60; last = t; if (advance(s, dt, 21, .9)) frame.current = requestAnimationFrame(go); draw(); }; frame.current = requestAnimationFrame(go); }
    const box = row.current!.parentElement!; if (box.scrollWidth > box.clientWidth + 2) box.scrollTo({ left: to - box.clientWidth / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    return () => cancelAnimationFrame(frame.current);
  }, [xs, on]);
  const total = xs.length ? xs.at(-1)! + 60 : 0;
  return <nav className="steps" aria-label="Steps"><ul ref={row}>
      <svg className="strand-line" width={total} height="30" aria-hidden><path d={curve(xs)} /></svg>
      {list.map((s) => { const left = s.id === "guide" || s.id === "agent" ? [] : agent?.problems.filter((p) => (p.step === "write" ? "outputs" : p.step as string) === s.id) ?? [], count = s.id === "guide" ? w?.left ?? 0 : left.length, open = !agent || (s.id === "agent" ? agent.problems.length > 0 : count > 0); return <li key={s.id}><Link to={s.to} aria-current={s.id === here ? "step" : undefined} className={cx("bead", asks === s.id && "bead-asks", open && "bead-open")} title={left.map((p) => p.says).join("\n") || undefined}><span className="bead-jack" aria-hidden /><span className="bead-name">{s.name}{count > 0 && <span className="left"><span className="sr">, </span>{count}<span className="sr">{s.id === "guide" ? " questions left" : " to finish"}</span></span>}</span></Link></li>; })}
      <span ref={plug} className="plug" aria-hidden hidden={on < 0} />
    </ul></nav>;
}

/** One key, from anywhere. A page with a search of its own keeps "/" for that. */
export function useKeys() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") { e.preventDefault(); if (finder.get().open) finder.set({ open: false }); else open(""); }
      else if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "j" && chat.load) { e.preventDefault(); turnSide(); }
      else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target as HTMLElement).closest?.("input,textarea,select,[contenteditable],dialog")) setTimeout(() => { if (!e.defaultPrevented) open(""); });
    };
    addEventListener("keydown", down); return () => removeEventListener("keydown", down);
  }, []);
}
