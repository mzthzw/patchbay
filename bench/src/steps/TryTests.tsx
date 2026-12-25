// Its tests: how each last came out and why, and how far each call has been proved on practice and on a real account.
import { useEffect, useState } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Made } from "../../../src/server/connect.ts";
import { signed } from "../basic/joined.ts";
import { ask } from "../data/api.ts";
import { plainCall } from "../data/calls.ts";
import { loadProof, proof, tried, type ProofRow } from "../data/connect.ts";
import { change, data, nameOf, notice, platform } from "../data/state.ts";
import { openTalk, playTests, tries } from "../data/tries.ts";
import { at, useParam } from "../lib/route.ts";
import type { Coins } from "../lib/amounts.ts";
import { blocks, thread } from "../lib/thread.ts";
import { ago, cx, many } from "../lib/words.ts";
import { Check, Failed, Icon, Mark, Sure, Waiting } from "../ui/index.ts";
import { AskAbout } from "../talk/index.ts";
import { Link } from "../ui/Link.tsx";
import { looks, Thread } from "./Try.tsx";

const e = encodeURIComponent, words = (x: unknown) => x instanceof Error ? x.message : String(x);

export function Tests({ b, name, coins }: { b: Blueprint; name: string; coins: Coins }) {
  const { rows, full, playing, fault } = tries.use((s) => s), [open, setOpen] = useParam("in"), revision = data.use((s) => s.agent?.revision ?? ""), last = (n: string) => rows?.find((r) => r.kind === "test" && r.says === n), shown = b.tests.find((t) => t.name === open), row = shown && last(shown.name);
  useEffect(() => { if (row) void openTalk(name, row.conversation); }, [name, row?.id]);
  if (!b.tests.length) return <p className="none">It has no tests yet. Talk to it, and keep a conversation as one.</p>;
  const done = b.tests.map((t) => last(t.name)).filter((r) => r), passed = done.filter((r) => r!.ok).length, going = playing.length > 0;
  return <><div className="tr-top"><p>{done.length ? `${passed} of ${b.tests.length} pass` : `${many(b.tests.length, "test")}, not run yet`}</p><button type="button" className="button" disabled={going} onClick={() => void playTests(name)}>{going ? "Running" : done.length ? "Run all again" : "Run all"}</button></div>
    {fault && !fault.conversation && <Failed says={fault.says} again={() => void playTests(name)} />}
    <ul className="rows">{b.tests.map((t) => { const r = last(t.name), on = playing.includes(t.name), is = t.name === open, f = r && full[r.id];
      return <li key={t.name} id={`tests.${t.name}`} data-share={`part:tests.${t.name}`} className="tr-test"><button type="button" className="row" aria-expanded={is} onClick={() => setOpen(is ? undefined : t.name, "replace")}><span className={cx("tr-mark", !on && r && (r.ok ? "is-ok" : "is-bad"))} aria-hidden>{on ? <i /> : r ? <Icon name={r.ok ? "check" : "close"} /> : null}</span><span className="row-words"><b>{t.name}</b><span>{on ? "Running" : !r ? "Not run yet" : r.ok ? "Passed" : "Failed"}{!on && r && r.revision !== revision ? ". The agent has changed since" : ""}</span></span><span className="row-end">{r && !on ? ago(r.at) : ""}</span></button>
        {is && <div className="tr-open come">{r && !f ? <Waiting n={2} tall={44} /> : f?.tested && <ul className="tr-met">{f.tested.met.map((m, i) => <li key={i} className={m.ok ? undefined : "tr-bad"}><Icon name={m.ok ? "check" : "close"} /><span>{m.ok ? "" : <span className="sr">Not so: </span>}{m.says}</span></li>)}</ul>}
          {f && f.runs.length > 0 && <Thread b={b} {...looks(b)} head={false} all={blocks(thread(f.runs, [], { coins }))} />}
          <div className="tr-do"><button type="button" className="button button-2" disabled={going} onClick={() => void playTests(name, [t.name])}>{r ? "Run again" : "Run"}</button><button type="button" className="text" onClick={() => { setOpen(undefined, "replace"); change({ tests: { [t.name]: null } }, `Removed the test “${t.name}”.`); }}>Remove</button>{r && !r.ok && !on && <AskAbout part={`tests.${t.name}`} says={`the test “${t.name}”`} kind="mend" />}</div></div>}</li>; })}</ul>
    <Proved b={b} name={name} /></>;
}

const DAY = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
/** Each call on practice, and on the account it is signed in to. Reads are checked there; a write only where its box is ticked. */
function Proved({ b, name }: { b: Blueprint; name: string }) {
  const got = proof.use((s) => s.name === name ? s : null), all = signed.use((s) => s.name === name ? s.all : null), [busy, setBusy] = useState(false), [writes, setWrites] = useState(false), [notes, setNotes] = useState<string[]>([]);
  useEffect(() => { void loadProof(name); }, [name]);
  const real = b.platforms.filter((p) => { const c = tried(p, all).c; return c?.state === "connected" && c.whose === p.as; }), to = [...new Set(real.map((p) => tried(p, all).c!.to))] as ("sandbox" | "live")[], where = to.includes("sandbox") ? "sandbox" : "live";
  const hold = async () => { setBusy(true); setNotes([]); try { const r = await ask<{ held: { ok?: boolean }[]; notes: string[] }>("POST", `/agents/${e(name)}/test`, { on: where, ...(writes && where === "sandbox" ? { writes: true } : {}) }); setNotes(r.notes ?? []); } catch (x) { notice(`Not checked. ${words(x)}`, { bad: true }); } setBusy(false); void loadProof(name); };
  const on = (r: ProofRow, level: string[]) => r.proved.filter((p) => level.includes(p.level)).toSorted((x, y) => y.at.localeCompare(x.at))[0];
  const cell = (p: ReturnType<typeof on>, none: string) => p ? <><Icon name="check" /><span><span className="sr">Worked, </span>{DAY(p.at)}</span></> : <span className="tr-no">{none}</span>;
  return <section className="sec"><h2>Its calls</h2>{got?.bad && !got.rows ? <Failed says={got.bad} again={() => void loadProof(name)} /> : !got?.rows ? <Waiting n={3} tall={44} /> : !got.rows.length ? <p className="none">It makes no calls yet.</p>
    : <table className="tr-calls"><thead><tr><th scope="col">Call</th><th scope="col">Practice</th><th scope="col">Real account</th></tr></thead><tbody>{got.rows.map((r) => { const has = real.some((p) => (p.alias ?? p.id) === r.platform || p.id === r.platform); return <tr key={r.call}><th scope="row"><span><Mark logo={platform(r.platform)?.logo} name={nameOf(r.platform)} size={18} beside /><span><span className="sr">{nameOf(r.platform)}: </span>{plainCall(r.call)}</span></span></th><td><span>{cell(on(r, ["practised"]), "Not tried")}</span></td><td><span>{cell(on(r, ["read", "written"]), !has ? "Not signed in" : r.effect === "read" ? "Not tried" : "Not tried")}</span></td></tr>; })}</tbody></table>}
    {real.length > 0 ? <div className="tr-hold"><button type="button" className="button button-2" disabled={busy} onClick={() => void hold()}>{busy ? "Checking" : where === "sandbox" ? "Check on the sandbox" : "Check reads on the live account"}</button>{where === "sandbox" && <Check on={writes} set={setWrites} says="Writes too" />}</div> : got?.rows?.length ? <p className="tr-where"><Link className="text" to={at(name, "connect")}>Connect an account</Link></p> : null}
    {notes.length > 0 && <ul className="tr-notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul>}<Left name={name} /></section>;
}
/** What was made in real accounts while trying, and taking it out again. */
function Left({ name }: { name: string }) {
  const [made, setMade] = useState<Made[]>([]), [busy, setBusy] = useState(false), load = () => ask<Made[]>("GET", `/agents/${e(name)}/made`).then((x) => setMade(Array.isArray(x) ? x : []), () => setMade([])); useEffect(() => { void load(); }, [name]);
  const there = made.filter((m) => !m.undone); if (!there.length) return null; const can = there.filter((m) => m.undo);
  const clear = async () => { setBusy(true); try { const r = await ask<{ ok: boolean; name: string; says: string }[]>("POST", `/agents/${e(name)}/made/clear`, { ids: can.map((m) => m.id) }), bad = r.filter((x) => !x.ok); notice(bad.length ? `${bad.map((x) => x.name).join(", ")} could not be taken out. ${bad[0]!.says}` : "Taken out.", bad.length ? { bad: true } : {}); } catch (x) { notice(`Not taken out. ${words(x)}`, { bad: true }); } setBusy(false); void load(); };
  return <div className="tr-left"><h3>Made while trying</h3><ul className="rows">{there.map((m) => <li key={m.id} className="row tr-made"><Mark logo={platform(m.platform)?.logo} name={nameOf(m.platform)} size={20} beside /><span className="row-words"><b>{m.name}</b><span>{m.record}, {m.to === "live" ? "live account" : "sandbox"}</span></span><span className="row-end">{ago(m.at)}</span></li>)}</ul>{can.length > 0 && !busy && <Sure says="Take them out" ask={`Take ${many(can.length, "record")} out?`} yes="Take out" act={() => void clear()} />}</div>;
}
