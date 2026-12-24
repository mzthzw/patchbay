import { startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api, type Hit } from "../data/api.ts";
import { data, platform } from "../data/state.ts";
import { useSmall } from "../data/ui.ts";
import { go, parse } from "../lib/route.ts";
import { cx, does } from "../lib/words.ts";
import { Icon } from "../ui/Icon.tsx";
import { Mark } from "../ui/Mark.tsx";
import { books, callsAs, finder, gather, near, shut, type Found } from "./finder.ts";
import { ahead } from "./load.ts";
import { house } from "./state.ts";

const ORDER = ["Places", "Agents", "Do", "Platforms", "Calls", "Rules", "Settings"], MOST: Record<string, number> = { Platforms: 6, Calls: 8, Agents: 8, Rules: 6, Settings: 6 };

export function Finder() {
  const on = finder.use((s) => s.open), box = useRef<HTMLDialogElement>(null), [n, again] = useState(0);
  useEffect(() => { const el = box.current!; if (on && !el.open) { again((x) => x + 1); el.showModal(); } else if (!on && el.open) el.close(); }, [on]);
  return <dialog ref={box} className="finder" aria-label="Search" onClose={shut} onClick={(e) => { if (e.target === e.currentTarget) shut(); }}>{n > 0 && <Inside key={n} />}</dialog>;
}

function Inside() {
  const scope = finder.use((s) => s.scope), agents = data.use((s) => s.agents), platforms = data.use((s) => s.platforms), small = useSmall(), [q, setQ] = useState(""), [pick, setPick] = useState(0), [hits, setHits] = useState<{ q: string; list: Hit[] }>({ q: "", list: [] }), said = useDeferredValue(q), rules = books.use((s) => s.all), options = house.use((s) => s.at?.options); useEffect(() => { if (q && scope !== "agents") gather(); }, [!q, scope]); const field = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!(small && scope === "menu")) field.current?.focus(); }, [small, scope]);
  useEffect(() => { const words = q.trim(); if (words.length < 3 || scope === "agents") { setHits({ q: "", list: [] }); return; } const stop = new AbortController(), t = setTimeout(() => api.find({ q: words, limit: 8 }, stop.signal).then((l) => startTransition(() => setHits({ q: words, list: l })), () => {}), 140); return () => { clearTimeout(t); stop.abort(); }; }, [q, scope]);
  const found = useMemo(() => {
    const all = [...near(said, scope), ...callsAs(hits.q && said.trim().startsWith(hits.q.slice(0, 3)) ? hits.list : [])]; const by = new Map<string, Found[]>(); for (const f of all) { const l = by.get(f.group) ?? by.set(f.group, []).get(f.group)!; if (l.length < (MOST[f.group] ?? 20)) l.push(f); }
    // With words typed, the group with the best answer comes first.
    const best = (g: string) => by.get(g)![0]!.score, groups = [...by.keys()].sort((a, b) => said.trim() ? (a === "Calls" ? 1 : b === "Calls" ? -1 : best(b) - best(a)) : ORDER.indexOf(a) - ORDER.indexOf(b)); return groups.map((g) => ({ g, list: by.get(g)! }));
  }, [said, scope, hits, agents, platforms, rules, options]);
  const flat = found.flatMap((g) => g.list), at = Math.min(pick, flat.length - 1); useEffect(() => setPick(0), [said]);
  const act = (f: Found | undefined) => { if (!f) return; shut(); if (f.act) f.act(); else if (f.to) go(f.to); };
  const step = (d: number) => { const next = (at + d + flat.length) % flat.length; setPick(next); requestAnimationFrame(() => list.current?.querySelector(`#found-${next}`)?.scrollIntoView({ block: "nearest" })); };
  useEffect(() => { const f = flat[at]; if (f?.to && parse(f.to.split("?")[0]!).screen) ahead(f.to.split("?")[0]!); });
  let i = -1;
  return <div className="finder-in">
    <div className="finder-ask"><Icon name="search" size={18} /><input ref={field} type="search" role="combobox" aria-expanded aria-controls="found" aria-activedescendant={flat.length ? `found-${at}` : undefined} aria-label={scope === "agents" ? "Find an agent" : "Search everything"} placeholder={scope === "agents" ? "Find an agent" : "Agents, platforms, calls, rules, settings"} value={q} autoComplete="off" spellCheck={false} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "ArrowDown") { e.preventDefault(); if (flat.length) step(1); } else if (e.key === "ArrowUp") { e.preventDefault(); if (flat.length) step(-1); } else if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); act(flat[at]); } }} /><button type="button" className="quiet" aria-label="Close" onClick={shut}><Icon name="close" /></button></div>
    <div className="finder-list" id="found" role="listbox" aria-label="Found" ref={list}>
      {found.map(({ g, list }) => <div key={g} role="group" aria-label={g} className="finder-group"><h2 aria-hidden>{g}</h2>{list.map((f) => { const me = ++i; return <a key={f.key} id={`found-${me}`} role="option" aria-selected={me === at} tabIndex={-1} href={f.to ?? "#"} className={cx("found", me === at && "found-on")} onPointerMove={() => { if (me !== at) setPick(me); }} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); act(f); }}>
        {f.logo ? <Mark logo={f.logo} name={f.title} size={22} beside /> : f.marks ? <span className="found-jack found-jack-on" aria-hidden /> : <span className="found-jack" aria-hidden />}
        <span className="found-words"><b>{f.title}</b>{f.sub && <span>{f.sub}</span>}</span>
        {f.marks && <span className="marks">{f.marks.slice(0, 4).map((p) => <Mark key={p} logo={platform(p)?.logo} name={p} size={18} beside />)}</span>}{f.tag && <small>{does(f.tag as never)}</small>}</a>; })}</div>)}
      {!flat.length && <p className="finder-none">Nothing called “{said.trim()}”.</p>}
    </div>
    <p className="sr" role="status">{said.trim() ? `${flat.length} found` : ""}</p>
  </div>;
}
