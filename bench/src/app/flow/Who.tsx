// Who is asked, told or handed something: the person asking, a team, one person, somebody looked up, or several in turn.
import { useContext, useMemo, useState, type ReactNode } from "react";
import type { Late } from "../../../../src/flows/types.ts";
import type { Who } from "../../../../src/rules/types.ts";
import { api, type Operation } from "../../data/api.ts";
import { homeOf, useCalls } from "../../data/calls.ts";
import { notice } from "../../data/state.ts";
import { fieldsOf } from "../../lib/shape.ts";
import { many } from "../../lib/words.ts";
import { CallPick } from "../../steps/CallPick.tsx";
import { Icon, Label, Menu, Pick, SavedText, type Option } from "../../ui/index.ts";
import { house } from "../state.ts";
import { At, Go, Said } from "./parts.tsx";
import { listOf } from "./shape.ts";
import { groupSays } from "../../../../src/path/words.ts";
import { human, upper, who, type Value } from "./tells.ts";

type One = Exclude<Who, Who[]>; type Look = Extract<Who, { call: string }>;
const ME = ".", OTHER = "other", LOOK = "look", MAIL = /(?:^|\.)(?:e_?-?mail(?:_?address)?|mail|userPrincipalName)$/i;
/** What a list is wrapped in, which says nothing about whose it is. */
const WRAP = /^(?:edges|nodes?|data|items|results?|value|records)$/;
/** All that is known when somebody is looked up. */
const KNOWN: Value[] = [{ id: "person.email", says: "Their email address", group: "The person asking" }, { id: "person.name", says: "Their name", group: "The person asking" }, { id: "person.id", says: "Their id", group: "The person asking" }, { id: "today", says: "Today", group: "The day" }];
const isLook = (w: One): w is Look => typeof w === "object" && "call" in w;

/** A look-up of a person by a call, as whole as the call lets it be. */
function lookBy(op: Operation, call: string): Look {
  const all = fieldsOf(op.result, false).filter((x) => !x.inside), must = op.params.filter((p) => p.required && p.in !== "header");
  return { platform: call.split(".")[0]!, call, ...(must.length ? { with: Object.fromEntries(must.map((p) => [p.name, /mail|user/i.test(p.name) ? "{person.email}" : ""])) } : {}), field: (all.find((x) => /manager|owner|approver|lead/i.test(x.path) && MAIL.test(x.path)) ?? all.find((x) => MAIL.test(x.path)))?.path ?? "" };
}
function LookUp({ id, value, save }: { id: string; value: Look | null; save: (w: Look) => void }) {
  const at = useContext(At), { b } = at, ids = useMemo(() => value ? [value.call] : [], [value?.call]), op = useCalls(b, ids)(value?.call ?? ""), home = useMemo(() => b.platforms.map((p) => p.id), [b.platforms]), inner = useMemo(() => ({ ...at, values: KNOWN }), [at]);
  const fields = useMemo((): Option[] => op ? fieldsOf(op.result, false).filter((x) => !x.inside).map((x) => ({ id: x.path, says: human(x.name), note: human(x.path.split(".").slice(0, -1).filter((p) => !WRAP.test(p)).join(" ")) || undefined, words: x.path })) : [], [op]);
  const take = async (call: string) => { try { const got = await api.call(call), p = b.platforms.find((x) => x.id === call.split(".")[0]); save(lookBy(got, p?.alias ? p.alias + call.slice(call.indexOf(".")) : call)); } catch (x) { notice(`Not chosen. ${x instanceof Error ? x.message : x}`, { bad: true }); } };
  return <div className="st-look"><Label says="Where they are looked up" id={`${id}-call`}>{(p) => <CallPick {...p} label="Where they are looked up" value={value ? homeOf(b, value.call) : ""} on={(c) => void take(c)} platforms={home} effects="read" {...(op && value ? { more: [{ id: homeOf(b, value.call), says: op.title }] } : {})} placeholder="Find a read, such as get employee" />}</Label>
    {value && <At.Provider value={inner}>{Object.entries(value.with ?? {}).map(([k, v]) => <Said key={k} id={`${id}-with-${k}`} says={human(k)} value={String(v)} save={(x) => save({ ...value, with: { ...value.with, [k]: x } })} />)}
      {fields.length ? <Label says="Which part says who it is" id={`${id}-field`} note="Their email address, or the id they sign in with.">{(p) => <Pick {...p} search value={value.field || null} placeholder="Choose" options={fields.some((x) => x.id === value.field) || !value.field ? fields : [{ id: value.field, says: human(value.field) }, ...fields]} onChange={(field) => save({ ...value, field })} />}</Label>
        : <SavedText id={`${id}-field`} says="Which part says who it is" placeholder="manager.email" value={value.field} save={(field) => save({ ...value, field: field.trim() })} />}</At.Provider>}</div>;
}
function OneOf({ says, id, value, save, note, end }: { says: string; id: string; value: One; save: (w: One) => void; note?: ReactNode; end?: ReactNode }) {
  const at = house.use((s) => s.at), [way, setWay] = useState(""), group = typeof value === "object" && "group" in value ? value.group : "";
  const options = useMemo((): Option[] => {
    const groups = (at?.groups ?? []).map((g): Option => ({ id: `g ${g.id}`, says: upper(groupSays(g.id)), note: g.about || many(g.people, "person", "people"), group: "Teams" })); if (group && !group.includes("@") && !groups.some((g) => g.id === `g ${group}`)) groups.unshift({ id: `g ${group}`, says: upper(groupSays(group)), note: "Not among the teams in Settings", group: "Teams" }); const people = (at?.people ?? []).flatMap((p): Option[] => p.email ? [{ id: `g ${p.email}`, says: p.name, note: p.email, group: "One person" }] : []); if (group.includes("@") && !people.some((p) => p.id === `g ${group}`)) people.unshift({ id: `g ${group}`, says: group, group: "One person" });
    return [{ id: ME, says: "The person asking", group: "Whoever it is" }, { id: LOOK, says: "Somebody looked up", note: "Such as a manager, from a record in one of its platforms", group: "Whoever it is" }, ...groups, ...people, { id: OTHER, says: "Somebody else, by name", note: "A team or an email address", group: "Not listed" }];
  }, [at, group]);
  const kept = typeof value === "object" && "table" in value, known = value === "person" ? ME : isLook(value) ? LOOK : group ? `g ${group}` : "table", now = way || known;
  return <><div className="st-line"><Label says={says} id={id} note={note}>{(p) => <Pick {...p} value={now} options={kept ? [{ id: "table", says: upper(who(value)) }, ...options] : options} search={options.length > 9} onChange={(v) => { if (v === known) return setWay(""); if (v === OTHER || v === LOOK) return setWay(v); setWay(""); save(v === ME ? "person" : { group: v.slice(2) }); }} />}</Label>{end}</div>
    {now === OTHER && <div className="st-under"><SavedText id={`${id}-other`} says="Name of the team, or an email address" placeholder="warehouse" value="" save={(v) => { if (v.trim()) { setWay(""); save({ group: v.trim() }); } }} /></div>}
    {now === LOOK && <div className="st-under"><LookUp id={id} value={isLook(value) ? value : null} save={(w) => { setWay(""); save(w); }} /></div>}</>;
}

/** `chain`: whether there may be several. "ask": in turn, each once the one before has said yes. "tell": all of them. */
export function Whom({ says, id, value, save, note, chain }: { says: string; id: string; value: Who; save: (w: Who) => void; note?: ReactNode; chain?: "ask" | "tell" }) {
  const all = (Array.isArray(value) ? value.flat(3) : [value]) as One[], put = (next: One[]) => save(next.length === 1 ? next[0]! : next), shift = (i: number, by: number) => { const out = [...all], [it] = out.splice(i, 1); out.splice(i + by, 0, it!); put(out); };
  return <div className="st-who">{all.map((w, i) => <OneOf key={i} says={i ? chain === "tell" ? "And" : "Then" : says} id={i ? `${id}-${i}` : id} value={w} save={(x) => put(all.with(i, x))} {...(!i && note ? { note } : {})} end={all.length > 1 && <Menu label={`${upper(who(w))}: more`} items={[...(chain === "tell" ? [] : [{ says: "Ask sooner", act: () => shift(i, -1), off: !i }, { says: "Ask later", act: () => shift(i, 1), off: i === all.length - 1 }, "line" as const]), { says: "Take out", act: () => put(all.toSpliced(i, 1)) }]}><Icon name="more" /></Menu>} />)}
    {chain && <p className="st-also"><button type="button" className="text" onClick={() => put([...all, "person"])}>{chain === "tell" ? "Tell somebody else as well" : "Ask somebody else after that"}</button>{chain === "ask" && all.length > 1 && <span>Each is asked once the one before has said yes.</span>}</p>}</div>;
}

type How = "none" | "go" | "ask" | "stop";
/** What happens where there is no answer, or it is a no. */
export function Else({ says, id, value, save, none, asks, stops }: { says: string; id: string; value: Late | undefined; save: (v: Late | undefined) => void; none: string; asks?: boolean; stops: string }) {
  const { f, row } = useContext(At), how: How = !value ? "none" : "go" in value ? "go" : "ask" in value ? "ask" : "stop", list = row ? listOf(f.steps, row.list) ?? [] : f.steps;
  const options: { id: How; says: string }[] = [{ id: "none", says: none }, { id: "go", says: "Go to another step" }, ...(asks ? [{ id: "ask" as const, says: "Ask somebody else as well" }] : []), { id: "stop", says: "End, and say why" }];
  return <div className="st-else"><Label says={says} id={id}>{(p) => <Pick {...p} value={how} options={options} onChange={(h) => save(h === "none" ? undefined : h === "go" ? { go: list.find((s) => s.id !== row?.s.id)?.id ?? "end" } : h === "ask" ? { ask: "person" } : { stop: stops })} />}</Label>
    {value && ("go" in value ? <Go says="Which step" id={`${id}-go`} value={value.go} save={(go) => { if (go) save({ go }); }} /> : "ask" in value ? <Whom says="Who else" id={`${id}-who`} value={value.ask} save={(ask) => save({ ask })} /> : <Said says="What it says" id={`${id}-stop`} value={value.stop} save={(stop) => save({ stop })} />)}</div>;
}
