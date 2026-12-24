import { useEffect, useState } from "react";
import { many } from "../lib/words.ts";
import { Choices } from "../ui/Choice.tsx";
import { Dialog } from "../ui/Float.tsx";
import { reading, type Asked } from "./state.ts";

/** Somebody else decided the same thing first, and otherwise. One pick for each. */
export function Both() {
  const at = reading.use((s) => s.both), [last, keep] = useState<Asked | null>(null), [theirs, set] = useState<ReadonlySet<string>>(new Set()), it = at ?? last; useEffect(() => { if (at) { keep(at); set(new Set()); } }, [at]);
  if (!it) return null; const n = it.all.length, all = new Set(it.all.map((m) => m.place)), none = theirs.size === n, put = (place: string, to: "mine" | "theirs") => set((s) => { const next = new Set(s); if (to === "theirs") next.add(place); else next.delete(place); return next; });
  return <Dialog open={!!at} close={() => at?.done(all)} keep title={n === 1 ? "Somebody else decided this too" : `Somebody else decided ${many(n, "of these", "of these")} too`} note={`Theirs was saved first. Pick which ${n === 1 ? "one" : "ones"} to keep. Everything else you decided is kept.`}
    foot={<><button type="button" className="button" onClick={() => at?.done(theirs)}>{none ? "Keep what is there" : "Save"}</button>{!none && <button type="button" className="button button-2" onClick={() => at?.done(all)}>Keep what is there</button>}</>}>
    <div className="rd-both">{it.all.map((m) => <section key={m.place}><h3>{m.title}</h3><Choices label={m.title} value={theirs.has(m.place) ? "theirs" : "mine"} onChange={(v) => put(m.place, v)} options={[{ id: "mine", says: "Yours", note: m.mine }, { id: "theirs", says: "What is there now", note: m.theirs }]} /></section>)}</div></Dialog>;
}
