// One rule: its sentence, what it watches, when it applies, what happens then, how it stands to the others, and its tests.
import { useEffect, useMemo, useRef, useState } from "react";
import type { Act, Per, Rule, Who } from "../../../src/rules/types.ts";
import { useCalls } from "../data/calls.ts";
import { changeBook, keyOf, patchRule, type BookFull, type Finding } from "../data/rules.ts";
import { data } from "../data/state.ts";
import { today } from "../lib/dates.ts";
import { at, go } from "../lib/route.ts";
import { begin, DOES, EFFECTED, given, PER, saysOn, typed, wants, whoSays } from "../lib/ruled.ts";
import { fieldsFor, NOTHING } from "../lib/rulings.ts";
import { fieldsOf, sendsOf } from "../lib/shape.ts";
import { Choices, Combo, DateField, Icon, Label, Menu, NumberField, Pick, SavedArea, SavedText } from "../ui/index.ts";
import { Link } from "../ui/Link.tsx";
import { CallPick, saysCall } from "./CallPick.tsx";
import { Kept, nameFact } from "./Case.tsx";
import { Condition } from "./Condition.tsx";
import { Block, Fault, type At } from "./Rulebook.tsx";
import { Named } from "./Rules.tsx";

const NONE: never[] = [], cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Save = (next: Rule, says?: string) => void;

export default function One({ b, id, here, found }: { b: BookFull; id: string; here: At; found: Finding[] }) {
  const r = b.rules.find((x) => keyOf(x) === id) ?? b.rules.find((x) => x.id === id), bp = data.use((s) => s.agent?.blueprint), on = useMemo(() => r ? [r.on].flat() : NONE as string[], [r]), calls = useMemo(() => on.filter((o) => o.includes(".") && !o.includes("*")), [on]), op = useCalls(bp, calls), fields = useMemo(() => fieldsFor(on, op), [on, op]);
  if (!r) return <h1>There is no rule {id} in this book</h1>;
  const save: Save = (next, says) => { const p = patchRule(b, keyOf(r), next); if (JSON.stringify(next) === JSON.stringify(r)) return; void changeBook(b.name, p, says); if (keyOf(next) !== keyOf(r)) go(here({ rule: keyOf(next) }), "replace"); };
  const without = <K extends keyof Rule>(k: K): Rule => { const next = { ...r }; delete next[k]; return next; }, put = <K extends "when" | "owner" | "starts" | "ends" | "beats" | "also">(k: K, v: Rule[K] | "" | undefined) => save(!v || Array.isArray(v) && !v.length ? without(k) : { ...r, [k]: v });
  const remove = () => { void changeBook(b.name, patchRule(b, keyOf(r), null), `${r.id} is removed.`); go(here()); }, wrong = found.filter((f) => f.level === "stop" && (f.rules?.includes(r.id) || f.at[0] === "rules" && f.at[1] === r.id)), others = b.rules.filter((x) => x.id !== r.id).map((x) => ({ id: x.id, says: x.id, note: x.says })), from = r.from;
  const clause = (more: Partial<NonNullable<Rule["from"]>>) => { const next = { file: "", at: "", ...from, ...more }; if (!next.quote) delete next.quote; save(next.file || next.at || next.quote ? { ...r, from: next } : without("from")); };
  return <><div className="kb-top"><h1 className="rl-h1">{r.says}</h1><span className="rl-id">{r.id}</span><Menu label={`More for ${r.id}`} items={[...(r.ends ? [{ says: "Hold it for good", act: () => put("ends", "") }] : [{ says: "End it today", note: "Kept in the book, so old decisions can still be read", act: () => save({ ...r, ends: today() }, `${r.id} ends today.`) }]), "line", { says: "Remove it", act: remove }]} /></div>
    {wrong.length > 0 && <div className="rl-right rl-here"><ul>{wrong.map((f, i) => <li key={i}><Fault b={b} f={f} /></li>)}</ul></div>}
    <div className="form rl-form"><SavedArea says="What it says" rows={2} value={r.says} save={(v) => v.trim() && save({ ...r, says: v.trim() })} />
      <Watching on={on} save={(next) => save({ ...r, on: next.length === 1 ? next[0]! : next })} />
      <Condition says="When" value={r.when ?? ""} placeholder="Always" book={b} fields={fields} save={(v) => put("when", v)} />
      <Then b={b} r={r} on={calls} save={(then) => save({ ...r, then })} />
      {(r.then.do === "stop" || r.then.do === "ask") && <Label says="Held to">{() => <Choices<"code" | "read"> label="Held to" value={r.held ?? (!r.when && on.every((o) => o === "answer") ? "read" : "code")} options={[{ id: "code", says: "By code, every time" }, { id: "read", says: "By a second reader", note: "For what cannot be worked out, such as tone. It reads what is about to go out." }]} onChange={(held) => save({ ...r, held })} />}</Label>}
    </div>
    {!(on.length === 1 && on[0] === "answer" && !r.when) && <Block head="Tests"><Kept b={b} r={r} here={here} /></Block>}
    <Block head="Where another rule applies too"><div className="form rl-form">
      <Label says="It goes before">{(p) => <Pick {...p} many label="It goes before" value={r.beats ?? NONE as string[]} placeholder="None" options={others} onChange={(v) => put("beats", v)} />}</Label>
      {r.then.do === "ask" && <Label says="Asked as well as">{(p) => <Pick {...p} many label="Asked as well as" value={r.also ?? NONE as string[]} placeholder="None" options={others.filter((o) => b.rules.find((x) => x.id === o.id)?.then.do === "ask")} empty="No other rule asks." onChange={(v) => put("also", v)} />}</Label>}
    </div></Block>
    <Block head="Where it comes from"><div className="form rl-form"><div className="rl-pair"><SavedText says="Document" value={from?.file ?? ""} placeholder="papers/Credit control policy.md" save={(v) => clause({ file: v.trim() })} /><SavedText says="Clause" value={from?.at ?? ""} placeholder="4.2" save={(v) => clause({ at: v.trim() })} /></div>
      <SavedArea says="Its own words" rows={2} value={from?.quote ?? ""} save={(v) => clause({ quote: v.trim() })} />
      <div className="rl-pair"><Label says="Holds from">{(p) => <DateField {...p} label="Holds from" value={r.starts ?? null} clear placeholder="Always" {...(r.ends ? { most: r.ends } : {})} onChange={(d) => put("starts", d ?? "")} />}</Label><Label says="To">{(p) => <DateField {...p} label="Holds to" value={r.ends ?? null} clear placeholder="No end" {...(r.starts ? { least: r.starts } : {})} onChange={(d) => put("ends", d ?? "")} />}</Label></div>
      <SavedText says="Looked after by" value={r.owner ?? ""} save={(v) => put("owner", v.trim())} /></div></Block></>;
}

// ---- what it watches

function Watching({ on, save }: { on: string[]; save: (next: string[]) => void }) {
  const bp = data.use((s) => s.agent?.blueprint), more = useMemo(() => [...Object.entries(EFFECTED).filter(([k]) => !on.includes(k)).map(([id, says]) => ({ id, says, group: "Kinds" })), ...(bp?.platforms ?? NONE).map((p) => { const home = p.alias ?? p.id; return { id: `${home}.*`, says: `Everything in ${saysOn(bp, `${home}.x`).split(" in ").at(-1)}`, group: "Kinds" }; }).filter((x) => !on.includes(x.id)), ...(bp?.tools ?? NONE).filter((t) => !on.includes(t.name)).map((t) => ({ id: t.name, says: saysOn(bp, t.name), group: "Actions" }))], [on, bp]);
  return <Label says="What it watches">{(p) => <div className="rl-watch">{on.map((o) => <div key={o} className="rl-on"><span><b>{saysOn(bp, o)}</b>{o.includes(".") && <code>{o}</code>}</span>{on.length > 1 && <button type="button" className="quiet" aria-label={`Stop watching ${saysOn(bp, o)}`} onClick={() => save(on.filter((x) => x !== o))}><Icon name="close" /></button>}</div>)}<CallPick key={on.join()} id={p.id} label="Something else to watch" value="" platforms={bp?.platforms.map((x) => x.id) ?? NONE} more={more} any placeholder="Add a call, or a kind of call" on={(v) => { const id = v.trim(); if (id && !on.includes(id)) save([...on, id]); }} /></div>}</Label>;
}

// ---- what happens then. Kept only once it is whole.

function Then({ b, r, on, save }: { b: BookFull; r: Rule; on: string[]; save: (a: Act) => void }) {
  const bp = data.use((s) => s.agent?.blueprint), [a, setA] = useState<Act>(r.then), sent = useRef(r.then); useEffect(() => { if (JSON.stringify(sent.current) !== JSON.stringify(r.then)) { sent.current = r.then; setA(r.then); } }, [r.then]);
  const put = (next: Act) => { setA(next); if (!wants(next)) { sent.current = next; save(next); } }, need = wants(a), was = DOES.find((d) => d.id === r.then.do)!, first = useMemo(() => on.length ? [on[0]!] : NONE as string[], [on]), op = useCalls(bp, first)(on[0] ?? "");
  const sends = useMemo(() => op ? sendsOf(op).filter((f) => !f.inside).map((f) => ({ id: f.path, says: f.path, ...(f.note ? { note: f.note } : {}), end: f.type })) : NONE, [op]), gives = useMemo(() => op ? fieldsOf(op.result, false).map((f) => ({ id: f.path, says: f.path, ...(f.note ? { note: f.note } : {}), end: f.type })) : NONE, [op]);
  const tables = b.tables ?? NONE, sums = Object.entries(b.facts ?? {}).filter(([, f]) => f.type === "money" || f.type === "number" || f.type === "whole");
  return <div className="rl-then"><Label says="Then" note={need ? `Not kept until ${need} is filled in. Until then it does what it did: ${was.says.toLowerCase()}.` : undefined}>{(p) => <Pick {...p} label="Then" value={a.do} options={DOES.map((d) => ({ ...d, ...(d.id === "look" && !tables.length ? { off: "This book has no tables" } : {}) }))} onChange={(k) => k !== a.do && put(k === r.then.do ? r.then : begin(k, b))} />}</Label>
    {a.do === "stop" && <SavedText says="What it says then" value={a.tell} placeholder="It is less than 7 days late." save={(v) => put({ ...a, tell: v.trim() })} />}
    {a.do === "say" && <SavedArea says="What it is told" value={a.text} save={(v) => put({ ...a, text: v.trim() })} />}
    {a.do === "ask" && <><Whom b={b} who={a.who} says="Who says yes" on={(who) => put({ ...a, who })} /><div className="rl-pair"><SavedText says="In what time" value={a.within ?? ""} placeholder="No limit" note="Such as 4 hours or 2 working days" save={(v) => { const next = { ...a, within: v.trim() }; if (!next.within) { delete (next as { within?: string }).within; delete next.late; } put(next); }} />
      {a.within && <Label says="With no answer by then">{(p) => <Pick {...p} label="With no answer by then" value={a.late ? a.late.do === "ask" ? "ask" : "stop" : "none"} options={[{ id: "none", says: "It waits" }, { id: "stop", says: "It is stopped" }, { id: "ask", says: "Somebody else is asked" }]} onChange={(v) => { const next = { ...a }; if (v === "none") delete next.late; else next.late = v === "stop" ? { do: "stop" } : { do: "ask", who: Object.keys(b.groups ?? {})[0] ? { group: Object.keys(b.groups!)[0]! } : "person" }; put(next); }} />}</Label>}</div>
      {a.late?.do === "ask" && <Whom b={b} who={a.late.who} says="Then asked" on={(who) => put({ ...a, late: { do: "ask", who } })} />}
      <SavedText says="Whose yes does not count" value={a.not ?? ""} placeholder="Nobody is left out" note="A fact or field with an email address, such as entered_by" save={(v) => { const next = { ...a, not: v.trim() }; if (!next.not) delete (next as { not?: string }).not; put(next); }} /></>}
    {a.do === "need" && <><Label says="What must come first">{(p) => <CallPick {...p} label="What must come first" value={a.call ? saysCall(bp, a.call) : ""} platforms={bp?.platforms.map((x) => x.id) ?? NONE} on={(call) => put({ ...a, call })} />}</Label><Condition says="And its answer must show" value={a.that ?? ""} placeholder="Anything will do" book={b} fields={NOTHING} save={(v) => { const next = { ...a, that: v }; if (!v) delete (next as { that?: string }).that; put(next); }} /><SavedText says="What it says when that is missing" value={a.tell} save={(v) => put({ ...a, tell: v.trim() })} /></>}
    {a.do === "limit" && <Limit a={a} sums={sums.map(([id, f]) => ({ id, says: nameFact(id), note: f.about, money: f.type === "money", currency: f.currency }))} home={b.currency} put={put} />}
    {a.do === "look" && <><Label says="The table">{(p) => <Pick {...p} label="The table" value={a.table} options={tables.map((t) => ({ id: t.id, says: t.about }))} onChange={(table) => put({ ...a, table })} />}</Label>{a.table && <p className="note"><Link className="text" to={at(data.get().name, "rules", { book: b.name, table: a.table })}>Open the table</Link></p>}</>}
    {a.do === "set" && <div className="rl-pair"><Label says="The field">{(p) => <Combo {...p} mono label="The field" value={a.field} options={sends} onChange={(field) => put({ ...a, field: field.trim() })} />}</Label><SavedText says="What goes in it" value={typed(a.to)} note="Or something to work out, after an equals sign: = today + 30 days" save={(v) => { const kind = sends.find((x) => x.id === a.field)?.end ?? ""; put({ ...a, to: v.trim().startsWith("=") ? v.trim() : given(/number/.test(kind) ? { type: "number" } : /yes/.test(kind) ? { type: "yes/no" } : undefined, v) ?? "" }); }} /></div>}
    {a.do === "hide" && <Label says="Fields kept back">{(p) => <Pick {...p} many search label="Fields kept back" value={a.fields} placeholder="Choose fields" options={[...a.fields.filter((f) => !gives.some((g) => g.id === f)).map((f) => ({ id: f, says: f })), ...gives]} empty={op === undefined && on.length ? "Fetching its fields" : "Watch one call first, and its fields are listed here."} onChange={(fields) => put({ ...a, fields })} />}</Label>}
    {a.do === "only" && <><Label says="The list">{(p) => <Combo {...p} mono label="The list" value={a.list} options={gives.filter((g) => /list/.test(g.end))} onChange={(list) => put({ ...a, list: list.trim() })} />}</Label><Condition says="It may see those where" value={a.where} placeholder="OwnerEmail == person.email" book={b} fields={NOTHING} save={(where) => put({ ...a, where })} /></>}
  </div>;
}

function Limit({ a, sums, home, put }: { a: Act & { do: "limit" }; sums: { id: string; says: string; note: string; money: boolean; currency: string | undefined }[]; home: string | undefined; put: (a: Act) => void }) {
  const money = sums.find((s) => s.id === a.of)?.money, cur = a.currency ?? home ?? "GBP";
  return <><div className="rl-pair"><Label says="At most">{(p) => <NumberField {...p} label="At most" value={a.most} least={0} any={!!money} {...(money ? { before: ({ GBP: "£", EUR: "€", USD: "$" } as Record<string, string>)[cur] ?? `${cur} ` } : {})} onChange={(n) => n !== null && put({ ...a, most: n })} />}</Label>
    <Label says="Counting">{(p) => <Pick {...p} label="Counting" value={a.of} options={[{ id: "calls", says: "Calls" }, ...sums.map((s) => ({ id: s.id, says: s.says, note: s.note }))]} onChange={(of) => { const s = sums.find((x) => x.id === of), next = { ...a, of }; if (s?.money) next.currency = s.currency ?? home ?? "GBP"; else delete next.currency; put(next); }} />}</Label></div>
    <Label says="In">{(p) => <Pick<Per> {...p} many label="In" value={[a.per].flat()} options={PER} onChange={(per) => per.length && put({ ...a, per: per.length === 1 ? per[0]! : per })} />}</Label></>;
}

/** Who must say yes: one, or several one after another. */
export function Whom({ b, who, says, on }: { b: BookFull; who: Who; says: string; on: (w: Who) => void }) {
  const bp = data.use((s) => s.agent?.blueprint), all = Array.isArray(who) ? who : [who], [asking, setAsking] = useState(-1), key = (w: Who) => w === "person" ? "person" : Array.isArray(w) ? "several" : "group" in w ? `group ${w.group}` : "table" in w ? `table ${w.table}` : "platform";
  const options = [{ id: "person", says: "The person asking" }, ...Object.entries(b.groups ?? {}).map(([id, g]) => ({ id: `group ${id}`, says: cap(whoSays({ group: id }).replace(/^the /, "")), note: g.about })), ...(b.tables ?? NONE).flatMap((t) => t.out.filter((o) => o.type === "who").map((o) => ({ id: `table ${o.name === "who" ? t.id : `${t.id}.${o.name}`}`, says: "Whoever a table names", note: t.about }))), { id: "platform", says: "Somebody a platform names", note: "The buyer on an order, the manager on a worker's record" }];
  const put = (i: number, w: Who | null) => { const next = w ? all.with(i, w) : all.toSpliced(i, 1); on(next.length === 1 ? next[0]! : next); }, pick = (i: number, k: string) => { if (k === "platform") return setAsking(i); setAsking(-1); put(i, k === "person" ? "person" : k.startsWith("group ") ? { group: k.slice(6) } : { table: k.slice(6) }); };
  return <div className="rl-whom"><Label says={says}>{(p) => <div className="rl-who">{all.map((w, i) => { const k = asking === i ? "platform" : key(w), found = typeof w === "object" && !Array.isArray(w) && "call" in w ? w : { platform: "", call: "", field: "" }; return <div key={i}><div className="rl-who-one"><Pick {...(i ? {} : p)} label={i ? "And then" : says} value={k} options={options.some((o) => o.id === k) ? options : [...options, { id: k, says: cap(whoSays(w)) }]} onChange={(v) => pick(i, v)} />{all.length > 1 && <button type="button" className="quiet" aria-label={`Remove ${whoSays(w)}`} onClick={() => put(i, null)}><Icon name="close" /></button>}</div>{k === "platform" && bp && <Named b={bp} is={found} save={(next) => { setAsking(-1); put(i, next); }} />}</div>; })}</div>}</Label>
    <button type="button" className="text" onClick={() => { const spare = Object.keys(b.groups ?? {}).find((g) => !all.some((w) => typeof w === "object" && "group" in w && w.group === g)); on([...all, spare ? { group: spare } : "person"]); }}>And somebody after them</button></div>;
}
