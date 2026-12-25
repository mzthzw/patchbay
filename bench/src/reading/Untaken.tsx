import { useId, useLayoutEffect, useRef, useState } from "react";
import { cx, many } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { TAKEN } from "./both.ts";
import { unit } from "./links.ts";
import { plainly } from "./Page.tsx";
import { saysWhen } from "./plain.ts";
import { Quotes } from "./Quotes.tsx";
import { decide, reading } from "./state.ts";
import type { Untaken as One } from "./shapes.ts";

/** A reason as a sentence of its own. */
export const reason = (why: string) => { const s = why.trim().replace(/^./, (c) => c.toUpperCase()); return /[.!?”]$/.test(s) ? s : `${s}.`; };
const Offer = ({ u }: { u: One }) => {
  const at = reading.use((s) => s.at)!, one = unit(at), is = u.decided?.is, acts = useRef<HTMLDivElement>(null), pressed = useRef(false), set = (to: "kept" | "left out" | null, says = "") => { pressed.current = true; decide({ untaken: { [u.id!]: to && { is: to } } }, says); };
  // The press that was used is gone afterwards: whoever is at the keyboard goes on from the one in its place.
  useLayoutEffect(() => { if (!pressed.current) return; pressed.current = false; acts.current?.querySelector("button")?.focus({ preventScroll: true }); }, [is]);
  return <li className={cx("rd-offer", is === "left out" && "rd-out")}><p className="rd-offer-says">{plainly(u.says)}</p>
    <p className="rd-offer-why"><b>{u.by === "reader" ? "Taken back by the reader." : "Not borne out."}</b> {plainly(reason(u.why))}</p>
    {u.when && <p className="rd-offer-why">It was to hold when {saysWhen(u.when)}.</p>}
    {!!(u.done?.length || u.otherwise?.length) && <div className="rd-from"><Quotes says={`Went so${u.count ? `, ${u.count.kept} of ${many(u.count.of, one)}` : ""}`} list={u.done ?? []} at={at} /><Quotes says="Went otherwise" list={u.otherwise ?? []} at={at} /></div>}
    {u.id && <div className="rd-acts" ref={acts}>{is ? <button type="button" className="rd-is" aria-label={`${TAKEN(is)}. Take it back: ${u.says}`} onClick={() => set(null)}>{is === "kept" && <Icon name="check" size={14} />}{TAKEN(is)}</button> : <><button type="button" className="button button-2" aria-label={`Leave it: ${u.says}`} onClick={() => set("left out", "Left")}>Leave it</button><button type="button" className="button button-2" aria-label={`Take it in anyway: ${u.says}`} onClick={() => set("kept", "Taken in")}>Take it in anyway</button></>}</div>}</li>;
};
export const Offers = ({ list }: { list: One[] }) => <ul className="rd-offers">{list.map((u, i) => <Offer key={u.id ?? i} u={u} />)}</ul>;
/** What the reader offered that is no finding, each with why. Closed until somebody asks. */
export function Untaken() {
  const list = reading.use((s) => s.at!.untaken), [open, setOpen] = useState(false), id = useId(); if (!list?.length) return null; const taken = list.filter((u) => u.decided?.is === "kept").length;
  return <section className="rd-untaken"><h3><button type="button" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}><Icon name="right" size={14} /><span>Offered and not taken</span><span className="rd-of">{list.length}{taken > 0 && `, ${taken} taken in`}</span></button></h3>{open && <div id={id} className="rd-untaken-in"><p className="rd-offer-why">The reader suggested these. None is used unless you take it in.</p><Offers list={list} /></div>}</section>;
}
