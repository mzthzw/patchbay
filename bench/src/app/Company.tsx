// What is true of the company, asked in the first questions and changed in Settings.
import { useMemo, useState, type ReactNode } from "react";
import { Choices } from "../ui/Choice.tsx";
import { Label } from "../ui/Fields.tsx";
import { Pick } from "../ui/Pick.tsx";
import { TimeField } from "../ui/When.tsx";
import { DAYS, moneyOf, week } from "./begun.ts";
import { house, keepHouse } from "./state.ts";
import { moneyList, zoneList } from "./Value.tsx";

/** What stands in the way of keeping it, and the field it is about. */
export interface Wrong { at: string; says: string }
export const Wrongs = ({ bad }: { bad: Wrong[] }) => <><b>{bad.length === 1 ? "One thing to put right" : `${bad.length} things to put right`}</b><ul>{bad.map((b) => <li key={b.at}><a className="text" href={`#${b.at}`} onClick={(x) => { x.preventDefault(); document.getElementById(b.at)?.focus(); }}>{b.says}</a></li>)}</ul></>;
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Its fields, and what keeps them. `more` stands after the working hours. */
export function useCompany(more?: ReactNode): { fields: ReactNode; keep: () => Promise<Wrong[]> } {
  const all = house.use((s) => s.at!), had = all.house.set, signs = had["company.signs"] as { name: string; email: string } | "person" | undefined, hours = (had["company.hours"] as string | undefined ?? "09:00-17:00").split("-");
  const [f, set] = useState(() => ({ name: all.house.title, money: had["company.currency"] as string | undefined ?? moneyOf(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone), zone: had["company.zone"] as string | undefined ?? Intl.DateTimeFormat().resolvedOptions().timeZone, days: had["company.week"] as string[] | undefined ?? ["mon", "tue", "wed", "thu", "fri"], from: hours[0]!, to: hours[1]!, who: signs && signs !== "person" ? "other" as const : "person" as "person" | "other", person: signs && signs !== "person" ? signs.name : "", email: signs && signs !== "person" ? signs.email : "" })), [bad, setBad] = useState<Record<string, string>>({}), put = (x: Partial<typeof f>) => set((s) => ({ ...s, ...x }));
  const money = useMemo(moneyList, []), zones = useMemo(() => zoneList(f.zone), []);
  const keep = async () => {
    const wrong: Wrong[] = []; if (!f.name.trim()) wrong.push({ at: "begin-name", says: "The company has no name yet." }); if (!f.money) wrong.push({ at: "begin-money", says: "No currency is picked." }); if (!f.days.length) wrong.push({ at: "begin-days", says: "No working day is picked." });
    if (f.who === "other") { if (!f.person.trim()) wrong.push({ at: "begin-person", says: "Whoever signs off has no name yet." }); if (!MAIL.test(f.email.trim())) wrong.push({ at: "begin-email", says: "That is not a work email address." }); } setBad(Object.fromEntries(wrong.map((w) => [w.at, w.says]))); if (wrong.length) return wrong;
    await keepHouse({ title: f.name.trim(), set: { "company.currency": f.money, "company.zone": f.zone, "company.week": f.days, "company.hours": `${f.from}-${f.to}`, "company.signs": f.who === "person" ? "person" : { name: f.person.trim(), email: f.email.trim() } } }); return [];
  };
  return { keep, fields: <>
    <div className="begin-two"><div className="begin-all"><Label says="Name" id="begin-name" bad={bad["begin-name"]}>{(p) => <input {...p} className="field" value={f.name} autoComplete="organization" onChange={(x) => put({ name: x.target.value })} />}</Label></div>
      <Label says="Currency" id="begin-money" bad={bad["begin-money"]}>{(p) => <Pick {...p} value={f.money} placeholder="Pick one" options={money} search onChange={(v) => put({ money: v })} />}</Label><Label says="Time zone" id="begin-zone">{(p) => <Pick {...p} value={f.zone} options={zones} search onChange={(v) => put({ zone: v })} />}</Label>
      <Label says="Working days" id="begin-days" bad={bad["begin-days"]}>{(p) => <Pick {...p} many value={f.days} says={f.days.length ? week(f.days) : undefined} options={DAYS.map(([id, says]) => ({ id: id as string, says }))} onChange={(v) => put({ days: DAYS.map(([id]) => id as string).filter((d) => v.includes(d)) })} />}</Label>
      <div className="begin-hours"><Label says="From" id="begin-from">{(p) => <TimeField {...p} value={f.from} onChange={(v) => put({ from: v })} />}</Label><Label says="To" id="begin-to">{(p) => <TimeField {...p} value={f.to} onChange={(v) => put({ to: v })} />}</Label></div></div>
    {more}<section className="sec"><h2>Who says yes before money moves or something is deleted?</h2><Choices label="Who says yes" value={f.who} onChange={(who) => put({ who })} options={[{ id: "person", says: "Whoever asked the agent" }, { id: "other", says: "Somebody else", note: "Can be set differently for each agent and each amount" }]} />
      {f.who === "other" && <div className="begin-two begin-under"><Label says="Their name" id="begin-person" bad={bad["begin-person"]}>{(p) => <input {...p} className="field" value={f.person} autoComplete="off" onChange={(x) => put({ person: x.target.value })} />}</Label><Label says="Their work email" id="begin-email" bad={bad["begin-email"]}>{(p) => <input {...p} className="field" type="email" value={f.email} autoComplete="off" onChange={(x) => put({ email: x.target.value })} />}</Label></div>}</section>
  </> };
}
