// Amounts as people write them. Many platforms count in pence: 5000 sent to one of those is £50, and is never shown as £5,000.
import type { Operation, Unit } from "../catalogue/types.ts";
import { coinsIn } from "../runtime/money.ts";
import { money } from "./words.ts";

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** What of a call counts in the smallest coin, or in nobody knows what, by its path, as it is shown. */
export function coinsOf(op: Operation, sent: Record<string, unknown>, use?: Unit): Record<string, string> {
  return Object.fromEntries(Object.entries(coinsIn(op, sent, { use })).flatMap(([at, a]) => a.unsure ? [[at, `${money(a.amount)}, and nobody says whether that is whole pounds or pence`]] : a.small ? [[at, money(a.amount, a.currency)]] : []));
}
/** "50 GBP", as the record of a try writes it, the way it is written here. */
export const shownAs = (s: string): string => { const m = /^(-?[\d,]+(?:\.\d+)?) ([A-Z]{3})$/.exec(s); return m ? money(Number(m[1]!.replaceAll(",", "")), m[2]) : s; };
/** The same values with those amounts written out. */
export function written(v: unknown, coins: Record<string, string>, at = ""): unknown {
  const own = coins[at]; if (at && own !== undefined) return shownAs(own); const down = (k: string) => at ? `${at}.${k}` : k;
  return Array.isArray(v) ? v.map((x, i) => written(x, coins, down(String(i)))) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, written(x, coins, down(k))])) : v;
}
/** An action is given its own fields and hands them on to a call: the same number under another name is the same amount. */
export function handedOn(given: Record<string, unknown>, sent: Record<string, unknown>, coins: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}, raw = (at: string) => at.split(".").reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], sent);
  for (const [at, says] of Object.entries(coins)) for (const [k, v] of Object.entries(given)) if (v === raw(at) && (k in coins ? k === at : /amount|total|price|sum|value|cost|fee/i.test(k))) out[k] = says;
  return out;
}
