/** A number as people type one: 1,250.50, £1 250, 1.5k, 12%, 1.250,50. */
export function readNumber(text: string): number | null {
  let s = text.trim().replace(/[\u2212\u2013]/g, "-").replace(/[£$€¥%\s\u00a0\u202f]|[A-Z]{3}(?=\d|$)/g, ""); const by = /k$/i.test(s) ? 1e3 : /m$/i.test(s) ? 1e6 : 1; if (by > 1) s = s.slice(0, -1);
  if (!/^-?[\d.,]+$/.test(s)) return null; const dot = s.lastIndexOf("."), comma = s.lastIndexOf(",");
  if (dot >= 0 && comma >= 0) s = dot > comma ? s.replaceAll(",", "") : s.replaceAll(".", "").replace(",", "."); else if (comma >= 0) s = /^-?\d{1,3}(,\d{3})+$/.test(s) ? s.replaceAll(",", "") : s.replace(",", "."); else if ((s.match(/\./g)?.length ?? 0) > 1) s = s.replaceAll(".", "");
  const n = Number(s) * by; return s !== "" && s !== "-" && s !== "." && Number.isFinite(n) ? Number(n.toPrecision(15)) : null;
}
/** Decimals a step needs, so 0.1 + 0.2 is written 0.3. */
export const places = (step: number) => { const s = String(step), i = s.indexOf("."); return s.includes("e-") ? Number(s.split("e-")[1]) : i < 0 ? 0 : s.length - i - 1; };
export const onStep = (n: number, step: number, from = 0) => Number((Math.round((n - from) / step) * step + from).toFixed(Math.max(places(step), places(from))));
/** Money has two places, or none when it is whole. Other numbers have what they need. */
export const sayAmount = (n: number, before?: string, unit?: string) => `${before && n < 0 ? "\u2212" : ""}${before ?? ""}${sayNumber(before ? Math.abs(n) : n, before && !Number.isInteger(n) ? 2 : 0, before ? 2 : 6)}${unit ? (unit === "%" ? "%" : ` ${n === 1 && /^[a-z]{3,}s$/.test(unit) ? unit.slice(0, -1) : unit}`) : ""}`;
export const sayNumber = (n: number, least = 0, most = 6) => n.toLocaleString("en-GB", { minimumFractionDigits: least, maximumFractionDigits: Math.max(least, most) }).replace("-", "\u2212");
