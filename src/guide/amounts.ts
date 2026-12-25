// Who agrees to money, by how much it is: a table in a rule book of the agent's own. No file is touched here: the browser
// uses this too, and `patchbay guide amounts` writes what comes out.
import { plain } from "./said.ts";
import type { Blueprint } from "../blueprint/types.ts";
import type { RuleBook, Table } from "../rules/types.ts";
import { callOf } from "./lay.ts";

/** The most this person agrees to. `more`: whatever is above the last amount. */
export interface Row { most: number | "more"; who: string }
export const amountsBook = (agent: string) => `${agent}-amounts`;

const PART = /(over|above|more than|up to|under|below)?\s*[£$€]?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|m)?\b(?![\w.-]*@)|([^\s<>:;,()]+@[^\s<>:;,()]+\.[a-z]{2,})/gi;
/** "Up to 1000 ines@…, up to 10,000 osric@…, above that helena@…" and "1000:ines@…,more:helena@…" alike. Says what is missing. */
export function amountsOf(said: string): { rows: Row[] } | { wrong: string } {
  const rows: Row[] = []; let at: { n: number; over: boolean } | undefined;
  for (const m of said.matchAll(PART)) {
    if (m[2]) { const bare = plain(m[2]); if (bare === undefined) return { wrong: `"${m[2]}" can be read as two amounts. Write it as 1,500 or 1500.50.` }; const n = bare * (m[3]?.toLowerCase() === "k" ? 1e3 : m[3]?.toLowerCase() === "m" ? 1e6 : 1); if (at && !at.over) return { wrong: `Nobody is given for up to ${at.n}. Give each amount an email address.` }; at = { n, over: /over|above|more/i.test(m[1] ?? "") }; continue; }
    const last = rows.at(-1);
    if (last?.most === "more") return { wrong: "Somebody stands after the one who agrees to everything above. Put the largest amount last." };
    if (!at || at.over) { if (!last) return { wrong: "Begin with the smallest amount: up to how much, and whose yes that takes." }; if (at && at.n !== last.most) return { wrong: `Between ${last.most} and ${at.n} nobody agrees.` }; rows.push({ most: "more", who: m[4]!.toLowerCase() }); }
    else { if (last && at.n <= (last.most as number)) return { wrong: "Each amount has to be larger than the one before." }; rows.push({ most: at.n, who: m[4]!.toLowerCase() }); }
    at = undefined;
  }
  if (rows.length < 2) return { wrong: "Give at least two amounts, each with the email address of who agrees: up to 1000 ines@example.com, above that osric@example.com." };
  if (rows.at(-1)!.most !== "more") return { wrong: `Say whose yes is needed above ${rows.at(-1)!.most}.` };
  return { rows };
}
export const amountsText = (rows: Row[]) => rows.map((r) => `${r.most}:${r.who}`).join(",");

/** Where the amount is in what each call that writes is sent, for the calls that are given one. */
export function amountsIn(b: Pick<Blueprint, "tools">, writes: (call: string) => boolean): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of b.tools) { const c = callOf(t), s = t.steps.find((x): x is typeof x & { call: string; with?: unknown } => "call" in x); if (!c || !s || !writes(c)) continue; const at = path(s.with, ""); if (at) out[c] = at; }
  return out;
}
function path(v: unknown, at: string): string | undefined {
  // What it counts in is the engine's to say: a fact that is money comes in pounds or yen, whatever is sent.
  if (typeof v === "string" && /^=?\s*input\.amount(\s*\*\s*\d+)?$/.test(v)) return at;
  if (Array.isArray(v)) { for (const [i, x] of v.entries()) { const p = path(x, `${at}[${i}]`); if (p) return p; } return undefined; }
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { const p = path(x, at ? `${at}.${k}` : k); if (p) return p; }
  return undefined;
}

export function amountsRules(agent: string, title: string, rows: Row[], where: Record<string, string>, currency: string): RuleBook {
  const n = (x: number) => String(x), cell = (r: Row, i: number) => { const under = i ? n(rows[i - 1]!.most as number) : undefined; return r.most === "more" ? `over ${under}` : under ? `over ${under} up to ${n(r.most)}` : `up to ${n(r.most)}`; };
  const id = (r: Row) => (r.most === "more" ? "agrees-to-the-rest" : `agrees-up-to-${r.most}`), money = (x: number) => `${x.toLocaleString("en-GB")} ${currency}`;
  const table: Table = { id: "approvers", about: "Who agrees, by the amount", in: [{ name: "amount", type: "money", currency, range: [0, null] }], out: [{ name: "who", type: "who" }], pick: "only", rows: rows.map((r, i) => ({ if: { amount: cell(r, i) }, then: { who: { group: id(r) } } })) };
  return {
    patchbay: 1, name: amountsBook(agent), title: `${title}: who agrees to how much`, about: "Whose yes an amount needs, by how large it is.", currency,
    groups: Object.fromEntries(rows.map((r, i) => [id(r), { about: r.most === "more" ? `Agrees above ${money(rows[i - 1]!.most as number)}` : `Agrees up to ${money(r.most)}`, people: [r.who] }])),
    facts: { amount: { type: "money", about: "What is moved", currency, range: [0, null], at: where } },
    tables: [table],
    rules: [{ id: "AM-01", says: "An amount is agreed by whoever its size asks for.", on: Object.keys(where), then: { do: "ask", who: { table: "approvers.who" }, within: "2 working days", late: { do: "stop" } } }],
  };
}
