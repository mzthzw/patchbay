import { Fragment, memo, useMemo, useState } from "react";
import { data, nameOf, platform } from "../data/state.ts";
import { cx, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Mark } from "../ui/Mark.tsx";
import type { Carry, How } from "./shapes.ts";
import { count, groupsOf, heavy, HOWS, howName, shownKids, waysIn, type Row } from "./ways.ts";

/** A cord from the part to the way it goes. One that ends short goes nowhere. */
const Jacks = memo(function Jacks({ on }: { on: Set<How> }) { const last = Math.max(...HOWS.map((h, i) => on.has(h.id) ? i : 0)); return <span className="out-jacks" aria-hidden><i className={cx("out-cord", last === 3 && "out-cord-cut")} style={{ width: `${last * 25 + 12.5}%` }} />{HOWS.map((h) => <span key={h.id} data-how={h.id} className={on.has(h.id) ? "out-in" : undefined} />)}</span>; });
const Says = ({ c }: { c: Carry }) => <span className="out-says"><span><span className="out-how">{howName(c.how)}{c.says && ". "}</span>{c.part && <b>{c.part}</b>}{c.part && c.says && <span className="out-dot"> · </span>}{c.says}</span>{c.so && <span className="out-so">{c.so}</span>}</span>;

function Line({ row, kid, open, turn }: { row: Row; kid?: boolean; open?: boolean; turn?: (() => void) | undefined }) {
  const id = row.carry.platform, ways = useMemo(() => row.kids.length && !open ? waysIn(row) : new Set<How>([row.carry.how]), [row, open]);
  return <div className={cx("out-line", kid && "out-line-kid", heavy(row.carry) && "out-line-heavy")}>
    <span className="out-part">{turn ? <button type="button" className="out-turn" aria-expanded={open} onClick={turn}><Icon name="right" size={14} /><span>{row.name}</span><small>{row.kids.length}</small></button> : <span className="out-name">{row.name}</span>}{id && <Mark logo={platform(id)?.logo} name={nameOf(id)} size={16} beside />}</span>
    <Jacks on={ways} />{row.carry.says || row.carry.part ? <Says c={row.carry} /> : <span className="out-says">{many(row.kids.length, "part")}</span>}
  </div>;
}
/** Every part of the agent, and how it goes to one target. */
export function Carried({ carries, logo }: { carries: Carry[]; logo?: string }) {
  const b = data.use((s) => s.agent?.blueprint), platforms = data.use((s) => s.platforms), groups = useMemo(() => groupsOf(carries, b, nameOf), [carries, b, platforms]), n = useMemo(() => count(carries), [carries]), [open, setOpen] = useState<Record<string, boolean>>({}), folds = groups.flatMap((g) => g.rows).filter((r) => r.kids.length), all = folds.length > 0 && folds.every((r) => open[r.at]);
  return <div className="out-field" data-for={logo}>
    <div className="out-line out-head"><span className="out-part">{folds.length > 0 && <button type="button" className="text" onClick={() => setOpen(Object.fromEntries(folds.map((r) => [r.at, !all])))}>{all ? "Fold all" : "Open all"}</button>}</span><span className="out-jacks-head">{HOWS.map((h) => <span key={h.id} title={h.about}><b>{n[h.id]}</b>{h.says}</span>)}</span><span /></div>
    {groups.map((g) => <section key={g.id}><h3>{g.says}</h3>{g.rows.map((r) => { const is = !!open[r.at]; return <Fragment key={r.at}><Line row={r} open={is} turn={r.kids.length ? () => setOpen((o) => ({ ...o, [r.at]: !is })) : undefined} />{shownKids(r, is).map((k) => <Line key={k.at} row={k} kid />)}</Fragment>; })}</section>)}
  </div>;
}
