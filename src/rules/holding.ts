// Which rules can hold at one place, without running anything: for the drawing of an agent's way through its work, and for
// an agent that wants to know before it plans. What a step always sends is taken into account; what is not known yet stays open.
import { finder, ready, type ReadyBook, type ReadyRule } from "./book.ts";
import type { Place } from "./place.ts";
import { watches } from "./place.ts";
import { whoIn } from "./tables.ts";
import type { Rule, RuleBook, Who } from "./types.ts";
import { context, truth, type Cx } from "./work.ts";

export interface Holding {
  id: string; book: string; says: string;
  does: "stops" | "asks" | "limits" | "checks";
  /** In a few words: "asks finance", "sets DueDate", "only after xero.accounting.invoices.get". */
  how: string;
  when?: string;
  /** Holds every time here, whatever else is sent. */
  always: boolean;
  /** Where to open it: "rules/payables.yaml#PAY-04". */
  open: string;
  /** By a second reader, not by code. */
  read?: true;
}
export interface Shelf { at(place: Place, fixed?: { given?: Record<string, unknown>; roots?: Record<string, unknown> }): Holding[] }

/** Books made ready once, for asking about many places. `today`: rules that have ended or not begun are left out. */
export function shelf(books: RuleBook[], today?: string): Shelf {
  const all = books.map((b) => ready(b).ready);
  return {
    at(place, fixed = {}) {
      const out: Holding[] = [];
      for (const b of all) {
        const cx = open(b, place, fixed, today);
        for (const r of b.rules) {
          if (!r.rule.then?.do || !r.on.some((o) => watches(o, place))) continue;
          if (today && !b.book.day && ((r.rule.starts && today < r.rule.starts) || (r.rule.ends && today > r.rule.ends))) continue;
          // An "and" with one half already false is false, whatever the rest turns out to be.
          const v = r.when ? truth(r.when(cx)) : true;
          if (v === false) continue;
          out.push(told(r, v === true));
        }
      }
      const order = { stops: 0, asks: 1, limits: 2, checks: 3 };
      return out.sort((x, y) => order[x.does] - order[y.does]);
    },
  };
}
export const holding = (books: RuleBook[], place: Place, fixed?: { given?: Record<string, unknown>; roots?: Record<string, unknown> }, today?: string): Holding[] => shelf(books, today).at(place, fixed);

function open(b: ReadyBook, place: Place, fixed: { given?: Record<string, unknown>; roots?: Record<string, unknown> }, today?: string): Cx {
  // What is worked out as it runs is not known now: only plain values count.
  const plain = (v: unknown): unknown => { if (typeof v === "string") return /^\s*=|\{[^}]*\}/.test(v) ? undefined : v; if (Array.isArray(v)) { const x = v.map(plain); return x.includes(undefined) ? undefined : x; } if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)] as const).filter(([, x]) => x !== undefined)); return v; };
  const fields = (plain(fixed.given ?? {}) ?? {}) as Record<string, unknown>;
  const call = "call" in place ? { id: place.call, platform: place.platform, record: place.record, effect: place.effect } : undefined;
  return context(b.env, { fields, roots: { ...(call ? { call } : {}), ...fixed.roots }, now: Number.NaN, today: undefined as never, before: [], known: new Map(), open: true, as: today ?? "9999-12-31" }, finder(b, place));
}
const whoText = (w: Who): string => (Array.isArray(w) ? w.map(whoText).join(", then ") : w === "person" ? "the person" : "group" in w ? w.group : "table" in w ? "whoever the table names" : `whoever ${w.call} gives`);
function told(r: ReadyRule, always: boolean): Holding {
  const { rule } = r, t = rule.then, table = t.do === "look" ? r.book.tables.get(t.table) : undefined;
  const rows = table?.table.rows ?? [], asked = [...new Set(rows.flatMap((x) => { const w = whoIn(x.then.ask); return w ? [whoText(w)] : []; }))], stops = rows.some((x) => x.then.stop);
  const [does, how]: [Holding["does"], string] =
    t.do === "stop" ? ["stops", "stops it"] : t.do === "ask" ? ["asks", `asks ${whoText(t.who)}${t.within ? `, who has ${t.within}` : ""}`] : t.do === "limit" ? ["limits", `up to ${t.most}${t.currency ? ` ${t.currency}` : ""} ${t.of === "calls" ? "calls" : `of ${t.of}`} for each ${[t.per].flat().join(" and ")}`]
    : t.do === "look" ? [asked.length ? "asks" : stops ? "stops" : "checks", [`by the table ${t.table}`, ...(asked.length ? [`asks ${asked.join(" or ")}`] : []), ...(stops ? ["stops some"] : [])].join(": ").replace(/: (stops some)$/, " and $1")]
    : ["checks", t.do === "need" ? `only after ${t.call}` : t.do === "set" ? `sets ${t.field}` : t.do === "hide" ? `hides ${t.fields.join(", ")}` : t.do === "only" ? `only ${t.list} with ${t.where}` : t.do === "say" ? "adds a line" : "goes ahead with no yes"];
  return { id: rule.id, book: r.book.book.name, says: rule.says, does, how, ...(rule.when ? { when: rule.when } : {}), always: always && r.held === "code", open: `rules/${r.book.book.name}.yaml#${rule.id}`, ...(r.held === "read" ? { read: true as const } : {}) };
}
/** The places a rule looks, in words: for lists of rules. */
export const onText = (rule: Rule): string => [rule.on].flat().join(", ");
