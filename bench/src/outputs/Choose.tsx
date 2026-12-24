import { memo, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { useTravel } from "../lib/travel.ts";
import { ago, cx, many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import type { How, OutRow } from "./shapes.ts";
import { HOWS, KINDS, sayCount, signs } from "./ways.ts";

/** How the parts go there, as one thin line: whole, in code, by the service, and what is missing. */
export const Bar = memo(function Bar({ n }: { n: Record<How, number> }) { return <span className="out-bar" role="img" aria-label={sayCount(n)}>{HOWS.map((h) => n[h.id] > 0 && <i key={h.id} data-how={h.id} style={{ flexGrow: n[h.id] }} />)}</span>; });

/** Everywhere the agent can go. The whole width while nothing is picked; beside what is picked, the same rows drawn together at the left. */
export function Choose({ rows, picked, revision, href, scroller }: { rows: OutRow[]; picked: string; revision: string; href: (id: string) => string; scroller: RefObject<HTMLDivElement | null> }) {
  const box = useRef<HTMLDivElement>(null), rail = !!picked; useTravel(box, rail, scroller);
  useLayoutEffect(() => { if (picked) box.current?.querySelector(`[aria-current]`)?.scrollIntoView({ block: "nearest" }); }, [picked]);
  const keys = (e: KeyboardEvent) => { const step = e.key === "ArrowDown" || (!rail && e.key === "ArrowRight") ? 1 : e.key === "ArrowUp" || (!rail && e.key === "ArrowLeft") ? -1 : 0; if (!step) return; const all = [...box.current!.querySelectorAll<HTMLElement>("a")], next = all[all.indexOf(document.activeElement as HTMLElement) + step]; if (next) { e.preventDefault(); next.focus(); } };
  return <div ref={box} className={cx("out-choose", rail && "out-rail")} onKeyDown={keys}>{KINDS.map((k) => { const own = rows.filter((r) => r.kind === k.id); return own.length > 0 && <section key={k.id} className="out-kind" aria-labelledby={`out-${k.id}`}><h2 id={`out-${k.id}`}>{k.says}</h2><ul className="out-cells">{own.map((r) => <li key={r.id}>
    <Link to={href(r.id)} className="out-cell" aria-current={r.id === picked ? "true" : undefined}><span data-key={`${r.id}/mark`}><Mark logo={r.logo} name={r.name} size={24} beside /></span><span className="out-cell-says"><b data-key={`${r.id}/name`}>{r.name}</b>{rail ? r.written && <small>{r.written.revision === revision ? "Written" : "Written before the last change"}</small> : r.cannot ? <><small className="out-loud">Cannot be written there yet</small><small>{r.cannot}</small></> : <><small>{signs(r)}</small><Bar n={r.carries} /><small className="out-cell-end"><span>{r.carries.not ? `${many(r.carries.not, "part")} not there` : "Every part goes"}</span>{r.written && <span>{r.written.revision === revision ? `Written ${ago(r.written.at)}` : "Written before the last change"}</span>}</small></>}</span></Link>
  </li>)}</ul></section>; })}</div>;
}
