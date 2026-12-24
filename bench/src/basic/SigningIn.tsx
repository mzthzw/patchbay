// Signing in: each system it works in, what it will see and do there, and one thing to press.
import { useEffect, useMemo, useState } from "react";
import { doors, type Door } from "../../../src/basic/signin.ts";
import { listed } from "../../../src/basic/words.ts";
import { change, notice } from "../data/state.ts";
import { ago } from "../lib/words.ts";
import { Sure } from "../ui/index.ts";
import { Failed } from "../ui/Parts.tsx";
import { leave, loadSigned, signed } from "./joined.ts";
import { from } from "../app/api.ts";
import type { Said } from "./known.ts";
import { DoorMark, Letter, useStart } from "./Letter.tsx";
import { Sentence } from "./Sentence.tsx";

export function SigningIn({ said }: { said: Said }) {
  const name = said.b.name, got = signed.use((s) => s.name === name ? s : null), all = useMemo(() => doors(said.b, said.k, got?.all ?? []), [said.b, said.k, got?.all]), [open, setOpen] = useState<{ n: string; at: "ask" | "self" } | null>(null), [last, setLast] = useState(open); if (open && open !== last) setLast(open);
  useEffect(() => { void loadSigned(name); }, [name]);
  const shown = all.find((d) => d.n === last?.n);
  if (!all.length) return <><h1>Signing in</h1><p className="basic-lead">It works in no other system yet. When the job names one, it stands here.</p></>;
  return <><h1>Signing in</h1><p className="basic-lead">Nothing here has to be done to make it or to try it. Until you sign in, it works on made-up records. A sign-in is kept on this computer and does not go along when you take the agent away.</p>
    {got?.bad && !got.all ? <Failed says={got.bad} again={() => void loadSigned(name)} /> : null}
    {got?.all && <Practice all={all} />}
    <ul className="doors">{all.map((d) => <Row key={d.n} door={d} busy={!got?.all && !got?.bad} open={(at) => setOpen({ n: d.n, at })} />)}</ul>
    {shown && <Letter key={shown.n} said={said} door={shown} open={!!open} first={last!.at} close={() => setOpen(null)} />}
  </>;
}

const isIn = (d: Door) => d.standing === "in" || d.connection?.state === "connected" && d.connection.whose === d.use.as;
/** Practice is where all of them are until somebody signs in, so it is said once and chosen once. */
function Practice({ all }: { all: Door[] }) {
  const out = all.filter((d) => !isIn(d)), left = out.filter((d) => d.use.on !== "practice"); if (!out.length) return null;
  const which = out.length === all.length ? all.length === 1 ? `${out[0]!.name} is` : "All of them are" : `${listed(out.map((d) => d.name))} ${out.length > 1 ? "are" : "is"}`;
  return <p className="doors-now">{which} on practice for now{left.length ? ". " : ", as you chose. You can still sign in at any time."}{left.length > 0 && <button type="button" className="text" onClick={() => change({ platforms: Object.fromEntries(left.map((d) => [d.n, { on: "practice" }])) }, "On practice for now")}>Leave {out.length > 1 ? "them" : "it"} there for now</button>}</p>;
}

function Row({ door: d, busy, open }: { door: Door; busy: boolean; open: (at: "ask" | "self") => void }) {
  const s = useStart(d, () => {}), chosen = d.use.on === "practice", inside = isIn(d), [checking, setChecking] = useState(false);
  const look = async () => { if (checking) return; setChecking(true); try { await from.check(d.platform); await loadSigned(signed.get().name); notice(`${d.name} was asked again`); } catch (e) { notice(`Not checked. ${e instanceof Error ? e.message : e}`, { bad: true }); } setChecking(false); };
  useEffect(() => { if (d.standing === "in") s.clear(); }, [d.standing]);
  const again = d.standing === "broken" || d.standing === "waiting", main = d.press === "one" ? <button type="button" className={chosen ? "button button-2" : "button"} aria-disabled={s.busy} onClick={() => void s.go({})}>{again ? "Sign in again" : `Sign in to ${d.name}`}</button>
    : d.press === "made" ? <button type="button" className={chosen ? "button button-2" : "button"} aria-haspopup="dialog" onClick={() => open(d.administrator ? "ask" : "self")}>{d.administrator ? "Ask somebody to let it in" : again ? "Sign in again" : `Sign in to ${d.name}`}</button> : null;
  return <li className="door" id={`door.${d.n}`} data-part={`platforms.${d.n}.sign-in`}>
    <div className="door-who"><DoorMark door={d} /><h2>{d.name}</h2></div>
    <div className="door-does">{d.here.length ? d.here.map((x) => <Sentence key={x.id} s={x} />) : <p className="said">It does nothing in {d.name} yet.</p>}{d.mind && (d.use.as !== "service" || d.connection?.apart) && <p className="note">{d.mind}</p>}</div>
    <div className="door-do">
      <p className="door-says" role="status">{busy ? "" : <>{d.says}{d.standing === "in" && d.connection?.checked && ` Checked ${ago(d.connection.checked)}.`}{inside && d.connection?.to !== "sandbox" && " Trying it still uses made-up records."}</>}</p>
      {!busy && (inside ? <div className="door-more"><button type="button" className="text" aria-disabled={checking} onClick={() => void look()}>{checking ? "Checking" : "Check it"}</button><Sure says="Sign out" ask={`Sign out of ${d.name}? What was kept for it on this computer is removed.`} yes="Sign out" act={() => void leave(d.platform, d.use.as, d.name)} /></div> : <>
        {main ?? <p className="note">How {d.name} lets something in is not written down here yet, so practice is all there is for now.</p>}
      </>)}
      {s.bad && <p className="note note-bad" role="alert">It did not work. {s.bad}</p>}
      {s.open && <p className="note" role="status">{d.name} is open in another window. Come back when you have said yes there. <a className="text" href={s.open} target="_blank" rel="noreferrer">Open it again</a></p>}
      {s.code && <p className="note" role="status">Open <a className="text" href={s.code.at} target="_blank" rel="noreferrer">the page of {d.name}</a> and type <b className="door-code">{s.code.code}</b></p>}
    </div>
  </li>;
}
