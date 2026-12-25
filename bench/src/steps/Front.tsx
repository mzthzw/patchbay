// Where people meet the agent: the apps it has, how its first exchange looks in each, and what else there is.
import { useEffect, useMemo, useRef } from "react";
import type { FrontId } from "../../../src/blueprint/types.ts";
import { useSaid } from "../basic/known.ts";
import { addFront, removeFront } from "../data/edit.ts";
import { data, loadParts } from "../data/state.ts";
import { exchange } from "../lib/exchange.ts";
import { useParam } from "../lib/route.ts";
import { useTravel } from "../lib/travel.ts";
import { cx } from "../lib/words.ts";
import { Icon, Mark, Waiting } from "../ui/index.ts";
import { Own, under, useOwn } from "./Own.tsx";
import { Preview } from "./Preview.tsx";

/** The row that slides under a pointer that has not moved is not pointed at, so it stays white. */
function still(list: HTMLElement | null, e: { clientX: number; clientY: number }) {
  if (!list) return; list.dataset.still = ""; const { clientX: x, clientY: y } = e, on = (m: PointerEvent) => { if (Math.abs(m.clientX - x) + Math.abs(m.clientY - y) < 3) return; delete list.dataset.still; removeEventListener("pointermove", on); }; addEventListener("pointermove", on, { passive: true });
}

export default function Front() {
  const said = useSaid(), parts = data.use((s) => s.parts), list = useOwn("front", "voice"), [show, setShow] = useParam("show"), mine = useRef<HTMLUListElement>(null), rest = useRef<HTMLUListElement>(null), b = said?.b, has = b?.fronts.map((f) => f.id) ?? [], sign = has.join();
  useEffect(() => { if (!data.get().parts) void loadParts(); }, []); useTravel(mine, sign); useTravel(rest, sign); const ex = useMemo(() => said && !said.busy ? exchange(said.b, said.k) : null, [said]);
  const h1 = <h1>Where do people talk to it?</h1>; if (!b || !parts || !ex) return <>{h1}<Waiting n={4} tall={58} /></>;
  const on = b.fronts.find((f) => f.id === show) ?? b.fronts[0], about = (id: string) => parts.fronts.find((f) => f.id === id), at = on && about(on.id), others = parts.fronts.filter((f) => !has.includes(f.id));
  const own = on ? list.filter((o) => under(o).includes(on.id) && (!o.of || o.of === on.id)) : [], kept = on ? { ...Object.fromEntries(own.flatMap((o) => { const v = o.house?.fixed ? o.house.value : o.now ?? o.house?.value ?? o.usual, key = /\.options\.(\w+)/.exec(o.at)?.[1]; return key && v !== null ? [[key, v]] : []; })), ...on.options } : {};
  const add = (id: FrontId) => { addFront(id); setShow(id, "replace"); };
  return <>{h1}
    {b.fronts.length > 0 && <ul ref={mine} className="rows">{b.fronts.map((f) => { const c = about(f.id), is = f.id === on?.id; return <li key={f.id} data-key={f.id} id={`fronts.${f.id}`} data-share={`part:fronts.${f.id}`} className="item fr-item"><button type="button" className="row fr-row" aria-pressed={is} onClick={() => setShow(f.id, "replace")}><Mark logo={c?.logo} name={c?.name ?? f.id} size={28} beside /><span className="row-words"><b>{c?.name ?? f.id}</b><span>{c?.does}</span></span></button><button type="button" className="quiet" aria-label={`Take off ${c?.name ?? f.id}`} onClick={() => { removeFront(f.id); if (is) setShow(undefined, "replace"); }}><Icon name="close" /></button></li>; })}</ul>}
    {on && at && <section className="sec" key={on.id}><h2>{at.name}</h2><Preview id={on.id} b={b} ex={ex} set={kept} name={at.name} />{at.needs.length > 0 && <div className="fr-needs"><h3>Needs</h3><ul>{at.needs.map((n) => <li key={n}>{n}</li>)}</ul></div>}</section>}
    {on && <Own key={`own.${on.id}`} list={own} />}
    {others.length > 0 && <section className="sec"><h2>{has.length ? "Add another" : "Choose one"}</h2><ul ref={rest} className="rows">{others.map((c) => <li key={c.id} data-key={c.id}><button type="button" className={cx("row", "fr-add")} onClick={(e) => { still(rest.current, e); add(c.id); }}><Mark logo={c.logo} name={c.name} size={28} beside /><span className="row-words"><b>{c.name}</b><span>{c.does}{c.needs.length ? `. Needs ${c.needs.map((n) => /^(A|An|The|One|Your) /.test(n) ? n.charAt(0).toLowerCase() + n.slice(1) : n).join(" and ")}` : ""}</span></span><span className="row-end">Add</span></button></li>)}</ul></section>}
  </>;
}
