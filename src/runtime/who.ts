// Who has to say yes, as people, and whether somebody who says it is one of them.
import type { Who } from "../rules/types.ts";
import { isObject } from "./calls.ts";
import { reader, Stopped, type Asking, type Scene } from "./doing.ts";
import { Unread, type Person } from "./ports.ts";
import { fill, reading, text } from "./values.ts";
import type { World } from "./world.ts";

/** One yes that is needed. `ids`: emails or ids, lower case. Absent, with no group: anybody who can see the question. */
export interface Need { rules: { rule: string; says: string }[]; label: string; ids?: string[]; group?: string; not?: string[]; within?: string; late?: unknown; who: Who }

const low = (s: unknown) => text(s).trim().toLowerCase();
export const calledAs = (p: Pick<Person, "id" | "email">) => [low(p.id), low(p.email)].filter(Boolean);

/** Everybody who must say yes to these, in order, each once. */
export async function needsFor(scene: Scene, asks: Asking[], /** What is asked for has its values already. */ filled = false): Promise<Need[]> {
  const out: Need[] = [];
  for (const a of asks) for (const who of Array.isArray(a.who) ? a.who.flat(3) as Who[] : [a.who]) {
    const n = { ...(await one(scene, who, filled)), rules: [{ rule: a.rule, says: a.says }], ...(a.not?.length ? { not: a.not.map(low) } : {}), ...(a.within ? { within: a.within } : {}), ...(a.late ? { late: a.late } : {}) };
    const had = out.find((x) => x.label === n.label && x.group === n.group && JSON.stringify(x.ids) === JSON.stringify(n.ids));
    if (!had) { out.push(n); continue; }
    if (!had.rules.some((r) => r.rule === a.rule)) had.rules.push(...n.rules);
    if (n.not) had.not = [...new Set([...(had.not ?? []), ...n.not])];
    if (n.within && !had.within) { had.within = n.within; if (n.late) had.late = n.late; }
  }
  return out;
}

/** A blank that nothing fills: it would be asked for as it is written. */
const open = (v: unknown): boolean => { if (typeof v !== "string") return !!v && typeof v === "object" && Object.values(v).some(open); const r = reading(v); return (r.kind === "text" ? [r.text] : r.kind === "mix" ? r.parts.filter((p) => typeof p === "string") : []).some((s) => /\{\s*[\p{L}_][\p{L}\p{N}_.$-]*\s*\}/u.test(s)); };

async function one(scene: Scene, who: Who, filled: boolean): Promise<Omit<Need, "rules">> {
  if (who === "person") return scene.person ? { who, label: scene.person.name, ids: calledAs(scene.person) } : { who, label: "whoever looks after it" };
  if (isObject(who) && "group" in who) {
    const g = who.group as string;
    // "person.manager" and an address stand for one person.
    if (g.includes("@")) return { who, label: g, ids: [low(g)] };
    return { who, label: g, group: g, ...(scene.w.groups?.[g] ? { ids: scene.w.groups[g]!.map(low) } : {}) };
  }
  if (isObject(who) && "call" in who) {
    const w = who as Extract<Who, { call: string }>, scope = { person: scene.person ?? {}, setting: scene.settings, today: scene.today };
    let got: unknown;
    const given = (filled ? w.with ?? {} : fill(w.with ?? {}, scope)) as Record<string, unknown>, lacks = filled ? [] : Object.keys(w.with ?? {}).filter((k) => given[k] === undefined || given[k] === null || given[k] === "" || open(w.with![k]));
    if (lacks.length) throw new Stopped("failed", `It was not done: who has to say yes to it could not be looked up, since ${lacks.join(" and ")} could not be filled in.`);
    try { got = await reader(scene.w)(w.call, given, scene.person); } catch (e) { if (e instanceof Unread) throw new Stopped("failed", `It was not done: who has to say yes to it could not be looked up (${e.message}).`); throw e; }
    const found = [w.field.replace(/^result\./, "").split(".").reduce<unknown>((v, k) => (Array.isArray(v) ? (/^\d+$/.test(k) ? v[Number(k)] : v.map((x) => (isObject(x) ? x[k] : undefined))) : isObject(v) ? v[k] : undefined), got)].flat(3).filter((x) => x !== undefined && x !== null && x !== "");
    if (!found.length) throw new Stopped("failed", "It was not done: somebody has to say yes to it, and the platform does not say who.");
    return { who, label: found.map(text).join(" or "), ids: found.map(low) };
  }
  throw new Stopped("failed", "It was not done: who has to say yes to it is not known.");
}

/** Whether this person's yes is one that counts, or why not. */
export function counts(w: Pick<World, "groups">, need: Need, p: Person): true | string {
  const mine = calledAs(p);
  if (need.not?.some((x) => mine.includes(x))) return `${p.name} may not say yes to this one: it has to be somebody else.`;
  if (need.group && (p.groups ?? []).some((g) => low(g) === low(need.group))) return true;
  if (!need.ids) return need.group ? `Only ${need.group} can say yes to this.` : true;
  return need.ids.some((x) => mine.includes(x)) ? true : `Only ${need.label} can say yes to this.`;
}
