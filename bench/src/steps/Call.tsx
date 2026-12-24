// One call: what it does, how far this agent may go with it, each field it takes and gives, and what comes back on practice.
import { useEffect, useMemo, useState } from "react";
import type { Allow, CallUse } from "../../../src/blueprint/types.ts";
import { seen, sending } from "../../../src/runtime/access.ts";
import { api, type OneCall, type Tried } from "../data/api.ts";
import { homeOf, useCalls } from "../data/calls.ts";
import { data, platform } from "../data/state.ts";
import { guessCall, limit } from "../lib/access.ts";
import { at, useParam } from "../lib/route.ts";
import { covers, fieldsOf, lets, letting, sendsOf, valueOf, wordsOf, type FieldRow } from "../lib/shape.ts";
import { cx, does, many, took } from "../lib/words.ts";
import { Choices, Copy, Failed, Icon, Label, NumberField, Pick, SavedLine, SavedText, Search, Switch, Waiting } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { SAYS, THREE, useAccess } from "./Access.tsx";

type Per = NonNullable<CallUse["most"]>["per"];
const PER: { id: Per; says: string }[] = [{ id: "conversation", says: "in one conversation" }, { id: "person", says: "a day for each person" }, { id: "day", says: "a day" }, { id: "month", says: "a month" }];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function CallPage({ id, call }: { id: string; call: string }) {
  const h = useAccess(id), op = useCalls(h.b, [call])(call), use = h.use, name = platform(use?.id ?? id)?.name ?? id, [one, setOne] = useState<OneCall | null>(null), rev = data.use((s) => s.agent?.revision), [record] = useParam("record"), [sends, gets] = useMemo(() => op ? [sendsOf(op), fieldsOf(op.result, false)] : [[], []], [op]);
  useEffect(() => { if (!op || !h.still || !use) return; const c = new AbortController(); api.accessCalls(h.name, id, { record: op.record }, c.signal).then(async (list) => list.find((x) => x.id === op.id) ?? (await api.accessCalls(h.name, id, { q: op.title }, c.signal)).find((x) => x.id === op.id)).then((x) => setOne(x ?? null), () => {}); return () => c.abort(); }, [op, rev, h.still, !!use]);
  const up = <p className="up"><Link className="text" to={at(h.name, "actions", { platform: id, record: record || undefined })}><Icon name="left" size={14} />{name}</Link></p>;
  if (op === null || (h.b && !use)) return <>{up}<h1>{name} has no call named {call}</h1></>; if (!op || !use) return <>{up}<Waiting n={7} tall={44} /></>;
  const set = h.access?.calls?.[call], own: CallUse = typeof set === "string" ? { allow: set } : set ?? {}, is = own.allow ?? (one ? guessCall(one, op.record, h.access, h.done) : null), save = (more: Partial<Record<keyof CallUse, unknown>>, says: string) => h.save(limit(h.settings(), call, more), `${op.title}: ${says}`), where = `platforms.${id}.access.calls.${call}`;
  const allow = (to: Allow | undefined) => save({ allow: to }, to ? SAYS[to] : "as above it");
  return <>{up}<h1>{op.title}</h1>
    <p className="call-line"><code>{op.call.method} {op.call.path}</code><Copy text={`${op.call.method} ${op.call.path}`} what="Address" className="quiet" /><span className="call-what">{cap(does(op.effect))}, {op.record}</span>{op.docs && <a className="text" href={op.docs} target="_blank" rel="noreferrer">In {name}’s own pages</a>}</p>
    {op.note && op.note !== op.title && <p className="call-note">{op.note}</p>}
    <section className="sec"><h2>May it make this call?</h2>
      <div className="call-may"><Choices id={where} look="line" label="May it make this call?" value={is} options={THREE} onChange={allow} />{own.allow && <button type="button" className="text" onClick={() => allow(undefined)}>Clear</button>}</div>
      <p className="note">{own.allow ? "Set for this call." : one ? `${cap(one.may.says)}.` : ""}{one?.tools.length ? ` Used by ${one.tools.map(words).join(", ")}.` : ""}</p>
    </section>
    {is !== "no" && <section className="sec"><h2>Limits</h2><div className="form call-form">
      <SavedText id={`${where}.when`} says="Only when" value={own.when ?? ""} placeholder={example(sends)} note="Over the fields it sends." save={(when) => save({ when: when.trim() }, when.trim() ? `only when ${when.trim()}` : "at any time")} />
      <Label says="At most">{(p) => <span className="call-most"><NumberField {...p} label="Times" value={own.most?.n ?? null} least={1} clear placeholder="No limit" onChange={(n) => save({ most: n === null ? undefined : { n, per: own.most?.per ?? "day" } }, n === null ? "no limit" : `at most ${n}`)} /><Pick label="How often" value={own.most?.per ?? "day"} options={PER} off={!own.most} onChange={(per) => own.most && save({ most: { ...own.most, per } }, "how often")} /></span>}</Label>
      <SavedText id={`${where}.who`} says="Only for people in" value={own.who?.join(", ") ?? ""} placeholder="Everybody who may use it" note="Groups, with commas between." save={(v) => save({ who: v.split(",").map((x) => x.trim()).filter(Boolean) }, v.trim() ? `only for ${v.trim()}` : "for everybody")} />
    </div></section>}
    <Fields where={`${where}.send`} title="What it sends" rows={sends} rule={own.send} set={(send, says) => save({ send }, says)} />
    <Fields where={`${where}.see`} title="What it gets back" rows={gets} rule={own.see} set={(see, says) => save({ see }, says)} gets />
    <Trying key={call} agent={h.name} call={homeOf(h.b, call)} rows={sends} own={own} />
  </>;
}
const words = (tool: string) => cap(tool.replaceAll("_", " "));
const example = (rows: FieldRow[]) => { const n = rows.find((r) => /amount|total|quantity/i.test(r.name) && /number/.test(r.type)), t = rows.find((r) => r.choices?.length); return n ? `${n.path} < 500` : t ? `${t.path} == "${t.choices![0]}"` : rows[0] ? `${rows[0].path} != ""` : ""; };

type Rule = { only?: string[]; never?: string[]; fixed?: Record<string, unknown> };
/** Fields in a table, a group's own fields under it when it is opened. */
function Fields({ where, title, rows, rule, set, gets }: { where: string; title: string; rows: FieldRow[]; rule: Rule | undefined; set: (r: Rule | undefined, says: string) => void; gets?: boolean }) {
  const [open, setOpen] = useState<Set<string>>(() => new Set()), [q, setQ] = useState(""), [all, setAll] = useState(false), [fixing, setFixing] = useState(""), typed = q.trim().toLowerCase();
  const list = rows.filter((r) => typed ? r.path.toLowerCase().includes(typed) : !r.depth || r.path.split(".").slice(0, -1).every((_, i, a) => open.has(a.slice(0, i + 1).join(".")))), most = 14, some = all || typed ? list : list.slice(0, most), back = rows.filter((r) => !lets(rule, r.path) && (r.depth === 0 || lets(rule, r.path.split(".").slice(0, -1).join(".")))).length;
  const keep = (next: { only?: string[]; never?: string[] }) => ({ ...next, ...(rule?.fixed ? { fixed: rule.fixed } : {}) }), fix = (r: FieldRow, v: unknown) => { const fixed = { ...rule?.fixed }; if (v === undefined) delete fixed[r.path]; else fixed[r.path] = v; set({ ...rule, fixed }, v === undefined ? `${r.path} is not fixed` : `${r.path} is always ${wordsOf(v)}`); };
  if (!rows.length) return <section className="sec"><h2>{title}</h2><p className="note">{gets ? "The vendor does not say what comes back." : "Nothing."}</p></section>;
  return <section className="sec call-fields" id={where}><h2>{title}</h2><p className="note">{back ? `${cap(many(back, "field"))} kept back. ` : ""}{gets ? "A field turned off reaches neither the model nor the log." : "A field turned off is never sent. A fixed value is sent every time, and the model does not see it."}</p>
    {rows.length > 20 && <Search value={q} onChange={setQ} label={`Find among ${rows.length} fields`} slash={false} />}
    <ul className="rows">{some.map((r) => { const on = lets(rule, r.path), fixed = rule?.fixed && Object.entries(rule.fixed).find(([k]) => k.toLowerCase() === r.path.toLowerCase())?.[1], group = r.inside && !typed, by = !on && covers(rule?.never, r.path), above = by && by.toLowerCase() !== r.path.toLowerCase() && by.toLowerCase() !== r.name.toLowerCase();
      return <li key={r.path} className={cx("fld", !on && fixed === undefined && "fld-off")} style={{ ["--d" as string]: typed ? 0 : r.depth }}>
        <div className="fld-main">{group ? <button type="button" className="fld-name" aria-expanded={open.has(r.path)} onClick={() => setOpen((o) => { const n = new Set(o); if (!n.delete(r.path)) n.add(r.path); return n; })}><Icon name="right" size={14} /><code>{r.name}</code></button> : <code className="fld-name">{typed ? r.path : r.name}</code>}<span className="fld-type">{r.type}{r.must ? ", needed" : ""}</span></div>
        {r.note && <p className="fld-note" title={r.note}>{r.note}</p>}
        <div className="fld-end">{!gets && !r.inside && (fixed !== undefined || fixing === r.path ? r.choices ? <Pick label={`Fixed value of ${r.path}`} value={wordsOf(fixed) || null} placeholder="Value" options={r.choices.map((c) => ({ id: c, says: c }))} onChange={(v) => { setFixing(""); fix(r, valueOf(v, r.type)); }} /> : <SavedLine label={`Fixed value of ${r.path}`} placeholder="Value" value={wordsOf(fixed)} save={(v) => { setFixing(""); fix(r, valueOf(v, r.type)); }} /> : <button type="button" className="text" onClick={() => setFixing(r.path)}>Fix</button>)}
          {fixed !== undefined && <button type="button" className="quiet" aria-label={`Stop fixing ${r.path}`} onClick={() => fix(r, undefined)}><Icon name="close" size={14} /></button>}
          {fixed === undefined && <Switch label={`${gets ? "See" : "Send"} ${r.path}`} on={on} off={!!above} set={(v) => set(keep(letting(rule, r.path, v)), `${r.path} ${v ? gets ? "is seen" : "is sent" : "is kept back"}`)} />}</div>
        {!gets && !on && r.must && fixed === undefined && !r.depth && <p className="fld-bad">The call needs this. Give it a fixed value or let it be sent.</p>}
      </li>; })}</ul>
    {some.length < list.length && <button type="button" className="text fld-more" onClick={() => setAll(true)}>Show {many(list.length - some.length, "more field")}</button>}{typed && !list.length && <p className="none">No field is called “{q}”.</p>}
  </section>;
}

/** The call, made against the practice platform, with the answer cut to what the agent would see. */
function Trying({ agent, call, rows, own }: { agent: string; call: string; rows: FieldRow[]; own: CallUse }) {
  const ask = rows.filter((r) => r.must && !r.inside && r.depth < 2), [given, setGiven] = useState<Record<string, string>>({}), [got, setGot] = useState<Tried | null>(null), [bad, setBad] = useState(""), [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); setBad(""); try { const raw: Record<string, unknown> = {}; for (const r of ask) { const v = valueOf(given[r.path] ?? "", r.type); if (v === undefined) continue; const path = r.path.split("."); let o = raw; path.forEach((k, i) => { if (i === path.length - 1) o[k] = v; else o = (o[k] ??= {}) as Record<string, unknown>; }); } const { given: full, wrong } = sending(raw, own.send); if (wrong.length) { setBad(`Not sent. ${wrong.join(", ")} ${wrong.length === 1 ? "is" : "are"} turned off above.`); return; } setGot(await api.tryCall(agent, call, full)); } catch (e) { setGot(null); setBad(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };
  const cutTo = got && got.status < 400 ? seen(got.got, own.see) : got ? { got: got.got, hidden: [] } : null, text = cutTo ? typeof cutTo.got === "string" ? cutTo.got : JSON.stringify(cutTo.got, null, 2) : "";
  return <section className="sec"><h2>Try it on practice data</h2>
    <form className="call-try" onSubmit={(e) => { e.preventDefault(); void run(); }}>{ask.map((r) => { const fixed = own.send?.fixed && covers(Object.keys(own.send.fixed), r.path); return fixed ? null : <Label key={r.path} says={r.path}>{(p) => <input {...p} className="field mono" value={given[r.path] ?? ""} placeholder={r.fixed ? "Any that is there" : r.type} autoComplete="off" spellCheck={false} onChange={(e) => setGiven((g) => ({ ...g, [r.path]: e.target.value }))} />}</Label>; })}<button type="submit" className="button" disabled={busy}>{busy ? "Asking" : "Try it"}</button></form>
    {bad && <Failed says={bad} />}
    {got && !bad && <div className="call-got come" key={got.ms + text.length}><p><b>{got.status}</b> in {took(got.ms)}<code>{got.sent.method} {got.sent.url}</code></p>{got.sent.body !== undefined && <><h3>Sent</h3><pre tabIndex={0}>{typeof got.sent.body === "string" ? pretty(got.sent.body) : JSON.stringify(got.sent.body, null, 2)}</pre></>}<h3>Came back{cutTo!.hidden.length > 0 && <small>{many(new Set(cutTo!.hidden).size, "field")} kept back</small>}<Copy text={text} what="Answer" className="quiet" /></h3><pre tabIndex={0}>{text.length > 20000 ? `${text.slice(0, 20000)}\n…` : text}</pre></div>}
  </section>;
}
const pretty = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 2); } catch { return s; } };
