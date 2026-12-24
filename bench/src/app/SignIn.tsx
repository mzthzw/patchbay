// Everything about being signed in to one platform: the accounts it is signed in to, how to sign in, best way first, and
// what has to be in place there. A secret typed here goes to the server once and is not kept in the page.
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { Connection, SignIn as Way } from "../../../src/server/connect.ts";
import { data, nameOf, notice } from "../data/state.ts";
import { ago } from "../lib/words.ts";
import { Check, Choices } from "../ui/Choice.tsx";
import { CopyLine } from "../ui/Copy.tsx";
import { Label, Sure } from "../ui/Fields.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { from } from "./api.ts";
import { Slow } from "./Pages.tsx";
import { loadJoined, loadOne, signing } from "./state.ts";
import { homeOf } from "./way.ts";

export const HOW: Record<Connection["state"], string> = { connected: "Signed in", practice: "On practice", waiting: "Waiting for somebody", broken: "Signed out" };
type Stage = { is: "form" } | { is: "busy" } | { is: "away"; open: string; since: number } | { is: "code"; code: string; open: string; since: number };
type Field = Way["fields"][number]; interface Wrong { field: string; says: string }
const long = (f: Field) => /private|pem|certificate/i.test(f.name);
/** What stands in the way of sending it, field by field. */
export function wrong(fields: Field[], typed: Record<string, string>, saved: string[] = []): Wrong[] {
  return fields.flatMap((f) => { const v = (typed[f.name] ?? "").trim(); if (!v) return saved.includes(f.name) ? [] : [{ field: f.name, says: `${f.label} is empty.` }]; let fits = true; try { fits = !f.pattern || new RegExp(f.pattern).test(v); } catch { /* A pattern that cannot be read holds nothing back. */ } return fits ? [] : [{ field: f.name, says: `This does not look like the ${f.label.toLowerCase()}.${f.example ? ` It should look like ${f.example}` : ""}` }]; });
}

const PLAIN: Record<Way["kind"], Record<Way["as"], string>> = {
  mcp: { person: "Sign in as a person", service: "One account for everybody" }, public: { person: "Sign in as a person, in the browser", service: "One account for everybody, in the browser" },
  device: { person: "Sign in as a person, with a code", service: "One account for everybody, with a code" }, app: { person: "Sign in as a person, through your own application", service: "One account for everybody, through your own application" },
  account: { person: "An account of its own", service: "An account of its own" }, key: { person: "A person's own key", service: "One key for everybody" },
};
/** A way in, in plain words. The vendor's own name for it is said beside, since it stands on their page, and in the name itself where two would read the same. */
export const wayName = (w: Way, all: Way[]) => { const plain = PLAIN[w.kind][w.as]; return all.some((x) => x !== w && PLAIN[x.kind][x.as] === plain) ? `${plain}: ${w.name}` : plain; };
const theirs = (w: Way, name: string) => w.kind === "mcp" ? "" : `${name} calls it “${w.name}”. `;

interface Of { platform: string; /** Only for the rights this agent needs. */ agent?: string; /** Called once it is signed in, with the account it reached. */ onDone?: (c: Connection) => void; /** The level its first headings have in the page it stands in. */ level?: 2 | 3 }
export function SignIn({ platform: id, agent, onDone, level = 3 }: Of) {
  const at = signing.use((s) => s.of[id]), rows = at?.rows, [again, setAgain] = useState(false), name = nameOf(id), H = `h${level}` as "h2", load = () => void loadOne(id, agent), head = useRef<HTMLHeadingElement>(null); useEffect(() => { setAgain(false); load(); }, [id, agent]); useEffect(() => { if (again) head.current?.focus(); }, [again]);
  if (!rows) return at?.bad ? <Failed says={at.bad} again={load} /> : <Slow />;
  const mine = rows.filter((c) => c.state !== "practice"), inside = mine.some((c) => c.state === "connected"), ended = mine.filter((c) => c.state === "broken"), ask = again || !inside || ended.length > 0, needs = rows[0]?.needs ?? [], apart = rows.find((c) => c.apart)?.apart;
  const done = (c: Connection) => { setAgain(false); void loadJoined(); load(); notice(`Signed in to ${c.account ?? name}`); onDone?.(c); };
  return <div className="signin">
    {ended.map((c) => <p key={c.whose} className="signin-state"><b>{ended.length > 1 ? c.as ?? "The account of its own" : HOW[c.state]}.</b> {c.says} {c.fix !== "Sign in again." && c.fix}</p>)}
    {mine.filter((c) => c.state !== "broken").map((c) => <Account key={c.whose} c={c} name={name} load={load} again={ask ? undefined : () => setAgain(true)} />)}
    {apart && <p className="signin-apart"><b>{apart.says}</b>{apart.from && <Out to={apart.from}>What {name} says about it</Out>}</p>}
    {ask && <section className="signin-part"><div className="signin-head"><H ref={head} tabIndex={-1}>{ended.length ? "Sign in again" : inside ? "Sign in again, or as somebody else" : "Sign in"}</H>{again && inside && !ended.length && <button type="button" className="text" onClick={() => setAgain(false)}>Leave it as it is</button>}</div><Form key={id} rows={rows} name={name} load={load} done={done} H={level === 2 ? "h3" : "h4"} /></section>}
    {needs.length > 0 && <section className="signin-part"><div className="signin-head"><H>What has to be in place there</H></div><ul className="needs">{needs.map((n) => <Needed key={n.id} n={n} id={id} load={load} />)}</ul></section>}
    {ended.map((c) => <section key={c.whose} className="signin-part"><div className="signin-head"><H>What it was signed in to</H></div><Account c={c} name={name} load={load} again={undefined} /></section>)}
  </div>;
}
const Out = ({ to, says, children }: { to: string; says?: string; children: ReactNode }) => <a className="text out" href={to} target="_blank" rel="noreferrer" aria-label={says}>{children}<Icon name="out" size={13} /></a>;

const WHO = { you: "", admin: "Needs an administrator there", vendor: "Done by the vendor" }, ONLY = { live: "Only for the live account", sandbox: "Only for the copy to try on", write: "Only for making changes", others: "Only when other people use it" };
function Needed({ n, id, load }: { n: Connection["needs"][number]; id: string; load: () => void }) {
  const more = [WHO[n.who], n.only && ONLY[n.only], n.takes && `Takes ${n.takes}`].filter(Boolean).join(". "), at = n.at ?? n.from, says = n.at ? "Where it is done" : "What they say";
  return <li>{n.done === "yes" && n.by ? <p className="needs-by"><Icon name="check" size={16} /><span>{n.says}<small>Seen by {n.by}</small></span></p> : <Check label={n.says} on={n.done === "yes"} set={(on) => void from.confirm(id, n.id, on).then(load, (e: Error) => notice(e.message, { bad: true }))} says={n.says} note={more || undefined} />}{at && <Out to={at} says={`${says}: ${n.says}`}>{says}</Out>}</li>;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
/** One account it is signed in to: whose, with which rights and until when. */
function Account({ c, name, load, again }: { c: Connection; name: string; load: () => void; again: (() => void) | undefined }) {
  const agents = data.use((s) => s.agents), [busy, setBusy] = useState(false), id = c.platform, lacks = c.missing?.length ?? 0, bad = (e: Error) => notice(e.message, { bad: true });
  const check = () => { if (busy) return; setBusy(true); void from.check(id).then(() => { load(); notice(`${name} was asked again`); }, bad).finally(() => setBusy(false)); };
  const over = c.state === "broken"; return <section className={over ? undefined : "signin-part"} aria-label={`${name}, ${c.whose === "person" ? c.as ?? "a person" : "an account of its own"}`}>
    <dl className="facts">{!over && <div><dt>State</dt><dd><b>{HOW[c.state]}</b>{c.says && <span>{c.says}</span>}{c.fix && <span>{c.fix}</span>}{c.checked && <small>Looked at {ago(c.checked)}</small>}</dd></div>}
      {c.account && <div><dt>Account</dt><dd>{c.account}<small>{c.to === "sandbox" ? "A copy to try on" : "The live account"}</small></dd></div>}
      <div><dt>Whose rights</dt><dd>{c.as ?? (c.whose === "person" ? "A person's own" : "An account of its own")}<small>{c.whose === "person" ? "An agent can do there what this person can" : "Whoever talks to the agent has its rights"}</small></dd></div>
      {c.state === "connected" && <div><dt>Until</dt><dd>{c.until ? day(c.until) : c.renews ? "Renewed by itself" : "Not stated"}{c.until && <small>{c.renews ? "Renewed by itself before then" : "Then somebody has to sign in again"}</small>}</dd></div>}
      {(lacks > 0 || !!c.given?.length) && <div><dt>Rights</dt><dd>{lacks > 0 && <span><b>Missing: </b><code>{c.missing!.join(", ")}</code></span>}{!!c.given?.length && <span>{lacks > 0 && "Given: "}<code>{c.given.join(", ")}</code></span>}</dd></div>}
      <div><dt>Tried by</dt><dd>{c.agents.length ? c.agents.map((a) => <Link key={a} className="text" to={homeOf(a)}>{agents?.find((x) => x.name === a)?.title ?? a}</Link>) : "No agent yet"}</dd></div>
      {!!c.saved?.length && <div><dt>Kept in the keychain</dt><dd>{c.saved.map((s) => <span key={s.name}>{s.name}<small>Since {day(s.at)}</small></span>)}</dd></div>}</dl>
    <div className="signin-go">{c.state === "connected" && <><button type="button" className="button button-2 signin-check" onClick={check} aria-busy={busy || undefined}>{busy ? "Asking" : "Check it now"}</button>{again && <button type="button" className="button button-2" onClick={again}>{lacks ? "Sign in with more rights" : "Sign in again"}</button>}</>}
      <Sure says={c.state === "connected" ? "Sign out" : "Remove"} ask={`Sign out and remove what is kept?${c.agents.length ? " Its agents can then be tried on practice accounts only." : ""}`} yes={c.state === "connected" ? "Sign out" : "Remove"} act={() => void from.signOut(id, c.whose).then(() => { load(); void loadJoined(); notice(`Signed out of ${name}`); }, bad)} /></div>
  </section>;
}

const PRESS: Record<Way["kind"], (name: string) => string> = { mcp: (n) => `Sign in at ${n}`, public: (n) => `Sign in at ${n}`, app: (n) => `Sign in at ${n}`, device: () => "Get a code", account: () => "Try the account", key: () => "Try it" };
function Form({ rows, name, load, done, H }: { rows: Connection[]; name: string; load: () => void; done: (c: Connection) => void; H: "h3" | "h4" }) {
  const first = rows[0]!, ways = first.ways, box = first.sandbox, own = useId(), [picked, pick] = useState<string | null>(null), [to, setTo] = useState<"sandbox" | "live" | null>(null), [typed, setTyped] = useState<Record<string, string>>({}), [bad, setBad] = useState<Wrong[]>([]), [no, setNo] = useState(""), [stage, setStage] = useState<Stage>({ is: "form" }), sum = useRef<HTMLDivElement>(null);
  const way = ways.find((w) => w.id === picked) ?? ways.find((w) => !w.cannot) ?? ways[0], where = to ?? rows.find((c) => c.to)?.to ?? (box ? "sandbox" : "live"), away = stage.is === "away" || stage.is === "code" ? stage : null, since = away?.since, kept = rows.find((c) => c.whose === way?.as && c.way === way?.name)?.saved ?? [], fid = (n: string) => `${own}-${n}`;
  const over = (c: Connection) => { setStage({ is: "form" }); setTyped({}); done(c); };
  // Somebody comes back from the vendor's page: by an event, by this window having the focus again, or by looking now and then.
  useEffect(() => { if (!since) return; const t = setInterval(load, 3000); addEventListener("focus", load); return () => { clearInterval(t); removeEventListener("focus", load); }; }, [since]);
  useEffect(() => { if (!since) return; const c = rows.find((r) => r.whose === way?.as && r.checked && Date.parse(r.checked) >= since); if (c?.state === "connected") over(c); else if (c?.state === "broken") { setStage({ is: "form" }); setNo(c.says ?? `${name} did not let Patchbay in.`); } }, [rows, since]);
  useEffect(() => { if (bad.length || no) sum.current?.focus(); }, [bad.length > 0, no]);
  if (!way) return <p className="place-says">How to sign in to {name} is not known here yet. Agents can be made for it all the same, and tried on a practice account.</p>;

  const send = async (e: FormEvent) => {
    e.preventDefault(); if (stage.is === "busy" || way.cannot) return; const all = wrong(way.fields, typed, kept.map((k) => k.name)); setBad(all); setNo(""); if (all.length) { sum.current?.focus(); return; }
    // The window is opened by the press itself, since browsers stop one that comes later.
    const win = way.kind === "mcp" || way.kind === "public" || way.kind === "app" ? open("", "_blank") : null, from0 = Date.now() - 1000; setStage({ is: "busy" });
    try {
      const got = await from.signIn(first.platform, { way: way.id, to: where, whose: way.as, fields: Object.fromEntries(way.fields.flatMap((f) => { const v = (typed[f.name] ?? "").trim(); return v ? [[f.name, v]] : []; })) }); setTyped({});
      if ("connection" in got) { win?.close(); over(got.connection); } else if ("code" in got) setStage({ is: "code", code: got.code, open: got.at, since: from0 }); else { if (win) { win.opener = null; win.location.replace(got.open); } setStage({ is: "away", open: got.open, since: from0 }); }
    } catch (x) { win?.close(); setStage({ is: "form" }); setNo(x instanceof Error ? x.message : String(x)); }
  };
  const put = (f: Field, v: string) => { setTyped((t) => ({ ...t, [f.name]: v })); setBad((all) => all.filter((x) => x.field !== f.name)); };
  return <div className="signin-two">
    <div className="signin-how">
      {ways.length > 1 && <section><p className="signin-first">The best way first</p><Choices label="Ways in" value={way.id} onChange={(v) => { pick(v); setTyped({}); setBad([]); setNo(""); setStage({ is: "form" }); }} options={ways.map((w) => ({ id: w.id, says: wayName(w, ways), note: theirs(w, name) + (w.cannot ?? w.says), off: w.cannot }))} /></section>}
      {box && <section><H>Which account</H><Choices label="Which account" value={where} onChange={setTo} options={[{ id: "sandbox", says: box.name, note: box.free === true ? "Safe to try on, and free" : "Safe to try on" }, { id: "live", says: "The live one", note: "What an agent changes there is real" }]} /><Out to={box.get} says={`How to get ${box.name}`}>How to get one</Out></section>}
      <section><H>What it gives</H><dl className="signin-gives"><div><dt>Whose rights</dt><dd>{way.as === "person" ? "Those of the person who signs in. An agent can do no more there than they can." : "Those of one account, for everybody. Whoever talks to the agent has them, so give it only what the agent needs."}</dd></div>{way.lasts && <div><dt>How long</dt><dd>{way.lasts}</dd></div>}</dl></section>
    </div>
    <form key={way.id} className="signin-do" onSubmit={(e) => void send(e)} noValidate aria-labelledby={`${own}-h`}>
      <H id={`${own}-h`}>{wayName(way, ways)}</H>
      <div ref={sum} className="signin-bad" role="alert" tabIndex={-1} hidden={!bad.length && !no}>{no ? <b>{no}</b> : bad.length > 0 && <><b>{bad.length === 1 ? "One thing to put right" : `${bad.length} things to put right`}</b><ul>{bad.map((b) => <li key={b.field}><a className="text" href={`#${fid(b.field)}`} onClick={(e) => { e.preventDefault(); document.getElementById(fid(b.field))?.focus(); }}>{b.says}</a></li>)}</ul></>}</div>
      {way.steps.length ? <ol className="signin-steps">{way.steps.map((s, i) => <li key={i}><div><p>{s.says}</p>{s.copy?.map((c) => <div key={c.label} className="signin-copy"><span>{c.label}</span><CopyLine text={c.value} what={c.label.toLowerCase()} /></div>)}{s.at && <a className="button button-2" href={s.at} target="_blank" rel="noreferrer">Open their page<Icon name="out" size={14} /></a>}</div></li>)}</ol> : <p className="place-says">{way.says}</p>}
      {way.fields.length > 0 && <div className="signin-fields">{way.fields.map((f) => { const was = kept.find((k) => k.name === f.name), p2 = { className: "field mono", value: typed[f.name] ?? "", spellCheck: false, autoCapitalize: "off", placeholder: was ? "Kept from before" : undefined }; return <Label key={f.name} id={fid(f.name)} says={f.label} note={was ? `Kept since ${day(was.at)}. Leave it empty to use it again.` : `Where to find it: ${f.find}`} bad={bad.find((x) => x.field === f.name)?.says}>{(p) => long(f) ? <textarea {...p} {...p2} rows={4} autoComplete="off" onChange={(e) => put(f, e.target.value)} /> : <input {...p} {...p2} type={f.secret ? "password" : "text"} autoComplete={f.secret ? "new-password" : "off"} onChange={(e) => put(f, e.target.value)} />}</Label>; })}{way.fields.some((f) => f.secret) && <p className="note">Kept in this machine's keychain, never in a file, a log or an agent.</p>}</div>}
      {away ? <div className="signin-away" role="status">{stage.is === "code" && <CopyLine text={stage.code} what="the code" />}<p>{stage.is === "code" ? `Type this code on ${name}'s page. This goes on by itself once they let you in.` : `Finish in the window that opened. This goes on by itself once ${name} lets you in.`}</p><div className="signin-go"><a className="button button-2" href={away.open} target="_blank" rel="noreferrer">{stage.is === "code" ? "Open their page" : "Open it again"}</a><button type="button" className="text" onClick={() => setStage({ is: "form" })}>Stop waiting</button></div></div>
        : <div className="signin-go">{way.cannot ? <p>{way.cannot}</p> : <button className="button signin-press" aria-busy={stage.is === "busy" || undefined}>{stage.is === "busy" ? "Trying" : PRESS[way.kind](name)}</button>}{way.from && <Out to={way.from}>What {name} says about it</Out>}</div>}
    </form>
  </div>;
}
