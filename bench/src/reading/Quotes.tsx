// Words from the files, wherever a finding or an offer shows what it rests on.
import { useState } from "react";
import { plainly } from "./Page.tsx";
import { reading, show } from "./state.ts";
import type { Passage, Reading } from "./shapes.ts";

/** The file a passage stands in, and the place in it. */
export const where = (at: Reading, p: Passage) => { const s = at.sources.find((x) => x.id === p.source); return `${s?.title ?? p.source}${p.at ? s?.strip ? ` at ${p.at}` : `, ${p.at}` : ""}`; };
const see = (p: Passage) => { show(p.source, p.at, true); reading.set({ tab: "page" }); };

/** Words from a file, and where they stand. Going there is a press. */
export function Quote({ p, at }: { p: Passage; at: Reading }) { const here = reading.use((s) => s.file === p.source && s.seek?.at === p.at); return <button type="button" className="rd-quote" aria-current={here || undefined} onClick={() => see(p)}><q>{plainly(p.words)}</q><small>{where(at, p)}</small></button>; }
export function Quotes({ says, list, at }: { says: string; list: Passage[]; at: Reading }) {
  const [all, setAll] = useState(false); if (!list.length) return null; const some = all ? list : list.slice(0, 2);
  return <section><h4>{says}</h4>{some.map((p) => <Quote key={p.source + p.at + p.words} p={p} at={at} />)}{list.length > 2 && <button type="button" className="text" onClick={() => setAll(!all)}>{all ? "Show fewer" : `${list.length - 2} more`}</button>}</section>;
}
