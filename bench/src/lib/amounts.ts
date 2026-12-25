// What an action was given, as a letter, with its amounts as people write them: many platforms count in pence, and one that does not say is said so.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { handedOn, shownAs } from "../../../src/basic/coins.ts";
import { letter, type Letter } from "../../../src/basic/tries.ts";
import type { Known } from "../../../src/basic/types.ts";

/** The amounts of one call that cannot be shown as they are sent, by their path, as people write them. */
export type Coins = (call: string, send: unknown) => Record<string, string>;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const inside = (v: unknown, path: string): unknown => path.split(".").reduce<unknown>((x, k) => Array.isArray(x) ? x[Number(k)] : isObject(x) ? x[k] : undefined, v);
/** By what each platform's own description says, or this agent says of the platform. */
export const coinsBy = (b: Blueprint, k: Known): Coins => (call, send) => {
  const name = call.split(".")[0]!, use = b.platforms.find((p) => (p.alias ?? p.id) === name) ?? b.platforms.find((p) => p.id === name);
  return isObject(send) ? k.coins?.(use ? use.id + call.slice(name.length) : call, send, use?.money) ?? {} : {};
};
/** `own`: what the action was given. `send`: what its call carries, where the amount may have another name and stand further in. */
export function priced(own: Record<string, unknown>, send: unknown, coins: Record<string, string>): Letter {
  const by = own === send ? coins : isObject(send) ? handedOn(own, send, coins) : {}, { facts, ...rest } = letter(own, {}, by), out = [...facts], has = Object.values(by).map(shownAs);
  for (const [path, says] of Object.entries(coins)) {
    const is = shownAs(says); if (has.includes(is) && out.some((f) => f.is.includes(is))) continue;
    const raw = inside(send, path), key = Object.keys(own).find((x) => typeof own[x] === "number" && own[x] === raw), name = key ? letter({ [key]: raw }).facts[0]?.name : "Amount", i = out.findIndex((f) => f.name === name);
    if (i >= 0) out[i] = { name: "Amount", is }; else out.push({ name: "Amount", is });
  }
  return { ...rest, facts: out };
}
