// The control for a setting, by what kind of value it has. The list of settings is src/options; nothing here knows any of
// them by name, so a new one there needs nothing new here.
import { useMemo, useState } from "react";
import type { Kind } from "../../../src/options/types.ts";
import { data } from "../data/state.ts";
import { Check, Choices } from "../ui/Choice.tsx";
import { Label } from "../ui/Fields.tsx";
import type { Option } from "../ui/List.tsx";
import { NumberField } from "../ui/Number.tsx";
import { Pick } from "../ui/Pick.tsx";
import { TimeField } from "../ui/When.tsx";
import { house } from "./state.ts";

const known = (kind: "currency" | "timeZone") => { try { return Intl.supportedValuesOf(kind); } catch { return kind === "currency" ? ["EUR", "GBP", "USD"] : ["UTC"]; } }, FIRST = ["GBP", "EUR", "USD"];
export function moneyList(): Option[] { const n = new Intl.DisplayNames("en-GB", { type: "currency" }); return known("currency").map((id) => ({ id, says: n.of(id) ?? id, end: id })).sort((a, b) => Number(FIRST.includes(b.id)) - Number(FIRST.includes(a.id)) || a.says.localeCompare(b.says, "en-GB")); }
export const zoneList = (now?: string): Option[] => [...new Set([...(now ? [now] : []), ...known("timeZone")])].map((id) => ({ id, says: id.replaceAll("_", " ") }));
const TONGUES = "ar bg bn ca cs cy da de el en es et eu fa fi fil fr ga gd gl gu he hi hr hu hy id is it ja ka kn ko lt lv mk ml mr ms mt nb nl pa pl pt ro ru sk sl sq sr sv sw ta te th tr uk ur vi zh zu".split(" ");
/** A setting keeps a language by its English name, as somebody would write it. */
const tongues = (): Option[] => { const n = new Intl.DisplayNames("en-GB", { type: "language" }); return TONGUES.map((t) => n.of(t) ?? t).sort((a, b) => a.localeCompare(b, "en-GB")).map((id) => ({ id, says: id })); };

type Picks = Extract<Kind, { is: "pick" }>["from"];
/** What there is to choose from, or null where this page cannot know: then it is typed. */
function useChoices(from: Picks | undefined, now: unknown): Option[] | null {
  const people = house.use((s) => s.at?.people), groups = house.use((s) => s.at?.groups), models = data.use((s) => s.parts?.models), agents = data.use((s) => s.agents), platforms = data.use((s) => s.platforms);
  return useMemo(() => {
    const some = (list: Option[] | undefined | null) => list?.length ? list : null; switch (from) {
      case "zones": return zoneList(typeof now === "string" ? now : undefined); case "currencies": return moneyList(); case "languages": return tongues();
      case "models": return some(models?.map((x) => ({ id: x.id, says: x.name, note: x.does }))); case "people": return some(people?.map((p) => ({ id: p.id, says: p.name, note: p.email }))); case "groups": return some(groups?.map((g) => ({ id: g.id, says: g.id, note: g.about || undefined })));
      case "agents": return some(agents?.map((a) => ({ id: a.name, says: a.title }))); case "platforms": return some(platforms?.map((p) => ({ id: p.id, says: p.name }))); default: return null;
    }
  }, [from, people, groups, models, agents, platforms]);
}

/** What a setting nobody has said anything about starts with, so that there is something to change. */
export function blank(k: Kind): unknown {
  switch (k.is) { case "yes/no": return false; case "choice": case "pick": return k.many ? [] : null; case "number": return k.least ?? null; case "span": return k.least ?? "1 day"; case "time": return "09:00"; case "list": return []; case "map": return {}; case "rows": return k.single ? {} : [{}]; default: return ""; }
}
/** What the control opens with: an empty list has one line to type in, which is left out again where nothing is written on it. */
export const ready = (k: Kind, v: unknown): unknown => k.is === "rows" && !k.single && Array.isArray(v) && !v.length ? [{}] : v;
export const filled = (k: Kind, v: unknown): unknown => k.is === "rows" && !k.single && Array.isArray(v) ? v.filter((r) => Object.values(r as object).some((x) => x !== "" && x !== null && x !== undefined && !(Array.isArray(x) && !x.length))) : v;
const UNITS = ["minute", "hour", "working hour", "day", "working day", "week", "month", "year"], list = (v: unknown): string[] => Array.isArray(v) ? v.map(String) : [];

/** Several texts, one on each line. */
function Lines({ value, onChange, like, ...p }: { id: string; "aria-describedby"?: string; "aria-invalid"?: true; value: unknown; onChange: (v: string[]) => void; like?: string | undefined }) {
  const [text, set] = useState(() => list(value).join("\n")); return <textarea {...p} className="field grow" rows={3} value={text} placeholder={like} onChange={(e) => { set(e.target.value); onChange([...new Set(e.target.value.split("\n").map((x) => x.trim()).filter(Boolean))]); }} />;
}
/** A length of time. With none given it stands empty: what nobody said is not shown as if they had. */
function Span({ value, onChange, may, unitsOf, children }: { value: unknown; onChange: (v: string | null) => void; may: boolean; unitsOf: string; children: (draw: Parameters<typeof Label>[0]["children"]) => React.ReactNode }) {
  const m = /^(\d+) ?(.+?)s?$/.exec(String(value ?? "")), n = m ? Number(m[1]) : null, [last, setLast] = useState("day"), unit = UNITS.includes(m?.[2] ?? "") ? m![2]! : last, say = (n: number, u: string) => onChange(`${n} ${u}${n === 1 ? "" : "s"}`);
  return <div className="value-span">{children((p) => <NumberField {...p} value={n} least={1} clear={may} onChange={(x) => x === null ? onChange(null) : say(x, unit)} />)}<Pick label={`${unitsOf}, counted in`} value={unit} onChange={(u) => { setLast(u); if (n !== null) say(n, u); }} options={UNITS.map((u) => ({ id: u, says: `${u}${n === 1 ? "" : "s"}` }))} /></div>;
}
interface Of { kind: Kind; value: unknown; /** It may be left empty: said under it, and it can be emptied again. */ may?: boolean | undefined; onChange: (v: unknown) => void; id: string; label: string; note?: string | undefined; bad?: string | undefined }
export function Value({ kind: k, value, onChange, id, label, may = false, note = may ? "May be left empty." : undefined, bad }: Of) {
  const from = useChoices(k.is === "pick" ? k.from : undefined, value), field = (says: string, draw: Parameters<typeof Label>[0]["children"], more = note) => <Label says={says} id={id} note={more} bad={bad}>{draw}</Label>;
  // A few to choose from are a group with the setting's own name, which stands over it already.
  const group = (draw: React.ReactNode) => <div role="group" aria-label={label}>{draw}{bad && <p className="note label-bad" id={`${id}-note`}>{bad}</p>}</div>;
  switch (k.is) {
    case "yes/no": return group(<Choices id={id} label={label} value={typeof value === "boolean" ? value ? "yes" : "no" : null} onChange={(v) => onChange(v === "yes")} options={[{ id: "yes", says: "Yes" }, { id: "no", says: "No" }]} />);
    case "choice": return k.many ? group(<div className="value-ticks">{k.of.map((c, i) => <Check key={c.id} {...(i ? {} : { id })} says={c.label} note={c.about} on={list(value).includes(c.id)} set={(on) => onChange(k.of.map((x) => x.id).filter((x) => x === c.id ? on : list(value).includes(x)))} />)}</div>)
      : group(<Choices id={id} label={label} value={typeof value === "string" ? value : null} onChange={onChange} options={k.of.map((c) => ({ id: c.id, says: c.label, note: c.about }))} />);
    case "number": return field(label, (p) => <NumberField {...p} value={typeof value === "number" ? value : null} clear={may} onChange={onChange} {...(k.least !== undefined ? { least: k.least } : {})} {...(k.most !== undefined ? { most: k.most } : {})} {...(k.step ? { step: k.step } : {})} {...(k.unit ? { unit: k.unit } : {})} />);
    case "time": return field(label, (p) => <TimeField {...p} value={typeof value === "string" ? value : ""} onChange={onChange} />);
    case "span": return <Span value={value} onChange={onChange} may={may} unitsOf={label}>{(draw) => field(label, draw)}</Span>;
    case "list": return field(label, (p) => <Lines {...p} value={value} onChange={onChange} like={k.of.is === "text" ? k.of.like : undefined} />, note ?? "One on each line.");
    case "rows": {
      const lines = (k.single ? [value ?? {}] : Array.isArray(value) ? value : []) as Record<string, unknown>[], put = (next: Record<string, unknown>[]) => onChange(k.single ? next[0] ?? {} : next);
      return group(<div className="value-rows">{lines.map((r, i) => <div key={i} className="value-row">{Object.entries(k.fields).map(([f, d], j) => <Value key={f} kind={d.value} id={!i && !j ? id : `${id}-${i}-${f}`} label={d.label} may={!!d.may} value={r[f]} onChange={(v) => put(lines.map((x, n) => n === i ? { ...x, [f]: v } : x))} />)}{!k.single && <button type="button" className="text" onClick={() => put(lines.filter((_, n) => n !== i))} aria-label={`Take out line ${i + 1}`}>Take out</button>}</div>)}{!k.single && <button type="button" {...(lines.length ? {} : { id })} className="button button-2" onClick={() => put([...lines, {}])}>Add a line</button>}</div>);
    }
    case "pick": if (from) return field(label, (p) => k.many ? <Pick {...p} many value={list(value)} options={from} onChange={onChange} /> : may ? <Pick {...p} value={typeof value === "string" ? value : ""} options={[{ id: "", says: "Left empty" }, ...from]} onChange={(v) => onChange(v || null)} /> : <Pick {...p} value={typeof value === "string" ? value : null} options={from} onChange={onChange} />);
      return field(label, (p) => k.many ? <Lines {...p} value={value} onChange={onChange} /> : <input {...p} className="field" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />, note ?? (k.many ? "One on each line." : undefined));
    case "text": return field(label, (p) => k.long ? <textarea {...p} className="field grow" rows={4} value={String(value ?? "")} placeholder={k.like} maxLength={k.most} onChange={(e) => onChange(e.target.value)} /> : <input {...p} className="field" value={String(value ?? "")} placeholder={k.like} maxLength={k.most} onChange={(e) => onChange(e.target.value)} />);
    default: return field(label, (p) => <input {...p} className="field" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />);
  }
}
