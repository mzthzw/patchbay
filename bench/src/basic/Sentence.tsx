// A sentence about the agent. What is underlined can be pressed, and is changed where it stands.
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Part, Sentence as S } from "../../../src/basic/types.ts";
import { text } from "../../../src/basic/types.ts";
import { said, type Row } from "../../../src/basic/settled.ts";
import type { Settled } from "../../../src/guide/types.ts";
import { STEPS, where } from "../lib/route.ts";
import { cx } from "../lib/words.ts";
import { change, data, platform } from "../data/state.ts";
import { Float, Mark, useSmall } from "../ui/index.ts";
import { AskAbout, useFilled, type Mark as Filled } from "../talk/index.ts";
import { Link } from "../ui/Link.tsx";
import { advanced } from "./across.ts";
import { Editor } from "./Edit.tsx";
import { Moves } from "./Moves.tsx";

const built = STEPS.map((s) => s.id);
/** The mark that says who put a part in: its own, or the one of what it stands inside. */
function reason(guide: Record<string, unknown> | undefined, id: string): Settled | undefined { for (let at = id; at; at = at.includes(".") ? at.slice(0, at.lastIndexOf(".")) : "") { const m = guide?.[at] as Settled | undefined; if (m) return m; } return undefined; }
const WHO: Record<Row["by"], string> = { guide: "Chosen for you", agent: "Put in by the coding agent", known: "From your own words" };

export function Pressable({ part, s }: { part: Part; s: S }) {
  const [open, setOpen] = useState(false), met = useRef(false), el = useRef<HTMLSpanElement>(null), small = useSmall(), mark = useFilled(part.id), [seen, setSeen] = useState<Filled>(), name = where.use((w) => w.route.agent), m = data.use((d) => reason(d.agent?.blueprint.guide, part.id)), title = part.edit?.ask ?? part.says, id = `${part.id}.field`; met.current ||= open;
  // Looked at, the mark goes; what it said stays in the panel while that is open.
  const press = () => { if (!open) setSeen(mark); mark?.look(); setOpen(!open); }, keys = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); press(); } };
  return <><span ref={el} id={part.id} data-part={part.id} data-share={`part:${part.id}`} role="button" tabIndex={0} aria-haspopup="dialog" aria-expanded={open} className={cx("part", part.own && "part-own", mark?.mark && "part-new", !part.edit && "part-more")} onClick={press} onKeyDown={keys}>
    {part.platform && <span className="part-mark" data-still aria-hidden><Mark logo={platform(part.platform)?.logo} name={part.says} size="1em" beside /></span>}{part.says}</span>
    {met.current && <Float open={open} close={() => setOpen(false)} anchor={el} title={title} wide={small ? "anchor" : 330} most={520} className="basic-panel">
      <div className="basic-in" role={small ? undefined : "dialog"} aria-label={small ? undefined : title}>{!small && <p className="basic-ask">{title}</p>}{part.means && <p className="basic-means">In the system itself, it {part.means}.</p>}
        <Editor part={part} id={id} close={() => setOpen(false)} save={(p) => change(p, undefined, `“${part.says.slice(0, 40)}”`)} />
        {seen ? <p className="basic-why">{`Filled in by ${seen.by}${seen.why ? `. ${said({ says: seen.why.replace(/[.]+$/, "") })}` : "."}`}{seen.was && ` It was “${seen.was}”.`} <button type="button" className="text" onClick={() => { seen.undo(); setOpen(false); }}>{seen.also ? "Undo all of it" : "Undo"}</button></p>
          : m && m.by !== "person" && m.why ? <p className="basic-why">{WHO[m.by as Row["by"]]}. {said({ says: m.why.replace(/[.]+$/, "") })}</p> : null}
        <div className="basic-also"><AskAbout part={part.id} says={`“${part.says.slice(0, 60)}”`} /><Link className="text basic-over" to={advanced(name, { ...s.open, part: part.id }, built)}>More about this in Advanced</Link></div>
      </div>
    </Float>}</>;
}

export const Bits = ({ s }: { s: S }) => <>{s.bits.map((b, i): ReactNode => typeof b === "string" ? b : "id" in b ? <Pressable key={b.id} part={b} s={s} /> : <span key={i} className="theirs">{b.own}</span>)}</>;
/** `as`: "p" in a list of sentences, "job" for the one at the top. */
export function Sentence({ s, className }: { s: S; className?: string }) {
  const first = s.bits.find((b): b is Part => typeof b !== "string" && "id" in b), order = useFilled(first?.id ?? s.id)?.order;
  return <Moves on={text(s)} className={cx("said", className)} {...(order === undefined ? {} : { order })}><p id={first?.id === s.id ? undefined : s.id} data-sentence={s.id}><Bits s={s} /></p></Moves>;
}
