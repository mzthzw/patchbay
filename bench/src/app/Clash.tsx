// Two changes to one place, side by side, and a pick for each.
import { useEffect, useState } from "react";
import { clashing, type Clashing } from "../data/save.ts";
import { data, platform } from "../data/state.ts";
import { many } from "../lib/words.ts";
import { Choices } from "../ui/Choice.tsx";
import { Dialog } from "../ui/Float.tsx";
import { placed } from "./told.ts";

const BY: Record<string, string> = { page: "on another page", terminal: "in the terminal", file: "in the file", guide: "in the guide", "coding agent": "by the coding agent", chat: "in the chat" }, MOST = 5;
/** What one side says, a line for each part of it. */
const side = (lines: string[]) => [...lines.slice(0, MOST).map((l) => l.length > 180 ? `${l.slice(0, 180)}…` : l), ...(lines.length > MOST ? [`and ${many(lines.length - MOST, "other thing")}`] : [])].join("\n");
const called = (id: string) => { const p = data.get().parts; return platform(id)?.name ?? [...(p?.fronts ?? []), ...(p?.hosts ?? []), ...(p?.models ?? [])].find((x) => x.id === id)?.name; };

export function ClashDialog() {
  const at = clashing.use((s) => s.at), [last, keep] = useState<Clashing | null>(null), [theirs, set] = useState<ReadonlySet<string>>(new Set()), it = at ?? last; useEffect(() => { if (at) { keep(at); set(new Set()); } }, [at]);
  if (!it) return null; const all = it.whole ? [""] : it.places.map((p) => p.place), left = all.every((p) => theirs.has(p));
  const put = (place: string, to: "mine" | "theirs") => set((s) => { const next = new Set(s); if (to === "theirs") next.add(place); else next.delete(place); return next; });
  return <Dialog open={!!at} close={() => at?.done(null)} keep title={`${it.now.blueprint.title} was changed in two places at once`} note={`${it.by && BY[it.by] ? `The same part was changed ${BY[it.by]}` : "The same part was changed somewhere else"} before yours was saved. Nothing of yours has been saved yet.`}
    foot={<><button type="button" className="button" onClick={() => at?.done(left ? null : it.whole ? [] : [...theirs])}>{left ? "Keep what is there" : "Save"}</button>{!left && <button type="button" className="button button-2" onClick={() => at?.done(null)}>Keep what is there</button>}</>}>
    {it.whole ? <Choices className="clash" label="Which to keep" value={theirs.has("") ? "theirs" : "mine"} onChange={(v) => put("", v)} options={[{ id: "mine", says: "Yours", note: side(it.places.flatMap((p) => p.mine.map((l) => `${placed(p.place, it.now.blueprint, called)}: ${l}`))) }, { id: "theirs", says: "What is there now", note: side(it.places.flatMap((p) => p.theirs.map((l) => `${placed(p.place, it.now.blueprint, called)}: ${l}`))) }]} />
      : <div className="clash">{it.places.map((p) => { const says = placed(p.place, it.now.blueprint, called); return <section key={p.place}><h3>{says}</h3><Choices label={says} value={theirs.has(p.place) ? "theirs" : "mine"} onChange={(v) => put(p.place, v)} options={[{ id: "mine", says: "Yours", note: side(p.mine) }, { id: "theirs", says: "What is there now", note: side(p.theirs) }]} /></section>; })}</div>}</Dialog>;
}
