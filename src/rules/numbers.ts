// Sums that come out as they would on paper. Amounts are never added as binary fractions.

export interface Money { amount: number; currency: string }
export const isMoney = (v: unknown): v is Money => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const m = v as Money;
  return typeof m.amount === "number" && typeof m.currency === "string" && Object.keys(m).length === 2;
};

/** A number as so many units of 10^-places. */
function units(n: number): [bigint, number] {
  const [head, power] = String(n).split("e") as [string, string?];
  const [whole, part = ""] = head.split(".") as [string, string?];
  const places = part.length - Number(power ?? 0), all = BigInt(whole + part);
  return places >= 0 ? [all, places] : [all * 10n ** BigInt(-places), 0];
}
const number = (n: bigint, places: number): number => {
  const minus = n < 0n, s = (minus ? -n : n).toString().padStart(places + 1, "0");
  return Number(`${minus ? "-" : ""}${s.slice(0, s.length - places)}${places ? "." + s.slice(-places) : ""}`);
};
const MILLION = 1e6, SMALL = 4e9;
const plain = (n: number) => n < SMALL && n > -SMALL && Math.round(n * MILLION) / MILLION === n;

export function plus(a: number, b: number): number {
  if (plain(a) && plain(b)) return (Math.round(a * MILLION) + Math.round(b * MILLION)) / MILLION;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  const [x, p] = units(a), [y, q] = units(b), places = Math.max(p, q);
  return number(x * 10n ** BigInt(places - p) + y * 10n ** BigInt(places - q), places);
}
export const minus = (a: number, b: number): number => plus(a, -b);
export function times(a: number, b: number): number {
  if (Number.isInteger(a) && Number.isInteger(b) && Number.isSafeInteger(a * b)) return a * b;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  const [x, p] = units(a), [y, q] = units(b);
  return number(x * y, p + q);
}
/** To twelve places. */
export function over(a: number, b: number): number {
  if (b === 0 || !Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  const [x, p] = units(a), [y, q] = units(b), top = x * 10n ** BigInt(12 + q + 1), down = y * 10n ** BigInt(p);
  const n = top / down, half = n < 0n ? -5n : 5n;
  return number((n + half) / 10n, 12);
}
/** Halves go away from nought, as an invoice does it. */
export function round(n: number, places = 0): number {
  if (!Number.isFinite(n)) return NaN;
  const [x, p] = units(n);
  if (p <= places) return n;
  const by = 10n ** BigInt(p - places), half = by / 2n;
  return places >= 0 ? number((x + (x < 0n ? -half : half)) / by, places) : number(((x + (x < 0n ? -half : half)) / by) * 10n ** BigInt(-places), 0);
}

/** Smallest coin, in places after the point. */
export const placesOf = (currency: string): number => (/^(BIF|CLP|DJF|GNF|ISK|JPY|KMF|KRW|PYG|RWF|UGX|VND|VUV|XAF|XOF|XPF)$/.test(currency) ? 0 : /^(BHD|IQD|JOD|KWD|LYD|OMR|TND)$/.test(currency) ? 3 : 2);
export const grouped = (n: number, places?: number): string => {
  const [whole, part] = (places === undefined ? String(n) : round(n, places).toFixed(places)).split(".") as [string, string?];
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (part && Number(part) ? "." + part : "");
};
export const moneyText = (m: Money): string => `${grouped(m.amount, Math.max(placesOf(m.currency), 0))} ${m.currency}`;
