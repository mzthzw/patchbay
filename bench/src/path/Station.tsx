// One station near by: what comes in, what goes out, what holds there and every way on from it.
import { graph, type Path, type Station } from "../../../src/path/index.ts";
import { nameOf } from "../data/state.ts";
import { Link, } from "../ui/Link.tsx";
import { at, STEPS } from "../lib/route.ts";
import { Mark, Sheet } from "../ui/index.ts";
import { platform } from "../data/state.ts";
import { kindOf } from "./Over.tsx";

/** The step of the agent where a station is written down. */
export function stepOf(s: Station): string { const head = s.at.split(".")[0]!; return head === "tools" ? "actions" : head === "flows" ? "flow" : head === "rules" || head === "settings" ? "rules" : head === "knowledge" ? "knowledge" : head === "fronts" ? "front" : head === "reach" ? "actions" : "job"; }

export function StationSheet({ path, id, agent, close, go }: { path: Path; id: string | null; agent: string; close: () => void; go: (id: string) => void }) {
  const s = path.stations.find((x) => x.id === id), g = graph(path), name = (x: string) => g.by.get(x)?.title ?? x, on = s ? path.lines.filter((l) => l.from === s.id) : [], loose = s ? path.loose.filter((l) => l.station === s.id) : [], step = s ? STEPS.find((x) => x.id === stepOf(s)) : undefined;
  return <Sheet open={!!s} close={close} title={s?.title ?? ""}>{s && <div className="path-near">
    <p className="path-near-kind">{s.platform && <Mark logo={platform(s.platform)?.logo} name={nameOf(s.platform)} size={20} beside />}{kindOf(s)}{s.platform ? ` in ${nameOf(s.platform)}` : ""}{s.by === "free" ? ". The model decides whether, and when." : ""}</p>
    {s.says && s.says !== s.title && <p>{s.says}</p>}
    {loose.length > 0 && <ul className="path-near-loose">{loose.map((l) => <li key={l.says}>{l.says}</li>)}</ul>}
    {s.takes.length > 0 && <><h3>Comes in</h3><dl>{s.takes.map((t) => <div key={t.name}><dt>{t.name}</dt><dd>{t.from && g.by.has(t.from) ? <button type="button" className="text" onClick={() => go(t.from!)}>from {name(t.from)}</button> : "from outside"}</dd></div>)}</dl></>}
    {s.gives.length > 0 && <><h3>Goes out</h3><dl>{s.gives.map((x) => <div key={x}><dt>{x}</dt><dd /></div>)}</dl></>}
    {!!s.after?.length && <><h3>First</h3><ul>{s.after.map((a) => <li key={a.station + a.says}><button type="button" className="text" onClick={() => go(a.station)}>{name(a.station)}</button>, {a.says}{a.kind === "value" ? "" : ". Held to by code."}</li>)}</ul></>}
    {s.holds.length > 0 && <><h3>Holds here</h3><ul>{s.holds.map((h) => <li key={h.id}>{h.says}</li>)}</ul></>}
    {on.length > 0 && <><h3>Then</h3><ul>{on.map((l) => <li key={l.id}>{l.when ? <span className="path-near-when">{l.when}</span> : null}<button type="button" className="text" onClick={() => go(l.to)}>{name(l.to)}</button></li>)}</ul></>}
    {step && <p className="path-near-foot"><Link className="button" to={at(agent, step.id)}>Change it in {step.name}</Link></p>}
  </div>}</Sheet>;
}
