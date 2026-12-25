// The parts of a rule in words, and what a half-made one still wants.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Act, Fact, Per, RuleBook, Ruling, Who } from "../../../src/rules/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import { plainCall, homeOf } from "../data/calls.ts";
import { nameOf } from "../data/state.ts";
import { said } from "./words.ts";

export const EFFECTED: Record<Effect | "write" | "answer" | "start" | "*", string> = { answer: "Its answers", start: "The start of a conversation", "*": "Everything it does", write: "Everything but reading", read: "Reading", create: "Creating", change: "Changing", delete: "Deleting", send: "Sending messages", money: "Paying", access: "Giving access" };
/** What a rule watches, said plainly. A pattern stays as it is written. */
export function saysOn(b: Pick<Blueprint, "platforms"> | undefined, on: string): string {
  const t = on.trim(), known = (EFFECTED as Record<string, string>)[t]; if (known) return known; if (t.startsWith("tool ") || !t.includes(".")) return said(t.replace(/^tool /, "")); if (t.includes("*")) return t;
  const parts = t.split("."); return parts.length === 2 ? `${parts[1]!.replace(/([a-z])([A-Z])/g, "$1 $2")} records in ${nameOf(homeOf(b, t).split(".")[0]!)}` : `${plainCall(t)} in ${nameOf(homeOf(b, t).split(".")[0]!)}`;
}
const plain = (s: string) => s.replace(/[-_]/g, " ");
export const whoSays = (w: Who): string => w === "person" ? "the person asking" : Array.isArray(w) ? w.map(whoSays).join(", then ") : "group" in w ? `the ${plain(w.group)}` : "table" in w ? "whoever the table names" : `somebody ${nameOf(w.platform)} names`;

export const DOES: { id: Act["do"]; says: string; note: string }[] = [
  { id: "stop", says: "Stop it", note: "And say why" }, { id: "ask", says: "Ask somebody first", note: "It waits for their yes" }, { id: "allow", says: "Let it go ahead", note: "With no yes, where it would have asked" }, { id: "need", says: "Something must come first", note: "A call made earlier in the same conversation" },
  { id: "limit", says: "No more than so many", note: "Calls, or an amount, in a day, a month or a conversation" }, { id: "look", says: "Do what a table says", note: "One of this book's tables" }, { id: "set", says: "Fill in a field", note: "Whatever the model put there" }, { id: "hide", says: "Keep fields back", note: "From the model and the log" }, { id: "only", says: "Show only some of a list", note: "The rest reach neither the model nor the log" }, { id: "say", says: "Tell the model something", note: "Added to what it is told" },
];
export const PER: { id: Per; says: string }[] = [{ id: "conversation", says: "In one conversation" }, { id: "person", says: "For each person" }, { id: "day", says: "A day" }, { id: "month", says: "A month" }];

/** What each kind starts as. */
export function begin(kind: Act["do"], b: Pick<RuleBook, "tables" | "currency">): Act {
  switch (kind) {
    case "stop": return { do: "stop", tell: "" }; case "allow": return { do: "allow" }; case "ask": return { do: "ask", who: "person" }; case "need": return { do: "need", call: "", tell: "" }; case "limit": return { do: "limit", most: 10, of: "calls", per: "day" };
    case "set": return { do: "set", field: "", to: "" }; case "hide": return { do: "hide", fields: [] }; case "only": return { do: "only", list: "", where: "" }; case "look": return { do: "look", table: b.tables?.[0]?.id ?? "" }; case "say": return { do: "say", text: "" };
  }
}
/** What is still to be filled in before it can be kept, or nothing. */
export function wants(a: Act): string {
  switch (a.do) {
    case "stop": return a.tell.trim() ? "" : "what it says when it stops"; case "need": return !a.call ? "the call that comes first" : a.tell.trim() ? "" : "what it says when that is missing"; case "ask": return whole(a.who) ? "" : "who says yes"; case "limit": return a.most >= 0 && a.of && [a.per].flat().length ? "" : "how many, and in what time";
    case "set": return !a.field.trim() ? "the field" : a.to === "" ? "what goes in it" : ""; case "hide": return a.fields.length ? "" : "the fields"; case "only": return !a.list.trim() ? "the list" : a.where.trim() ? "" : "which ones it may see"; case "look": return a.table ? "" : "the table"; case "say": return a.text.trim() ? "" : "what it is told"; case "allow": return "";
  }
}
const whole = (w: Who): boolean => w === "person" || (Array.isArray(w) ? w.length > 0 && w.every(whole) : "group" in w ? !!w.group : "table" in w ? !!w.table : !!w.call && !!w.field);

export const OUTCOME: Record<Ruling["outcome"], string> = { allowed: "Lets it go ahead", stopped: "Stops it", asked: "Asks", changed: "Fills in a field", told: "Tells the model", hidden: "Keeps fields back", beaten: "Gives way" };

/** A fact as it is typed, and as a rule reads it. Undefined: not given. */
export function given(f: Pick<Fact, "type" | "currency"> | undefined, v: string, home = "GBP"): unknown {
  const t = v.trim(); if (!t) return undefined; const n = Number(t.replace(/[£$€,\s]/g, "").replace(/[A-Z]{3}$/, "")); switch (f?.type) { case "number": case "whole": return Number.isFinite(n) ? n : t; case "money": return Number.isFinite(n) ? { amount: n, currency: /([A-Z]{3})$/.exec(t)?.[1] ?? f.currency ?? home } : t; case "yes/no": return t === "yes" ? true : t === "no" ? false : t; case "list": return t.split(",").map((x) => x.trim()).filter(Boolean); default: return t; }
}
/** As it is typed. */
export function typed(v: unknown): string { return v === undefined || v === null ? "" : v === true ? "yes" : v === false ? "no" : Array.isArray(v) ? v.map(typed).join(", ") : typeof v === "object" ? "amount" in v ? String((v as { amount: number }).amount) : JSON.stringify(v) : String(v); }
/** As it is read: £12,650.00, 14 December 2026, yes. */
export function shown(v: unknown, f?: Pick<Fact, "type" | "currency">, home = "GBP"): string {
  const money = (n: number, c: string) => n.toLocaleString("en-GB", { style: "currency", currency: c, minimumFractionDigits: n % 1 ? 2 : 0 });
  if (v && typeof v === "object" && "amount" in v) { const m = v as { amount: number; currency?: string }; return money(m.amount, m.currency ?? f?.currency ?? home); } if (typeof v === "number") return f?.type === "money" ? money(v, f.currency ?? home) : v.toLocaleString("en-GB");
  if (typeof v === "string" && /^\d{4}-\d\d-\d\d$/.test(v)) return new Date(v).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); return typed(v);
}

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
/** "mon-fri" and "sun-thu" as days, and back. */
export const weekOf = (w = "mon-fri") => { const out = new Set<string>(); for (const part of w.toLowerCase().split(/\s*,\s*/)) { const [a, z = a] = part.split("-").map((x) => DAYS.indexOf(x.trim().slice(0, 3))); if (a === undefined || a < 0 || z! < 0) continue; for (let i = a; ; i = (i + 1) % 7) { out.add(DAYS[i]!); if (i === z) break; } } return DAYS.filter((d) => out.has(d)); };
export const saysWeek = (days: string[]) => { const on = DAYS.filter((d) => days.includes(d)), i = DAYS.indexOf(on[0] ?? ""); return on.length > 2 && on.every((d, n) => DAYS[i + n] === d) ? `${on[0]}-${on.at(-1)}` : on.join(","); };
