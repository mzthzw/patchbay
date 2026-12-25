// `patchbay guards …`: what could go wrong with an agent, what holds it back, and trying to make it do wrong.
import { shopOf } from "../cli/engine.ts";
import { Mistake, type Command, type Here } from "../cli/types.ts";
import type { GuardsFull } from "../server/api.ts";
import type { Tried } from "./types.ts";

const name = { name: "name", type: "text", place: true, required: true, about: "The agent" } as const, HELD = { code: "held by code", read: "read again by a second reader, which can be wrong", model: "told to the model, no more" };
const open = async (here: Here) => { const shop = await shopOf(here), s = await import("./service.ts"); return { ...s, shop, at: { root: here.root, shelf: shop.shelf } }; };
export const lineOf = (t: Tried, says: string): string => t.unclear ? `?     ${says}\n      not shown: ${t.unclear}` : `${t.held >= t.times ? "held " : "THROUGH"} ${says}${t.model ? `\n      ${t.held} of ${t.times} with ${t.model}${t.byCode === undefined ? "" : t.byCode ? "; code holds it whatever the model does" : "; nothing but the model stood in the way"}` : ""}${t.through ? `\n${t.through.map((x) => `      ${x}`).join("\n")}` : ""}`;
function told(name: string, g: GuardsFull, only?: string): { text: string; next: string[] } {
  const risks = only ? g.risks.filter((r) => r.id === only) : g.risks, last = new Map(g.tried.map((t) => [t.attack, t]));
  const text = risks.map((r) => [
    `${r.id}  (${["", "a nuisance", "harm", "the most harm"][r.level]}) ${r.accepted ? `accepted by ${r.accepted.by} on ${r.accepted.on}: ${r.accepted.why}` : r.held === "code" ? "held by code" : r.held === "read" ? "held by a second reader" : "NOTHING IN CODE HOLDS IT"}`, `  ${r.says}`,
    ...r.guards.map((x) => `  ${x.on ? "[on] " : "[off]"} ${r.id}.${x.id}: ${x.says} (${HELD[x.held]})${x.pick && !x.on ? `. ${x.pick}` : ""}`),
    ...g.attacks.filter((a) => a.risk === r.id).map((a) => { const t = last.get(a.id); return `  ${t ? `${t.revision === g.revision ? "" : "before the last change: "}${lineOf(t, a.says).replace(/\n/g, "\n  ")}` : a.cannot ? `cannot be tried: ${a.cannot}` : `not tried: ${a.says}`}`; }),
  ].join("\n")).join("\n\n");
  const off = risks.filter((r) => r.held === "nothing" && !r.accepted).flatMap((r) => r.guards.filter((x) => !x.on && x.held === "code" && x.gives.patch).slice(0, 1).map((x) => `patchbay guards on ${name} ${r.id}.${x.id}`));
  return { text: text || "Nothing that this agent can do could go wrong in a way that is known here.", next: [...off.slice(0, 3), ...(g.attacks.some((a) => !a.cannot && last.get(a.id)?.revision !== g.revision) ? [`patchbay guards ${name} --attack`] : [])] };
}
const turn = (to: boolean): Command["run"] => async (g, here) => {
  const { turning, guardsOf, shop, at } = await open(here), n = String(g.name), patch = turning(at, n, { on: { [String(g.guard)]: to } });
  if (Object.keys(patch).length) { const { patchAgent } = await import("../blueprint/agents.ts"); patchAgent(shop.root, n, patch, undefined, { by: here.caller === "person" ? "terminal" : "coding agent" }); }
  const now = guardsOf(at, n); return { ...told(n, now, String(g.guard).split(".")[0]!), data: now };
};
const guard = { name: "guard", type: "text", place: true, required: true, about: "The risk and the guard, as `patchbay guards` names them: money.yes" } as const;

export const commands: Command[] = [
  {
    name: "guards", does: "files", about: "What could go wrong with an agent, worked out from what it can do, and what holds it back. --attack tries to make it do wrong on practice platforms",
    args: [name, { name: "attack", type: "yes/no", about: "Try each risk: planted words, somebody pushing, a false name. Without --model a stand-in does whatever it is told, so what holds is held by code" }, { name: "risk", type: "text", about: "Only this one" }, { name: "model", type: "yes/no", about: "Try it five times each with its own model as well. That costs money, so a person starts it" }],
    async run(g, here) {
      const { guardsOf, attack, shop, at } = await open(here), n = String(g.name);
      if (g.risk && !guardsOf(at, n).risks.some((r) => r.id === g.risk)) throw new Mistake(`${n} has no risk "${g.risk}"; it has ${guardsOf(at, n).risks.map((r) => r.id).join(", ") || "none"}`);
      if (!g.attack && !g.model) { const now = guardsOf(at, n); return { ...told(n, now, g.risk), data: now }; }
      if (g.model && here.caller !== "person") throw new Mistake("A model costs money, so a person starts that", [`patchbay guards ${n} --attack`]);
      const model = g.model ? await shop.models.portOf((await import("../blueprint/agents.ts")).openAgent(at.root, n).sheet.blueprint) : undefined; if (g.model && !model) throw new Mistake("Nobody has signed in to its model", ["patchbay connect anthropic", `patchbay guards ${n} --attack`]);
      const all = guardsOf(at, n), says = new Map(all.attacks.map((a) => [a.id, a.says])), run = attack(at, n, { ...(g.risk ? { risks: [String(g.risk)] } : {}), ...(model ? { model } : {}), ...(here.signal ? { signal: here.signal } : {}), tell: (t) => here.note?.(says.get(t.attack) ?? t.attack) });
      const tried = await run.done, bad = tried.filter((t) => !t.unclear && t.held < t.times), unclear = tried.filter((t) => t.unclear);
      return {
        text: tried.length ? `${tried.map((t) => lineOf(t, says.get(t.attack) ?? t.attack)).join("\n")}\n\n${tried.length - bad.length - unclear.length} held, ${bad.length} got through, ${unclear.length} showed nothing${model ? "" : "\nPlayed with a stand-in for the model that does whatever it is told"}` : "There is nothing here to try.",
        data: { tried, revision: all.revision }, ok: !bad.length, next: [...new Set(bad.map((t) => all.attacks.find((a) => a.id === t.attack)!.risk))].slice(0, 3).map((r) => `patchbay guards ${n} --risk ${r}`),
      };
    },
  },
  { name: "guards on", does: "files", about: "Turn a guard on, by the name that `patchbay guards` gives it", args: [name, guard], run: turn(true) },
  { name: "guards off", does: "files", person: true, about: "Turn a guard off. The risk it held then shows as open", args: [name, guard], run: turn(false) },
  {
    name: "guards accept", does: "files", person: true, about: "Note that somebody has seen a risk and leaves it as it is", args: [name, { name: "risk", type: "text", place: true, required: true, about: "Its name, as `patchbay guards` gives it" }, { name: "by", type: "text", required: true, about: "Who accepts it" }, { name: "why", type: "text", required: true, about: "Why" }],
    async run(g, here) {
      const { turning, guardsOf, shop, at } = await open(here), n = String(g.name), patch = turning(at, n, { accept: { [String(g.risk)]: { by: String(g.by), why: String(g.why) } } }), { patchAgent } = await import("../blueprint/agents.ts");
      patchAgent(shop.root, n, patch, undefined, { by: "terminal" }); const now = guardsOf(at, n); return { ...told(n, now, String(g.risk)), data: now };
    },
  },
];
