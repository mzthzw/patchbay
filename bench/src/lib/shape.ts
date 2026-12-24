// The fields of a call, laid flat for a table: by path, lists passed over, as src/runtime/access.ts names them.
import type { Operation, Shape } from "../../../src/catalogue/types.ts";

export interface FieldRow { path: string; name: string; depth: number; type: string; note?: string; must: boolean; /** Has fields of its own. */ inside: boolean; choices?: string[]; /** Part of the address, or a header it must have, so a call cannot be made without it. */ fixed?: boolean }
const kind = (s: Shape): string => s.type === "array" ? `list of ${s.items ? kind(s.items).replace(/^list of/, "lists of") : "any"}` : s.type === "object" ? "group" : s.format === "date" || s.format === "date-time" ? s.format === "date" ? "date" : "date and time" : s.type === "integer" ? "whole number" : s.type === "boolean" ? "yes or no" : s.type === "string" ? "text" : s.type;
const into = (s: Shape): Shape => s.type === "array" && s.items ? into(s.items) : s;

export function fieldsOf(shape: Shape | undefined, sending: boolean): FieldRow[] {
  const out: FieldRow[] = []; const walk = (s: Shape, at: string, depth: number) => { const it = into(s), must = new Set(it.required); for (const [name, f] of Object.entries(it.fields ?? {})) { if (sending && f.readOnly) continue; const path = at ? `${at}.${name}` : name, inner = into(f), inside = depth < 5 && Object.keys(inner.fields ?? {}).length > 0; out.push({ path, name, depth, type: kind(f), must: must.has(name), inside, ...(f.note ? { note: f.note } : {}), ...(inner.choices ? { choices: inner.choices } : {}) }); if (inside) walk(inner, path, depth + 1); } };
  if (shape) walk(shape, "", 0); return out;
}
/** Everything a call may be given: its parameters, then its body. */
export const sendsOf = (op: Operation): FieldRow[] => [...op.params.map((p): FieldRow => ({ path: p.name, name: p.name, depth: 0, type: p.type === "string" ? "text" : p.type === "integer" ? "whole number" : p.type === "boolean" ? "yes or no" : p.type.replace(/\[\]$/, " list"), must: p.required, inside: false, ...(p.note ? { note: p.note } : {}), ...(p.choices ? { choices: p.choices } : {}), ...(p.in === "path" || (p.in === "header" && p.required) ? { fixed: true } : {}) })), ...fieldsOf(op.body, true)];

const low = (s: string) => s.toLowerCase();
/** The rule that covers a field: by its path from the top, by its bare name at any depth, or by a group it is in. */
export function covers(list: string[] | undefined, path: string): string | undefined { if (!list?.length) return undefined; const parts = path.split("."); for (let n = parts.length; n > 0; n--) { const at = parts.slice(0, n), hit = list.find((x) => x.includes(".") ? low(x) === low(at.join(".")) : low(x) === low(at.at(-1)!)); if (hit) return hit; } return undefined; }
/** Whether a field is let through. */
export const lets = (rule: { only?: string[]; never?: string[] } | undefined, path: string) => !covers(rule?.never, path) && (!rule?.only || !!covers(rule.only, path) || rule.only.some((x) => low(x).startsWith(low(path) + ".")));
/** The rule after one field was let through or kept back. */
export function letting(rule: { only?: string[]; never?: string[] } | undefined, path: string, on: boolean): { only?: string[]; never?: string[] } {
  const only = rule?.only, never = (rule?.never ?? []).filter((x) => low(x) !== low(path) && !(on && low(x) === low(covers([x], path) ?? ""))), out: { only?: string[]; never?: string[] } = {};
  if (on) { if (only) out.only = covers(only, path) ? only : [...only, path]; } else if (only) { out.only = only.filter((x) => low(x) !== low(path)); if (covers(out.only, path)) never.push(path); if (!out.only.length) { delete out.only; never.push(path); } } else never.push(path);
  if (never.length) out.never = [...new Set(never)]; return out;
}
/** Words typed into a value field, as the value they stand for. */
export function valueOf(text: string, type: string): unknown { const t = text.trim(); if (!t) return undefined; if (/number/.test(type)) { const n = Number(t.replaceAll(",", "")); return Number.isFinite(n) ? n : t; } if (type === "yes or no") return /^(yes|true|on)$/i.test(t) ? true : /^(no|false|off)$/i.test(t) ? false : t; if (/^[[{]/.test(t)) try { return JSON.parse(t); } catch { /* as typed */ } return type.startsWith("list") ? t.split(",").map((x) => x.trim()).filter(Boolean) : t; }
export const wordsOf = (v: unknown): string => v === undefined || v === null ? "" : typeof v === "string" ? v : typeof v === "boolean" ? v ? "yes" : "no" : Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : typeof v === "object" ? JSON.stringify(v) : String(v);
