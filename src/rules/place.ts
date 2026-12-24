// Where a rule looks: calls, kinds of call, records, tools, answers and starts, and whether two rules can be watching the
// same thing.
import type { Effect } from "../catalogue/types.ts";

export type Place = { call: string; platform: string; record: string; effect: Effect } | { tool: string } | { answer: true } | { start: true };
export const EFFECTS: Effect[] = ["read", "create", "change", "delete", "send", "money", "access"];

export type On =
  | { kind: "effect"; effects: Effect[]; text: string }
  /** A call id, or a record such as "xero.Invoice": which it is shows only when a call is there to compare. */
  | { kind: "call"; pattern: string; text: string }
  | { kind: "tool"; name: string; text: string }
  | { kind: "answer" | "start" | "any"; text: string };

export function readOn(on: string): On {
  const text = on.trim();
  if (text === "answer" || text === "start") return { kind: text, text };
  if (text === "*") return { kind: "any", text };
  if (text === "write") return { kind: "effect", effects: EFFECTS.filter((e) => e !== "read"), text };
  if ((EFFECTS as string[]).includes(text)) return { kind: "effect", effects: [text as Effect], text };
  if (text.startsWith("tool ")) return { kind: "tool", name: text.slice(5).trim(), text };
  return text.includes(".") ? { kind: "call", pattern: text, text } : { kind: "tool", name: text, text };
}

const cache = new Map<string, RegExp>();
/** "xero.*.delete" fits any call of Xero that ends in delete; "*" stands for one part or more. */
export function fits(pattern: string, id: string): boolean {
  if (pattern === id) return true;
  if (!pattern.includes("*")) return false;
  let re = cache.get(pattern);
  if (!re) { re = new RegExp(`^${pattern.split(/\*+/).map((x) => x.replace(/[.+?^${}()|[\]\\-]/g, "\\$&")).join(".*")}$`); if (cache.size > 5000) cache.clear(); cache.set(pattern, re); }
  return re.test(id);
}
const plain = (s: string) => s.toLowerCase().replace(/[^a-z\d.*]/g, "");

export function watches(on: On, p: Place): boolean {
  if ("answer" in p) return on.kind === "answer";
  if ("start" in p) return on.kind === "start";
  if ("tool" in p) return on.kind === "tool" && fits(on.name, p.tool);
  switch (on.kind) {
    case "any": return true;
    case "effect": return on.effects.includes(p.effect);
    // Records are written as people say them: "xero.CreditNote" is "Credit note".
    case "call": return fits(on.pattern, p.call) || (p.record !== "" && fits(plain(on.pattern), plain(`${p.platform}.${p.record}`)));
    default: return false;
  }
}
export const placeText = (p: Place): string => ("answer" in p ? "answer" : "start" in p ? "start" : "tool" in p ? p.tool : p.call);

/** Whether some id fits both patterns. */
function cross(a: string, b: string): boolean {
  const been = new Set<number>();
  const go = (i: number, j: number): boolean => {
    if (i === a.length && j === b.length) return true;
    const key = i * (b.length + 1) + j;
    if (been.has(key)) return false;
    been.add(key);
    if (a[i] === "*") return go(i + 1, j) || (j < b.length && go(i, j + 1));
    if (b[j] === "*") return go(i, j + 1) || (i < a.length && go(i + 1, j));
    return i < a.length && j < b.length && a[i] === b[j] && go(i + 1, j + 1);
  };
  return go(0, 0);
}

/** "may": only the platform's own list of calls could tell. */
export function meetOn(a: On, b: On): "yes" | "no" | "may" {
  if (a.kind === "any" || b.kind === "any") { const o = a.kind === "any" ? b : a; return o.kind === "any" || o.kind === "effect" || o.kind === "call" ? "yes" : "no"; }
  if (a.kind === "effect" && b.kind === "effect") return a.effects.some((e) => b.effects.includes(e)) ? "yes" : "no";
  if (a.kind === "call" && b.kind === "call") return cross(a.pattern, b.pattern) ? "yes" : a.pattern.split(".").length === 2 !== (b.pattern.split(".").length === 2) && cross(a.pattern.split(".")[0]!, b.pattern.split(".")[0]!) ? "may" : "no";
  if ((a.kind === "call" && b.kind === "effect") || (a.kind === "effect" && b.kind === "call")) return "may";
  if (a.kind === "tool" && b.kind === "tool") return cross(a.name, b.name) ? "yes" : "no";
  return a.kind === b.kind ? "yes" : "no";
}

/** Two rules' places, over the calls that are known where a list is given. */
export function together(a: On[], b: On[], calls?: readonly (Place & { call: string })[]): { sure: boolean; at: string } | undefined {
  let may: string | undefined;
  for (const x of a) for (const y of b) {
    const m = meetOn(x, y);
    if (m === "no") continue;
    if (calls && (x.kind === "call" || y.kind === "call" || x.kind === "effect" || x.kind === "any" || y.kind === "any")) { const c = calls.find((p) => watches(x, p) && watches(y, p)); if (c) return { sure: true, at: c.call }; continue; }
    if (m === "yes") return { sure: true, at: x.text.includes("*") ? y.text : x.text };
    may ??= x.kind === "call" ? x.text : y.text;
  }
  return may === undefined ? undefined : { sure: false, at: may };
}
