import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { cx, many } from "../lib/words.ts";
import { calm } from "../lib/shown.ts";
import { Menu } from "../ui/Menu.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Pick } from "../ui/Pick.tsx";
import { marksOf } from "./Files.tsx";
import { HIDDEN, length, linksOf, lots, pieces, type Link } from "./links.ts";
import { Bar } from "./marks.tsx";
import { down, measure, spots } from "./spots.ts";
import { decide, pick as pickIt, pickLine, reading, show } from "./state.ts";
import type { Line, Source } from "./shapes.ts";

/** Personal details that were taken out, as what they were and nothing more. */
export function plainly(text: string): ReactNode { const out: ReactNode[] = []; let from = 0; for (const x of text.matchAll(HIDDEN)) { if (x.index > from) out.push(text.slice(from, x.index)); out.push(<span key={x.index} className="rd-hid">{x[1]}</span>); from = x.index + x[0].length; } if (!from) return text; if (from < text.length) out.push(text.slice(from)); return out; }
const words = (l: Line, links: Link[], pick: string) => !links.length ? plainly(l.words) : pieces(l.words, links).map((p, i) => p.from.length ? <mark key={i} className={cx(p.from.some((x) => x.finding === pick) && (p.from.some((x) => x.finding === pick && x.way === "otherwise") ? "rd-unlike" : "rd-lit"))} onClick={(e) => { if (getSelection()?.toString()) return; e.stopPropagation(); const one = new Set(p.from.map((x) => x.finding)); if (one.size === 1) { pickLine(""); pickIt([...one][0]!, false); } else pickLine(l.at); }}>{plainly(p.text)}</mark> : <Fragment key={i}>{plainly(p.text)}</Fragment>);
/** The number in the margin. Not where the words begin with it. */
const number = (l: Line) => { if (!l.at || l.kind === "cells" || l.kind === "title" || l.kind === "columns") return ""; const n = /^(line|row) \d+$/.test(l.at) ? l.at.split(" ")[1]! : l.at.split(" ").pop()!; return l.words.startsWith(n) ? "" : n; };
const NONE: Link[] = [];

const Row = memo(function Row({ l, links, pick, on, said }: { l: Line; links: Link[]; pick: string; on: boolean; said: boolean }) {
  const n = new Set(links.map((x) => x.finding)).size, lit = !!pick && links.some((x) => x.finding === pick), jack = n > 0 && <button type="button" data-spot={l.at} className={cx("rd-jack", (lit || on) && "rd-jack-on")} aria-pressed={on} aria-label={`${many(n, "finding")} from ${l.at}`} onClick={() => pickLine(l.at)}><span /></button>;
  const more = { "data-line": l.at || undefined, className: cx("rd-line", `rd-${l.kind}`, on && "rd-line-on", l.inside && "rd-inside", l.kind === "turn" && l.who === "customer" && "rd-theirs", lit && (l.kind === "cells") && "rd-row-lit") };
  if (l.kind === "turn") return <div {...more}><span className="rd-n time">{l.at}</span><span className="rd-who">{said ? <span className="sr">{l.label}</span> : l.label ?? { staff: "Staff", customer: "Customer", machine: "Machine", unknown: "Unknown" }[l.who ?? "unknown"]}</span><p>{l.inside && <small>Internal note. </small>}{words(l, links, pick)}</p>{jack}</div>;
  if (l.cells) return <div {...more} role="row" style={{ "--cells": l.cells.length } as object}><span className="rd-n" />{l.cells.map((c, i) => <span key={i} role={l.kind === "columns" ? "columnheader" : "cell"}>{plainly(c)}</span>)}{jack}</div>;
  const H = l.kind === "title" ? "h3" : l.kind === "heading" ? "h4" : "p"; return <div {...more}><span className="rd-n">{number(l)}</span><H>{words(l, links, pick)}</H>{jack}</div>;
});

/** A page, or a part of a long one. Set out once it is near, and kept from then on. */
function Lot({ lines, page, of, ends, start, must, links, pick, line, scroller, made }: { lines: Line[]; page: number | undefined; of: number | undefined; ends: boolean; start: boolean; must: boolean; links: Map<string, Link[]> | undefined; pick: string; line: string; scroller: RefObject<HTMLDivElement | null>; made: () => void }) {
  const [near, setNear] = useState(start || must), on = near || must, box = useRef<HTMLDivElement>(null); if (must && !near) setNear(true);
  useEffect(() => { if (on || !box.current) return; const look = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) setNear(true); }, { root: scroller.current, rootMargin: "1400px 0px" }); look.observe(box.current); return () => look.disconnect(); }, [on]); useLayoutEffect(() => { if (on) made(); }, [on]);
  const out: ReactNode[] = []; if (on) for (let i = 0; i < lines.length; i++) { const row = (l: Line, j: number) => { const mine = l.at ? links?.get(l.at) ?? NONE : NONE; return <Row key={j} l={l} links={mine} pick={mine.some((x) => x.finding === pick) ? pick : ""} on={!!l.at && line === l.at} said={l.kind === "turn" && lines[j - 1]?.who === l.who && lines[j - 1]?.label === l.label} />; }; if (lines[i]!.cells) { const from = i; while (lines[i + 1]?.cells) i++; out.push(<div key={`t${from}`} className="rd-table" role="table">{lines.slice(from, i + 1).map((l, j) => row(l, from + j))}</div>); } else out.push(row(lines[i]!, i)); }
  return <div ref={box} className={cx("rd-sheet", ends && "rd-sheet-ends")} style={on ? undefined : { height: lines.reduce((n, l) => n + 30 + Math.floor(l.words.length / 78) * 23, 40) }}>{out}{on && ends && page !== undefined && <small className="rd-foot">Page {page}{of ? ` of ${of}` : ""}</small>}</div>;
}

const KIND: { id: Source["kind"]; says: string }[] = [{ id: "policy", says: "Policy" }, { id: "procedure", says: "Procedure" }, { id: "call", says: "Call" }, { id: "chat", says: "Chat" }, { id: "email", says: "Email" }, { id: "ticket", says: "Ticket" }, { id: "decisions", says: "Past decisions" }, { id: "sheet", says: "Notes" }, { id: "automation", says: "Automation" }, { id: "other", says: "Something else" }];
const day = (on: string) => { const d = new Date(on); return Number.isNaN(+d) ? on : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); };

function Top({ s }: { s: Source }) {
  const at = reading.use((x) => x.at)!, pick = reading.use((x) => x.pick), f = pick ? at.found.find((x) => x.id === pick) : undefined, marks = useMemo(() => marksOf(at, f).get(s.id) ?? "", [at.cases, f, s.id]), one = at.cases.find((c) => c.source === s.id), out = Object.entries(s.hidden ?? {}).filter(([, n]) => n) as [string, number][], talk = s.speakers;
  const swap = talk?.some((x) => x.is === "staff" || x.is === "customer") ? [{ says: "Swap who is staff and who is the customer", act: () => decide({ sources: { [s.id]: { speakers: talk.map((x) => ({ ...x, is: x.is === "staff" ? "customer" : x.is === "customer" ? "staff" : x.is })) } } }, "Speakers swapped") }] : [];
  return <header className="rd-top"><div className="rd-top-line"><h2 id="rd-doc">{s.title}</h2><Pick label="What this is" look="plain" align="end" value={s.kind} options={KIND} onChange={(kind) => decide({ sources: { [s.id]: { kind } } }, `Read as: ${KIND.find((k) => k.id === kind)!.says.toLowerCase()}`)} />
    {(swap.length > 0 || s.strip) && <Menu label="More about this file" items={[...swap, { says: s.held ? "Use it to find things" : "Keep it back to test on", act: () => decide({ sources: { [s.id]: { held: !s.held } } }, s.held ? "Used from now on" : "Kept back from now on") }]} />}</div>
    <p className="rd-facts"><span>{s.file.split("/").pop()}</span>{s.on && !s.strip && <span>{day(s.on)}</span>}{s.tool && <span>From {s.tool}</span>}{s.held && <span>Kept back to test on</span>}{out.length > 0 && <span>Taken out: {out.map(([k, n]) => many(n, k === "staff" ? "staff name" : k === "person" ? "name" : k === "address" ? "address" : k, k === "address" ? "addresses" : undefined)).join(", ")}</span>}</p>
    {s.strip && <div className="rd-strip" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), to = (e.clientX - r.left) / r.width * length(s.strip); let n = 0; for (const [, t, w] of s.strip!) { n += Math.max(1, w); if (n >= to) { show(s.id, t, true); return; } } }}><Bar strip={s.strip} most={length(s.strip)} marks={marks} /></div>}
    {one && <dl className="rd-case"><div><dt>Wanted</dt><dd>{one.wanted}</dd></div><div><dt>Ended</dt><dd>{one.end[0]!.toUpperCase() + one.end.slice(1)}</dd></div>{one.aside && <div><dt>Not used</dt><dd>{one.aside}</dd></div>}</dl>}
  </header>;
}

export function Page({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const file = reading.use((s) => s.file), text = reading.use((s) => s.texts[s.file]), last = useRef(""); if (text) last.current = file; const view = text ? file : last.current || file;
  const source = reading.use((s) => s.at?.sources.find((x) => x.id === view)), got = reading.use((s) => s.texts[view]), found = reading.use((s) => s.at!.found), pick = reading.use((s) => s.pick), line = reading.use((s) => s.line), seek = reading.use((s) => s.seek), links = useMemo(() => linksOf(found), [found]).get(view), sheet = useRef<HTMLDivElement>(null), done = useRef(0);
  const lines = Array.isArray(got) ? got : undefined, all = useMemo(() => lines ? lots(lines) : [], [lines]), look = () => { const el = scroller.current; if (el) { spots.file = view; measure(spots.page, el); spots.tell(); } }, looks = useRef(look); looks.current = look;
  useLayoutEffect(() => {
    const el = scroller.current; if (!el || !seek || seek.n === done.current || view !== file || !lines) return; done.current = seek.n; if (!seek.at) { el.scrollTop = 0; return; }
    const to = el.querySelector<HTMLElement>(`[data-line="${CSS.escape(seek.at)}"]`); if (!to) return; const y = down(to, el), h = el.clientHeight, away = y - el.scrollTop, z = pick ? spots.found.at.get(pick) : undefined, level = z === undefined || !spots.found.bottom ? h * .34 : Math.max(60, Math.min(h * .7, z - spots.found.scroll - 20)); if (seek.soft && away > 50 && away + to.offsetHeight < h * .8 && Math.abs(away - level) < 170) return; el.scrollTo({ top: Math.max(0, y - level), behavior: seek.soft && !calm() ? "smooth" : "instant" });
  }, [seek, view, lines]);
  useLayoutEffect(() => looks.current(), [links, view, lines]);
  useEffect(() => { const el = scroller.current!, moved = () => { spots.page.scroll = el.scrollTop; spots.wake(); spots.tell(); }, size = new ResizeObserver(() => looks.current()); el.addEventListener("scroll", moved, { passive: true }); size.observe(el); if (sheet.current) size.observe(sheet.current); return () => { el.removeEventListener("scroll", moved); size.disconnect(); }; }, []);
  return <div ref={sheet} className="rd-doc" aria-labelledby="rd-doc" role="region">
    {source && <Top s={source} />}
    {source?.state === "failed" ? <div className="rd-unread" role="status"><p><b>Not read.</b> {source.says ?? "This file could not be read."}</p><p>Drop another copy anywhere here to bring it in.</p></div> : got && !Array.isArray(got) ? <Failed says={`Not opened. ${got.bad}`} again={() => show(file)} /> : lines ? <div key={view} className={cx("rd-lines", source?.strip && "rd-call")}>{all.map((x, i) => <Lot key={x.from} {...x} start={i < 2} must={!!seek?.at && x.lines.some((l) => l.at === seek.at)} of={source?.parts?.of === "pages" ? source.parts.n : undefined} links={links} pick={pick} line={line} scroller={scroller} made={() => looks.current()} />)}{!lines.length && <p className="rd-none">There are no words in this file.</p>}</div>
      : source ? <p className="rd-none slow" role="status">Opening</p> : <p className="rd-none">Pick a file to see it here.</p>}
  </div>;
}
