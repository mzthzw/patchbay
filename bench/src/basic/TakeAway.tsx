// Take it away: where it should live, what is different there, and one button that writes it out as files that are the person's
// own. Beside it stands the page for whoever sets it up.
import { useEffect, useMemo, useState } from "react";
import type { OutId } from "../../../src/exports/types.ts";
import { mail } from "../../../src/basic/signin.ts";
import { along, cannot, differs, homes, paper, placeName, proved, usual, type HomeId, type Paper } from "../../../src/basic/take.ts";
import { data } from "../data/state.ts";
import { ago, many } from "../lib/words.ts";
import { hear, open, outs, want, write } from "../outputs/state.ts";
import { keep, zip } from "../outputs/zip.ts";
import { Choices, Copy, Failed, Icon, Mark } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import type { Said } from "./known.ts";
import { idle } from "../../../src/basic/missing.ts";
import { Group, useMissing } from "./TheJob.tsx";
import { loadTried, tried } from "./trying.ts";

const KEY = (name: string) => `patchbay.take.${name}`, read = (name: string) => { try { return localStorage.getItem(KEY(name)) as OutId | null; } catch { return null; } };

export function TakeAway({ said }: { said: Said }) {
  const { b, k, all } = said, name = b.name, s = outs.use((x) => x.name === name ? x : null), [picked, pick] = useState<OutId | null>(() => read(name)), revision = data.use((x) => x.agent?.revision ?? "");
  useEffect(() => { void open(name); return hear(); }, [name]);
  const rows = s?.rows, places = useMemo(() => rows ? homes(b, rows) : [], [b, rows]), id = picked && places.some((h) => h.outs.includes(picked)) ? picked : rows ? usual(rows, places) : undefined, home = places.find((h) => id && h.outs.includes(id)), out = rows?.find((r) => r.id === id);
  useEffect(() => { if (id && rows) void want(id); }, [id, !!rows]);
  const choose = (to: OutId) => { pick(to); try { localStorage.setItem(KEY(name), to); } catch { /* It holds for as long as the page is open. */ } };
  const plan = id ? s?.plans[id] : undefined, kept = id ? s?.kept[id] : undefined, bad = id ? s?.bads[id] : "", busy = !!id && !!s?.writing.includes(id), old = !!kept && String(kept.revision) !== String(revision);
  const other = useMemo(() => plan ? { differs: differs(b, k, plan.out, plan.carries, all), along: along(b, plan.carries) } : null, [plan, said]);
  // The page is of the files that are there; without them, of what would be written.
  const page = useMemo(() => plan ? paper(b, k, plan.out, kept && !old ? { carries: kept.carries, logins: kept.logins, next: kept.next } : { carries: plan.carries, logins: plan.logins }, all) : null, [plan, kept, old, said]);
  const head = <><h1>Take it away</h1><p className="basic-lead">What you have made here is written out as files, and they are yours. It does its work where you have it set up, not here.</p></>;
  if (idle(b)) return <>{head}<p className="take-says basic-top">There is nothing to write out yet, for it cannot do anything. <Link className="text" to={`/a/${encodeURIComponent(name)}/basic/job`}>Go to the job</Link></p></>;
  if (s?.bad && !rows) return <>{head}<Failed says={s.bad} again={() => void open(name, true)} /></>;
  return <>{head}<Before said={said} />
    <div className="take-two basic-top"><div>
      <Group id="where" says="Where it should live">{out && home ? <div className="take-where">
        <Choices<HomeId> label="Where it should live" value={home.id} onChange={(h) => { const first = places.find((x) => x.id === h)?.outs[0]; if (first) choose(first); }} options={places.map((h) => ({ id: h.id, says: h.says, note: h.about }))} />
        {home.outs.length > 1 && <div className="take-which"><h3>Which one?</h3><Choices<OutId> label="Which one" value={out.id} onChange={choose} options={home.outs.map((o) => { const r = rows!.find((x) => x.id === o)!; return { id: o, says: r.name, logo: <Mark logo={r.logo} name={r.name} size={22} beside /> }; })} /></div>}
      </div> : <p className="note" role="status">{rows ? "Nothing can be written out for this one yet." : "Looking up where it can go"}</p>}</Group>
      {out?.cannot && !plan ? <Group id="cannot" says={`It cannot be written out for ${placeName(b, out)} yet`}><p className="take-says">{cannot(out.cannot) ?? "Something in it has no place there as it stands."}</p><p className="note">Choose another place above, or <Link className="text" to={`/a/${encodeURIComponent(name)}/outputs?to=${out.id}`}>read why in Advanced</Link>.</p></Group> : bad && !plan ? <Failed says={bad} again={() => id && void want(id, true)} /> : <>
        <Group id="differs" says="What is different there">{other && plan ? <><ul className="take-list">{other.differs.map((d) => <li key={d.id}>{d.says}{d.so && <p className="note">{d.so}</p>}</li>)}{!other.differs.length && <li>Nothing. All of it works there as it does here.</li>}</ul><p className="note">{proved(plan.out)}</p></> : <p className="note">{rows ? "Looking up what it can do there" : ""}</p>}</Group>
        <Group id="along" says="What goes along">{other ? <ul className="take-list">{other.along.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="note">{rows ? "Looking up what goes along" : ""}</p>}</Group>
        <Group id="out" says="The files"><div className="take-out">
          {kept ? <p className="take-says">{old ? "The agent has changed since it was written out, so these files are how it was before." : `Written out ${ago(kept.at)}, as ${many(kept.files.length, "file")}.`}</p> : <p className="take-says">Not written out for {out ? placeName(b, out) : "this"} yet.</p>}
          <div className="basic-do"><button type="button" className={kept && !old ? "button button-2" : "button"} aria-disabled={busy || !plan || undefined} onClick={() => { if (id && plan && !busy) void write(id); }}>{busy ? "Writing it out" : !plan ? "Looking up what it needs" : kept ? "Write it out again" : "Write it out"}</button>
            {kept && !old && page && <button type="button" className="button" onClick={() => keep(`${name}-${id}.zip`, zip([{ path: "Read this first.txt", text: page.text }, ...kept.files]))}><Icon name="file" />Save all of it in one file</button>}</div>
          {kept && !old && <p className="note">The one file holds everything, with the page for whoever sets it up on top.</p>}
          <p className="sr" role="status">{busy ? "Writing it out" : ""}</p>
        </div></Group></>}
    </div>
    {page && <Sheet page={page} done={!!kept && !old} name={name} />}</div>
    <p className="note">Everything else it can be written as is under <Link className="text" to={`/a/${encodeURIComponent(name)}/outputs`}>Outputs in Advanced</Link>.</p>
  </>;
}

/** What somebody would want to know before they take it away. It holds nobody back. */
function Before({ said }: { said: Said }) {
  const name = said.b.name, open = useMissing(said), s = tried.use((x) => x.name === name ? x : null), revision = data.use((x) => x.agent?.revision ?? ""), base = `/a/${encodeURIComponent(name)}/basic`; useEffect(() => { void loadTried(name); }, [name]);
  const mine = new Set(said.b.tests.map((t) => t.name)), now = (s?.rows ?? []).filter((r) => r.kind === "test" && mine.has(r.says) && String(r.revision) === String(revision)), wrong = now.filter((r) => r.ok === false).length, not = mine.size - now.length, n = open ? open.asks.length + open.blanks.length : 0;
  const says = [...(n ? [<li key="open">Something about the job is still to be said. <Link className="text" to={`${base}/job`}>Say it</Link></li>] : []), ...(wrong ? [<li key="wrong">{many(wrong, "example")} did not come out as {wrong === 1 ? "it" : "they"} should. <Link className="text" to={`${base}/try`}>Look at {wrong === 1 ? "it" : "them"}</Link></li>] : []), ...(s?.rows && not > 0 ? [<li key="not">{not === mine.size ? "Its examples have not been played" : `${many(not, "example")} ${not === 1 ? "has" : "have"} not been played`} as it is now. <Link className="text" to={`${base}/try`}>Try it</Link></li>] : [])];
  return says.length ? <section className="take-before basic-top" aria-label="Before you take it away"><ul className="take-list">{says}</ul></section> : null;
}

/** The page for whoever sets it up, to be given to them. */
function Sheet({ page, done, name }: { page: Paper; done: boolean; name: string }) {
  const save = () => keep(`Setting up ${name}.txt`, page.text);
  return <section className="take-paper" aria-labelledby="paper-h"><h2 id="paper-h">For whoever sets it up</h2>
    <p className="note">{done ? "Give them this page with the files. It is written for them, so some of its words are the ones they use." : "A page to give them with the files. What they have to do is added when it is written out."}</p>
    {done && <div className="letter-do"><Copy text={page.text} what="the page" says="Copy the page" /><a className="button button-2" href={mail({ subject: page.title, text: page.text })}><Icon name="mail" />Open it as a mail</a><button type="button" className="button button-2" onClick={save}><Icon name="file" />Save it as a file</button></div>}
    <div className="take-sheet"><h3>{page.title}</h3>{page.parts.map((p) => { const L = p.steps ? "ol" : "ul", first = p.id === "what" ? p.lines[0] : undefined, rest = first ? p.lines.slice(1) : p.lines; return <section key={p.id}><h4>{p.says}</h4>{first && <p>{first}</p>}<L>{rest.map((l) => <li key={l}>{l.replace(/\n {3}/g, "\n")}</li>)}</L></section>; })}</div>
  </section>;
}
