// Settings as they stand for one agent, and what changes when one is set.
import { Mistake } from "../cli/types.ts";
import { nearest } from "../blueprint/words.ts";
import type { Blueprint, Step } from "../blueprint/types.ts";
import { full, holds, ownPlace, usualOf, viewOf } from "./full.ts";
import { GROUPS, option, options } from "./index.ts";
import { said, tidy, wrong } from "./kinds.ts";
import { parts, placed, spots, type Spot } from "./paths.ts";
import { READ } from "./read.ts";
import type { Group, House, Option, Shown } from "./types.ts";

/** `house` is what the company has said; `does` the effects of the agent's calls. */
export interface About { blueprint: Blueprint; house?: House | undefined; does?: string[] | undefined }

/** The effects an agent's calls have, for `does`. */
export function doesOf(b: Blueprint, effect: (call: string) => string | undefined): string[] {
  const of = (steps: Step[] | undefined): string[] => (steps ?? []).flatMap((s) => ("call" in s ? [effect(s.call) ?? "read"] : "do" in s ? of(s.do) : []));
  return [...new Set(["read", ...(b.tools ?? []).flatMap((t) => of(t.steps)), ...(b.reach ?? []).flatMap((r) => r.effects ?? [])])];
}

/** Stand in a part the engine had, and nothing reads them there yet. */
const NOT_YET = new Set<string>();
/** Whether anything holds to it: the model is told, the engine had it before, or code reads it. */
export const used = (o: Option): boolean => !NOT_YET.has(o.id) && (o.tell !== undefined || !ownPlace(o) || READ.includes(o.id));
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function one(o: Option, s: Spot | undefined, a: About, scope: object): Shown {
  const { usual: _, ...rest } = o, u = usualOf(o, scope), house = a.house?.set?.[o.id], fixed = !!a.house?.fixed?.includes(o.id);
  const has = new Set([...viewOf(a.blueprint).has, a.blueprint.host?.id, a.blueprint.model?.through]);
  const of = s?.of ?? (parts(o.at)[0]!.key === "fronts" && spots(a.blueprint, o.at).length > 1 ? String((a.blueprint.fronts[Number(s?.path[1])] ?? {}).id) : undefined), cannot = (o.not ?? []).filter((n) => has.has(n.where));
  return { ...rest, id: of ? `${o.id}[${of}]` : o.id, ...(of ? { of } : {}), ...(s?.value !== undefined && s.value !== null ? { now: s.value } : {}), usual: u.is, why: u.why, ...(house !== undefined ? { house: { name: a.house!.title, value: house, fixed } } : {}), ...(cannot.length ? { cannot } : {}), used: used(o) };
}
/** Those that apply to this agent. `all`: also those nothing reads yet, with `used: false`. */
export function shown(a: About, w: { group?: Group; all?: boolean } = {}): Shown[] {
  const b = a.blueprint, view = viewOf(b, a.does), scope = { ...full(b, a.house, a.does), ...view }, usual = { ...b, ...view };
  return options(w.group).filter((o) => (w.all || used(o)) && holds(o.when, scope)).flatMap((o) => spots(b, o.at).map((s) => one(o, s, a, usual)));
}
/** Belong to one agent and make no sense for all: its name, its words, its mailbox. */
const OWN = /^(answers\.(name|example|greeting|starters|sign)|actions\.ask|starts\.every|people\.from|platforms\.|knowledge\.(when|give)|memory\..*-keep|abilities\.(read|make)|handover\..*|records\.tell-.*|front\.(channels|email-address|email-from|email-folder|slack-command|whatsapp-templates|widget-sites|widget-pages|sms-sender)|voice\.(transfer|machine-says)|host\.domain|release\.(group|share))$|^platforms\./;
/** Every setting a company can say for all its agents, as it has said it: `now` is the company's value, and `house` says whether it is fixed. Any of them can be. */
export function forCompany(house: House | undefined, w: { group?: Group } = {}): Shown[] {
  return options(w.group).filter((o) => used(o) && !OWN.test(o.id)).map((o) => { const { usual, ...rest } = o, now = house?.set[o.id]; return { ...rest, usual: usual.is, why: usual.why, ...(now !== undefined && now !== null ? { now, house: { name: house!.title, value: now, fixed: !!house!.fixed?.includes(o.id) } } : {}), used: true }; });
}
/** What holds now, and whose word it is. */
export function stands(s: Shown): { value: unknown; by: "agent" | "company" | "usual" } {
  if (s.house?.fixed) return { value: s.house.value, by: "company" };
  return s.now !== undefined ? { value: s.now, by: "agent" } : s.house ? { value: s.house.value, by: "company" } : { value: s.usual, by: "usual" };
}

const cut = (id: string): [string, string | undefined] => { const m = /^([^[]+)\[(.+)\]$/.exec(id.trim()); return m ? [m[1]!, m[2]!] : [id.trim(), undefined]; };
export function find(id: string): { option: Option; of?: string } {
  const [name, of] = cut(id), o = option(name); if (o) return { option: o, ...(of ? { of } : {}) };
  const near = nearest(name, options().map((x) => x.id), 3, 0.3), words = near.length ? near : search(name).slice(0, 3).map((x) => x.id);
  throw new Mistake(`there is no setting "${name}"${words.length ? `; nearest: ${words.join(", ")}` : ""}`, ["patchbay options"]);
}
/** Checks a value for a setting, whoever it is for. */
export function fits(o: Option, value: unknown): void { const w = wrong(o.value, value); if (w) throw new Mistake(`${o.label}: ${w}`); }

/** The agent with one setting changed. null: back to what the company says, or the usual. */
export function set(a: About, id: string, value: unknown): { blueprint: Blueprint; did: string; mind?: string } {
  const { option: o, of } = find(id), all = spots(a.blueprint, o.at), named = all.map((s) => s.of).filter((x): x is string => !!x);
  if (!used(o)) throw new Mistake(`"${o.label}" is not in use yet`);
  if (a.house?.fixed?.includes(o.id) && a.house.set[o.id] !== undefined && !same(value, a.house.set[o.id])) throw new Mistake(`${a.house.title} has settled this for all its agents: ${o.label.charAt(0).toLowerCase()}${o.label.slice(1)}, ${said(o.value, a.house.set[o.id])}`);
  if (value !== null) { fits(o, value); value = tidy(o.value, value); }
  let b = a.blueprint, at = of ? all.filter((s) => s.of === of) : all;
  const first = parts(o.at)[0]!;
  if (value !== null && (first.key === "handover" || first.key === "watch") && !b[first.key]) throw new Mistake(first.key === "watch" ? "nobody is told yet when something is wrong; say who first" : "nobody takes over from it yet; say who first", [`patchbay guide ${b.name}`]);
  // Memory of a kind is there once something is said about it, and gone when what it keeps is taken out.
  if (first.key === "memory") {
    const about = first.of![0] as "person", field = parts(o.at)[1]!.key, days = option(`memory.${about}-days`)!.usual.is as number;
    if (!all.length && value !== null) { if (field !== "keep") throw new Mistake("say first what it should keep", [`patchbay options memory`]); b = { ...b, memory: [...(b.memory ?? []), { about, keep: String(value), days }] }; at = []; }
    if (all.length && value === null && field === "keep") { const rest = b.memory!.filter((m) => m.about !== about), { memory: _, ...others } = b; b = rest.length ? { ...b, memory: rest } : (others as Blueprint); at = []; }
    if (!all.length && value === null) at = [];
  } else if (!at.length) throw new Mistake(of ? `it has no ${of} here${named.length ? `; it has ${named.join(", ")}` : ""}` : first.key === "fronts" ? `people do not meet it there: add ${first.of!.join(" or ")} first` : first.key === "host" ? `this does not belong to where it lives (${b.host?.id ?? "not chosen yet"})` : `it has no ${first.key} yet`);
  if (!of && new Set(named).size > 1 && first.key !== "fronts") throw new Mistake(`say for which: ${named.map((n) => `${o.id}[${n}]`).join(", ")}`);
  for (const s of at) b = placed(b, s.path, value ?? undefined);
  const view = { ...b, ...viewOf(b, a.does) }, back = usualOf(o, view).is, house = a.house?.set[o.id];
  return { blueprint: b, did: value === null ? `${o.label}: back to ${house !== undefined ? `what ${a.house!.title} says, ${said(o.value, house)}` : lower(said(o.value, back))}` : `${o.label}${of ? ` (${of})` : ""}: ${said(o.value, value)}`, ...(o.mind && value !== null && !same(value, back) ? { mind: o.mind } : {}) };
}

/** Settings by words, best first: in the name, then in what is said of them. */
export function search(words: string, from: readonly { id: string; label: string; about: string; group: Group; value: Option["value"] }[] = options()): Option[] {
  const ask = words.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu)?.filter((w) => !["the", "of", "it", "and", "for", "to", "in", "is", "how", "what", "when", "should"].includes(w)) ?? []; if (!ask.length) return [];
  const root = (w: string) => w.replace(/(ies|ing|es|ed|s|y)$/, "");
  return from.map((o) => {
    const name = `${o.id} ${o.label}`.toLowerCase(), group = GROUPS.find((g) => g.id === o.group)!.title.toLowerCase(), rest = `${o.about} ${o.value.is === "choice" ? o.value.of.map((c) => `${c.label} ${c.about ?? ""}`).join(" ") : ""}`.toLowerCase();
    const hit = (t: string, w: string) => t.split(/[^\p{L}\p{N}]+/u).some((x) => x === w || root(x) === root(w) || w.length > 3 && x.startsWith(root(w)));
    const each = ask.map((w) => (hit(name, w) ? 4 : hit(group, w) ? 2 : hit(rest, w) ? 1 : 0));
    return { o, n: each.every(Boolean) || ask.length > 2 && each.filter(Boolean).length >= ask.length - 1 ? each.reduce<number>((x, y) => x + y, 0) : 0 };
  }).filter((x) => x.n).sort((x, y) => y.n - x.n).map((x) => x.o as Option);
}
