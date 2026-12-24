import { useEffect, useMemo, useState } from "react";
import { parse, print } from "../../../src/rules/language.ts";
import type { Rule as TheRule } from "../../../src/rules/types.ts";
import { nameOf, platform } from "../data/state.ts";
import { Mark } from "../ui/Mark.tsx";
import { Pick } from "../ui/Pick.tsx";
import { unit } from "./links.ts";
import { plainName, saysAct, saysWhen } from "./plain.ts";
import { server, words } from "./server.ts";
import { reading, show } from "./state.ts";
import type { Found, OnCase } from "./shapes.ts";

/** What is wrong with a condition, in words, or nothing. */
export function wrongWith(when: string): string { if (!when.trim()) return ""; try { parse(when); return ""; } catch (e) { return words(e).split("\n")[0]!; } }
const tidy = (when: string) => { try { return print(parse(when)); } catch { return when; } };
const EFFECT: Record<string, string> = { answer: "every answer", start: "the start of each case", write: "every change", read: "every read", send: "everything it sends", money: "every payment", delete: "every delete" };
/** What a rule watches: "Refunds: create" in Stripe, or "every answer". */
function On({ on }: { on: string }) { const [first = "", ...rest] = on.split("."), p = platform(first); if (!p) return <span>{EFFECT[on] ?? plainName(on)}</span>; const last = rest.slice(-2).map(plainName); return <span className="rd-on"><Mark logo={p.logo} name={p.name} size={16} beside />{nameOf(first)}{last.length > 0 && `, ${last.reverse().join(" ")}`}</span>; }
const said = (v: unknown): string => typeof v === "boolean" ? v ? "yes" : "no" : v === null || v === undefined || v === "" ? "not known" : Array.isArray(v) ? v.map(said).join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v).replace(/^([\d.]+) GBP$/, "£$1");

export function Rule({ f, rule }: { f: Found; rule: TheRule }) {
  const on = Array.isArray(rule.on) ? rule.on : [rule.on], room = Object.entries(f.room ?? {});
  return <section className="rd-rule"><h4>As a rule</h4>
    <p>{rule.when ? <>When {saysWhen(rule.when)}, </> : "Always: "}{saysAct(rule.then)}.</p>
    <dl><div><dt>Watches</dt><dd>{on.map((x) => <On key={x} on={x} />)}</dd></div><div><dt>Held by</dt><dd>{(rule.held ?? (rule.when ? "code" : "read")) === "code" ? "Code, every time" : "The model, reading it"}</dd></div>{rule.when && <div><dt>Condition</dt><dd><code>{tidy(rule.when)}</code></dd></div>}</dl>
    {room.map(([n, [a, b]]) => <p key={n} className="note">{/^no /.test(b) ? `Nothing shows how much higher than ${n} it could be.` : /^no /.test(a) ? `Nothing shows how much lower than ${n} it could be.` : `Anything from ${a} to ${b} fits what was seen as well as ${n} does.`}</p>)}
    {f.rivals?.map((r) => <p key={r} className="note">This fits just as well: {/[<>=]/.test(r) ? saysWhen(r) : r}</p>)}
  </section>;
}

/** The rule on one call: what it would have done, and what was done. */
export function Try({ f }: { f: Found }) {
  const at = reading.use((s) => s.at)!, file = reading.use((s) => s.file), one = unit(at), here = at.cases.find((c) => c.source === file)?.id, [own, setOwn] = useState(""), pick = own || here || "", [got, setGot] = useState<{ of: string; is: OnCase } | null>(null), [bad, setBad] = useState(""), key = `${pick} ${f.gives.rule?.when ?? ""}`;
  const options = useMemo(() => { const name = new Map(at.sources.map((s) => [s.id, s.title])); return at.cases.map((c) => ({ id: c.id, says: name.get(c.source) ?? c.source, note: c.wanted, group: c.held ? "Kept back" : "Used" })).sort((a, b) => a.group < b.group ? 1 : a.group > b.group ? -1 : 0); }, [at.cases]);
  useEffect(() => { if (!pick) return; let on = true; setBad(""); server.tryOn(at.name, f.id, pick).then((is) => { if (on) setGot({ of: key, is }); }, (e) => { if (on) setBad(words(e)); }); return () => { on = false; }; }, [key, f.id]);
  const c = at.cases.find((x) => x.id === pick), is = got?.is, facts = Object.entries(is?.saw ?? {});
  return <section className="rd-try"><div className="rd-try-top"><h4>Try it on</h4><Pick label={`Try it on a ${one}`} value={pick || null} options={options} placeholder={`Pick a ${one}`} onChange={(id) => { setOwn(id); const s = at.cases.find((x) => x.id === id)?.source; if (s) show(s, "", true); }} /></div>
    {bad ? <p className="note note-bad" role="alert">{bad}</p> : pick && is ? <div role="status" className={got.of === key ? "" : "rd-old"}><p><b>{is.is === "applies" ? "It applies." : is.is === "not" ? "It does not apply." : `This ${one} does not say enough.`}</b></p>
      <dl>{facts.length > 0 && <div><dt>Known</dt><dd>{facts.map(([k, v]) => `${plainName(k)}: ${said(v)}`).join("; ")}</dd></div>}<div><dt>It would have</dt><dd>{is.would}</dd></div><div><dt>What was done</dt><dd>{is.did || c?.end}</dd></div></dl>{is.same === false && <p className="note">Not the same.</p>}</div> : <p className="note">{pick ? "" : `Pick a ${one} to see what this would have done in it.`}</p>}
  </section>;
}
