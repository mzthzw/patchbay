// The tools a model is given: those written in the blueprint, and the ones the runtime adds for finding calls, memory,
// knowledge and the team. What is off for this person is not in the list, so the model never hears of it.
import { OWN } from "./names.ts";
import type { Blueprint, Field, Step, Tool } from "../blueprint/types.ts";
import type { Team } from "../flows/types.ts";
import type { Shape } from "../catalogue/types.ts";
import { may, shown } from "./access.ts";
import { fixed, isObject, isSetting } from "./calls.ts";
import { advice } from "./facts.ts";
import { nameOf } from "./logins.ts";
import { schemaOf, type ToolShape } from "./model.ts";
import type { Person } from "./ports.ts";
import { inReach } from "./rules.ts";
import type { World } from "./world.ts";

export const callsIn = (steps: Step[]): string[] => steps.flatMap((s) => ("call" in s ? [s.call] : "each" in s ? callsIn(s.do) : []));
const op = (w: World, id: string) => { const dot = id.indexOf("."), use = w.blueprint.platforms.find((p) => nameOf(p) === id.slice(0, dot)) ?? w.blueprint.platforms.find((p) => p.id === id.slice(0, dot)); const o = use && w.calls.get(use.id + id.slice(dot)); return o && { o, use: use! }; };

/** Tools of the blueprint whose calls are all on for this person. */
export function open(w: World, person?: Person): Tool[] {
  return w.blueprint.tools.filter((t) => callsIn(t.steps).every((id) => { const x = op(w, id); return x && may(w.blueprint, x.o, { platform: nameOf(x.use), tool: t, person: person ?? { groups: [] }, ...(w.house ? { fixed: w.house } : {}) }).go !== "no"; }));
}

const MANY = 30, NEAR = 5;
/** `only`: these tools and no others; "look_up/policies" for one knowledge base. `team`: the one it is working in, where another agent leads it. */
export function kit(w: World, person: Person | undefined, only?: string[], team?: { team: Team; lead: string }): ToolShape[] {
  const b = w.blueprint, out: ToolShape[] = [];
  for (const t of open(w, person)) {
    const effects = callsIn(t.steps).map((id) => op(w, id)!), asks = effects.some((x) => x.o.effect !== "read" && may(b, x.o, { platform: nameOf(x.use), tool: t, ...(w.house ? { fixed: w.house } : {}) }).go === "ask");
    out.push({ name: t.name, description: t.use + (asks ? " The system shows the person what would be written and waits for a yes before it is done." : ""), input_schema: schemaOf(t.input) });
  }
  if (out.length > MANY) out.forEach((t, i) => { if (i >= NEAR) t.later = true; });
  if (b.reach?.length) out.push(...reachTools(b));
  if (b.memory?.length) out.push(...memoryTools(b));
  if (w.knowledge) out.push({ name: w.knowledge.tool.name, description: w.knowledge.tool.use, input_schema: schemaOf(w.knowledge.tool.input) });
  for (const f of b.flows ?? []) out.push({ name: f.id, description: `Starts "${f.title}": ${f.about}${/[.!?]$/.test(f.about) ? "" : "."} It answers at once with how far it got. From there it goes on by itself, for days if it has to, and asks whoever it needs.`, input_schema: schemaOf(f.input) });
  if (w.team) out.push(...teamTools(b, team));
  if (b.handover) {
    const why = ["asked", ...["unsure", "upset"].filter((x) => b.handover!.on?.includes(x as never))], when: Record<string, string> = { asked: "the person wants to deal with a person", unsure: "you are not sure enough of the answer and a wrong one would matter", upset: "the person is upset and you are not helping" };
    out.push({ name: OWN.hand, description: `Hands this over to a person, with everything said and done so far. Use it when ${why.map((x) => when[x]).join(", or when ")}. The system also does it by itself for what the blueprint names.`, input_schema: schemaOf({ because: { type: "choice", about: "Why", choices: why, required: true }, why: { type: "text", about: "One or two sentences for the colleague: what is wanted and what is in the way", required: true } }) });
  }
  if (!only) return out;
  const bases = basesIn(only), look = w.knowledge?.tool;
  return out.filter((t) => only.includes(t.name) || (t.name === look?.name && bases.length)).map((t) => (t.name === look?.name && bases.length && look.input.base ? { ...t, input_schema: schemaOf({ ...look.input, base: { ...look.input.base, choices: bases } }) } : t));
}
export const basesIn = (only: string[]) => only.flatMap((x) => (x.startsWith("look_up/") ? [x.slice(8)] : []));

/** What the team shares may be given along, under its own name. */
export const sharedIn = (team: Team): Record<string, Field> => Object.fromEntries((team.shares ?? []).filter((n) => !["say", "to", "why"].includes(n)).map((n) => [n, { type: "text", about: `${n}, if you have found it. All of the team see it` }]));
function teamTools(b: Blueprint, in1?: { team: Team; lead: string }): ToolShape[] {
  const out: ToolShape[] = [], pass = in1?.team.how === "pass" ? in1 : b.team?.how === "pass" ? { team: b.team, lead: b.name } : undefined, own = b.team;
  if (pass) {
    const others = [{ agent: pass.lead, when: "it does not fit any of the others" }, ...pass.team.members].filter((m) => m.agent !== b.name);
    out.push({ name: OWN.pass, description: `Passes this conversation on, and the other agent answers the person from then on. ${others.map((m) => `${m.agent}: ${m.when}`).join(" ")} It does not see what was said here, so say why and what matters.`, input_schema: schemaOf({ to: { type: "choice", about: "Who takes it", choices: others.map((m) => m.agent), required: true }, why: { type: "text", about: "What it is about and what they are to do", required: true }, ...sharedIn(pass.team) }) });
  }
  if (own?.how === "lead") for (const m of own.members) out.push({ name: OWN.team(m.agent), description: `Hands a part of the work to the agent "${m.agent}": ${m.when} It sees only what you write here, so put in everything it needs.`, input_schema: schemaOf({ say: { type: "text", about: "What it is to do, whole", required: true }, ...sharedIn(own) }) });
  if (own?.how === "side") out.push({ name: OWN.side, description: `Gives the same work to all of these at once, and brings back what each found: ${own.members.map((m) => `${m.agent} (${m.when})`).join(", ")}. They see only what you write here.`, input_schema: schemaOf({ say: { type: "text", about: "What they are to do, whole", required: true }, ...sharedIn(own) }) });
  return out;
}
function reachTools(b: Blueprint): ToolShape[] {
  const names = [...new Set(b.reach!.map((r) => r.platform))], platform = { type: "choice" as const, about: "Only in this one", choices: names };
  return [
    { name: "find_call", description: `Finds what can be done in ${names.join(", ")}, by words. Use it when none of your other tools does what is needed. Gives calls by id, with what each does.`, input_schema: schemaOf({ words: { type: "text", about: "The kind of record and what to do with it, such as \"open invoices of a customer\"", required: true }, platform }) },
    { name: "read_call", description: "Shows what one call takes and gives, and the rules its platform holds to. Read it before you make a call for the first time.", input_schema: schemaOf({ call: { type: "text", about: "Its id, from find_call", required: true } }) },
    { name: "make_call", description: "Makes one call. Reads give their answer. Where a yes is needed, the system shows the person what would be written and waits.", input_schema: { type: "object", properties: { call: { type: "string", description: "Its id, from find_call" }, with: { type: "object", description: "What it takes, by the names read_call shows" }, why: { type: "string", description: "What it is for, in a few words a person will read" } }, required: ["call", "why"], additionalProperties: false } },
  ];
}
function memoryTools(b: Blueprint): ToolShape[] {
  const kinds = b.memory!, has = kinds.some((k) => k.about === "case");
  return [
    { name: "remember", description: `Keeps one line for later conversations. ${kinds.map((k) => `${k.about}: ${k.keep}`).join(". ")}. Nothing secret, and nothing that is already in a platform.`, input_schema: schemaOf({ about: { type: "choice", about: "What it is about", choices: kinds.map((k) => k.about), required: true }, text: { type: "text", about: "One plain sentence", required: true }, ...(has ? { case: { type: "text" as const, about: "For a case: the id of its record" } } : {}) }) },
    { name: "forget", description: "Takes out something kept earlier, when it is wrong or the person asks.", input_schema: schemaOf({ id: { type: "text", about: "Its id. \"all\" takes out everything about this person", required: true }, ...(has ? { case: { type: "text" as const, about: "For a case: the id of its record" } } : {}) }) },
  ];
}

// ---- finding its own way

/** Calls that match some words, inside the reach and not turned off. Off ones are not named. */
export function findCalls(w: World, person: Person | undefined, words: string, platform?: string): string {
  const b = w.blueprint, names = [...new Set((b.reach ?? []).map((r) => r.platform))].filter((n) => !platform || n === platform);
  if (!names.length) return `Not found: "${platform}" is not somewhere you can look. You can look in ${[...new Set((b.reach ?? []).map((r) => r.platform))].join(", ")}.`;
  const uses = names.map((n) => b.platforms.find((p) => nameOf(p) === n) ?? b.platforms.find((p) => p.id === n)!).filter(Boolean), ids = [...new Set(uses.map((u) => u.id))];
  const effects = [...new Set(b.reach!.filter((r) => names.includes(r.platform)).flatMap((r) => r.effects ?? []))];
  const hits = w.calls.find ? w.calls.find(words, { platforms: ids, effects, limit: 40 }).map((h) => h.id) : plainFind(ids.flatMap((p) => w.calls.calls(p)), words);
  const rows: string[] = [];
  for (const id of hits) {
    const o = w.calls.get(id);
    if (!o) continue;
    for (const u of uses.filter((x) => x.id === o.id.split(".")[0])) {
      const m = may(b, o, { platform: nameOf(u), found: true, person: person ?? { groups: [] }, ...(w.house ? { fixed: w.house } : {}) });
      if (m.go !== "no" && rows.length < 10) rows.push(`${nameOf(u)}${o.id.slice(u.id.length)}: ${o.title}${o.effect === "read" ? "" : ` (${o.effect === "money" ? "moves money" : o.effect}${m.go === "ask" ? ", asks first" : ""})`}`);
    }
  }
  return rows.length ? rows.join("\n") : `Nothing you may do matches "${words}". Try the name of the record in other words. If it is not there, tell the person you cannot do it.`;
}
const plainFind = (all: { id: string; title: string; record: string }[], ask: string) => { const w = ask.toLowerCase().match(/[a-z\d]{3,}/g)?.map((x) => x.replace(/(ies|es|s)$/, "")) ?? []; return all.map((o) => ({ id: o.id, n: w.filter((x) => `${o.id} ${o.title} ${o.record}`.toLowerCase().includes(x)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 40).map((x) => x.id); };

export function readCall(w: World, person: Person | undefined, id: string): string {
  const x = op(w, id), b = w.blueprint;
  const m = x && inReach(b.reach, b.platforms, x.o) ? may(b, x.o, { platform: nameOf(x.use), found: true, person: person ?? { groups: [] }, ...(w.house ? { fixed: w.house } : {}) }) : undefined;
  // One that is off and one that does not exist are answered alike.
  if (!x || !m || m.go === "no") return `There is no "${id}" you can use. Find one with find_call.`;
  const o = shown(x.o, m), lines = [`${id}: ${o.title}. ${o.effect === "read" ? "It reads." : `It ${{ create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes access", read: "reads" }[o.effect]}${m.go === "ask" ? ", and asks for a yes first" : ""}.`}`];
  if (o.note) lines.push(o.note);
  const params = o.params.filter((p) => !isSetting(p) && !fixed(o, p));
  if (params.length) lines.push("Takes:", ...params.map((p) => `  ${p.name}: ${p.type}${p.required ? ", needed" : ""}${p.choices ? `, one of ${p.choices.slice(0, 30).join(" | ")}` : ""}${p.note ? `. ${p.note}` : ""}`));
  if (o.body) lines.push("Sends (put these beside the ones above):", tree(o.body, 1, "send").slice(0, 9000));
  if (o.result) lines.push("Gives:", tree(o.result, 1, "get").slice(0, 5000));
  if (o.pages) lines.push(`Gives a page at a time${o.pages.size ? `; "${o.pages.size}" sets how many` : ""}.`);
  const notes = advice(w.calls.facts(x.use.id), x.o);
  if (notes.length) lines.push("Rules of the platform:", ...notes.slice(0, 12).map((n) => `  ${n.says}`));
  if (m.when) lines.push(`Only when ${m.when}.`);
  return lines.join("\n");
}
function tree(s: Shape, deep: number, side: "send" | "get"): string {
  if (s.type === "array") return s.items ? tree(s.items, deep, side) : "";
  const pad = "  ".repeat(deep);
  return Object.entries(s.fields ?? {}).filter(([, f]) => side === "get" || !f.readOnly).map(([k, f]) => {
    const inner = f.type === "array" ? f.items : f, kind = f.type === "array" ? `list of ${inner?.type ?? "any"}` : f.format ?? f.type;
    const own = `${pad}${k}: ${kind}${s.required?.includes(k) && side === "send" ? ", needed" : ""}${inner?.choices ? `, one of ${inner.choices.slice(0, 20).join(" | ")}` : ""}${f.note ? `. ${f.note.slice(0, 160)}` : ""}`;
    return inner?.fields && deep < 4 ? `${own}\n${tree(inner, deep + 1, side)}` : own;
  }).join("\n");
}

// ---- what a model is given back

/** An answer cut to a size a model can read, with what was left out said in its place. */
export function cutTo(value: unknown, most = 24_000): string {
  const full = JSON.stringify(value);
  if (full === undefined) return "nothing";
  if (full.length <= most) return full;
  for (const [rows, chars] of [[50, 2000], [20, 800], [10, 300], [5, 160], [3, 80]] as const) {
    const cut = (v: unknown, deep: number): unknown => (typeof v === "string" ? (v.length > chars ? `${v.slice(0, chars)}… (${v.length} characters)` : v) : Array.isArray(v) ? (v.length > rows ? [...v.slice(0, rows).map((x) => cut(x, deep + 1)), `… and ${v.length - rows} more, left out to save room`] : v.map((x) => cut(x, deep + 1))) : isObject(v) ? Object.fromEntries(Object.entries(v).slice(0, deep ? rows * 3 : 200).map(([k, x]) => [k, cut(x, deep + 1)])) : v);
    const s = JSON.stringify(cut(value, 0));
    if (s.length <= most) return s;
  }
  return `${full.slice(0, most)}… (cut: ${full.length} characters in all)`;
}
