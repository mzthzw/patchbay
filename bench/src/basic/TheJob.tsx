// The job: what it does, when and for whom, as sentences. Below them what was settled without asking, and what Advanced has.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { open as left, said as why, settled, type Row } from "../../../src/basic/settled.ts";
import { idle, nextAsk } from "../../../src/basic/missing.ts";
import { text, type About, type Sentence as S } from "../../../src/basic/types.ts";
import { keep } from "../../../src/guide/parts.ts";
import { change, data } from "../data/state.ts";
import { guide, look } from "../data/guide.ts";
import { go, STEPS } from "../lib/route.ts";
import { useTravel } from "../lib/travel.ts";
import { many } from "../lib/words.ts";
import { Answer } from "../steps/Guide.tsx";
import { Label } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { advanced } from "./across.ts";
import { onPage, plainly, type Said } from "./known.ts";
import { Pressable, Sentence } from "./Sentence.tsx";

export const built = STEPS.map((s) => s.id);
const HEADS: { id: string; says: string; of: About[] }[] = [{ id: "when", says: "When", of: ["when"] }, { id: "who", says: "For whom", of: ["who"] }, { id: "reads", says: "What it reads", of: ["reads"] }, { id: "does", says: "What it does", of: ["does"] }, { id: "work", says: "How it goes about it", of: ["work"] }, { id: "knows", says: "What it knows", of: ["knows"] }];

/** Sentences under one small word, side by side where there is room and under it where there is not. */
export function Group({ id, says, all, children }: { id: string; says: string; all?: S[]; children?: ReactNode }) { return <section className="basic-group" data-key={id} aria-labelledby={`g-${id}`}><h2 id={`g-${id}`}>{says}</h2><div>{all?.map((s) => <Sentence key={s.id} s={s} />)}{children}</div></section>; }

export function TheJob({ said }: { said: Said }) {
  const here = onPage(said, "job"), job = here.filter((s) => s.about === "job"), name = said.b.name, g = guide.use((s) => s.name === name ? s : null), box = useRef<HTMLDivElement>(null); useTravel(box, here.map(text).join("\n"));
  const groups = useMemo(() => settled(said.b, said.k, g?.where ?? undefined), [said, g?.where]);
  const open = useMissing(said), ask = open ? <Missing said={said} open={open} /> : null, chosen = groups.length > 0, /* It can do nothing until this is said, so it comes before all the rest. */ first = idle(said.b) && ask;
  return <><h1><Name said={said} /></h1>
    <div className="basic-top">{job.length ? job.map((s) => <Sentence key={s.id} s={s} className="said-job" />) : <p className="basic-lead">Nothing is written down about the job yet.</p>}</div>
    {first && <div className="basic-first">{first}</div>}
    {/* Beside the sentences stands what was settled, or else what is still open. With neither they have the whole width. */}
    <div className={chosen || ask && !first ? "basic-two-up" : undefined}><div ref={box} className="basic-main">{HEADS.map((h) => { const all = here.filter((s) => h.of.includes(s.about)); return all.length ? <Group key={h.id} id={h.id} says={h.says} all={all} /> : null; })}{chosen && !first && ask}</div>
      {chosen ? <Settled said={said} groups={groups} /> : ask && !first && <div className="basic-beside">{ask}</div>}</div>
    <Advanced said={said} />
  </>;
}

/** Its name, changed where it stands. */
function Name({ said: { b } }: { said: Said }) {
  const says = b.title || "The job"; return <Pressable part={{ id: "title", says, edit: { kind: "text", ask: "What is it called?", value: b.title, put: (v) => v ? { title: v } : {} } }} s={{ id: "title", about: "job", bits: [], at: ["title"], open: { step: "job", part: "title" } }} />;
}

/** What only the person knows: one question at a time, and the blanks somebody left for them. */
export function useMissing({ b }: Said) {
  // What is still to be settled moves on when the agent changes.
  const still = data.use((d) => d.saving === 0); useEffect(() => { if (still) void look(b.name); }, [b, still]);
  const w = guide.use((s) => s.name === b.name ? s.where : null), next = nextAsk(b, w), asks = next ? [plainly(next.ask)] : [], instead = next?.instead && plainly(next.instead), blanks = Object.entries(b.settings ?? {}).filter(([, s]) => s.value === undefined && !s.call);
  return asks.length || blanks.length ? { asks, blanks, ...(instead ? { instead } : {}) } : null;
}
export function Missing({ said: { b }, open: { asks: given, blanks, instead } }: { said: Said; open: NonNullable<ReturnType<typeof useMissing>> }) {
  const busy = guide.use((s) => s.busy), [turned, turn] = useState(""), asks = instead && turned === instead.id ? [instead] : given, id = asks[0]?.id, /* The same one may be asked again, for another reason. */ now = `${id}|${asks[0]?.why}`, was = useRef(now);
  // The answer that was pressed goes with its question, so whoever is on the keyboard is taken to the next one.
  useEffect(() => { if (was.current !== now && id && (!document.activeElement || document.activeElement === document.body)) document.getElementById(`ask-${id}`)?.focus({ preventScroll: true }); was.current = now; }, [now]);
  return <Group id="missing" says="Still to be said">{asks.map((a) => <div key={a.id} className="basic-asks"><h3 id={`ask-${a.id}`} tabIndex={-1}>{a.ask}</h3><p className="note">{a.why}</p><Answer name={b.name} ask={a} busy={busy} small />{instead && <p className="basic-or"><button type="button" className="text" onClick={() => turn(a === instead ? "" : instead.id)}>{a === instead ? "Give it documents to answer from" : "Choose a system it works in"}</button></p>}</div>)}
    {blanks.map(([n, s]) => <div key={n} className="basic-asks"><Label id={`settings.${n}`} says={s.about ?? n.replaceAll("_", " ")}>{(p) => <input {...p} className="field" data-part={`settings.${n}`} defaultValue="" onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} onBlur={(e) => { const v = e.target.value.trim(); if (v) change({ settings: { [n]: { value: v } } }, "Written down"); }} />}</Label></div>)}</Group>;
}

function Settled({ said, groups }: { said: Said; groups: ReturnType<typeof settled> }) {
  const ids = left(groups), box = useRef<HTMLElement>(null), shown = groups.map((g) => ({ ...g, rows: g.rows.filter((r) => g.id === "known" || !r.kept) })).filter((g) => g.rows.length), kept = groups.reduce((n, g) => n + (g.id === "known" ? 0 : g.rows.length - g.left), 0); useTravel(box, ids.join());
  const put = (which: string[], says: string) => change(keep(said.b, which, new Date().toISOString()), says);
  if (!groups.length) return null;
  return <section ref={box} className="basic-settled" aria-labelledby="settled-h"><div className="basic-head"><h2 id="settled-h">Settled for you</h2>{ids.length > 1 && <button type="button" className="text" onClick={() => put(ids, "All of it kept")}>Keep all</button>}</div>
    {!ids.length && <p className="note">{kept ? `You have kept ${kept === 1 ? "the one thing" : `all ${kept} things`} that ${kept === 1 ? "was" : "were"} chosen for you.` : "Nothing was chosen without your words."}</p>}
    {shown.map((g) => <div key={g.id} data-key={g.id} className="basic-from"><h3>{g.says}</h3><ul>{g.rows.map((r) => <One key={r.ids.join()} r={r} known={g.id === "known"} name={said.b.name} keep={() => put(r.ids, "Kept")} />)}</ul></div>)}
  </section>;
}
/** Change opens the part itself where its sentence stands on this page, or goes to the page that has it. */
function One({ r, known, name, keep }: { r: Row; known: boolean; name: string; keep: () => void }) {
  const says = r.sentence ? text(r.sentence) : `${r.says}.`, part = r.sentence?.bits.find((b) => typeof b !== "string" && "id" in b && b.edit) as { id: string } | undefined, to = r.page && part ? `/a/${encodeURIComponent(name)}/basic/${r.page}#${encodeURIComponent(part.id)}` : advanced(name, r.open, built);
  const press = (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; const el = r.page === "job" && part ? document.getElementById(part.id) : null; if (!el) return; e.preventDefault(); if (location.hash) go(location.pathname + location.search, "replace"); el.scrollIntoView({ block: "center" }); el.focus({ preventScroll: true }); el.click(); };
  return <li className="basic-one" data-key={r.ids.join()}><p>{says}</p><p className="note">{r.why.map(why).join(" ")}</p>{!known && <div className="basic-one-do"><button type="button" className="text" aria-label={`Keep: ${says}`} onClick={keep}>Keep</button><Link className="text" to={to} aria-label={`Change: ${says}`} onClick={press}>{r.page ? "Change" : "Change in Advanced"}</Link></div>}</li>;
}

export function Advanced({ said }: { said: Said }) {
  const all = said.more; if (!all.length) return null;
  return <section className="basic-rest" aria-labelledby="rest-h"><h2 id="rest-h">Set in Advanced</h2><p className="note">{many(all.length, "thing")} these pages have no place for. Nothing you change here touches them.</p><ul>{all.map((r) => <li key={r.id} id={r.id} tabIndex={-1}><Link to={advanced(said.b.name, r.open, built)}><span>{r.says}{r.own ? ": " : ""}{r.own && <span className="theirs">{r.own}</span>}</span></Link></li>)}</ul></section>;
}
