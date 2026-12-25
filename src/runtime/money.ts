// What an amount in a call comes to. Some platforms count in pence, some in pounds, and the yen has no smaller part, so
// 5000 may be 50 pounds, 5,000 pounds or 5,000 yen. The unit comes from the vendor's own words about the field, then from
// what its description says of its other amounts. Where neither says, it is not known, and nothing here guesses.
import type { Counts, Operation, Shape, Unit } from "../catalogue/types.ts";
import { grouped, moneyText, placesOf } from "../rules/numbers.ts";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const loose = (k: string) => k.toLowerCase().replace(/[^a-z]/g, "");

const COIN = "cents?|pence|pennies|paise|paisa|kobo|centavos|centimes|öre|sen";
const SMALL = new RegExp(`\\b(in|as) (?!dollars|euros|pounds)(?:[\\w']+ ){0,3}(${COIN})\\b|\\b(smallest|lowest|(?<!supported )minor)[ -](?:[\\w'-]+ ){0,2}(units?|denominations?)\\b`, "i");
const WHOLE = /\bdecimal (format|string|number|value|amount|fraction|representation|notation|places?|digits?|points?)\b|\bas a decimal\b|\bin (us |u\.s\. )?(dollars|euros|pounds|rupees|reais)\b|\b(major|main|standard) (currency )?units?\b|\bnot (in |integer )?cents\b/i;
const COINS = new RegExp(`\\((?:in )?(${COIN})\\)|'cent' value|\\bcents\\b`, "i");
const SHOWN = /(?<![=\w.])\d[\d,]*\.\d\d(?!\d)/;
const NAMED = /(cents|pence|minorunits?|inminor|minor|subunits?)$/;

/** What is said about one field in its own words, by its name or by how it is written. */
export function unitSaid(name: string, s: Pick<Shape, "note" | "format" | "type">): Unit | undefined {
  const note = s.note ?? "", n = loose(name);
  if (NAMED.test(n)) return "smallest";
  if (SMALL.test(note) && !/\bnot (in |integer )?cents\b/i.test(note)) return "smallest";
  if (WHOLE.test(note)) return "whole";
  if (COINS.test(note) && !/dollars and cents|of cents/i.test(note)) return "smallest";
  if (SHOWN.test(note) || /double|decimal|float|money/.test(s.format ?? "")) return "whole";
  return undefined;
}
const isNumber = (t: string | undefined): t is "integer" | "number" | "string" => t === "integer" || t === "number" || t === "string";
/** Where the field does not say: what the vendor says of its other amounts, or what the blueprint says of this platform. */
export const unitOf = (op: Pick<Operation, "money">, name: string, s: Pick<Shape, "note" | "format" | "type">, use?: Unit): Unit | undefined => unitSaid(name, s) ?? use ?? (isNumber(s.type) ? op.money?.[s.type] : undefined);

const AMOUNT = /^(amount|amountto\w+|amountin\w+|total|totalamount|amountdue|paymentamount|value|sum|grandtotal|unitamount|price|unitprice|(?:total|payment)?amount(?:usd|eur|gbp)?cents)$/;
const EACH = /^(unitamount|price|unitprice)/, COUNT = /^(quantity|qty)$/, ROUND = /amount|money|price|total|payment|balance|sum/;
const CURRENCY = /^(currency|currencycode|currencyisocode|currencyid|ccy)$/;
/** Whether a field of this name holds money. "value" does only inside something that is money, or beside a currency. */
export const isAmount = (name: string, up: string, beside: readonly string[] = []): boolean => { const n = loose(name); return AMOUNT.test(n) && (n !== "value" || ROUND.test(loose(up)) || beside.some((k) => CURRENCY.test(loose(k)))); };

/** Every amount that is said of a platform, counted: what its calls take one with another. */
export function countsOf(ops: Iterable<Pick<Operation, "params" | "body" | "result">>): Counts {
  const all = { integer: [0, 0], number: [0, 0], string: [0, 0] } as Record<"integer" | "number" | "string", [number, number]>, seen = new Set<string>();
  const add = (name: string, s: Pick<Shape, "note" | "format" | "type">) => { if (!isNumber(s.type) || !/amount|price|total|value|sum|cents|minor|balance/.test(loose(name))) return; const key = `${name}|${s.type}|${s.note ?? ""}|${s.format ?? ""}`; if (seen.has(key)) return; seen.add(key); const u = unitSaid(name, s); if (u) all[s.type][u === "smallest" ? 0 : 1]++; };
  const walk = (s: Shape | undefined, deep: number): void => { if (!s || deep > 6) return; if (s.type === "array") return walk(s.items, deep); for (const [k, f] of Object.entries(s.fields ?? {})) { add(k, f); walk(f, deep + 1); } };
  for (const o of ops) { for (const p of o.params) add(p.name, p as unknown as Shape); walk(o.body, 0); walk(o.result, 0); }
  const small = Object.values(all).some(([n]) => n > 0), out: Counts = {};
  for (const t of ["integer", "number", "string"] as const) {
    const [s, w] = all[t], most = Math.max(s, w);
    // A vendor that says it of nine in ten says it of the rest. One that never speaks of cents and writes its numbers with a point means pounds.
    if (most >= 2 && most / (s + w) >= 0.9) out[t] = s > w ? "smallest" : "whole";
    else if (!s && !small && t !== "integer") out[t] = "whole";
  }
  return out;
}

/** An amount in whole pounds, dollars or yen. `unsure`: the field nobody says the unit of, and then the amount is as sent. */
export interface Amount { amount: number; currency?: string; unsure?: string; /** Sent in the smallest coin. */ small?: true }
export interface How {
  /** What the blueprint says of this platform. */
  use?: Unit | undefined;
  /** Where the call does not say its currency. */
  currency?: string | undefined;
}
const numberIn = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) ? Number(v) : undefined);
const codeIn = (v: unknown): string | undefined => (typeof v === "string" && /^[A-Za-z]{3}$/.test(v) ? v.toUpperCase() : undefined);
const currencyOf = (o: Record<string, unknown>): string | undefined => { for (const [k, v] of Object.entries(o)) if (CURRENCY.test(loose(k))) { const c = codeIn(v); if (c) return c; } return undefined; };
const inside = (s: Shape | undefined, k: string): Shape | undefined => { let at = s; while (at?.type === "array") at = at.items; return at?.fields?.[k] ?? at?.other; };
const topOf = (op: Operation, side: "body" | "result", k: string): Shape | undefined => (side === "result" ? inside(op.result, k) : (op.params.find((p) => p.name === k) as unknown as Shape | undefined) ?? inside(op.body, k));
const divided = (n: number, places: number) => Number((n / 10 ** places).toFixed(Math.max(places, 0) + 6));

/** How many places after the point the smallest coin of a currency stands for on this platform. */
export const placesIn = (op: Pick<Operation, "money">, currency: string | undefined): number => op.money?.places?.[currency?.toUpperCase() ?? ""] ?? placesOf(currency?.toUpperCase() ?? "");
/** One number of a call, as money. */
export function coin(op: Pick<Operation, "money">, name: string, s: Shape | undefined, n: number, currency: string | undefined, how: How = {}): Amount {
  // Without a description of the field, all that is known is how the platform writes such numbers.
  const kinds = s ? undefined : [op.money?.integer, op.money?.number].filter((x): x is Unit => !!x), unit = s ? unitOf(op, name, s, how.use) : unitSaid(name, { type: "any" }) ?? how.use ?? (kinds!.every((k) => k === kinds![0]) ? kinds![0] : undefined);
  const c = currency ?? how.currency?.toUpperCase();
  // Nothing that is counted in whole coins of the smallest kind has a part after the point, and nought is nought.
  if (unit === "whole" || n === 0 || (unit === undefined && !Number.isInteger(n))) return { amount: n, ...(currency ? { currency } : {}) };
  if (unit === undefined) return { amount: n, ...(currency ? { currency } : {}), unsure: name };
  return { amount: divided(n, placesIn(op, c)), ...(currency ? { currency } : {}), small: true };
}

/** How much money a call moves, as far as what is sent says. */
export function amountIn(op: Operation, sent: unknown, how: How = {}): Amount | undefined {
  let best: { rank: number; all: Amount[] } | undefined, any: string | undefined;
  const look = (v: unknown, up: string, shape: (k: string) => Shape | undefined, deep: number, currency: string | undefined): void => {
    if (Array.isArray(v)) return v.forEach((x) => look(x, up, shape, deep, currency));
    if (!isObject(v)) return;
    const own = currencyOf(v) ?? currency, keys = Object.keys(v);
    any ??= own;
    for (const [k, x] of Object.entries(v)) {
      const s = shape(k), n = numberIn(x), name = loose(k);
      if (n !== undefined && isAmount(k, up, keys)) {
        const rank = deep * 10 + (name.includes("amount") ? 0 : 1), many = EACH.test(name) ? numberIn(Object.entries(v).find(([q]) => COUNT.test(loose(q)))?.[1]) ?? 1 : 1, a = coin(op, k, s, Math.abs(n), own, how), one = { ...a, amount: a.amount * many };
        // Several at the same depth are several payments.
        if (!best || rank < best.rank) best = { rank, all: [one] }; else if (rank === best.rank) best.all.push(one);
      }
      if (typeof x === "object") look(x, k, (q) => inside(s, q), deep + 1, own);
    }
  };
  look(sent, "", (k) => topOf(op, "body", k), 0, undefined);
  if (!best) return undefined;
  const { all } = best, unsure = all.find((a) => a.unsure)?.unsure, currency = all.find((a) => a.currency)?.currency ?? any;
  // Payments in several currencies cannot be added up.
  if (new Set(all.map((a) => a.currency).filter(Boolean)).size > 1) return undefined;
  // The currency may stand beside the amount or further in; the places after the point hang on it.
  if (currency && !all[0]!.currency && !unsure && how.currency !== currency) { const again = amountIn(op, sent, { ...how, currency }); return again && { ...again, currency }; }
  return { amount: Number(all.reduce((t, a) => t + a.amount, 0).toFixed(6)), ...(currency ? { currency } : {}), ...(unsure ? { unsure } : {}), ...(all.some((a) => a.small) ? { small: true as const } : {}) };
}

/** The number at a path of what is sent or given back, as money. Undefined where it is not one of the call's own. */
export function amountAt(op: Operation, side: "body" | "result", path: readonly string[], fields: unknown, n: number, how: How = {}): Amount | undefined {
  let v: unknown = fields, s: Shape | undefined, currency: string | undefined, name = "";
  for (const [i, k] of path.entries()) {
    while (Array.isArray(v)) v = v[0];
    if (isObject(v)) currency = currencyOf(v) ?? currency;
    if (/^\d+$/.test(k)) continue;
    s = i === 0 ? topOf(op, side, k) : inside(s, k);
    v = isObject(v) ? v[k] : undefined; name = k;
  }
  return name ? coin(op, name, s, n, currency, how) : undefined;
}

/** What of `sent` counts in the smallest coin, by its path, and what it comes to: for showing it as people write it. */
export function coinsIn(op: Operation, sent: Record<string, unknown>, how: How = {}): Record<string, Amount> {
  const out: Record<string, Amount> = {};
  const look = (v: unknown, at: string[], up: string): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => look(x, [...at, String(i)], up));
    if (!isObject(v)) return;
    for (const [k, x] of Object.entries(v)) { const n = numberIn(x); if (n !== undefined && isAmount(k, up, Object.keys(v))) { const a = amountAt(op, "body", [...at, k], sent, n, how); if (a) out[[...at, k].join(".")] = a; } else if (typeof x === "object") look(x, [...at, k], k); }
  };
  look(sent, [], "");
  return out;
}
/** Why an amount is not known, and who can say. */
export const unsureOf = (name: string, field: string): string => `it is not known whether ${name} counts "${field}" in pounds or in pence: its description does not say. Whoever looks after this agent can: money: whole, or money: smallest, beside the platform`;

/** The currency of a record that was read before, where what is sent points at it and does not say: the payment a refund is of. */
export function currencySeen(got: readonly unknown[], sent: unknown): string | undefined {
  const ids = new Set<string>(), gather = (v: unknown): void => { if (typeof v === "string") { if (v.length > 3 && /[\d_]/.test(v)) ids.add(v); } else if (Array.isArray(v)) v.forEach(gather); else if (isObject(v)) Object.values(v).forEach(gather); };
  gather(sent);
  if (!ids.size) return undefined;
  let left = 20_000;
  const look = (v: unknown): string | undefined => {
    if (typeof v !== "object" || v === null || left-- < 0) return undefined;
    if (isObject(v)) { const c = currencyOf(v); if (c && Object.values(v).some((x) => typeof x === "string" && ids.has(x))) return c; }
    for (const x of Object.values(v)) { const c = look(x); if (c) return c; }
    return undefined;
  };
  for (const g of [...got].reverse()) { const c = look(g); if (c) return c; }
  return undefined;
}
/** As a person reads it: "50 GBP". */
export const amountText = (a: Amount): string => (a.unsure ? `${a.amount}, in pounds or in pence is not known` : a.currency ? moneyText({ amount: a.amount, currency: a.currency }) : grouped(a.amount, 2));

/** The field of a call that says how much, where nobody says what it counts in. For the checker, which sees no values. */
export function unknownIn(op: Operation, use?: Unit): string | undefined {
  let best: { rank: number; name: string; known: boolean } | undefined;
  const add = (name: string, s: Shape, up: string, beside: string[], deep: number) => {
    if (!isNumber(s.type) || s.format === "date-time" || !isAmount(name, up, beside)) return;
    const rank = deep * 10 + (loose(name).includes("amount") ? 0 : 1);
    if (!best || rank < best.rank) best = { rank, name, known: unitOf(op, name, s, use) !== undefined };
  };
  const walk = (s: Shape | undefined, up: string, deep: number): void => { if (!s || deep > 5) return; if (s.type === "array") return walk(s.items, up, deep); const all = Object.entries(s.fields ?? {}); for (const [k, f] of all) { add(k, f, up, all.map(([x]) => x), deep); walk(f, k, deep + 1); } };
  for (const p of op.params) add(p.name, p as unknown as Shape, "", op.params.map((x) => x.name), 0);
  walk(op.body, "", 0);
  const got = best as { name: string; known: boolean } | undefined;
  return got && !got.known ? got.name : undefined;
}
