// The settings that belong to one step, under its main work. What the usual value is stays in sight, and one press goes back to it.
import { useEffect, useMemo, useState } from "react";
import { said } from "../../../src/options/kinds.ts";
import { doesOf, set, shown } from "../../../src/options/shown.ts";
import type { Group, Shown } from "../../../src/options/types.ts";
import { house, loadHouse } from "../app/state.ts";
import { blank, filled, ready, Value } from "../app/Value.tsx";
import { telling, useCalls } from "../data/calls.ts";
import { change, data, nameOf } from "../data/state.ts";
import { diff } from "../lib/patch.ts";
import { cx, many } from "../lib/words.ts";
import { Icon, NumberField, Pick, SavedLine, Switch } from "../ui/index.ts";

const NONE: Shown[] = [], cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), low = (s: string) => /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s, same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b), empty = (v: unknown) => v === null || v === undefined || (Array.isArray(v) && !v.length) || (typeof v === "object" && !Object.keys(v as object).length);
/** Every setting of these groups that applies to this agent as it stands. */
export function useOwn(...groups: Group[]): Shown[] {
  const b = data.use((s) => s.agent?.blueprint), at = house.use((s) => s.at?.house), callOf = useCalls(b, useMemo(() => telling(b), [b])), does = b ? doesOf(b, (id) => callOf(id)?.effect) : [], key = does.join();
  useEffect(() => { if (!house.get().at) void loadHouse(); }, []);
  return useMemo(() => b ? groups.flatMap((g) => shown({ blueprint: b, house: at, does }, { group: g })) : NONE, [b, at, key, groups.join()]);
}
/** The front ends, hosts or kinds a setting is kept under, as its place says. */
export const under = (o: Shown): string[] => /^\w+\[([^\]]+)\]/.exec(o.at)?.[1]?.split("|") ?? [];
const words = (o: Shown, v: unknown) => { const k = o.value; return k.is === "pick" && k.from === "platforms" ? [v].flat().map((x) => nameOf(String(x))).join(", ") : cap(said(k, v)); };
const usually = (o: Shown) => { const v = o.house ? o.house.value : o.usual; return empty(v) ? cap(o.why) : words(o, v); };

/** `list`: which. Those of depth 3 wait behind a line that says how many they are. */
export function Own({ list, head = "Settings" }: { list: Shown[]; head?: string }) {
  const first = list.filter((o) => o.depth < 3 || o.now !== undefined), rest = list.filter((o) => !first.includes(o)), [all, setAll] = useState(false); if (!list.length) return null;
  return <section className="sec"><h2>{head}</h2>{first.length > 0 && <ul className="sets">{first.map((o) => <One key={o.id} o={o} />)}</ul>}
    {rest.length > 0 && <><button type="button" className="text own-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Fewer settings" : first.length ? `${many(rest.length, "more setting")}` : many(rest.length, "setting")}<Icon name={all ? "up" : "down"} size={14} /></button>{all && <ul className="sets">{rest.map((o) => <One key={o.id} o={o} />)}</ul>}</>}</section>;
}
function One({ o }: { o: Shown }) {
  const callOf = useCalls(data.use((s) => s.agent?.blueprint), useMemo(() => telling(data.get().agent?.blueprint), [])), [open, setOpen] = useState(false), [bad, setBad] = useState(""), k = o.value, fixed = !!o.house?.fixed, holds = fixed ? o.house!.value : o.now ?? o.house?.value ?? o.usual, id = `set.${o.id}`, own = o.now !== undefined && !fixed;
  const keep = (v: unknown): string => {
    const b = data.get().agent?.blueprint; if (!b) return ""; try { const next = set({ blueprint: b, house: house.get().at?.house, does: doesOf(b, (x) => callOf(x)?.effect) }, o.id, v); change(diff(b, next.blueprint) as Record<string, unknown>, undefined, next.did); setBad(""); return ""; } catch (e) { const says = cap((e as Error).message); setBad(says); return says; }
  };
  const plain = { id, "aria-describedby": `${id}-about` }, soft = own ? "" : "own-usual", opts = k.is === "choice" ? k.of.map((c) => ({ id: c.id, says: c.label, ...(c.about ? { note: c.about } : {}) })) : [];
  const control = fixed ? <span className="own-says">{words(o, holds)}</span>
    : k.is === "yes/no" ? <Switch label={o.label} says="" on={holds === true} set={(v) => keep(v)} />
    : k.is === "choice" && !k.many ? <Pick {...plain} label={o.label} className={soft} value={typeof holds === "string" ? holds : null} placeholder={cap(o.why)} options={opts} onChange={(v) => keep(v)} wide={280} />
    : k.is === "choice" ? <Pick {...plain} many label={o.label} className={soft} value={Array.isArray(holds) ? holds.map(String) : []} placeholder={cap(o.why)} options={opts} onChange={(v) => keep(v.length ? v : null)} wide={280} />
    : k.is === "number" ? <NumberField {...plain} label={o.label} className={soft} value={typeof holds === "number" ? holds : null} clear placeholder="None" {...(k.least !== undefined ? { least: k.least } : {})} {...(k.most !== undefined ? { most: k.most } : {})} {...(k.step ? { step: k.step } : {})} {...(k.unit && k.unit.length < 12 ? { unit: k.unit } : {})} onChange={(v) => { if (!same(v, holds)) keep(v); }} />
    : k.is === "text" && !k.long ? <SavedLine label={o.label} value={o.now === undefined ? "" : String(o.now)} placeholder={o.house ? words(o, o.house.value) : empty(o.usual) ? k.like ?? "" : words(o, o.usual)} save={(v) => { keep(v.trim() || null); }} />
    : <button type="button" {...plain} className={cx("button button-2 own-open", soft)} aria-expanded={open} aria-label={`${o.label}: ${empty(holds) ? "none" : words(o, holds)}`} onClick={() => setOpen(!open)}><span>{empty(holds) ? "None" : words(o, holds)}</span><Icon name={open ? "up" : "down"} size={14} /></button>;
  return <li id={id} data-share={`setting:${o.id}`} className={cx("own-row", own && "own-set")}><div className="own-words"><b>{o.label}</b><span id={`${id}-about`}>{o.about}</span>
      {(o.cannot ?? []).map((n) => <span key={n.where} className="strong">{n.why}.{n.page && <> <a className="text" href={n.page} target="_blank" rel="noreferrer">The page that says so</a></>}</span>)}{own && o.mind && <span className="strong">{o.mind}.</span>}
      {fixed ? <span>{o.house!.name} has settled this for all its agents.</span> : own && <span className="own-back">Usual: {low(usually(o))} <button type="button" className="text" onClick={() => keep(null)}>Back to it</button></span>}{bad && !open && <span className="strong" role="alert">{bad}</span>}</div>
    <div className="own-control">{control}</div>{open && <Big o={o} from={holds} bad={bad} keep={(v) => { if (!keep(v)) setOpen(false); }} shut={() => { setOpen(false); setBad(""); }} />}</li>;
}
/** What does not fit on a line: a list, a table, a text of several lines. Kept when it is whole. */
function Big({ o, from, bad, keep, shut }: { o: Shown; from: unknown; bad: string; keep: (v: unknown) => void; shut: () => void }) {
  const [v, set_] = useState<unknown>(() => ready(o.value, empty(from) ? blank(o.value) : from));
  return <form className="own-big" onSubmit={(e) => { e.preventDefault(); const x = filled(o.value, v); keep(empty(x) || x === "" ? null : x); }}><Value kind={o.value} value={v} onChange={set_} id={`big.${o.id}`} label={o.label} bad={bad || undefined} /><p className="rl-do"><button type="submit" className="button">Save</button><button type="button" className="button button-2" onClick={shut}>Cancel</button></p></form>;
}
