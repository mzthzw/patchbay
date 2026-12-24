// What can be said about one step, and about the flow as a whole. Everything is saved as it is said.
import { useContext, useId, useState, type ReactNode } from "react";
import type { Field } from "../../../../src/blueprint/types.ts";
import type { Clock, Flow, FlowStep } from "../../../../src/flows/types.ts";
import { data } from "../../data/state.ts";
import { merge } from "../../lib/patch.ts";
import { many } from "../../lib/words.ts";
import { KINDS as STARTS, StartLine } from "../../steps/Job.tsx";
import { Check, Icon, Label, Menu, NumberField, Pick, SavedArea, SavedLine, SavedText } from "../../ui/index.ts";
import { dropFlow, putStep, setFlow, setStep } from "./act.ts";
import { Mark_ } from "./Mark.tsx";
import { Answers, At, Calls, Else, Go, MaySpan, Said, Span, Whom, type StepOf } from "./parts.tsx";
import type { Fault } from "./faults.ts";
import { KINDS, kindOf, type ListId } from "./shape.ts";
import { clockSays, human, plain, whoWords } from "./tells.ts";

/** What is still to be put right, each leading to where that is done. */
export function Wrong({ all }: { all: Fault[] }) {
  if (!all.length) return null; const to = (x: Fault) => { const el = [`st-${x.field}`, `st-${x.field.split(".")[0]}`, `st-${x.field.split(".")[0]}-on`].map((id) => document.getElementById(id)).find(Boolean); el?.scrollIntoView({ block: "nearest" }); el?.focus({ preventScroll: true }); };
  const say = (x: Fault) => x.field ? <button type="button" className="text" onClick={() => to(x)}>{x.says}</button> : x.says, stop = all.filter((x) => x.level === "stop"), notes = all.filter((x) => x.level === "note");
  return <div className="st-wrong">{stop.length > 0 && <><b>Still to settle</b><ul>{stop.map((x) => <li key={x.says}>{say(x)}</li>)}</ul></>}{notes.length > 0 && <><b>Worth a look</b><ul>{notes.map((x) => <li key={x.says}>{say(x)}</li>)}</ul></>}</div>;
}
const Part = ({ says, note, children }: { says: string; note?: string; children: ReactNode }) => { const id = useId(); return <section className="st-part" aria-labelledby={id}><h3 id={id}>{says}</h3>{note && <p className="note">{note}</p>}{children}</section>; };

type Put = (more: object, keeps: string) => void;
type Of<K extends string> = { s: StepOf<K>; put: Put };
export function StepForm() {
  const { f, row, faults } = useContext(At), s = row!.s, put: Put = (more, keeps) => setStep(f.id, s.id, () => more, keeps);
  const also = !!(s.when || s.then || s.again || s.undo?.length), [more, setMore] = useState(also), pauses = ("ask" in s || "wait" in s) && f.clocks && Object.keys(f.clocks).length ? <Label says="Clocks that stand still meanwhile" id="st-pauses">{(p) => <Pick {...p} many placeholder="None" value={s.pauses ?? []} options={Object.keys(f.clocks!).map((k) => ({ id: k, says: human(k) }))} onChange={(v) => put({ pauses: v.length ? v : undefined }, "clocks that stand still")} />}</Label> : null;
  return <><Wrong all={faults} />
    <SavedText id="st-title" says="Name" value={s.title} save={(title) => { if (title.trim()) put({ title: title.trim() }, "its name"); }} />
    {"do" in s ? <Do s={s} put={put} /> : "think" in s ? <Think s={s} put={put} /> : "ask" in s ? <Ask s={s} put={put} /> : "hand" in s ? <Hand s={s} put={put} /> : "wait" in s ? <Wait s={s} put={put} /> : "choose" in s ? <Choose s={s} put={put} /> : "together" in s ? <Together s={s} put={put} /> : "each" in s ? <Each s={s} put={put} /> : "run" in s ? <Run s={s} put={put} /> : "clock" in s ? <SetClock s={s} put={put} /> : <Said id="st-stop" says="How it ended" area rows={2} value={s.stop} save={(stop) => put({ stop }, "how it ended")} />}
    {pauses}
    <button type="button" className="st-more" aria-expanded={more} onClick={() => setMore(!more)}><Icon name="right" size={14} />More about this step</button>
    {more && <div className="st-in">
      <Said id="st-when" cond says="Only when" placeholder="Always" note="Left empty, it is always done." value={s.when ?? ""} save={(w) => put({ when: w.trim() || undefined }, "when it is done")} />
      {!("choose" in s) && !("stop" in s) && <Go id="st-then" says="Then" next value={s.then} save={(then) => put({ then }, "where it goes on")} />}
      {("do" in s || "think" in s) && <div className="st-may"><Check id="st-again-on" on={!!s.again} set={(on) => put({ again: on ? { times: 3, wait: "5 minutes" } : undefined }, "whether it tries again")} label="Try again when it fails" says="Try again when it fails" />{s.again && <div className="st-two"><Label says="How often" id="st-again">{(p) => <NumberField {...p} least={1} most={20} value={s.again!.times} unit={s.again!.times === 1 ? "time" : "times"} onChange={(n) => put({ again: { ...s.again!, times: n ?? 1 } }, "how often it tries")} />}</Label><Span id="st-again-wait" says="With a wait of" value={s.again.wait} save={(wait) => put({ again: { ...s.again!, wait } }, "how long it waits to try again")} /></div>}</div>}
      {"do" in s && <Part says="If a later step fails" note="Calls that take this back, so nothing is left half done."><Calls id="st-undo" says="Add a call that takes it back" steps={s.undo ?? []} save={(make, keeps) => setStep(f.id, s.id, (x) => { const undo = make(x.undo ?? []); return { undo: undo.length ? undo : undefined }; }, keeps)} /></Part>}
      <p className="st-id">In conditions and in the file it is called <code>{s.id}</code>.</p>
    </div>}</>;
}

function Do({ s }: Of<"do">) { const { f } = useContext(At); return <Part says={s.do.length === 1 ? "The call it makes" : "The calls it makes, in order"}><Calls id="st-do" says="Add a call" open={!s.do.length} steps={s.do} save={(make, keeps) => setStep(f.id, s.id, (x) => ({ do: make((x as StepOf<"do">).do) }), keeps)} /></Part>; }
function Think({ s, put }: Of<"think">) {
  const { b } = useContext(At), said = (t: string) => { const x = t.replaceAll("_", " "); return x.charAt(0).toUpperCase() + x.slice(1); };
  return <><Said id="st-think" says="What to work out or write" area rows={3} value={s.think} save={(think) => put({ think }, "what it works out")} placeholder="Read the letter and say what they are asking for" />
    <div className="st-two"><Label says="Actions it may use" id="st-tools">{(p) => <Pick {...p} many placeholder="None" empty="It has no actions yet." value={s.tools ?? []} options={b.tools.map((t) => ({ id: t.name, says: said(t.name), note: t.use }))} onChange={(v) => put({ tools: v.length ? v : undefined }, "actions it may use")} />}</Label>
      <Label says="Knowledge it may look in" id="st-bases">{(p) => <Pick {...p} many placeholder="None" empty="It has no knowledge yet." value={s.bases ?? []} options={(b.knowledge ?? []).map((k) => ({ id: k.base, says: human(k.base) }))} onChange={(v) => put({ bases: v.length ? v : undefined }, "knowledge it may look in")} />}</Label></div>
    {(b.team?.members.length || s.agent) && <Label says="Who does it" id="st-agent">{(p) => <Pick {...p} value={s.agent ?? "."} options={[{ id: ".", says: "This agent" }, ...(b.team?.members ?? []).map((m) => ({ id: m.agent, says: human(m.agent), note: m.when }))]} onChange={(v) => put({ agent: v === "." ? undefined : v }, "who does it")} />}</Label>}
    <Part says="What it gives back" note="Later steps can go by these."><Answers id="st-gives" fields={s.gives} what="Another thing it gives back" none="Name something, such as reason" save={(gives, keeps) => put({ gives }, keeps)} /></Part></>;
}
const FIRST = "1 day";
function Reminds({ value, put }: { value: string[] | undefined; put: Put }) {
  const all = value ?? [], save = (next: string[]) => put({ remind: next.length ? next : undefined }, "when they are reminded");
  return <Part says="Reminders">{all.map((r, i) => <div key={i} className="st-line"><Span id={`st-remind-${i}`} says={i ? "And again after" : "After"} value={r} save={(v) => save(all.map((x, n) => n === i ? v : x))} /><button type="button" className="quiet" aria-label={`Take out reminder ${i + 1}`} onClick={() => save(all.filter((_, n) => n !== i))}><Icon name="close" size={14} /></button></div>)}<button type="button" id="st-remind" className="button button-2" onClick={() => save([...all, FIRST])}>{all.length ? "Add another" : "Remind them"}</button></Part>;
}
const formOf = (form: Record<string, Field>) => ({ form: Object.keys(form).length ? form : undefined });
function Ask({ s, put }: Of<"ask">) {
  const { f } = useContext(At); return <><Said id="st-ask" says="The question" area rows={2} value={s.ask} placeholder="Is the invoice right?" save={(ask) => put({ ask }, "the question")} />
    <Whom id="st-who" says="Who is asked" value={s.who} save={(who) => put({ who }, "who is asked")} />
    <Part says="What else they are asked" note="They always say yes or no."><Answers id="st-form" fields={s.form ?? {}} what="Something else to ask" none="Name something, such as amount" save={(form, keeps) => put(formOf(form), keeps)} /></Part>
    <Else id="st-no" says="If the answer is no" none="Go on, and let a later step go by it" value={s.no} stops="They said no." save={(no) => put({ no }, "what a no leads to")} />
    <MaySpan id="st-within" says="It has to be answered in time" value={s.within} save={(within) => put({ within, ...(within ? {} : { late: undefined }) }, "how long an answer may take")} />
    {s.within && <Else id="st-late" says="If nobody answers in time" none={`It is stuck, and ${whoWords(f.stuck)} hears`} asks value={s.late} stops="Nobody answered in time." save={(late) => put({ late }, "what happens when nobody answers")} />}
    <Reminds value={s.remind} put={put} /></>;
}
function Hand({ s, put }: Of<"hand">) {
  const { f } = useContext(At); return <><Said id="st-hand" says="What is handed over" value={s.hand} placeholder="The keys to {input.flat}" save={(hand) => put({ hand }, "what is handed over")} />
    <Whom id="st-to" says="Who takes it" value={s.to} save={(to) => put({ to }, "who takes it")} /><Said id="st-say" says="What they are told" area rows={2} value={s.say} save={(say) => put({ say }, "what they are told")} />
    <Said id="st-from" cond says="Who should have it now" placeholder="Whoever took it last" value={s.from ?? ""} save={(v) => put({ from: v.trim() || undefined }, "who should have it now")} />
    <Part says="What they fill in" note="They always say whether they have it."><Answers id="st-form" fields={s.form ?? {}} what="Something else to fill in" none="Name something, such as condition" save={(form, keeps) => put(formOf(form), keeps)} /></Part>
    <Else id="st-no" says="If they have not got it" none={`It is stuck, and ${whoWords(f.stuck)} hears`} value={s.no} stops="It was not there." save={(no) => put({ no }, "what happens when they have not got it")} />
    <MaySpan id="st-within" says="It has to be taken in time" value={s.within} save={(within) => put({ within, ...(within ? {} : { late: undefined }) }, "how long it may take")} />
    {s.within && <Else id="st-late" says="If nobody takes it in time" none={`It is stuck, and ${whoWords(f.stuck)} hears`} asks value={s.late} stops="Nobody took it in time." save={(late) => put({ late }, "what happens when nobody takes it")} />}
    <Reminds value={s.remind} put={put} /></>;
}
type Till = "for" | "until" | "event";
function Wait({ s, put }: Of<"wait">) {
  const { b } = useContext(At), w = s.wait, how: Till = "for" in w ? "for" : "until" in w ? "until" : "event", set = (wait: object, keeps: string) => put({ wait: Object.fromEntries(Object.entries(wait).filter(([, v]) => v !== undefined)) }, keeps), dot = "event" in w ? w.event.indexOf(".") : -1, home = "event" in w ? dot < 0 ? w.event : w.event.slice(0, dot) : "", what = "event" in w && dot >= 0 ? w.event.slice(dot + 1) : "";
  const own = b.platforms.map((p) => ({ id: p.alias ?? p.id, says: p.alias ? human(p.alias) : data.get().platforms?.find((x) => x.id === p.id)?.name ?? human(p.id) }));
  return <><Label says="What it waits for" id="st-wait">{(p) => <Pick {...p} value={how} options={[{ id: "for", says: "A time to pass" }, { id: "until", says: "A day" }, { id: "event", says: "Something to happen in a platform" }]} onChange={(h) => { if (h !== how) set(h === "for" ? { for: "1 day" } : h === "until" ? { until: "" } : { event: `${own[0]?.id ?? ""}.`, within: "7 days" }, "what it waits for"); }} />}</Label>
    {"for" in w ? <Span id="st-for" says="How long" value={w.for} save={(v) => set({ for: v }, "how long it waits")} /> : "until" in w ? <Said id="st-until" cond says="Until" placeholder="input.start_date - 3 days" value={w.until} save={(v) => set({ until: v.trim() }, "until when it waits")} /> : <>
      <div className="st-two"><Label says="Platform" id="st-platform">{(p) => <Pick {...p} value={home || null} placeholder="Platform" options={own.some((x) => x.id === home) || !home ? own : [{ id: home, says: human(home) }, ...own]} empty="No platforms are plugged in yet." onChange={(id) => set({ ...w, event: `${id}.${what}` }, "what it waits for")} />}</Label><SavedText id="st-event" says="What happens" placeholder="invoice.paid" value={what} save={(v) => set({ ...w, event: `${home}.${v.trim()}` }, "what it waits for")} /></div>
      <Said id="st-that" cond says="The one it is about" placeholder="event.id == steps.send.id" note="Left empty, any event of that name will do." value={w.that ?? ""} save={(v) => set({ ...w, that: v.trim() || undefined }, "which one it waits for")} />
      <MaySpan id="st-within" says="It has to come in time" first="7 days" value={w.within} save={(within) => set({ ...w, within, ...(within ? {} : { late: undefined }) }, "how long it may take")} />
      {w.within && <Go id="st-late" says="If it has not come by then" value={w.late?.go} save={(go) => set({ ...w, late: go ? { go } : undefined }, "what happens when it does not come")} />}</>}</>;
}
function Choose({ s, put }: Of<"choose">) {
  const set = (choose: { when: string; go: string }[], keeps: string) => put({ choose }, keeps), to = (i: number, more: object, keeps: string) => set(s.choose.map((c, n) => n === i ? { ...c, ...more } : c), keeps);
  return <Part says="Which way it goes" note="The first that holds is taken."><ol className="st-ways" id="st-choose">{s.choose.map((c, i) => <li key={i}><Said id={`st-choose.${i}`} cond says={i ? "Or if" : "If"} placeholder="input.amount > 5000" value={c.when} save={(v) => to(i, { when: v.trim() }, "when it goes that way")} /><Go id={`st-go-${i}`} says="Go to" value={c.go} save={(go) => { if (go) to(i, { go }, "where it goes"); }} />{s.choose.length > 1 && <button type="button" className="quiet" aria-label={`Take out way ${i + 1}`} onClick={() => set(s.choose.filter((_, n) => n !== i), "a way taken out")}><Icon name="close" size={14} /></button>}</li>)}</ol>
    <button type="button" className="button button-2" onClick={() => set([...s.choose, { when: "", go: s.else }], "another way")}>Add another way</button><Go id="st-else" says="Otherwise" value={s.else} save={(v) => { if (v) put({ else: v }, "where it goes otherwise"); }} /></Part>;
}
function Together({ s, put }: Of<"together">) {
  const n = s.together.length, lines = (together: FlowStep[][], keeps: string) => put({ together, ...(typeof s.need === "number" && s.need > together.length ? { need: "all" } : {}) }, keeps);
  return <><Label says="It goes on when" id="st-need">{(p) => <Pick {...p} value={String(s.need)} options={[{ id: "all", says: "All of them are done" }, { id: "any", says: "One of them is done" }, ...Array.from({ length: Math.max(0, n - 2) }, (_, i) => ({ id: String(i + 2), says: `${i + 2} of them are done` }))]} onChange={(v) => put({ need: v === "all" || v === "any" ? v : Number(v) }, "when it goes on")} />}</Label>
    <Part says="Lines side by side" note="Put steps into each line in the list."><ul className="st-lines" id="st-together">{s.together.map((l, i) => <li key={i}><span><b>Line {i + 1}</b><small>{l.length ? l.map((x) => x.title).join(", ") : "No steps yet"}</small></span><button type="button" className="quiet" aria-label={`Take out line ${i + 1}`} aria-disabled={n < 3 || undefined} onClick={() => { if (n > 2) lines(s.together.filter((_, k) => k !== i), `line ${i + 1} taken out`); }}><Icon name="close" size={14} /></button></li>)}</ul><button type="button" className="button button-2" onClick={() => lines([...s.together, []], "another line")}>Add a line</button></Part></>;
}
const Each = ({ s, put }: Of<"each">) => <><Said id="st-each" cond says="The list" placeholder="input.lines" value={s.each} save={(v) => put({ each: v.trim() }, "which list")} note="Inside, the one it is at is called item." />
  <div className="st-two"><Label says="No more than" id="st-most">{(p) => <NumberField {...p} least={1} value={s.most} onChange={(v) => put({ most: v ?? 1 }, "how many at most")} />}</Label><Label says="How many at a time" id="st-at">{(p) => <NumberField {...p} least={1} most={50} value={s.at ?? 1} onChange={(v) => put({ at: v && v > 1 ? v : undefined }, "how many at a time")} />}</Label></div>
  <p className="note" id="st-steps">{s.steps.length ? `${many(s.steps.length, "step")} for each, in the list.` : "Put what is done for each into the list, under this step."}</p></>;
function Run({ s, put }: Of<"run">) {
  const { b, f } = useContext(At), all = b.flows ?? [], to = all.find((x) => x.id === s.run), given = [...new Set([...Object.keys(to?.input ?? {}), ...Object.keys(s.with ?? {})])];
  return <><Label says="What it starts" id="st-run">{(p) => <Pick {...p} value={s.run || null} placeholder="Choose" options={all.map((x) => ({ id: x.id, says: x.id === f.id ? `${x.title}, from the beginning` : x.title }))} onChange={(run) => put({ run, with: undefined }, "what it starts")} />}</Label>
    <Check id="st-ends" on={!!s.ends} set={(on) => put({ ends: on || undefined }, "whether it waits for it")} label="Wait until it has ended" says="Wait until it has ended" />
    {given.length > 0 && <Part says="What it is given">{given.map((k) => <Said key={k} id={`st-with-${k}`} cond says={human(k)} {...(to?.input[k]?.about ? { note: to.input[k].about } : {})} value={String(s.with?.[k] ?? "")} save={(v) => { const { [k]: _, ...rest } = s.with ?? {}; put({ with: v.trim() ? { ...rest, [k]: v.trim() } : Object.keys(rest).length ? rest : undefined }, `${human(k)} it is given`); }} />)}</Part>}</>;
}
function SetClock({ s, put }: Of<"clock">) { const { f } = useContext(At), all = Object.keys(f.clocks ?? {}); return <div className="st-two"><Label says="Which clock" id="st-clock">{(p) => <Pick {...p} value={s.clock || null} placeholder="Choose" options={all.map((k) => ({ id: k, says: human(k) }))} empty="It has no clock yet." onChange={(clock) => put({ clock }, "which clock")} />}</Label><Label says="What happens to it" id="st-set">{(p) => <Pick {...p} value={s.set} options={[{ id: "start", says: "It starts" }, { id: "pause", says: "It pauses" }, { id: "go on", says: "It goes on" }, { id: "stop", says: "It stops" }]} onChange={(set) => put({ set }, "what happens to the clock")} />}</Label></div>; }

/** Which kind of step to put in. A name first, for whoever has one in mind. */
export function PutIn({ list, after }: { list: ListId; after?: string | undefined }) {
  const { f } = useContext(At), [title, setTitle] = useState("");
  return <><Label says="Name" id="st-new" note="What happens, in a few words. It can be changed later.">{(p) => <input {...p} className="field" value={title} autoComplete="off" placeholder="Checks the order" onChange={(e) => setTitle(e.target.value)} />}</Label>
    <Part says="What kind of step"><ul className="st-kinds">{KINDS.map((k) => { const off = k.id === "clock" && !Object.keys(f.clocks ?? {}).length; return <li key={k.id}><button type="button" aria-disabled={off || undefined} onClick={() => { if (!off) putStep(f.id, list, after, k.id, title.trim() || k.says); }}><Mark_ kind={KIND[k.id]} /><span><b>{k.says}</b><small>{off ? "Add a clock to the flow first" : k.note}</small></span></button></li>; })}</ul></Part></>;
}
const KIND = { do: "write", think: "think", ask: "ask", wait: "wait", choose: "choose", together: "together", each: "each", run: "flow", hand: "hand over", clock: "wait", stop: "end" } as const;
export const kindSays = (s: FlowStep) => KINDS.find((k) => k.id === kindOf(s))!.says;

/** What is true of the whole flow. */
export function FlowForm({ own }: { own: Fault[] }) {
  const { b, f } = useContext(At), set = (more: Record<string, unknown>, keeps: string) => setFlow(f.id, more, keeps), money = f.most?.spend, currency = money?.currency ?? b.rules.spend?.currency ?? "GBP", one = f.one?.trim(), ones = Object.keys(f.input).map((k) => ({ id: `input.${k}`, says: `One for each ${plain(k)}` }));
  const starts = (next: Flow["starts"], keeps: string) => set({ starts: next }, keeps), clocks = Object.entries(f.clocks ?? {}), dates = Object.entries(f.dates ?? {}), [clock, setClock] = useState("");
  return <><Wrong all={own} />
    <SavedText id="st-title" says="Name" value={f.title} save={(title) => { if (title.trim()) set({ title: title.trim() }, "its name"); }} /><SavedArea id="st-about" says="What it is for" rows={2} value={f.about} save={(about) => set({ about }, "what it is for")} />
    <Part says="What starts it">{f.starts.length > 0 && <ul className="rows" id="st-starts">{f.starts.map((s, i) => <li key={`${s.on}-${i}`} className="start"><StartLine s={s} set={(next) => starts(f.starts.map((x, n) => n === i ? next : x), "what starts it")} /><button type="button" className="quiet" aria-label={`Take out start ${i + 1}`} onClick={() => starts(f.starts.filter((_, n) => n !== i), "a start taken out")}><Icon name="close" size={14} /></button></li>)}</ul>}
      <Menu label="Add what starts it" align="start" className="button button-2" items={STARTS.map((k) => ({ says: k.says, act: () => starts([...f.starts, k.make()], "a start added") }))}>{f.starts.length ? "Add another" : "Choose what starts it"}</Menu></Part>
    <Part says="What it is given" note="Known from the first step on."><Answers id="st-input" fields={f.input} what="Another thing it is given" none="Name something, such as order" save={(input, keeps) => set({ input: Object.fromEntries([...Object.keys(f.input).filter((k) => !input[k]).map((k) => [k, null]), ...Object.entries(input).map(([k, x]) => [k, { ...Object.fromEntries(Object.keys(f.input[k] ?? {}).map((n) => [n, null])), ...x }])]) }, keeps)} /></Part>
    <Label says="At one time" id="st-one" note={one ? "A second start joins the one that is under way." : undefined}>{(p) => <Pick {...p} value={one || "."} options={[{ id: ".", says: "As many as are started" }, ...ones, ...(one && !ones.some((o) => o.id === one) ? [{ id: one, says: `One for each ${plain(one)}` }] : [])]} onChange={(v) => set({ one: v === "." ? null : v }, "how many go on at one time")} />}</Label>
    <Part says="It stops and says so after"><div className="st-three"><Label says="Days" id="st-days">{(p) => <NumberField {...p} least={1} clear placeholder="No end" value={f.most?.days ?? null} onChange={(days) => set({ most: { days } }, "most days")} />}</Label><Label says="Calls" id="st-calls">{(p) => <NumberField {...p} least={1} clear placeholder="Any" value={f.most?.calls ?? null} onChange={(calls) => set({ most: { calls } }, "most calls")} />}</Label><Label says={`Spend, ${currency}`} id="st-spend">{(p) => <NumberField {...p} least={0} any clear placeholder="Any" value={money?.amount ?? null} onChange={(amount) => set({ most: { spend: amount === null ? null : { amount, currency } } }, "most it may spend")} />}</Label></div></Part>
    <Whom id="st-stuck" says="Who hears when it cannot go on" value={f.stuck} save={(stuck) => set({ stuck }, "who hears when it is stuck")} />
    <Part says="Clocks" note="Time allowed, counted only while the clock runs.">{clocks.length > 0 && <ul className="st-lines">{clocks.map(([k, c]) => <li key={k}><div className="st-clock"><SavedLine label={`What ${human(k)} counts`} value={c.about} save={(about) => set({ clocks: { [k]: { about } } }, `what ${human(k)} counts`)} /><Span id={`st-clocks.${k}`} says="Lasts" value={c.lasts} save={(lasts) => set({ clocks: { [k]: { lasts } } }, `how long ${human(k)} lasts`)} /><small>{clockSays(c)}</small></div><button type="button" className="quiet" aria-label={`Take out ${human(k)}`} onClick={() => set({ clocks: clocks.length === 1 ? null : { [k]: null } }, `${human(k)} taken out`)}><Icon name="close" size={14} /></button></li>)}</ul>}
      <form className="input-add" onSubmit={(e) => { e.preventDefault(); const id = clock.trim().toLowerCase().replace(/[^a-z\d]+/g, "_").replace(/^[_\d]+|_+$/g, ""); if (!id || f.clocks?.[id]) return; set({ clocks: merge(f.clocks ?? {}, { [id]: { about: clock.trim(), lasts: "20 working days", out: { tell: f.stuck } } satisfies Clock }) }, `${human(id)} added`); setClock(""); }}><input id="st-clocks" className="field" aria-label="Another clock" placeholder="Name a clock, such as time to reply" value={clock} autoComplete="off" onChange={(e) => setClock(e.target.value)} /><button type="submit" className="button button-2">Add</button></form></Part>
    {dates.length > 0 && <Part says="Days the work hangs on" note="When one moves, what was arranged moves with it.">{dates.map(([k, d]) => <Said key={k} id={`st-dates.${k}`} cond says={d.about || human(k)} value={d.is} save={(is) => set({ dates: { [k]: { is: is.trim() } } }, `the day ${human(k)}`)} />)}</Part>}
    {f.calendar && <p className="st-id">Working days: {f.calendar.week ?? "mon-fri"}, {f.calendar.hours ?? "09:00-17:00"}, {f.calendar.zone}{f.calendar.off?.length ? `, less ${many(f.calendar.off.length, "day")} off` : ""}.</p>}
    <p className="st-end"><button type="button" className="text" onClick={() => dropFlow(f.id)}>Take this flow out</button></p></>;
}
