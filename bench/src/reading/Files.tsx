import { useEffect, useMemo, useRef, type KeyboardEvent, type RefObject } from "react";
import { cx, many } from "../lib/words.ts";
import { useWindow } from "../lib/window.ts";
import { sending } from "./bring.ts";
import { FileMark, sortOf } from "./FileMark.tsx";
import { brief, length, papers, talks } from "./links.ts";
import { Bar } from "./marks.tsx";
import { reading, show } from "./state.ts";
import type { Found, Reading, Source } from "./shapes.ts";

type Row = { head: string; note?: string } | { s: Source; talk: boolean };
const HEAD = 42, PAPER = 44, TALK = 30;
/** Papers first, then what was said, then what is kept back to test on. In the order they were brought: nothing here moves while it is read. */
export function rowsOf(r: Reading): Row[] {
  const all = talks(r), used = all.filter((s) => !s.held), held = all.filter((s) => s.held), docs = papers(r), out: Row[] = [], name = (some: Source[]) => many(some.length, some.every((s) => s.kind === "call") ? "call" : some.every((s) => s.kind === "chat") ? "chat" : "conversation");
  if (docs.length) out.push({ head: many(docs.length, "document") }, ...docs.map((s) => ({ s, talk: false }))); if (used.length) out.push({ head: name(used) }, ...used.map((s) => ({ s, talk: true }))); if (held.length) out.push({ head: `${name(held)} kept back`, note: "What is found is tested on these" }, ...held.map((s) => ({ s, talk: true }))); return out;
}
const sized = (r: Row) => "head" in r ? r.note ? HEAD + 18 : HEAD : r.talk ? TALK : PAPER;
/** What a bar shows: where it ended, and with a finding picked, where that held and where it did not. */
export function marksOf(r: Reading, f: Found | undefined): Map<string, string> { const out = new Map<string, string>(), put = (source: string, m: string) => out.set(source, `${out.get(source) ?? ""} ${m}`.trim()); if (f) { for (const p of f.done) put(p.source, `+${p.at}`); for (const p of f.otherwise) put(p.source, `-${p.at}`); } else for (const c of r.cases) if (c.endAt) put(c.endAt.source, `.${c.endAt.at}`); return out; }
const STATE: Record<Source["state"], string> = { waiting: "Waiting", reading: "Reading", read: "", failed: "Not read" };
const parts = (s: Source) => s.parts ? many(s.parts.n, s.parts.of.slice(0, -1)) : "";

export function Files({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const at = reading.use((s) => s.at)!, file = reading.use((s) => s.file), pick = reading.use((s) => s.pick), holder = useRef<HTMLDivElement>(null), rows = useMemo(() => rowsOf(at), [at.sources]), f = pick ? at.found.find((x) => x.id === pick) : undefined, marks = useMemo(() => marksOf(at, f), [at.cases, f]), most = useMemo(() => Math.max(1, ...at.sources.map((s) => length(s.strip))), [at.sources]);
  const size = useMemo(() => { const all = rows.map(sized); return (i: number) => all[i]!; }, [rows]), w = useWindow(scroller, holder, rows.length, size), focus = useRef(false), going = sending.use((s) => s[at.name]);
  const index = rows.findIndex((r) => "s" in r && r.s.id === file); useEffect(() => { w.show(index); if (focus.current) { focus.current = false; holder.current?.querySelector<HTMLElement>(`[data-file="${CSS.escape(file)}"]`)?.focus({ preventScroll: true }); } }, [file]);
  const keys = (e: KeyboardEvent) => { const way = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0; if (!way) return; e.preventDefault(); for (let i = index + way; i >= 0 && i < rows.length; i += way) { const r = rows[i]!; if ("s" in r) { focus.current = true; show(r.s.id); return; } } };
  const open = (id: string) => { show(id); reading.set({ files: false, tab: "page" }); }, first = rows.find((r): r is { s: Source; talk: boolean } => "s" in r)?.s.id;
  return <div ref={holder} className="rd-files" onKeyDown={keys} role="group" aria-label="Files">
    <div style={{ height: w.before }} />
    {rows.slice(w.from, w.to).map((r) => { if ("head" in r) return <h2 key={r.head.replace(/^\d+ /, "")} className="rd-files-head" style={{ height: sized(r) }}>{r.head}{r.note && <small>{r.note}</small>}</h2>;
      const { s, talk } = r, m = marks.get(s.id), on = s.id === file, tab = on || (index < 0 && s.id === first) ? 0 : -1;
      return talk ? <button key={s.id} type="button" data-file={s.id} tabIndex={tab} aria-current={on || undefined} className={cx("rd-talk", !!f && !m && "rd-apart", s.state !== "read" && "rd-soon")} style={{ height: TALK }} onClick={() => open(s.id)}><span className="rd-at">{brief(s.title)}</span>{s.strip && s.state === "read" ? <Bar strip={s.strip} most={most} marks={m ?? ""} /> : <small>{STATE[s.state]}</small>}{f && m && <span className="sr">{m.includes("-") ? "not so here" : "so here"}</span>}</button>
        : <button key={s.id} type="button" data-file={s.id} tabIndex={tab} aria-current={on || undefined} className={cx("rd-paper", !!f && !f.written.some((p) => p.source === s.id) && "rd-apart", s.state !== "read" && "rd-soon")} style={{ height: PAPER }} onClick={() => open(s.id)}><FileMark sort={sortOf(s.file)} /><span><b>{s.title}</b><small>{STATE[s.state] || parts(s)}{s.state === "failed" && s.says ? `: ${s.says}` : ""}</small></span></button>; })}
    <div style={{ height: w.after }} />
    {going && going.done < going.of && <p className="rd-sending" role="status">Bringing in {going.done + 1} of {going.of}</p>}
    {!!going?.failed.length && <div className="rd-sending" role="alert"><p>{many(going.failed.length, "file")} not brought in</p><ul>{going.failed.map((x, i) => <li key={i}>{x.path}: {x.says}</li>)}</ul></div>}
    {!at.sources.length && !going && <p className="rd-none">Nothing brought yet. Drop files anywhere here.</p>}
  </div>;
}
