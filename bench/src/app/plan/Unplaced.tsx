// What was asked for and found no place in the plan: each in the person's own words, to be given a place or left out.
import { useEffect, useMemo, useRef } from "react";
import { guide, type Plan } from "../../data/guide.ts";
import { data, nameOf } from "../../data/state.ts";
import { many } from "../../lib/words.ts";
import { Icon, Label, Mark, Menu, Pick as Choose } from "../../ui/index.ts";
import { placeAt, placed, placesOf, type Place } from "./placed.ts";

const NONE: Record<string, Place> = {};
const FIELDS = { rule: { says: "The rule", note: "It is told to the agent as it stands here." }, step: { says: "Name of the step", note: "It goes last in the steps. What it does is set on the Flow page." }, person: { says: "Who does it", note: "A name or a team. The agent is told to leave it to them." } } as const;

/** Takes a platform into the plan, or out again, with its place on the board. */
function inPlan(id: string, words: string, on: boolean) {
  const { plan, laid } = guide.get(); if (!plan) return; const at = plan.platforms.findIndex((p) => p.platform === id), auth = data.get().platforms?.find((p) => p.id === id)?.auth[0] ?? "oauth-code";
  if (on === at >= 0) return; const to = on ? plan.platforms.length : at, platforms = on ? [...plan.platforms, { id: `platforms.${id}`, platform: id, name: nameOf(id), says: nameOf(id), why: `Put here by you, for “${words}”`, sure: "said" as const }] : plan.platforms.toSpliced(at, 1);
  data.set((s) => ({ picked: on ? [...s.picked, { id, as: auth === "oauth-code" ? "person" : "service", auth }] : s.picked.filter((p) => p.id !== id) })); guide.set((g) => ({ plan: { ...plan, platforms }, laid: laid > to ? laid + (on ? 1 : -1) : laid, off: g.off.filter((x) => x !== `platforms.${id}`) }));
}
function give(name: string, words: string, to: Place | undefined) {
  const by = placesOf(name), was = by[words]; if (was?.in === "platform" && was.added && !(to?.in === "platform" && to.platform === was.platform)) {
    // Another part may have been put in the same platform. It stays then, and goes with the last of them.
    const heir = Object.entries(by).find(([w, p]) => w !== words && p.in === "platform" && p.platform === was.platform); if (heir) placeAt(name, heir[0], { ...heir[1], added: true } as Place); else inPlan(was.platform, words, false);
  }
  placeAt(name, words, to); if (to?.in === "platform" && to.added) inPlan(to.platform, words, true);
}

/** Draws nothing where all of it found a place. */
export function Unplaced({ name, plan }: { name: string; plan: Pick<Plan, "unplaced"> }) {
  const by = placed.use((s) => s.name === name ? s.by : NONE), all = plan.unplaced ?? [], left = all.filter((u) => !by[u.words]).length;
  if (!all.length) return null;
  return <section id="unplaced" className="sec up" aria-labelledby="unplaced-h"><h2 id="unplaced-h">Not placed yet</h2><p className="note" role="status">{left ? `${left === all.length ? many(left, "part") : `${left} of ${many(all.length, "part")}`} of what you asked for found no place in the plan. ${left === 1 ? "It is" : "They are"} told to the agent in your words, and nothing more is done.` : "All of it has a place now."}</p>
    <ul className="rows">{all.map((u, i) => <Part key={u.words} id={`unplaced-${i}`} name={name} words={u.words} why={u.why} at={by[u.words]} />)}</ul></section>;
}
function Part({ id, name, words, why, at }: { id: string; name: string; words: string; why: string; at: Place | undefined }) {
  const row = useRef<HTMLLIElement>(null), was = useRef(at?.in), kind = at?.in;
  // The field that came is written in next. Where a place was taken back, the keyboard goes on from the button that gives one.
  useEffect(() => { if (was.current === kind) return; was.current = kind; (row.current?.querySelector<HTMLElement>(kind && kind !== "out" ? ".up-under .field" : ".up-do button"))?.focus({ preventScroll: true }); }, [kind]);
  const field = at && at.in !== "platform" && at.in !== "out" ? FIELDS[at.in] : undefined;
  return <li ref={row}><div className="up-row"><div className="row-words"><b>“{words}”</b><span>{at ? tells(at) : why}</span></div>
    <div className="up-do">{at ? <button type="button" className="text" aria-label={`Take back the place of “${words}”`} onClick={() => give(name, words, undefined)}>Take back</button> : <>
      <button type="button" className="text" aria-label={`Leave out “${words}”`} onClick={() => give(name, words, { in: "out" })}>Leave it out</button>
      <Menu label={`Put “${words}” somewhere`} className="button button-2 up-put" items={[{ says: "In a platform", act: () => give(name, words, { in: "platform", platform: "", name: "", added: false }) }, { says: "A rule it keeps to", act: () => give(name, words, { in: "rule", says: words }) }, { says: "A step of the work", act: () => give(name, words, { in: "step", says: words }) }, { says: "A person does it", act: () => give(name, words, { in: "person", says: "" }) }]}>Put it somewhere<Icon name="down" size={14} /></Menu></>}</div></div>
    {at?.in === "platform" && <div className="up-under"><Where id={id} at={at.platform} on={(p) => give(name, words, { in: "platform", platform: p, name: nameOf(p), added: !guide.get().plan?.platforms.some((x) => x.platform === p) })} /></div>}
    {field && at && "says" in at && <div className="up-under"><Label id={id} says={field.says} note={field.note}>{(p) => <input {...p} className="field" value={at.says} placeholder={at.in === "person" ? "A person" : words} autoComplete="off" onChange={(e) => placeAt(name, words, { ...at, says: e.target.value })} />}</Label></div>}</li>;
}
const tells = (p: Place) => p.in === "platform" ? p.platform ? `In ${p.name}. The agent is told to look there.` : "In a platform" : p.in === "rule" ? "A rule it keeps to" : p.in === "step" ? "A step of the work" : p.in === "person" ? "A person does it" : "Left out. The agent is told it is not part of the work.";
function Where({ id, at, on }: { id: string; at: string; on: (platform: string) => void }) {
  const all = data.use((s) => s.platforms), mine = guide.use((s) => s.plan?.platforms), options = useMemo(() => { const own = new Set(mine?.map((p) => p.platform)), row = (p: NonNullable<typeof all>[number], group: string) => ({ id: p.id, says: p.name, group, logo: <Mark logo={p.logo} name={p.name} size={18} beside /> }); return [...(all ?? []).filter((p) => own.has(p.id)).map((p) => row(p, "In the plan")), ...(all ?? []).filter((p) => !own.has(p.id)).map((p) => row(p, "All platforms"))]; }, [all, mine]);
  return <Label says="Which platform" id={id}>{(p) => <Choose {...p} search value={at || null} options={options} busy={!all} placeholder="Choose" onChange={on} />}</Label>;
}
