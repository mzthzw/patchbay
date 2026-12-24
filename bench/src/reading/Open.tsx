import { useState } from "react";
import { cx } from "../lib/words.ts";
import { useSaved } from "../ui/Fields.tsx";
import { decide, reading } from "./state.ts";
import type { Open } from "./shapes.ts";

const FEW = 3;
function One({ o }: { o: Open }) {
  const own = !!o.answer && !o.choices?.includes(o.answer), [other, setOther] = useState(own || !o.choices?.length), id = `rd-open-${o.id}`, set = (a: string | null) => decide({ open: { [o.id]: a } }), f = useSaved(own ? o.answer! : "", (v) => set(v.trim() || null), 700, id);
  return <li className="rd-question" data-key={`open-${o.id}`}><fieldset><legend>{o.says}</legend><p>{o.why}</p>
    {o.choices && <div className="rd-choices">{o.choices.map((c) => <button key={c} type="button" className="rd-choice" aria-pressed={o.answer === c} onClick={() => { setOther(false); set(o.answer === c ? null : c); }}><span className="rd-round" aria-hidden />{c}</button>)}<button type="button" className="rd-choice" aria-pressed={other} onClick={() => setOther(!other)}><span className="rd-round" aria-hidden />Something else</button></div>}
    {other && <input id={id} className="field" aria-label={o.says} value={f.value} placeholder="Your answer" autoComplete="off" onChange={(e) => f.onChange(e.target.value)} onBlur={f.onBlur} />}</fieldset></li>;
}
/** What the files never settle, a few at a time, once the reading is done. */
export function Questions() {
  const open = reading.use((s) => s.at!.open), done = reading.use((s) => s.at!.state === "done"), [from, setFrom] = useState(0); if (!done || !open.length) return null; const some = open.slice(from, from + FEW), after = Math.min(FEW, open.length - from - FEW);
  return <section className="rd-questions" aria-labelledby="rd-open"><div className="rd-group" data-key="group-open"><h3 id="rd-open">Still not known</h3><p>None of the files say. What you leave is asked again later.</p></div><ul>{some.map((o) => <One key={o.id} o={o} />)}</ul>
    {open.length > FEW && <div className={cx("rd-acts")}>{from > 0 && <button type="button" className="button button-2" onClick={() => setFrom(from - FEW)}>Back</button>}{after > 0 && <button type="button" className="button button-2" onClick={() => setFrom(from + FEW)}>{after === 1 ? "One more" : `${after} more`}</button>}</div>}
  </section>;
}
