// One station near by, or one line: what comes in, what goes out, what holds there, every way on from it, and what can be
// changed about it there.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { graph, type Path, type Station } from "../../../src/path/index.ts";
import { moveStep, takeStep } from "../app/flow/act.ts";
import { nameOf, platform } from "../data/state.ts";
import { at, STEPS } from "../lib/route.ts";
import { Link } from "../ui/Link.tsx";
import { Mark, Sheet, Switch } from "../ui/index.ts";
import { askFirst, gapOf, spotOf, toGap, toolOf, toStep } from "./edit.ts";
import { kindOf } from "./Over.tsx";

/** The step of the agent where a station is written down. */
export function stepOf(s: Station): string { const head = s.at.split(".")[0]!; return head === "tools" ? "actions" : head === "flows" ? "flow" : head === "rules" || head === "settings" ? "rules" : head === "knowledge" ? "knowledge" : head === "fronts" ? "front" : head === "reach" ? "actions" : "job"; }
const DOES = { stops: "Stops it", asks: "Asks somebody", limits: "Sets a limit", checks: "Checks", sets: "Sets a value", hides: "Hides something", lets: "Lets it through", tells: "Tells somebody" } as const;

export interface NearProps { path: Path; blueprint: Blueprint | null; /** A station, or a line. */ id: string | null; agent: string; close: () => void; go: (id: string) => void }
export function StationSheet({ path, blueprint: b, id, agent, close, go }: NearProps) {
  const s = path.stations.find((x) => x.id === id), l = s ? undefined : path.lines.find((x) => x.id === id), g = graph(path), name = (x: string) => g.by.get(x)?.title ?? x;
  return <Sheet open={!!s || !!l} close={close} title={s ? s.title : l ? `From “${name(l.from)}” to “${name(l.to)}”` : ""}>{s ? <Near key={s.id} {...{ path, s, b, agent, close, go, name }} /> : l && <Between key={l.id} {...{ path, b, agent, close, go, name }} id={l.id} />}</Sheet>;
}
interface Part { path: Path; b: Blueprint | null; agent: string; close: () => void; go: (id: string) => void; name: (id: string) => string }
const Page = ({ s, agent }: { s: Station; agent: string }) => { const step = STEPS.find((x) => x.id === stepOf(s)); return step ? <Link className="button" to={at(agent, step.id)}>Change it in {step.name}</Link> : null; };

function Near({ path, s, b, agent, close, go, name }: Part & { s: Station }) {
  const on = path.lines.filter((l) => l.from === s.id), wrong = s.wrong ?? [], loose = path.loose.filter((l) => l.station === s.id && !(l.level === "stop" && wrong.length)), spot = spotOf(b, s), tool = toolOf(b, s), own = tool && s.at === `tools.${tool.name}`;
  return <div className="path-near">
    <p className="path-near-kind">{s.platform && <Mark logo={platform(s.platform)?.logo} name={nameOf(s.platform)} size={20} beside />}{kindOf(s)}{s.platform ? ` in ${nameOf(s.platform)}` : ""}{s.by === "free" ? ". The model decides whether, and when." : ""}</p>
    {s.says && s.says !== s.title && <p>{s.says}</p>}
    {wrong.length > 0 && <><h3>To mend</h3><ul className="path-near-loose">{wrong.map((x) => <li key={x}>{x.replace(/^[a-z]/, (c) => c.toUpperCase())}</li>)}</ul></>}
    {loose.length > 0 && <ul className="path-near-loose">{loose.map((l) => <li key={l.says}>{l.says}</li>)}</ul>}
    {(s.takes.length > 0 || s.gives.length > 0) && <dl>{s.takes.length > 0 && <div><dt>In</dt><dd>{s.takes.map((t, i) => <span key={t.name}>{i > 0 && ", "}{t.name}{t.from && <> from <button type="button" className="text" onClick={() => go(t.from!)}>{name(t.from)}</button></>}</span>)}</dd></div>}{s.gives.length > 0 && <div><dt>Out</dt><dd>{s.gives.join(", ")}</dd></div>}</dl>}
    {s.holds.length > 0 && <><h3>Holds here</h3><ul>{s.holds.map((h) => <li key={h.id}><span className="path-near-when">{DOES[h.does]}</span>{h.says}</li>)}</ul></>}
    {on.length > 0 && <><h3>Then</h3><ul>{on.map((l) => <li key={l.id}>{l.when ? <span className="path-near-when">{l.when}</span> : null}<button type="button" className="text" onClick={() => go(l.to)}>{name(l.to)}</button></li>)}</ul></>}
    {own && s.effect && s.effect !== "read" && <Switch on={tool.ask === "always"} set={(v) => askFirst(tool.name, s.title, v)} label="Always ask first" says="Somebody always says yes first" note={tool.ask === "never" ? "Now it goes ahead without asking" : undefined} />}
    <div className="path-near-foot">{spot ? <>
      <button type="button" className="button" onClick={() => { close(); toStep(spot); }}>Change this step</button>
      <button type="button" className="button button-2" onClick={() => { close(); toGap({ flow: spot.flow, list: spot.row.list, after: spot.step }); }}>Put a step in after it</button>
      {spot.row.of > 1 && <><button type="button" className="button button-2" disabled={spot.row.i === 0} onClick={() => moveStep(spot.flow, spot.step, -1)}>Earlier</button><button type="button" className="button button-2" disabled={spot.row.i === spot.row.of - 1} onClick={() => moveStep(spot.flow, spot.step, 1)}>Later</button></>}
      <button type="button" className="button button-2" onClick={() => { close(); takeStep(spot.flow, spot.step); }}>Take it out</button>
    </> : <Page s={s} agent={agent} />}</div>
  </div>;
}

/** A line: when it goes this way, and what can be put in on it. */
function Between({ path, b, agent, close, go, name, id }: Part & { id: string }) {
  const l = path.lines.find((x) => x.id === id)!, from = path.stations.find((s) => s.id === l.from), to = path.stations.find((s) => s.id === l.to), gap = gapOf(b, path, l), spot = spotOf(b, from), tool = toolOf(b, to), asks = tool && to && to.at === `tools.${tool.name}` && to.effect && to.effect !== "read";
  return <div className="path-near">
    <p>{l.when ? `It goes this way when: ${l.when}.` : l.free ? "It goes this way when the model decides to." : "It always goes on this way."}</p>
    <ul><li><button type="button" className="text" onClick={() => go(l.from)}>{name(l.from)}</button></li><li><button type="button" className="text" onClick={() => go(l.to)}>{name(l.to)}</button></li></ul>
    {asks && <Switch on={tool.ask === "always"} set={(v) => askFirst(tool.name, to.title, v)} label="Always ask first" says="Somebody always says yes on this way" />}
    <div className="path-near-foot">{gap ? <button type="button" className="button" onClick={() => { close(); toGap(gap); }}>Put something in here</button> : spot && from ? <button type="button" className="button" onClick={() => { close(); toStep(spot); }}>Change where it goes</button> : from && <Page s={to && l.free ? to : from} agent={agent} />}<Link className="button button-2" to={at(agent, "rules")}>Have a rule hold here</Link></div>
    {gap && <small>A step, a question to somebody, a wait or a choice.</small>}
  </div>;
}
