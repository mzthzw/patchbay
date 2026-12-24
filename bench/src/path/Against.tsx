// The agent as it is laid over an earlier version of itself: what came in, what went and what is different, one after another.
// Which version is in the address, so it can be sent to somebody.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { both, counted, type Both, type Known, type Path } from "../../../src/path/index.ts";
import type { PathFull, Version } from "../../../src/server/api.ts";
import { from } from "../app/api.ts";
import { data } from "../data/state.ts";
import { store } from "../lib/store.ts";
import { useParam } from "../lib/route.ts";
import { ago } from "../lib/words.ts";
import { Icon, Menu, Tip, type Item } from "../ui/index.ts";
import { DOCK } from "./Dock.tsx";
import { made, older, paths } from "./data.ts";
import type { Scene } from "./scene.ts";

/** The versions of the agent that is open, newest first. */
const lists = store<{ agent: string; revision: string; all: Version[] | null; bad: string }>({ agent: "", revision: "", all: null, bad: "" });
function useList(agent: string) {
  const l = lists.use((x) => x), revision = data.use((s) => s.name === agent ? s.agent?.revision ?? "" : ""), mine = l.agent === agent;
  useEffect(() => { const had = lists.get(); if (!agent || !revision || had.agent === agent && had.revision === revision && !had.bad) return; lists.set({ agent, revision, bad: "", ...(had.agent === agent ? {} : { all: null }) }); const now = () => { const x = lists.get(); return x.agent === agent && x.revision === revision; }; from.versions(agent).then((all) => { if (now()) lists.set({ all }); }, (e: Error) => { if (now()) lists.set({ bad: e.message }); }); }, [agent, revision]);
  return { all: mine ? l.all : null, bad: mine ? l.bad : "" };
}
/** Where the keyboard goes once what it stood on is not there any more: on to the dock, or back to Compare. */
let next: "dock" | "compare" | null = null; const lost = () => !document.activeElement || document.activeElement === document.body;
function useNext(is: "dock" | "compare", box: RefObject<HTMLElement | null>, on = true) { useEffect(() => { if (!on || next !== is) return; const id = requestAnimationFrame(() => requestAnimationFrame(() => { if (next !== is) return; next = null; if (lost()) box.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true }); })); return () => cancelAnimationFrame(id); }, [on]); }
/** The version it is laid over is chosen here. */
export function Compare({ agent, says, className = "path-all" }: { agent: string; says?: string; className?: string }) {
  const { all, bad } = useList(agent), [rev, set] = useParam("against"), past = all?.slice(1, 13) ?? [], box = useRef<HTMLSpanElement>(null); useNext("compare", box, !says);
  const items: Item[] = past.length ? past.map((v): Item => ({ says: ago(v.at).replace(/^./, (c) => c.toUpperCase()), note: v.why ?? v.says[0] ?? "", ...(rev ? { on: rev === v.revision } : {}), act: () => { if (!rev) next = "dock"; set(v.revision, rev ? "replace" : "push"); } })) : [{ head: bad ? `The versions did not come. ${bad}` : all ? "It has no earlier version yet" : "Looking for its versions" }];
  return <span ref={box} className="path-compare"><Menu label={says ? `${says}. Another version` : "Compare it with an earlier version"} items={items} align="start" className={className}>{says ? <span className="dock-name">{says}</span> : "Compare"}<Icon name="down" size={14} /></Menu></span>;
}

export interface Two { /** The version asked for, or "". */ rev: string; both: Both | null; bad: string; at: number; go: (n: number) => void; /** True where a press meant one of the differences. */ press: (id: string) => boolean; stop: () => void; agent: string }
export function useAgainst(path: Path, on: boolean): Two {
  const [asked, set] = useParam("against"), rev = on ? asked : "", known = paths.use((s) => s.of[path.agent]?.known), [old, setOld] = useState<{ rev: string; path: Path } | null>(null), [bad, setBad] = useState(""), [at, go] = useState(-1);
  useEffect(() => {
    setBad(""); go(-1); if (!rev) return setOld(null); let here = true; const e = encodeURIComponent;
    // Its own names, where the server still has them: a call that is not used any more is called something too.
    const names = fetch(`/api/agents/${e(path.agent)}/path?version=${e(rev)}`).then(async (r) => r.ok ? (await r.json() as PathFull).known : null, () => null);
    void Promise.all([from.version(path.agent, rev), names]).then(async ([v, k]) => { const p = await older(v.blueprint, (k ?? known ?? {}) as Known); if (!here) return; if (p) setOld({ rev, path: p }); else setBad("That version cannot be drawn."); }).catch((x: Error) => { if (here) setBad(x.message); }); return () => { here = false; };
  }, [path.agent, rev]);
  const two = useMemo(() => { if (!old || old.rev !== rev || old.path.agent !== path.agent) return null; const b = both(old.path, path); made(b.path); return b; }, [old, path, rev]);
  useEffect(() => { go((n) => Math.min(n, (two?.order.length ?? 0) - 1)); }, [two]);
  return { rev, both: two, bad, at, go, agent: path.agent, stop: () => { if (asked) set(undefined, "replace"); }, press: (id) => { const n = two?.order.indexOf(id) ?? -1; if (n < 0) return false; go(n); return true; } };
}

/** In the place of the dock while two versions are looked at. */
export function Against({ two, scene, on, small, jack = 0 }: { two: Two; scene: Scene; on: boolean; small: boolean; jack?: number }) {
  const { rev, both: b, bad, at, go } = two, { all } = useList(two.agent), is = on && !!rev, [tall, setTall] = useState(84), box = useRef<HTMLDivElement>(null), high = small ? tall : DOCK.rest, id = b?.order[at], v = all?.find((x) => x.revision === rev), when = v ? ago(v.at) : "an earlier version", n = b?.order.length ?? 0, title = b?.path.stations.find((s) => s.id === id)?.title;
  useNext("dock", box, is); useLayoutEffect(() => { const el = box.current?.firstElementChild as HTMLElement | null; if (el && small) setTall(el.offsetHeight + 1); }); // as high as its words
  useLayoutEffect(() => { if (!is) return; scene.under_(high); return () => scene.under_(0); }, [scene, is, high]);
  useEffect(() => { scene.spot = id ?? null; scene.touch(); if (!id) return; let off = false; scene.reveal([id]); scene.ready(() => { if (!off) scene.show(id); }); return () => { off = true; scene.spot = null; scene.touch(); }; }, [id, scene]);
  if (!is) return null; const step = (by: number) => go(at < 0 ? by > 0 ? 0 : n - 1 : (at + by + n) % n), told = bad ? bad : !b ? "Laying them over each other" : id ? `${title}. ${b.says[id]!.join(". ")}` : counted(b);
  return <div ref={box} className="path-dock" data-on role="group" aria-label="Two versions over each other" style={{ height: high, ...(small ? {} : { paddingRight: jack }) }}><div className="dock-row dock-two">
    <Compare agent={two.agent} says={`Now, over ${when}`} className="dock-cases dock-first" />
    <span className="dock-count" title={told} style={small && jack ? { paddingRight: jack } : undefined}>{id && b ? <><b>{at + 1} of {n}: {title}</b> <span>{b.says[id]!.join(". ")}</span></> : <b>{told}</b>}</span>
    {n > 0 && <span className="dock-keys">{([["The difference before", -1, "left"], ["The next difference", 1, "right"]] as const).map(([says, by, icon]) => <Tip key={says} says={says}><button type="button" className="dock-press" aria-label={says} onClick={() => step(by)}><Icon name={icon} /></button></Tip>)}</span>}
    <Tip says="Only as it is now"><button type="button" className="dock-press" aria-label="Only as it is now" onClick={() => { next = "compare"; two.stop(); }}><Icon name="close" /></button></Tip>
  </div><p className="sr" role="status">{told}</p></div>;
}
