import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { cx, many } from "../lib/words.ts";
import { useWindow } from "../lib/window.ts";
import { Copy } from "../ui/Copy.tsx";
import { Icon } from "../ui/Icon.tsx";
import { langOf, tokens, type Token } from "./tokens.ts";

const HIGH = 20;
const One = memo(function One({ n, line, lit }: { n: number; line: Token[]; lit: boolean }) { return <div className={cx("code-line", lit && "code-lit")}><span className="code-n" aria-hidden>{n}</span><code>{line.map(([t, s], i) => t ? <span key={i} className={`code-${t}`}>{s}</span> : s)}</code></div>; });
/** One file, with its lines numbered. Only the lines in view are made. */
export function Code({ path, text, find = true }: { path: string; text: string; find?: boolean }) {
  const box = useRef<HTMLDivElement>(null), holder = useRef<HTMLDivElement>(null), all = useMemo(() => tokens(text.replace(/\n$/, ""), langOf(path)), [path, text]), wide = useMemo(() => text.split("\n").reduce((m, l) => Math.max(m, l.length), 0), [text]);
  const w = useWindow(box, holder, all.length, HIGH), [q, setQ] = useState(""), late = useDeferredValue(q), hits = useMemo(() => { const s = late.trim().toLowerCase(); return s ? text.split("\n").flatMap((l, i) => l.toLowerCase().includes(s) ? [i] : []) : []; }, [text, late]), [at, setAt] = useState(0), here = hits[Math.min(at, hits.length - 1)];
  useEffect(() => { box.current?.scrollTo(0, 0); setAt(0); }, [path]); useEffect(() => setAt(0), [late]); useEffect(() => { if (here !== undefined) w.show(here, true); }, [here]);
  const next = (by: number) => hits.length && setAt((i) => (i + by + hits.length) % hits.length), keys = (e: KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); next(e.shiftKey ? -1 : 1); } else if (e.key === "Escape" && q) { e.stopPropagation(); setQ(""); } };
  return <div className="code"><div className="code-top"><span className="code-path">{path}</span>{find && <span className="code-find"><Icon name="search" size={14} /><input type="search" value={q} aria-label={`Find in ${path}`} placeholder="Find in this file" autoComplete="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} onKeyDown={keys} /><span className="code-hits" role="status">{late.trim() ? hits.length ? `${Math.min(at, hits.length - 1) + 1} of ${hits.length}` : "None" : ""}</span>{hits.length > 1 && <><button type="button" className="quiet" aria-label="The one before" onClick={() => next(-1)}><Icon name="up" /></button><button type="button" className="quiet" aria-label="The next one" onClick={() => next(1)}><Icon name="down" /></button></>}</span>}<Copy text={text} what={path} /></div>
    <div ref={box} className="code-box" tabIndex={0} role="region" aria-label={`${path}, ${many(all.length, "line")}`}><div ref={holder} style={{ minWidth: `calc(${wide}ch + 76px)`, paddingTop: w.before, paddingBottom: w.after }}>{all.slice(w.from, w.to).map((l, i) => <One key={w.from + i} n={w.from + i + 1} line={l} lit={w.from + i === here} />)}</div></div></div>;
}
