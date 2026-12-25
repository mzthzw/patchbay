// Who has to say yes, as people, and whether somebody who says it is one of them.
import type { Who } from "../rules/types.ts";
import { isObject } from "./calls.ts";
import { reader, Stopped, type Asking, type Scene } from "./doing.ts";
import { Unread, type Person } from "./ports.ts";
import { fill, reading, text } from "./values.ts";
import { approvalsOf } from "./settings.ts";
import { standInOf, TWO } from "./yeses.ts";
import type { World } from "./world.ts";

/** One yes that is needed. `ids`: emails or ids, lower case. Absent, with no group: anybody who can see the question. */
export interface Need { rules: { rule: string; says: string }[]; label: string; ids?: string[]; group?: string; not?: string[]; within?: string; late?: unknown; who: Who; /** Somebody else than whoever said yes before. */ other?: true; /** One person and no more. */ sole?: true }

const low = (s: unknown) => text(s).trim().toLowerCase();
export const calledAs = (p: Pick<Person, "id" | "email">) => [low(p.id), low(p.email)].filter(Boolean);

/** Everybody who must say yes to these, in order, each once. */
export async function needsFor(scene: Scene, asks: Asking[], /** What is asked for has its values already. */ filled = false): Promise<Need[]> {
  const out: Need[] = [];
  for (const a of asks) for (const who of Array.isArray(a.who) ? a.who.flat(3) as Who[] : [a.who]) {
    let is = await one(scene, who, filled);
    // Nobody agrees to what they asked for themselves. Where they are the only one named, it is for whoever stands in.
    const own = a.notOwn && scene.person ? calledAs(scene.person) : [];
    if (own.length && is.sole && is.ids!.some((x) => own.includes(x))) {
      const next = standInOf(scene), other = next && (await one(scene, next, filled));
      if (!other || (other.sole && other.ids!.some((x) => own.includes(x)))) throw new Stopped("rule", `It was not done: ${scene.person!.name} asked for it, and may not say yes to it as well. Nobody else is named who may. Whoever looks after this agent can name them.`);
      is = other;
    }
    const not = [...(a.not ?? []).map(low), ...own], n: Need = { ...is, rules: [{ rule: a.rule, says: a.says }], ...(not.length ? { not } : {}), ...(a.within ? { within: a.within } : {}), ...(a.late ? { late: a.late } : {}) };
    const had = out.find((x) => x.label === n.label && x.group === n.group && JSON.stringify(x.ids) === JSON.stringify(n.ids));
    // The second of two is asked for itself, even in the same group. Where two are asked already, they are the two.
    if (a.other && out.length === 1) { out.push({ ...n, other: true }); continue; }
    if (a.other && out.length > 1) { out.at(-1)!.other = true; if (a.rule === TWO) { out.at(-1)!.rules.push(...n.rules); continue; } }
    if (!had) { out.push(n); continue; }
    if (!had.rules.some((r) => r.rule === a.rule)) had.rules.push(...n.rules);
    if (n.not) had.not = [...new Set([...(had.not ?? []), ...n.not])];
    if (n.within && !had.within) { had.within = n.within; if (n.late) had.late = n.late; }
  }
  // How long a question stands and what comes after it, where the rule that asks does not say so itself.
  const { expires, nobody } = approvalsOf(scene.w.blueprint), next = nobody === "stand-in" ? standInOf(scene) : undefined;
  for (const n of out) { if (expires && !n.within) n.within = expires; if (n.within && !n.late) { if (next) n.late = { do: "ask", who: next }; else if (nobody === "owner") n.late = { do: "stop", owner: true }; } }
  // Who is the only one for the second yes cannot give the first as well.
  for (const [i, n] of out.entries()) if (n.other && n.sole) for (const x of out.slice(0, i)) {
    if (x.sole && x.ids!.some((y) => n.ids!.includes(y))) throw new Stopped("rule", `It was not done: two people have to say yes to it, and ${n.label} is named for both. Whoever looks after this agent can name somebody else.`);
    x.not = [...new Set([...(x.not ?? []), ...n.ids!])];
  }
  return out;
}

/** A blank that nothing fills: it would be asked for as it is written. */
const open = (v: unknown): boolean => { if (typeof v !== "string") return !!v && typeof v === "object" && Object.values(v).some(open); const r = reading(v); return (r.kind === "text" ? [r.text] : r.kind === "mix" ? r.parts.filter((p) => typeof p === "string") : []).some((s) => /\{\s*[\p{L}_][\p{L}\p{N}_.$-]*\s*\}/u.test(s)); };

async function one(scene: Scene, who: Who, filled: boolean): Promise<Omit<Need, "rules">> {
  if (who === "person") return scene.person ? { who, label: scene.person.name, ids: calledAs(scene.person), sole: true } : alone(scene, filled);
  if (isObject(who) && "group" in who) {
    const g = who.group as string;
    // "person.manager" and an address stand for one person.
    if (g.includes("@")) return { who, label: g, ids: [low(g)], sole: true };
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
    return { who, label: found.map(text).join(" or "), ids: found.map(low), ...(found.length === 1 ? { sole: true as const } : {}) };
  }
  throw new Stopped("failed", "It was not done: who has to say yes to it is not known.");
}

/** It began by itself, so there is nobody who asked. Whoever stands in is asked, by name; without one nobody may say yes, and it is not done. */
async function alone(scene: Scene, filled: boolean): Promise<Omit<Need, "rules">> {
  const next = standInOf(scene);
  if (next) return one(scene, next, filled);
  const { on, stand } = scene.w; if (on === "practice" && stand) return { who: "person", label: stand.name, ids: calledAs(stand), sole: true };
  throw new Stopped("rule", "It was not done: somebody has to say yes to it, it began with nobody there, and nobody is named who may. Whoever looks after this agent can name them as its stand-in.");
}

/** Whether this person's yes is one that counts, or why not. */
export function counts(w: Pick<World, "groups">, need: Need, p: Person): true | string {
  const mine = calledAs(p);
  if (need.not?.some((x) => mine.includes(x))) return `${p.name} may not say yes to this one: it has to be somebody else.`;
  if (need.group && (p.groups ?? []).some((g) => low(g) === low(need.group))) return true;
  if (!need.ids) return need.group ? `Only ${need.group} can say yes to this.` : "Nobody is named who may say yes to this.";
  return need.ids.some((x) => mine.includes(x)) ? true : `Only ${need.label} can say yes to this.`;
}
