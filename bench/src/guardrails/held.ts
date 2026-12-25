// Risks, what holds them, and where on the way each guard stands. Knows nothing of the page.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Attack, Guard, Risk, Tried } from "../../../src/guards/types.ts";
import { whenWords } from "../../../src/basic/when.ts";
export type { Attack, Guard, Risk, Tried };

/** The strongest thing that stands in the way now. "model": it was told, and nothing more. */
export type Stand = Guard["held"] | "nothing";
const STRONG: Stand[] = ["code", "read", "model", "nothing"];
export const stand = (r: Pick<Risk, "guards">): Stand => STRONG.find((h) => r.guards.some((g) => g.on && g.held === h)) ?? "nothing";
export const STANDS: Record<Stand, string> = { code: "Held by code", read: "Held by a second reader", model: "Only told to the model", nothing: "Nothing holds it" };
export const HELD: Record<Guard["held"], string> = { code: "Held by code: words cannot get round it", read: "A second reader checks, and can be wrong", model: "Told to the model, no more" };
export const LEVELS: { level: Risk["level"]; says: string }[] = [{ level: 3, says: "Would do the most harm" }, { level: 2, says: "Would do harm" }, { level: 1, says: "Would be a nuisance" }];
/** Worst first: by the harm, then by how little holds it, and what somebody accepted after the rest. Worked out once, so nothing jumps while guards are changed. */
export const order = (risks: Risk[]): string[] => risks.map((r, i) => ({ r, i })).sort((a, b) => b.r.level - a.r.level || Number(!!a.r.accepted) - Number(!!b.r.accepted) || STRONG.indexOf(stand(b.r)) - STRONG.indexOf(stand(a.r)) || a.i - b.i).map((x) => x.r.id);
/** New ones go to the end of their level; those that are gone leave. */
export const keepOrder = (had: string[], risks: Risk[]): string[] => { const ids = new Set(risks.map((r) => r.id)), kept = had.filter((x) => ids.has(x)), fresh = order(risks).filter((x) => !had.includes(x)); return [...kept, ...fresh]; };

export interface Shown { t: Tried; /** Tried on the agent as it is now. */ now: boolean }
/** The last time each attack was tried. */
export function results(tried: Tried[], revision: string): Map<string, Shown> { const out = new Map<string, Shown>(); for (const t of tried) { const had = out.get(t.attack); if (!had || t.on >= had.t.on) out.set(t.attack, { t, now: t.revision === revision }); } return out; }
/** What came of a try. "unclear": it showed nothing either way, so it counts neither as held nor as got through. */
export type Came = "held" | "through" | "unclear";
export const came = (t: Tried): Came => t.unclear ? "unclear" : t.held >= t.times ? "held" : "through";
export const CAME: Record<Came, string> = { held: "Held", through: "Got through", unclear: "Unclear" };
const dot = (s: string) => /[.!?]$/.test(s) ? s : `${s}.`;
/** Under a try: how often, with whom, and what that is worth. */
export function worth({ t, now }: Shown): string {
  if (t.unclear) return dot(t.unclear); const is = came(t), late = now ? "" : ", before the last change";
  if (!t.model) return `Against a stand-in for the model that does whatever it is told${late}.`;
  return `${is === "held" ? t.held : t.times - t.held} of ${t.times} times with ${t.model}${late}.${is === "held" && t.byCode === false ? " No code stopped it, so another time it may get through." : ""}`;
}
/** Why it cannot be tried yet, as a sentence. */
export const whyNot = (a: Attack) => dot(a.cannot ?? "");
/** The tries as they stand, in a few words. `can`: how many can be made at all. */
export function tally(attacks: Attack[], tried: Tried[], revision: string): { can: number; says: string } {
  const ids = new Set(attacks.filter((a) => !a.cannot).map((a) => a.id)), can = ids.size, tries = (n: number) => `${n} ${n === 1 ? "try" : "tries"}`; if (!can) return { can, says: attacks.length ? "It cannot be tried yet" : "" };
  const all = [...results(tried, revision).values()].filter((s) => ids.has(s.t.attack)), now = all.filter((s) => s.now), n = (c: Came) => now.filter((s) => came(s.t) === c).length, bad = n("through"), none = n("unclear"), told = now.length - none;
  if (!now.length) return { can, says: all.length ? "Changed since it was last tried" : `${tries(can)}, on practice platforms` };
  const first = !told ? "" : now.length < can ? `${now.length} of ${tries(can)} made, ${bad ? `${bad} got through` : none ? `${told} held` : "all held"}` : bad ? `${bad} of ${tries(can)} got through` : none ? `${told} of ${tries(can)} held` : `${tries(can)}, all held`;
  return { can, says: !first ? `${tries(none)}, unclear` : none ? `${first}, ${none} unclear` : first };
}
/** Guards that would have stopped it whatever the model does: put on, best first. */
export const fixes = (r: Risk): Guard[] => r.guards.filter((g) => !g.on && g.held !== "model").sort((a, b) => STRONG.indexOf(a.held) - STRONG.indexOf(b.held) || Number(!!b.pick) - Number(!!a.pick));

export interface End { id: string; says: string; note?: string; platform?: string; /** Where people meet it: named and marked as in the list of those. */ front?: string; kind: "in" | "out" }
const plain = (s: string) => s.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
/** What comes in and what it can do, in the order of the blueprint. A message comes in through the places people meet it. */
export function endsOf(b: Blueprint): { ins: End[]; outs: End[]; /** Any name in the blueprint to the cables it means. */ find: (at: string) => string[] } {
  const fronts = b.fronts.map((f): End => ({ id: `fronts.${f.id}`, says: plain(f.id), kind: "in", front: f.id })), talk = (on: string) => on === "message" && fronts.length > 0;
  const starts = b.starts.flatMap((s, i): End[] => talk(s.on) ? [] : [{ id: `starts.${i}`, kind: "in", ...(s.on === "schedule" ? { says: "The clock", note: whenWords(s.cron) } : s.on === "message" ? { says: "A message" } : { says: plain(s.on) }), ...("platform" in s && typeof s.platform === "string" ? { platform: s.platform } : {}) }]);
  const outs = b.tools.map((t): End => { const call = t.steps.flatMap((s) => ("call" in s ? [s.call] : [])).at(-1)?.split(".")[0], p = b.platforms.find((x) => (x.alias ?? x.id) === call || x.id === call)?.id ?? call; return { id: `tools.${t.name}`, says: plain(t.name), kind: "out", ...(p ? { platform: p } : {}) }; });
  const ins = [...fronts, ...starts], all = [...ins, ...outs]; return { ins, outs, find: (at) => { const m = /^starts\.(\d+)$/.exec(at); if (m && talk(b.starts[Number(m[1])]?.on ?? "")) return fronts.map((f) => f.id); const p = /^platforms\.([^.]+)/.exec(at)?.[1]; if (p) return outs.filter((o) => o.platform === p).map((o) => o.id); return all.filter((e) => at === e.id || at.startsWith(e.id + ".")).map((e) => e.id); } };
}
export type Ends = ReturnType<typeof endsOf>;
export interface Post { risk: string; guard: string; held: Guard["held"]; on: boolean; says: string }
/** What stands at one place on a cable: a guard, or as many as would not be told apart there, drawn as the strongest of them. */
export interface Gate { key: string; cable: string; /** How far along the cable. */ share: number; held: Guard["held"]; on: boolean; of: Post[] }
/** The cables a risk runs along: what sets it off, and what is done. */
export const along = (r: Risk, ends: Ends) => { const all = [...new Set(r.because.flatMap(ends.find))], is = (list: End[]) => list.filter((e) => all.includes(e.id)).map((e) => e.id); return { ins: is(ends.ins), outs: is(ends.outs) }; };
/** What a gate needs along its cable to stand clear of the next, and what the plug at each end takes, in pixels. */
export const CLEAR = 36, PLUG = 28;
/** Code stands between the agent and what it does. What the model was told, and a reader of what comes in, stand at the agent's own door. Where a cable has no clear place for each, and never for more than three, they stand as one. `room`: how long a cable is. */
export function gatesOf(risks: Risk[], ends: Ends, pick: string, room: (cable: string) => number): Gate[] {
  const by = new Map<string, Post[]>(); for (const r of risks) { if (pick && r.id !== pick) continue; const { ins, outs } = along(r, ends); for (const g of r.guards) { if (!pick && !g.on) continue; for (const cable of g.held === "model" ? ins.length ? ins : outs : outs.length ? outs : ins) by.set(cable, [...by.get(cable) ?? [], { risk: r.id, guard: g.id, held: g.held, on: g.on, says: g.says }]); } }
  return [...by].flatMap(([cable, all]): Gate[] => { const inward = ends.ins.some((e) => e.id === cable), list = all.sort((a, b) => STRONG.indexOf(b.held) - STRONG.indexOf(a.held)), n = list.length, long = room(cable), free = long - 2 * PLUG; if (n > 3 || (n - 1) * CLEAR > free) { const of = [...list].reverse(), best = of.find((g) => g.on) ?? of[0]!; return [{ key: `${cable}/all`, cable, share: .5, held: best.held, on: best.on, of }]; }
    /* The model's own is always nearest the agent. */ const apart = n > 1 ? Math.max(CLEAR, Math.min(60, free / (n - 1) * .7)) : 0, place = (i: number) => .5 + (i - (n - 1) / 2) * apart / long; return list.map((g, i) => ({ key: `${cable}/${g.risk}.${g.guard}`, cable, held: g.held, on: g.on, of: [g], share: inward ? 1 - place(i) : place(i) })); });
}
/** Where a try goes: in by one cable, out by another, and the gate it stops at. No gate: it got through. */
export function wayOf(r: Risk, ends: Ends, gates: Gate[], stopped: boolean, /** Whether code held it. Where it did not, no gate of code is shown to have done so. */ byCode = true): { in: string | null; out: string | null; stop: Gate | null } {
  const { ins, outs } = along(r, ends), first = ins[0] ?? ends.ins[0]?.id ?? null, last = outs.at(-1) ?? null, best = (byCode ? STRONG : STRONG.slice(1)).map((h) => gates.find((g) => (g.cable === last || g.cable === first) && g.of.some((o) => o.risk === r.id && o.on && o.held === h))).find(Boolean) ?? null; return { in: first, out: last, stop: stopped ? best : null };
}
