import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { data, platform } from "../data/state.ts";
import { ui } from "../data/ui.ts";
import { css, paint } from "../lib/colour.ts";
import { face } from "../lib/measure.ts";
import { carry } from "../lib/spring.ts";
import { does } from "../lib/words.ts";
import { Mark } from "../ui/Mark.tsx";
import { bring, moved, say, start } from "./bring.ts";
import type { Heard } from "./shapes.ts";
import { fitted, spread, traces, type Row } from "./spread.ts";
import { Wires } from "./wires.ts";

// Widths are rounded up: a width cut by a part of a pixel breaks the words over two lines.
const GREY = "#8b8b8b", GAP = 24, JACK = 9, KINDS = [{ id: "platform", says: "Uses", none: "Which tools" }, { id: "action", says: "Does", none: "What it does" }, { id: "when", says: "When", none: "When it starts" }, { id: "who", says: "For", none: "Who it is for" }] as const;
const up = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** The lines of the sentence as they are laid out, with the gaps between their words. */
function rowsOf(mirror: HTMLElement, base: DOMRect): Row[] {
  const rows: Row[] = [], range = document.createRange(), walk = document.createTreeWalker(mirror, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) for (const m of node.nodeValue!.matchAll(/\s|[^\s\u200b]+/g)) {
    range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length); const space = /\s/.test(m[0]);
    for (const r of range.getClientRects()) { if (space && r.width < 2) continue; const top = r.top - base.top, bottom = r.bottom - base.top; let row = rows.find((x) => Math.abs(x.top - top) < 8); if (!row) rows.push(row = { top, bottom, end: 0, gaps: [] }); if (space) row.gaps.push(r.left - base.left + r.width / 2); else row.end = Math.max(row.end, r.right - base.left); }
  }
  for (const r of rows) r.gaps = r.gaps.filter((g) => g < r.end); return rows.sort((a, b) => a.top - b.top);
}

/** The sentence, and under it what it already says, each thing on a cable from its very words. */
export function Say() {
  const text = bring.use((s) => s.say), raw = bring.use((s) => s.heard), of = bring.use((s) => s.of), bad = bring.use((s) => s.bad), wide = ui.use((s) => s.wide), ground = ui.use((s) => s.ground), all = data.use((s) => s.platforms), n = face.use((s) => s.n), small = wide < 860;
  const heard = useMemo(() => moved(raw, of, text), [raw, of, text]), [over, setOver] = useState(""), [asked, setAsked] = useState<string[]>([]), box = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), mirror = useRef<HTMLDivElement>(null), lines = useRef<SVGSVGElement>(null), list = useRef<HTMLUListElement>(null), canvas = useRef<HTMLCanvasElement>(null), places = useRef(new Map<string, [number, number, number, number]>()), was = useRef(new Map<string, [number, number]>()), roomWas = useRef(0);
  const [wires] = useState(() => new Wires((id) => { const p = places.current.get(id); return p ? [{ x: p[0], y: p[1], dx: 0, dy: 1 }, { x: p[2], y: p[3], dx: 0, dy: -1 }] : null; }, true));
  // Six at most, and no more than have room side by side. The rest are named under them, and come in when they are pressed.
  const most = small ? 6 + asked.length : Math.max(3, Math.min(6, Math.floor((Math.min(wide, 1920) * (wide < 1100 ? .6 : .62) + GAP) / (128 + GAP)))), cells = useMemo(() => { if (heard.length <= most) return heard; const first = heard.filter((h) => asked.includes(h.id)).slice(-most), rest = heard.filter((h) => !first.includes(h)).slice(0, most - first.length); return heard.filter((h) => first.includes(h) || rest.includes(h)); }, [heard, most, asked]), more = heard.filter((h) => !cells.includes(h)), none = KINDS.filter((k) => !heard.some((h) => h.kind === k.id)).slice(0, heard.length ? Math.max(0, most - cells.length) : 4);
  // What it does takes the colour of the tool it is done in, where that is named next.
  const hue = (h: Heard): string => { const at = heard.indexOf(h), next = h.kind !== "action" || h.platform ? h : heard.slice(at + 1).find((x) => x.kind === "platform" || x.kind === "action"), by = next?.kind === "platform" ? next : h; return by.logo?.colour ?? ((by.platform && platform(by.platform)?.logo.colour) || GREY); }, wire = (h: Heard) => css(paint(hue(h), ground).body);
  useEffect(() => { wires.attach(small ? null : canvas.current); return () => wires.attach(null); }, [wires, small]);
  useEffect(() => wires.setGround(ground), [wires, ground]);
  useLayoutEffect(() => {
    const ul = list.current!, svg = lines.current!, now = places.current, items = [...ul.children] as HTMLElement[]; now.clear(); for (const el of items) el.style.left = el.style.width = ""; ul.style.height = "";
    if (small) { was.current.clear(); svg.replaceChildren(); return; }
    const base = box.current!.getBoundingClientRect(), foot = field.current!.offsetHeight + 1, words = new Map<string, DOMRect>(); for (const el of mirror.current!.querySelectorAll<HTMLElement>("[data-heard]")) { const r = el.getClientRects()[0]; if (r && !words.has(el.dataset.heard!)) words.set(el.dataset.heard!, r); }
    const rows = words.size ? rowsOf(mirror.current!, base) : [], out = traces(cells.flatMap((c) => { const r = words.get(c.id); return r ? [{ id: c.id, x: Math.round(r.left - base.left + Math.min(r.width / 2, 60)), y: r.bottom - base.top, line: Math.max(0, rows.findIndex((x) => Math.abs(x.top - (r.top - base.top)) < 8)) }] : []; }), rows, foot);
    const keyed = new Map(items.map((el) => [el.dataset.key!, el])), room = ul.clientWidth, order = cells.filter((c) => out.has(c.id)).sort((a, b) => out.get(a.id)!.x - out.get(b.id)!.x), blank = none.map((k) => keyed.get(`none-${k.id}`)!), line = [...order.map((c) => keyed.get(c.id)!), ...blank], wideOf = (el: HTMLElement) => Math.ceil(el.getBoundingClientRect().width), full = line.map(wideOf); for (const el of line) el.style.width = "min-content"; const widths = fitted(full, GAP, room, line.map(wideOf));
    line.forEach((el, i) => { el.style.width = `${widths[i]!}px`; }); const tail = widths.slice(order.length).reduce((a, w) => a + w + GAP, 0), lefts = spread(order.map((c, i) => out.get(c.id)!.x - widths[i]! / 2), widths.slice(0, order.length), GAP, room - tail); let at = lefts.length ? lefts.at(-1)! + widths[order.length - 1]! + GAP : 0; for (let i = order.length; i < line.length; i++) { lefts.push(at); at += widths[i]! + GAP; }
    const tall = Math.max(0, ...line.map((el) => el.offsetHeight)), top = ul.offsetTop, next = new Map<string, [number, number]>(), same = roomWas.current === room; roomWas.current = room; ul.style.height = `${tall}px`;
    line.forEach((el, i) => { const x = lefts[i]!, key = el.dataset.key!, old = was.current.get(key); el.style.left = `${x}px`; next.set(key, [x, top]); if (!old) { if (same && was.current.size) carry(el, 0, 0, { opacity: 0 }); } else if (old[0] !== x || old[1] !== top) carry(el, old[0] - x, old[1] - top); }); was.current = next;
    svg.replaceChildren(...order.map((c) => { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"), o = out.get(c.id)!; p.setAttribute("d", o.path); p.style.stroke = wire(c); if (over && over !== c.id) p.style.opacity = ".25"; now.set(c.id, [o.x, foot, next.get(c.id)![0] + ul.offsetLeft + widths[order.indexOf(c)]! / 2, top + JACK]); return p; }));
    wires.set(order.map((c) => ({ id: c.id, colour: hue(c), slack: 5, dashed: c.sure === "guess", dim: !!over && over !== c.id, over: over === c.id })));
  }, [heard, cells, text, over, wide, n, small, all, ground, wires]);
  const pieces = useMemo(() => { const spans = heard.flatMap((h) => h.at.map(([a, b]) => ({ a, b, h }))).sort((x, y) => x.a - y.a), out: ReactNode[] = []; let at = 0; for (const { a, b, h } of spans) { if (a < at) continue; out.push(text.slice(at, a), <span key={`${h.id}-${a}`} data-heard={h.id} style={{ "--wire": wire(h) } as object}>{text.slice(a, b)}</span>); at = b; } return [...out, text.slice(at) + "\u200b"]; }, [heard, text, all, ground]);
  const pick = (h: Heard) => { const el = field.current!, [a, b] = h.at[0]!; el.focus(); el.setSelectionRange(a, b); };
  return <div className="say" ref={box}>
    <div className="say-field"><div className="say-mirror" ref={mirror} aria-hidden>{pieces}</div><svg ref={lines} aria-hidden /><textarea ref={field} id="job" value={text} rows={1} spellCheck aria-invalid={!!bad || undefined} aria-describedby={bad ? "job-bad" : undefined} placeholder="Every morning, find customers who are late paying us and send each one a reminder" onChange={(e) => say(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void start(); } }} /></div>
    <canvas ref={canvas} aria-hidden hidden={small} />
    <ul className={heard.length ? "heard" : "heard heard-quiet"} ref={list} aria-label="What this says so far">
      {cells.map((c) => <li key={c.id} data-key={c.id} style={{ "--wire": wire(c) } as object}><button type="button" onClick={() => pick(c)} onPointerEnter={() => setOver(c.id)} onPointerLeave={() => setOver("")} onFocus={() => setOver(c.id)} onBlur={() => setOver("")}><span className="socket" /><small>{c.kind === "action" ? up(does(c.effect ?? "read")) : KINDS.find((k) => k.id === c.kind)!.says}</small><b>{c.kind === "platform" && c.platform && <span data-share={c.platform}><Mark logo={c.logo ?? platform(c.platform)?.logo} name={c.says} size={22} beside /></span>}<span>{c.says}</span></b></button></li>)}
      {none.map((k) => <li key={k.id} data-key={`none-${k.id}`} className="heard-none"><span className="socket" /><span>{k.none}</span></li>)}
    </ul>
    {more.length > 0 && <p className="heard-more">Also {more.map((h, i) => <Fragment key={h.id}>{i > 0 && ", "}<button type="button" className="text" onClick={() => setAsked([...asked.filter((x) => x !== h.id), h.id])}>{h.kind === "platform" ? h.says : h.says[0]!.toLowerCase() + h.says.slice(1)}</button></Fragment>)}</p>}
  </div>;
}
