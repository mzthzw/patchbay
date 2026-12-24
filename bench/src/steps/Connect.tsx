// What it is tried on: the practice platform, or an account signed in to. And whose rights it works with, and what of it is proved.
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import type { Blueprint, PlatformUse, Setting } from "../../../src/blueprint/types.ts";
import { SignIn } from "../app/SignIn.tsx";
import { signing } from "../app/state.ts";
import { loadSigned, signed } from "../basic/joined.ts";
import { actionsWith, homeOf, plainCall, platformFor } from "../data/calls.ts";
import { alone, furthest, loadProof, ownKinds, proof, tried, useAs, type Proof, type ProofRow, type Tried } from "../data/connect.ts";
import { change, data, nameOf, platform } from "../data/state.ts";
import { at, useParam } from "../lib/route.ts";
import { ago, many, said } from "../lib/words.ts";
import { Check, Choices, Failed, Icon, Label, Mark, NumberField, Pick, SavedText, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";

const key = (p: PlatformUse) => p.alias ?? p.id, called = (p: PlatformUse) => `${nameOf(p.id)}${p.alias && p.alias !== p.id ? `, ${p.alias}` : ""}`;
const ENDS = { practice: "Practice", sandbox: "Sandbox", live: "Live" };

export default function Connect({ scroller }: { scroller: RefObject<HTMLDivElement | null> }) {
  const b = data.use((s) => s.agent?.blueprint), name = data.use((s) => s.name), [id] = useParam("platform"), ids = b?.platforms.map((p) => p.id).join();
  useEffect(() => { if (name && ids !== undefined) { void loadSigned(name); void loadProof(name); } }, [name, ids]); useEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [id]);
  if (!b) return <h1>What is it tried on?</h1>; const use = id && b.platforms.find((p) => key(p) === id);
  return use ? <One key={id} b={b} name={name} use={use} /> : <All b={b} name={name} missing={id} />;
}

/** How a platform stands, in a line, and what is wrong in another. */
function says(t: Tried): { is: string; wrong: string } {
  const c = t.c, where = c && [c.account, c.as].filter(Boolean).join(", "), lacks = c?.missing?.length ?? 0;
  if (!c) return { is: "No login", wrong: t.chosen === "practice" ? "" : "Not signed in" };
  if (c.state === "broken") return { is: where ?? "", wrong: `${c.says ?? "The sign-in has ended."} ${c.fix ?? ""}`.trim() };
  if (c.state === "waiting") return { is: "Waiting for the sign-in to be finished", wrong: "" };
  const wrong = [t.chosen !== "practice" && c.whose !== t.as && (t.as === "person" ? "This is one account for everybody, and it is set to work as each person" : "This is a person's own sign-in, and it is set to use one account for everybody"), t.chosen !== "practice" && c.to !== t.chosen && `Signed in to ${c.to === "live" ? "the live account" : "a sandbox"}, not the ${t.chosen === "live" ? "live account" : "sandbox"} it is set to`, lacks && `${many(lacks, "right")} missing`].filter(Boolean).join(". ");
  return { is: t.chosen === "practice" ? `Signed in to ${where}, not used` : `${where}${c.checked ? `. Looked at ${ago(c.checked)}` : ""}`, wrong };
}

function All({ b, name, missing }: { b: Blueprint; name: string; missing: string }) {
  const got = signed.use((s) => s.name === name ? s : null), sets = Object.entries(b.settings ?? {});
  return <><h1>What is it tried on?</h1>
    {missing && <p className="lead">It does not work in {nameOf(missing)}.</p>}
    {!b.platforms.length ? <><p className="lead">It works in no platforms yet.</p><Link className="button" to={at(name, "platforms")}>Pick platforms</Link></>
      : got?.bad && !got.all ? <Failed says={got.bad} again={() => void loadSigned(name)} /> : !got?.all ? <Waiting n={b.platforms.length} tall={58} />
      : <ul className="rows">{b.platforms.map((p) => { const t = tried(p, got.all), s = says(t); return <li key={key(p)} id={`platforms.${key(p)}`} data-share={`part:platforms.${key(p)}`}><Link className="row con-row" to={at(name, "connect", { platform: key(p) })}><Mark logo={platform(p.id)?.logo} name={nameOf(p.id)} size={26} beside /><span className="row-words"><b>{called(p)}</b><span>{s.is}</span>{s.wrong && <span className="strong">{s.wrong}</span>}</span><span className="row-note">{ENDS[t.on]}</span><Icon name="right" size={16} /></Link></li>; })}</ul>}
    {sets.length > 0 && <section className="sec"><h2>About your own account</h2><div className="form con-sets">{sets.map(([k, s]) => <Own key={k} id={k} s={s} />)}</div></section>}
    {b.platforms.length > 0 && <Proved b={b} name={name} />}
  </>;
}

/** One thing only the owner's account can say. Looked up by a call, or typed. */
function Own({ id, s }: { id: string; s: Setting }) {
  const at_ = `settings.${id}`, save = (value: unknown) => change({ settings: { [id]: { value } } }, undefined, `${s.about.replace(/[.?]$/, "")} changed`), says = s.about.replace(/\.$/, "");
  const field = s.call ? <p className="con-found"><span>{says}</span><span>{s.value === undefined ? "Looked up when it is signed in" : String(s.value)}</span></p>
    : s.type === "number" || s.type === "whole" ? <Label id={`${at_}.value`} says={says}>{(p) => <NumberField {...p} label={says} value={typeof s.value === "number" ? s.value : null} clear onChange={(v) => save(v)} />}</Label>
    : s.type === "yes/no" ? <Check label={says} says={says} on={s.value === true} set={save} />
    : <SavedText id={`${at_}.value`} says={says} value={s.value === undefined ? "" : String(s.value)} save={(v) => save(v.trim() || null)} />;
  return <div id={at_} data-share={`part:${at_}`}>{field}</div>;
}

const KINDS: Record<string, string> = { "oauth-client": "An application of its own", jwt: "An application with a certificate", key: "A key", basic: "A name and password", signed: "A signing key", "oauth-code": "One person's sign-in, kept for it" };
function One({ b, name, use }: { b: Blueprint; name: string; use: PlatformUse }) {
  const n = key(use), known = platform(use.id), title = nameOf(use.id), got = signed.use((s) => s.name === name ? s.all : null), t = tried(use, got), [ask, setAsk] = useParam("sign"), kinds = known?.auth ?? [], lone = alone(b), form = useRef<HTMLDivElement>(null), own = ownKinds(kinds);
  const real = !!ask || t.chosen !== "practice", c = t.c, inside = c?.state === "connected", set = (patch: Record<string, unknown>, says_: string) => change({ platforms: { [n]: patch } }, undefined, says_);
  const to = (v: "practice" | "real") => {
    if (v === "practice") { setAsk(undefined, "replace"); if (t.chosen !== "practice") set({ on: "practice" }, `${title} is tried on practice`); return; }
    if (inside && c.to) { setAsk(undefined, "replace"); set({ on: c.to }, `${title} is tried on ${c.account ?? "your account"}`); } else setAsk("1", "replace");
  };
  // Signed in or out just now, in the form below: the board and the choice above it follow.
  const rows = signing.use((s) => s.of[use.id]?.rows ?? null); useEffect(() => { if (rows) void loadSigned(name); }, [rows, name]);
  // Chosen, and nobody is signed in: the way to do it is brought into sight.
  useEffect(() => { if (ask && got && !inside) form.current?.scrollIntoView?.({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, [ask, !!got]);
  const s = says(t);
  return <><p className="up"><Link className="text" to={at(name, "connect")}><Icon name="left" size={14} />All platforms</Link></p>
    <div className="con-top"><Mark logo={known?.logo} name={title} size={34} beside /><h1>{called(use)}</h1></div>
    <section className="sec"><h2>Tried on</h2><Choices label={`What ${title} is tried on`} value={real ? "real" : "practice"} onChange={to} options={[
      { id: "practice", says: "Practice, without a login", note: `Made-up records on this machine. Each call is held to ${title}'s own description.` },
      { id: "real", says: inside ? `${c.account ?? title}, ${c.to === "sandbox" ? "a sandbox" : "the live account"}` : `Your own ${title} account`, note: inside ? c.to === "live" ? "Real records. Every change to one asks you first." : "What it changes there touches nothing real." : "A sandbox or the live account. On practice until you are signed in." }]} />
      {real && s.wrong && <p className="note con-wrong" role="status">{s.wrong}</p>}</section>
    {(real || c) && <div ref={form} className="con-sign"><SignIn platform={use.id} agent={name} level={2} onDone={(x) => { setAsk(undefined, "replace"); if (x.to && (ask || t.chosen !== "practice")) set({ on: x.to }, `${title} is tried on ${x.account ?? "your account"}`); }} /></div>}
    <section className="sec"><h2>Whose rights it works with</h2>
      {kinds.includes("oauth-code") ? <Choices label="Whose rights it works with" value={use.as} onChange={(as) => set(useAs(as, kinds, lone), as === "person" ? "Each person signs in as themselves" : "One account for everybody")} options={[{ id: "person", says: "Each person signs in as themselves", note: "It can do there only what they can." }, { id: "service", says: "One account for everybody", note: "Whoever talks to it has that account's rights." }]} />
        : <p className="lead">One account for everybody. {title} has no sign-in for each person.</p>}
      {use.as === "person" && lone && <div className="con-alone"><Label id="con-alone" says="When it starts with nobody there" note="Never used while somebody is talking to it.">{(p) => own.length > 0 || !use.alone ? <Pick {...p} label="When it starts with nobody there" value={use.alone?.auth ?? null} placeholder="Pick an account" options={(own.length ? own : ["oauth-code"]).map((k) => ({ id: k, says: KINDS[k] ?? k }))} onChange={(auth) => set({ alone: { auth } }, "The account for work with nobody there")} /> : <p id={p.id}>{KINDS[use.alone.auth] ?? use.alone.auth}</p>}</Label></div>}
    </section>
    <Proved b={b} name={name} only={n} />
  </>;
}

const LEVEL: Record<Proof, string> = { described: "Fits the vendor's description", rules: "Keeps the vendor's known rules", practised: "Ran on the practice platform", answers: "The real address answers", read: "Read from a real account", written: "Written to a real account" };
/** Each call it makes, with the furthest it has been proved, and what is still a guess. */
function Proved({ b, name, only }: { b: Blueprint; name: string; only?: string }) {
  const got = proof.use((s) => s.name === name ? s : null), of = (r: ProofRow) => platformFor(b, r.call) ?? b.platforms.find((p) => p.id === r.platform), rows = got?.rows?.filter((r) => { const p = of(r); return !only || (p && key(p) === only); });
  const body: ReactNode = got?.bad && !got.rows ? <Failed says={got.bad} again={() => void loadProof(name)} /> : !rows ? <Waiting n={3} tall={58} /> : !rows.length ? <p className="none">It makes no calls{only ? " here" : ""} yet.</p>
    : <ul className="rows">{rows.map((r) => { const p = of(r), f = furthest(r), by = actionsWith(b, r.call).map(said).join(", "), plain = plainCall(r.call); return <li key={r.call}><Link className="row con-proof" to={at(name, "actions", { platform: p ? key(p) : r.platform, call: homeOf(b, r.call) })}>{!only && <Mark logo={platform(r.platform)?.logo} name={nameOf(r.platform)} size={22} beside />}<span className="row-words"><b>{by || plain}</b>{by && <span>{plain}</span>}<span>{f ? `${LEVEL[f.level]}${f.against ? `: ${f.against}` : ""}, ${ago(f.at)}` : "Not looked at yet"}</span>{r.open.length > 0 && <span className="strong">Still a guess: {r.open.join(". ")}</span>}{r.next && <span>To settle it: {r.next.charAt(0).toLowerCase() + r.next.slice(1)}</span>}</span><Icon name="right" size={16} /></Link></li>; })}</ul>;
  return <section className="sec"><h2>How far each call is proved</h2>{body}</section>;
}
