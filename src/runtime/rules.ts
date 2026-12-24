// What the agent may do on its own, what it must ask about, and what it may never do.
import type { PlatformUse, Reach, Rules, Tool } from "../blueprint/types.ts";
import type { Effect, Operation } from "../catalogue/types.ts";
import { isObject } from "./calls.ts";
import { evaluate, type Scope } from "./values.ts";

const PATTERNS = new Map<string, RegExp>();
/** "xero.*.delete" matches any call of Xero that ends in delete; "*" stands for one part or more. */
export function matches(pattern: string, id: string): boolean {
  if (pattern === id) return true;
  if (!pattern.includes("*")) return false;
  let made = PATTERNS.get(pattern);
  if (!made) { made = new RegExp(`^${pattern.split("*").map((x) => x.replace(/[.+?^${}()|[\]\\-]/g, "\\$&")).join(".*")}$`); if (PATTERNS.size > 5000) PATTERNS.clear(); PATTERNS.set(pattern, made); }
  return made.test(id);
}

/** A call id or a pattern of them, as opposed to a sentence. */
export const isPattern = (s: string) => /^[\w*-]+(\.[\w*-]+)+$/.test(s.trim());

/** The entry of a blueprint's reach that covers a call. Ids may be written with the platform's own name or its alias. */
export function inReach(reach: Reach[] | undefined, platforms: Pick<PlatformUse, "id" | "alias">[], op: { id: string; effect: Effect }): Reach | undefined {
  const home = op.id.split(".")[0]!;
  return (reach ?? []).find((r) => {
    const use = platforms.find((p) => (p.alias ?? p.id) === r.platform) ?? platforms.find((p) => p.id === r.platform);
    if ((use?.id ?? r.platform) !== home || !r.effects?.includes(op.effect)) return false;
    const names = [op.id, r.platform + op.id.slice(home.length)];
    const hit = (list: string[]) => list.some((p) => names.some((n) => matches(p.trim(), n)));
    return (!r.only || hit(r.only)) && !(r.except && hit(r.except));
  });
}

/** Calls the rules forbid outright. Sentences are for the model and are not enforced here. */
export const forbidden = (rules: Rules, ...ids: string[]): string | undefined =>
  (rules.never ?? []).find((n) => isPattern(n) && ids.some((id) => matches(n.trim(), id)));

/** Whether a tool's writes need a yes. */
export function asks(rules: Rules, tool: Pick<Tool, "ask">, effects: Effect[], scope: Scope): boolean {
  const writes = effects.filter((e) => e !== "read");
  const reads = effects.length > 0 && writes.length === 0;
  if (tool.ask === "always") return true;
  if (tool.ask === "never") return false;
  if (isObject(tool.ask)) {
    const amount = Number(evaluate(tool.ask.field, scope));
    // An amount that cannot be read is asked about, not waved through.
    return !(Number.isFinite(amount) && amount <= tool.ask.over);
  }
  if (reads) return rules.ask.read === "always";
  return writes.some((e) => rules.ask[e] !== "never");
}

const AMOUNT = /^(amount|total|totalamount|amountdue|paymentamount|value|sum|grandtotal|unitamount|price)$/;
const CURRENCY = /^(currency|currencycode|currency_code|currencyid|ccy)$/i;

/** How much money a call moves, as far as what is sent says. */
export function amountIn(op: Operation, sent: unknown): { amount: number; currency?: string } | undefined {
  let best: { amount: number; rank: number } | undefined, currency: string | undefined;
  const look = (v: unknown, depth: number) => {
    if (Array.isArray(v)) return v.forEach((x) => look(x, depth));
    if (!isObject(v)) return;
    for (const [k, x] of Object.entries(v)) {
      const name = k.toLowerCase().replace(/[^a-z]/g, "");
      if (typeof x === "string" && CURRENCY.test(k)) currency ??= x.toUpperCase();
      const n = typeof x === "number" ? x : typeof x === "string" && /^-?\d+(\.\d+)?$/.test(x) ? Number(x) : NaN;
      if (AMOUNT.test(name) && !Number.isNaN(n)) {
        const rank = depth * 10 + (name.includes("amount") ? 0 : 1);
        // Several at the same depth are several payments.
        if (!best || rank < best.rank) best = { amount: Math.abs(n), rank }; else if (rank === best.rank) best.amount += Math.abs(n);
      }
      if (typeof x === "object") look(x, depth + 1);
    }
  };
  look(sent, 0);
  void op;
  return best ? { amount: best.amount, ...(currency ? { currency } : {}) } : undefined;
}
