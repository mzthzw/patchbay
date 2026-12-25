// What the agent's settings add to who has to say yes: a second person from an amount on, and nobody for their own request.
// Both hold over a rule book, which can ask for more and never for less.
import type { Blueprint, PlatformUse } from "../blueprint/types.ts";
import type { Operation } from "../catalogue/types.ts";
import type { Who } from "../rules/types.ts";
import { approver, movedBy, platformName, Stopped, type Asking, type Scene } from "./doing.ts";
import { amountText, unsureOf } from "./money.ts";
import { measured, movesText, type SoFar } from "./sofar.ts";
import { approvalsOf } from "./settings.ts";
import { fill, text } from "./values.ts";

/** The rule a second yes is written down under. A yes to something else never stands for it. */
export const TWO = "setting:approvals.two";
/** Somebody as a setting names them: an address, a group, or what the account's own settings say. */
export function named(scene: Pick<Scene, "person" | "settings" | "today">, s: string | undefined): Who | undefined {
  const v = s && text(fill(s, { person: scene.person ?? {}, setting: scene.settings, today: scene.today })).trim();
  return v ? { group: v } : undefined;
}
export const standInOf = (scene: Pick<Scene, "w" | "person" | "settings" | "today">): Who | undefined => named(scene, approvalsOf(scene.w.blueprint).standIn);

/** Everything that has to be agreed for this call. `open`: its values are not all there yet, and it is looked at again when they are. `day`: what went to the same place today. */
export function agreed(scene: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, asks: Asking[], open: boolean, day?: SoFar): Asking[] {
  if (op.effect !== "money") return asks;
  const b: Blueprint = scene.w.blueprint, { two, notOwn } = approvalsOf(b), out = [...asks];
  if (two && !open) {
    const a = movedBy(scene, op, use, given, two.currency), other = !!a?.currency && a.currency !== two.currency.toUpperCase();
    // What cannot be told is taken for more.
    if (!a || a.unsure || other || day?.cannot || measured(a, day) > two.over) {
      const pair = out.findIndex((x) => Array.isArray(x.who) && x.who.flat(3).length > 1);
      // A rule that names two has said who they are. All that is left is that they are not one person.
      if (pair >= 0) out[pair] = { ...out[pair]!, other: true };
      else {
        const moves = !a ? "how much it moves cannot be told" : a.unsure ? unsureOf(platformName(scene.w, use), a.unsure) : day?.cannot && !other && measured(a, undefined) <= two.over ? day.cannot : movesText(a, day), says = `Two people have to say yes over ${amountText({ amount: two.over, currency: two.currency })}, and ${moves}`, who = named(scene, two.who) ?? standInOf(scene);
        if (!who && out.length < 2) throw new Stopped("rule", `"${op.title}" was not done: ${says[0]!.toLowerCase()}${says.slice(1)}. Nobody is named as the second. Whoever looks after this agent can name them.`);
        if (!out.length) out.push({ rule: "setting:approvals", says, who: approver(b) });
        out.push({ rule: TWO, says, who: who ?? out[0]!.who, other: true });
      }
    }
  }
  return notOwn === "no" && scene.person ? out.map((a) => ({ ...a, notOwn: true as const })) : out;
}
