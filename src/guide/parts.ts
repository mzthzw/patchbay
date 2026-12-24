// The parts of an agent, each under a name that lasts, and who put each one in. A person's words, their files and their
// answers account for most of an agent; what is left came from the guide or a coding agent, and is shown to them to keep or to
// leave out. The marks are made here by comparing the agent before and after a change, so none can be forgotten.
import type { Blueprint, Start, Test } from "../blueprint/types.ts";
import type { Added } from "../live/types.ts";
import { frontFace, hostFace, plainName } from "./known.ts";
import type { Settled } from "./types.ts";
import { ownPlace } from "../options/full.ts";
import { options } from "../options/index.ts";
import { said } from "../options/kinds.ts";
import { spots } from "../options/paths.ts";
import { cap, isObject, lead, plural, spaced, uniq } from "./words.ts";

export interface Piece { id: string; says: string; value: unknown; /** Where it stands in the blueprint, for a patch. */ path: string[] }

const START: Record<Start["on"], string> = { message: "Starts when someone writes to it", schedule: "Starts by the clock", event: "Starts when something happens in a platform", webhook: "Starts when another system calls it", email: "Starts when an email arrives", file: "Starts when a file arrives", nothing: "Starts when something has not happened", condition: "Starts when a figure passes a line", agent: "Starts when another agent asks" };
const DO: Record<string, string> = { create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes who has access", read: "reads" };
/** Things in a list with a name of their own. */
const NAMED: [keyof Blueprint, (x: any) => string, (x: any) => string][] = [
  ["platforms", (p) => p.alias ?? p.id, (p) => `Works in ${p.alias ?? plainName(p.id)}`], ["tools", (t) => t.name, (t) => cap(spaced(String(t.name)))],
  ["reach", (r) => r.platform, (r) => `May find its own calls in ${plainName(r.platform)}`], ["knowledge", (k) => k.base, (k) => `Looks things up in ${k.base}`],
  ["flows", (f) => f.id, (f) => f.title ?? f.id], ["memory", (m) => m.about, (m) => `Remembers: ${m.keep}`], ["fronts", (f) => f.id, (f) => `People reach it by ${frontFace(f.id)?.name ?? f.id}`],
];
/** Parts that are one thing each, whatever is inside. */
const WHOLE: [string, string][] = [["handover", "Hands over to a person"], ["watch", "Somebody is told when it is not well"], ["spend", "A limit on what it spends"], ["guards", "What holds it back"], ["abilities", "What it can do besides calling platforms"], ["team", "Works with other agents"]];

export function partsOf(b: Partial<Blueprint>): Piece[] {
  const out: Piece[] = [];
  const seen = new Map<string, number>();
  for (const s of b.starts ?? []) { const n = (seen.get(s.on) ?? 0) + 1; seen.set(s.on, n); out.push({ id: `starts.${s.on}${n > 1 ? `.${n}` : ""}`, says: "do" in s && s.do ? `${START[s.on]}: ${s.do}` : START[s.on], value: s, path: ["starts"] }); }
  for (const [key, name, says] of NAMED) for (const x of (b[key] as any[] | undefined) ?? []) if (isObject(x) && name(x)) out.push({ id: `${key}.${name(x)}`, says: says(x), value: x, path: [key, name(x)] });
  for (const [e, ask] of Object.entries(b.rules?.ask ?? {})) out.push({ id: `rules.ask.${e}`, says: ask === "always" ? `Asks before it ${DO[e] ?? e}` : `Goes ahead when it ${DO[e] ?? e}`, value: ask, path: ["rules", "ask", e] });
  for (const key of ["approver", "spend", "runs"] as const) if (b.rules?.[key] !== undefined) out.push({ id: `rules.${key}`, says: { approver: "Who says yes", spend: "A daily limit on money", runs: "Whose rights a call has after a yes" }[key], value: b.rules[key], path: ["rules", key] });
  for (const never of b.rules?.never ?? []) out.push({ id: `rules.never.${key(never)}`, says: `Never: ${never}`, value: never, path: ["rules", "never"] });
  for (const book of b.rules?.books ?? []) out.push({ id: `rules.books.${book}`, says: `Held to the rule book ${book}`, value: book, path: ["rules", "books"] });
  for (const [name, s] of Object.entries(b.settings ?? {})) out.push({ id: `settings.${name}`, says: s?.about ?? cap(spaced(name)), value: s, path: ["settings", name] });
  if (b.host) out.push({ id: "host", says: `Runs on ${hostFace(b.host.id)?.name ?? b.host.id}`, value: b.host.id, path: ["host"] });
  for (const o of options()) if (ownPlace(o)) for (const x of spots(b, o.at)) if (x.value !== undefined) { const id = x.of ? `${o.id}[${x.of}]` : o.id; out.push({ id, says: `${o.label}: ${lead(said(o.value, x.value))}`, value: x.value, path: x.path.map((k) => (typeof k === "number" ? x.of ?? String(k) : k)) }); }
  for (const [k, says] of WHOLE) if ((b as any)[k] !== undefined) out.push({ id: k, says, value: (b as any)[k], path: [k] });
  return out;
}
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

export type By = Settled["by"];
/**
 * What a change put in, as marks to keep in the blueprint. `why`: by part, or one reason for all. A part that was there and
 * was changed keeps its mark, unless a person changed it: then it is theirs.
 */
export function marks(before: Partial<Blueprint>, after: Partial<Blueprint>, by: By, options: { why?: string | Record<string, string>; now?: string } = {}): Record<string, Settled | null> {
  const was = new Map(partsOf(before).map((p) => [p.id, JSON.stringify(p.value)])), is = partsOf(after), had = after.guide ?? {}, out: Record<string, Settled | null> = {};
  const reason = (id: string) => (typeof options.why === "string" ? options.why : options.why?.[id]);
  for (const p of is) {
    const now = JSON.stringify(p.value), old = was.get(p.id);
    if (old === undefined ? had[p.id] && JSON.stringify(before.guide?.[p.id]) !== JSON.stringify(had[p.id]) : old === now || by !== "person") continue;
    const why = reason(p.id);
    out[p.id] = { by, ...(why ? { why } : {}), ...(options.now ? { since: options.now } : {}) };
  }
  // What was taken out leaves no mark behind.
  const there = new Set(is.map((p) => p.id));
  for (const id of was.keys()) if (!there.has(id) && had[id]) out[id] = null;
  return out;
}

/** Everything that is in the agent from no sentence, file or answer of the person's, and has not been looked at. */
export function added(b: Blueprint, options: { all?: boolean } = {}): Added[] {
  return partsOf(b).flatMap((p) => {
    const m = b.guide?.[p.id] as Settled | undefined;
    if (!m || (m.by !== "guide" && m.by !== "agent") || (m.kept && !options.all)) return [];
    return [{ at: p.id, says: p.says, by: m.by === "agent" ? "coding agent" as const : "guide" as const, ...(m.why ? { why: m.why } : {}), since: m.since ?? "", ...(m.kept ? { kept: { by: "person", at: m.kept } } : {}) }];
  });
}
/** Marks parts as looked at and kept. */
export const keep = (b: Blueprint, ids: string[], now: string): Record<string, unknown> => ({ guide: Object.fromEntries(ids.filter((id) => b.guide?.[id]).map((id) => [id, { kept: now }])) });

const uses = (t: Test, tool: string) => (t.script ?? []).some((s) => "use" in s && s.use === tool);
/** A patch that takes parts out, with whatever only stood there for them: a tool's tests, a platform's tools. */
export function leaveOut(b: Blueprint, ids: string[]): { patch: Record<string, unknown>; also: string[] } {
  const parts = partsOf(b), gone = new Set(ids), also: string[] = [];
  const take = (id: string, why: string) => { if (!gone.has(id)) { gone.add(id); also.push(why); } };
  for (const p of parts) if (gone.has(p.id) && p.id.startsWith("platforms.")) {
    const name = p.id.slice(10);
    for (const t of b.tools) if (t.steps.some((s) => callsIn(s).some((c) => c.split(".")[0] === name))) take(`tools.${t.name}`, `“${cap(spaced(t.name))}”`);
    for (const s of parts) if (s.path[0] === "starts" && (s.value as Start).on === "event" && (s.value as { platform: string }).platform === name) take(s.id, "What it was told from there");
    for (const r of b.reach ?? []) if (r.platform === name) take(`reach.${name}`, `Its reach in ${name}`);
  }
  // Work that lasts loses a tool, or goes where it has none left. The guide's own reminders are made again by whoever asked (lay.ts).
  const lost: [string, string, string[]][] = [];
  for (const f of b.flows ?? []) for (const s of f.steps ?? []) if ("think" in s && s.tools?.some((t) => gone.has(`tools.${t}`))) { const left = s.tools.filter((t) => !gone.has(`tools.${t}`)); if (!left.length || f.id === "follow_up") take(`flows.${f.id}`, `“${f.title ?? f.id}”, which needs it`); else lost.push([f.id, s.id, left]); }
  const tests = b.tests.filter((t) => b.tools.some((x) => gone.has(`tools.${x.name}`) && uses(t, x.name)));
  if (tests.length) also.push(plural(tests.length, "test"));
  const patch: any = {};
  const set = (path: string[], value: unknown) => { let o = patch; for (const k of path.slice(0, -1)) o = o[k] ??= {}; o[path.at(-1)!] = value; };
  for (const p of parts) if (gone.has(p.id)) {
    if (p.path[0] === "starts") patch.starts = b.starts.filter((s) => !parts.some((x) => x.value === s && gone.has(x.id)));
    else if (p.path[1] === "never") set(["rules", "never"], (b.rules.never ?? []).filter((n) => !gone.has(`rules.never.${key(n)}`)));
    else if (p.path[1] === "books") set(["rules", "books"], (b.rules.books ?? []).filter((n) => !gone.has(`rules.books.${n}`)));
    else set(p.path, null);
  }
  for (const [f, s, left] of lost) if (!gone.has(`flows.${f}`)) set(["flows", f, "steps", s, "tools"], left);
  if (tests.length) set(["tests"], b.tests.filter((t) => !tests.includes(t)));
  patch.guide = Object.fromEntries([...gone].filter((id) => b.guide?.[id]).map((id) => [id, null]));
  return { patch, also: uniq(also) };
}
const callsIn = (s: any): string[] => ("call" in s ? [String(s.call)] : "do" in s && Array.isArray(s.do) ? s.do.flatMap(callsIn) : []);
