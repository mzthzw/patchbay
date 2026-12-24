// A company's own rules, held to by code. A rule with a condition is checked on every call and every answer, whatever the
// model decides. One that is only a sentence is told to the model and checked by a second reader before anything is sent.
import type { Effect } from "../catalogue/types.ts";

/** rules/<name>.yaml, shared by any agent that lists it. */
export interface RuleBook { patchbay: 1; name: string; title: string; about: string; rules: Rule[]; tables?: Table[]; /** Words with a fixed meaning: { "small bill": "amount < 500" }. */ words?: Record<string, string> }

export interface Rule {
  /** Kept for good once used, so records of old decisions still point at it: "PAY-04". */
  id: string;
  /** As the company would write it, in one sentence. */
  says: string;
  /** The document and clause it comes from. */
  from?: { file: string; at: string; quote?: string };
  /** What it watches: a call id with * for any part, an effect, a kind of record ("xero.Invoice"), a tool, "answer", "start". */
  on: string | string[];
  /** Over the call's fields, the person, today, earlier answers and tables: "amount > 5000 and supplier.new". Absent: always. */
  when?: string;
  then: Act;
  /** Absent: `code` where `when` and `then` can be checked, else `read`. */
  held?: "code" | "read";
  owner?: string; starts?: string; ends?: string;
  /** Rules this one beats. Two that disagree and say nothing here is an error when the book is checked. */
  beats?: string[];
  tests?: { given: Record<string, unknown>; is: "applies" | "not" }[];
}

export type Act =
  | { do: "stop"; tell: string }
  | { do: "ask"; who: Who; within?: string; /** What happens when nobody answers in time. */ late?: { do: "stop" } | { do: "ask"; who: Who } }
  /** Something must have been read or done first in this conversation or flow. */
  | { do: "need"; call: string; with?: Record<string, unknown>; that?: string; tell: string }
  | { do: "limit"; most: number; of: "calls" | string; per: "conversation" | "person" | "day" | "month"; currency?: string }
  | { do: "set"; field: string; to: unknown }
  | { do: "hide"; fields: string[] }
  | { do: "look"; table: string }
  | { do: "say"; text: string };

/** Who must say yes. Two or more: all of them, in order. */
export type Who = "person" | { platform: string; call: string; with?: Record<string, unknown>; field: string } | { group: string } | { table: string } | Who[];

/** A decision table. Checked for gaps, overlaps and rows that can never be reached, over the whole range of each column. */
export interface Table { id: string; about: string; in: { name: string; type: "text" | "number" | "date" | "yes/no" | "choice"; choices?: string[]; range?: [number, number] }[]; out: { name: string; type: string }[]; pick: "first" | "only" | "all"; rows: { if: Record<string, string>; then: Record<string, unknown>; note?: string }[] }

/** Kept with every call and answer, and shown to the person who asks why. */
export interface Ruling { rule: string; book: string; says: string; on: string; outcome: "allowed" | "stopped" | "asked" | "changed" | "told"; saw: Record<string, unknown>; at: string; effect?: Effect }
